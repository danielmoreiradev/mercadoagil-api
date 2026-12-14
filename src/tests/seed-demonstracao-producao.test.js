import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readdir, rmdir, unlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import bcrypt from 'bcryptjs';
import { subirBancoDeTeste } from './support/bancoPostgresTeste.js';

const require = createRequire(import.meta.url);
const regioes = require('../../seeders/202612030001-seed-regioes.cjs');
const usuarios = require('../../seeders/202612030002-seed-usuarios-clientes.cjs');
const categorias = require('../../seeders/202612030004-seed-categorias.cjs');
const vendedores = require('../../seeders/202612030005-seed-vendedores.cjs');
const produtos = require('../../seeders/202612030006-seed-produtos.cjs');
const { validarDestino, lerEstado, verificarCarga, executarSeeders, validarApi } =
  require('../../scripts/carga-demonstracao-render.cjs');

test('Seeders de demonstração com NODE_ENV=production em banco descartável', async (t) => {
  const chaves = ['DATABASE_URL', 'NODE_ENV', 'DB_SSL', 'SEED_PASSWORD', 'ALLOW_DEMO_SEED', 'DEMO_SEED_PASSWORD'];
  const ambienteAnterior = new Map(chaves.map((chave) => [chave, process.env[chave]]));
  t.after(() => {
    for (const [chave, valor] of ambienteAnterior) {
      if (valor === undefined) delete process.env[chave];
      else process.env[chave] = valor;
    }
  });

  const { queryInterface, sequelize, desligar } = await subirBancoDeTeste({ seeders: false });
  t.after(desligar);

  const senhaAdmin = randomUUID();
  const senhaDemo = randomUUID();
  const consultar = async (sql) => (await sequelize.query(sql))[0];
  const lerUsuarios = () => consultar('SELECT id, email, senha_hash, papel, criado_em FROM usuarios ORDER BY id');
  const lerClientes = () => consultar('SELECT * FROM clientes ORDER BY id');
  const lerVendedores = () => consultar('SELECT * FROM vendedores ORDER BY id');
  const lerProdutos = () => consultar('SELECT * FROM produtos ORDER BY id');
  const lerCarga = async () => ({
    usuarios: await lerUsuarios(),
    clientes: await lerClientes(),
    vendedores: await lerVendedores(),
    produtos: await lerProdutos(),
  });

  async function completarCarga() {
    await usuarios.up(queryInterface);
    await vendedores.up(queryInterface);
    await produtos.up(queryInterface);
  }

  process.env.NODE_ENV = 'production';
  process.env.SEED_PASSWORD = senhaAdmin;
  delete process.env.ALLOW_DEMO_SEED;
  delete process.env.DEMO_SEED_PASSWORD;
  await categorias.up(queryInterface);

  let admin;
  await t.test('Cria só o administrador por padrão e exige autorização literal', async () => {
    await usuarios.up(queryInterface);
    [admin] = await lerUsuarios();
    assert.equal(admin.papel, 'admin');
    assert.ok(await bcrypt.compare(senhaAdmin, admin.senha_hash));

    delete process.env.SEED_PASSWORD;
    process.env.DEMO_SEED_PASSWORD = senhaDemo;
    for (const flag of [undefined, 'false', 'TRUE', '1']) {
      if (flag === undefined) delete process.env.ALLOW_DEMO_SEED;
      else process.env.ALLOW_DEMO_SEED = flag;

      await usuarios.up(queryInterface);
      await assert.rejects(vendedores.up(queryInterface), /bloqueado/);
      await assert.rejects(produtos.up(queryInterface), /bloqueado/);
    }
    assert.deepEqual(await lerCarga(), { usuarios: [admin], clientes: [], vendedores: [], produtos: [] });
  });

  await t.test('Rejeita senha de demonstração inválida ou igual à senha administrativa gravada', async () => {
    process.env.ALLOW_DEMO_SEED = 'true';
    delete process.env.DEMO_SEED_PASSWORD;
    await assert.rejects(usuarios.up(queryInterface), /DEMO_SEED_PASSWORD válida/);

    for (const senha of ['curta', 'á'.repeat(37), ' '.repeat(12)]) {
      process.env.DEMO_SEED_PASSWORD = senha;
      await assert.rejects(usuarios.up(queryInterface), /DEMO_SEED_PASSWORD válida/);
    }

    process.env.DEMO_SEED_PASSWORD = senhaAdmin;
    await assert.rejects(usuarios.up(queryInterface), /diferente da senha do administrador/);
    assert.deepEqual(await lerUsuarios(), [admin]);
  });

  await t.test('Desfaz toda a criação de usuários se as regiões ainda estiverem ausentes', async () => {
    process.env.DEMO_SEED_PASSWORD = senhaDemo;
    await assert.rejects(usuarios.up(queryInterface), /Vinculo invalido/);
    assert.deepEqual(await lerUsuarios(), [admin]);
    assert.deepEqual(await lerClientes(), []);
  });
  await regioes.up(queryInterface);

  await t.test('Preserva conta já cadastrada e aborta a carga com uma senha de demonstração diferente', async () => {
    await queryInterface.bulkInsert('usuarios', [{
      email: 'ana.souza@email.com',
      papel: 'cliente',
      senha_hash: await bcrypt.hash(senhaDemo, 4),
    }]);

    process.env.DEMO_SEED_PASSWORD = randomUUID();
    const estado = await lerCarga();
    await assert.rejects(usuarios.up(queryInterface), /existe com outra senha/);
    assert.deepEqual(await lerCarga(), estado);
  });

  await t.test('Retoma usuários, clientes, vendedores e produtos com dados parciais', async () => {
    process.env.DEMO_SEED_PASSWORD = senhaDemo;
    const [, ana] = await lerUsuarios();
    const [nordeste] = await consultar("SELECT id FROM regioes WHERE nome = 'Nordeste'");
    await queryInterface.bulkInsert('clientes', [{
      nome: 'Ana Souza',
      cpf: '12345678909',
      usuario_id: ana.id,
      regiao_entrega_id: nordeste.id,
    }]);
    const [clienteExistente] = await lerClientes();

    await assert.rejects(vendedores.up(queryInterface), /Usuário vendedor não encontrado/);
    assert.deepEqual(await lerVendedores(), []);
    await usuarios.up(queryInterface);
    const contas = await lerUsuarios();
    const clientes = await lerClientes();
    assert.equal(contas.length, 7);
    assert.deepEqual(contas[0], admin);
    assert.deepEqual(contas[1], ana);
    assert.deepEqual(contas.slice(1).map(({ papel }) => papel).sort(),
      ['cliente', 'cliente', 'cliente', 'vendedor', 'vendedor', 'vendedor']);
    for (const conta of contas.slice(1)) {
      assert.ok(await bcrypt.compare(senhaDemo, conta.senha_hash));
      assert.ok(!(await bcrypt.compare(senhaAdmin, conta.senha_hash)));
    }
    assert.equal(clientes.length, 3);
    assert.deepEqual(clientes[0], clienteExistente);

    const techBahia = contas.find(({ email }) => email === 'vendedor1@mercadoagil.com');
    await queryInterface.bulkInsert('vendedores', [{
      usuario_id: techBahia.id,
      nome_loja: 'TechBahia',
      cnpj: '11111111000111',
    }]);
    const [lojaExistente] = await lerVendedores();
    await assert.rejects(produtos.up(queryInterface), /Vendedores obrigatórios não encontrados/);
    assert.deepEqual(await lerProdutos(), []);

    await vendedores.up(queryInterface);
    const lojas = await lerVendedores();
    assert.equal(lojas.length, 3);
    assert.deepEqual(lojas[0], lojaExistente);

    const [eletronicos] = await consultar("SELECT id FROM categorias WHERE nome = 'eletronicos'");
    await queryInterface.bulkInsert('produtos', [{
      nome: 'Mouse',
      preco: 118.5,
      estoque: 4,
      vendedor_id: lojaExistente.id,
      categoria_id: eletronicos.id,
    }, {
      nome: 'Fone cadastrado na loja',
      preco: 30,
      estoque: 5,
      vendedor_id: lojaExistente.id,
      categoria_id: eletronicos.id,
    }]);
    const produtosExistentes = await lerProdutos();

    await produtos.up(queryInterface);
    const catalogo = await lerProdutos();
    assert.equal(catalogo.length, 9);
    assert.deepEqual(catalogo.slice(0, 2), produtosExistentes);
    const contagemPorCategoria = await consultar(`
      SELECT c.nome, COUNT(*)::int AS quantidade
      FROM produtos p JOIN categorias c ON c.id = p.categoria_id
      WHERE p.nome <> 'Fone cadastrado na loja'
      GROUP BY c.nome ORDER BY c.nome
    `);
    assert.deepEqual(contagemPorCategoria, [
      { nome: 'alimentos', quantidade: 2 },
      { nome: 'eletronicos', quantidade: 3 },
      { nome: 'livros', quantidade: 3 },
    ]);
  });

  await t.test('Reexecução mantém IDs, hashes, perfis, preços e estoque', async () => {
    const antes = await lerCarga();
    await completarCarga();
    await completarCarga();
    assert.deepEqual(await lerCarga(), antes);
  });

  await t.test('Rollback de demonstração permanece bloqueado mesmo com autorização', async () => {
    const antes = await lerCarga();
    for (const seeder of [produtos, vendedores, usuarios]) {
      await assert.rejects(seeder.down(queryInterface), /bloqueado/);
    }
    assert.deepEqual(await lerCarga(), antes);
  });

  await t.test('Seeder de produtos exige a senha dos vendedores de demonstração em produção', async () => {
    const antes = await lerProdutos();
    try {
      delete process.env.DEMO_SEED_PASSWORD;
      await assert.rejects(produtos.up(queryInterface), /DEMO_SEED_PASSWORD válida/);
      process.env.DEMO_SEED_PASSWORD = randomUUID();
      await assert.rejects(produtos.up(queryInterface), /existe com outra senha/);
      assert.deepEqual(await lerProdutos(), antes);
    } finally {
      process.env.DEMO_SEED_PASSWORD = senhaDemo;
    }
  });

  await t.test('Roteiro confere o destino, reexecuta o CLI e cruza SQL com a API local', async (t) => {
    const host = 'banco-exemplo.render.com';
    const urlExemplo = `postgresql://ficticio:${randomUUID()}@${host}/exemplo`;
    assert.throws(() => validarDestino(urlExemplo, host, 'outro_banco'), /corresponder/);
    assert.throws(() => validarDestino(urlExemplo, 'outro.render.com', 'exemplo'), /corresponder/);
    const validado = new URL(validarDestino(`${urlExemplo}?host=outro.render.com#ignorar`, host, 'exemplo'));
    assert.equal(validado.hostname, host);
    assert.equal(validado.search, '');
    assert.equal(validado.hash, '');

    await sequelize.query('CREATE TABLE "SequelizeMeta" (name text PRIMARY KEY)');
    const arquivos = await readdir(new URL('../../migrations/', import.meta.url));
    const migrations = arquivos.filter((nome) => nome.endsWith('.cjs'));
    await queryInterface.bulkInsert('SequelizeMeta', migrations.map((name) => ({ name })));
    const antes = await lerEstado(sequelize);
    assert.equal(antes.banco, 'postgres');
    assert.deepEqual(antes.migrations.sort(), migrations.sort());

    const pasta = await mkdtemp(join(tmpdir(), 'mercadoagil-seeders-'));
    const config = join(pasta, 'database.cjs');
    await writeFile(config, `module.exports = { production: { use_env_variable: 'DATABASE_URL',
      dialect: 'postgres', logging: false, pool: { max: 1 }, dialectOptions: { ssl: false } } };`);
    t.after(async () => { await unlink(config); await rmdir(pasta); });

    // Libera a conexão do teste antes de o CLI abrir a sua no socket do PGlite.
    await sequelize.connectionManager.pool.destroyAllNow();
    await executarSeeders(process.env.DATABASE_URL, config);
    const depois = await lerEstado(sequelize);
    verificarCarga(antes, depois);
    assert.deepEqual([depois.clientes, depois.vendedores, depois.produtos.length], [3, 3, 8]);

    const { criarApp } = await import('../app.js');
    const servidor = criarApp().listen(0, '127.0.0.1');
    t.after(() => new Promise((done) => servidor.close(done)));
    await once(servidor, 'listening');
    const base = `http://127.0.0.1:${servidor.address().port}`;
    await validarApi(base, depois.produtos);
    await assert.rejects(validarApi(base, [{ ...depois.produtos[0], nome: 'Nome divergente' }]), /listagem/);
  });
});
