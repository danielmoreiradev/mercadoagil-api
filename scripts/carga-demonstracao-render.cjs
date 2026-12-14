const { execFile } = require('node:child_process');
const { readdirSync } = require('node:fs');
const { resolve } = require('node:path');
const { promisify } = require('node:util');
const bcrypt = require('bcryptjs');
const { Sequelize, QueryTypes } = require('sequelize');
const { production } = require('./database-render.cjs');
const {
  emailAdmin, clientesDemo, vendedoresDemo, produtosDemo,
  demonstracaoAutorizadaEmProducao, lerSenhaDemo,
} = require('../config/seed-demonstracao.cjs');

const raiz = resolve(__dirname, '..');
const executar = promisify(execFile);
const apiRender = 'https://mercadoagil-api-0rwh.onrender.com';
const seeders = [
  '202612030002-seed-usuarios-clientes.cjs',
  '202612030005-seed-vendedores.cjs',
  '202612030006-seed-produtos.cjs',
];

class ErroDeCarga extends Error {}

function validarDestino(valor, host, banco) {
  const url = URL.parse(valor);
  if (!url || !['postgres:', 'postgresql:'].includes(url.protocol) ||
      !url.hostname.endsWith('.render.com') || url.hostname !== host?.trim().toLowerCase() ||
      !banco || url.pathname !== `/${banco.trim()}` || !url.username || !url.password) {
    throw new ErroDeCarga('A URL externa precisa corresponder ao host e ao banco informados no painel do Render.');
  }

  url.protocol = 'postgres:';
  url.search = '';
  url.hash = '';
  return url.toString();
}

async function lerEstado(sequelize) {
  const [estado] = await sequelize.query(`
    SELECT current_database() AS banco,
      (SELECT jsonb_agg(name) FROM "SequelizeMeta") AS migrations,
      (SELECT jsonb_build_object('id', id::text, 'senha_hash', senha_hash)
         FROM usuarios WHERE email = :admin AND papel = 'admin') AS admin,
      (SELECT COUNT(*)::int FROM clientes c JOIN usuarios u ON u.id = c.usuario_id
        JOIN jsonb_to_recordset(CAST(:clientes AS jsonb)) AS d(email text, cpf text)
          ON d.email = u.email AND d.cpf = c.cpf WHERE u.papel = 'cliente') AS clientes,
      (SELECT COUNT(*)::int FROM vendedores v JOIN usuarios u ON u.id = v.usuario_id
        JOIN jsonb_to_recordset(CAST(:vendedores AS jsonb)) AS d(email text, cnpj text)
          ON d.email = u.email AND d.cnpj = v.cnpj WHERE u.papel = 'vendedor') AS vendedores,
      (SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'id', p.id::text, 'nome', p.nome, 'categoria', c.nome, 'vendedor_id', v.id::text
       )), '[]'::jsonb) FROM produtos p
        JOIN vendedores v ON v.id = p.vendedor_id JOIN usuarios u ON u.id = v.usuario_id
        JOIN categorias c ON c.id = p.categoria_id
        JOIN jsonb_to_recordset(CAST(:produtos AS jsonb)) AS d(nome text, categoria text, email text, cnpj text)
          ON d.nome = p.nome AND d.categoria = c.nome AND d.email = u.email AND d.cnpj = v.cnpj
        WHERE u.papel = 'vendedor') AS produtos
  `, {
    type: QueryTypes.SELECT,
    replacements: {
      admin: emailAdmin,
      clientes: JSON.stringify(clientesDemo),
      vendedores: JSON.stringify(vendedoresDemo),
      produtos: JSON.stringify(produtosDemo.map(({ nome, categoria, vendedor }) => {
        const { email, cnpj } = vendedoresDemo.find(({ nome_loja }) => nome_loja === vendedor);
        return { nome, categoria, email, cnpj };
      })),
    },
  });
  return estado;
}

function verificarBanco(estado, banco) {
  const migrations = readdirSync(resolve(raiz, 'migrations')).filter((nome) => nome.endsWith('.cjs'));
  if (estado.banco !== banco || !migrations.every((nome) => estado.migrations?.includes(nome))) {
    throw new ErroDeCarga('O banco conectado não corresponde ao informado ou há migrations pendentes.');
  }
  if (!estado.admin) throw new ErroDeCarga('O administrador da carga inicial não foi encontrado.');
}

function verificarCarga(antes, depois) {
  if (depois.admin?.id !== antes.admin.id || depois.admin?.senha_hash !== antes.admin.senha_hash) {
    throw new ErroDeCarga('A identidade ou a senha do administrador mudou durante a carga.');
  }
  if (depois.clientes !== clientesDemo.length || depois.vendedores !== vendedoresDemo.length ||
      depois.produtos.length !== produtosDemo.length ||
      new Set(depois.produtos.map(({ nome, vendedor_id }) => JSON.stringify([nome, vendedor_id]))).size !== produtosDemo.length) {
    throw new ErroDeCarga('As quantidades ou os vínculos dos registros de demonstração não conferem.');
  }
}

async function executarSeeders(url, config = resolve(__dirname, 'database-render.cjs')) {
  const cli = require.resolve('sequelize-cli/lib/sequelize');
  for (const seeder of seeders) {
    try {
      await executar(process.execPath, [
        cli, 'db:seed', '--options-path', '.sequelizerc.cjs', '--config', config,
        '--env', 'production', '--seed', seeder,
      ], { cwd: raiz, env: { ...process.env, DATABASE_URL: url }, timeout: 120000 });
    } catch {
      throw new ErroDeCarga(`Carga interrompida em ${seeder}.`);
    }
    console.log(`Seeder concluído: ${seeder}`);
  }
}

function produtoConfere(real, esperado) {
  return String(real?.id) === esperado.id && real.nome === esperado.nome &&
    real.categoria?.nome === esperado.categoria && String(real.vendedor_id) === esperado.vendedor_id;
}

async function validarApi(base, produtos) {
  async function obter(rota, codigo = 200) {
    const resposta = await fetch(new URL(rota, base), { signal: AbortSignal.timeout(90000), redirect: 'error' });
    if (resposta.status !== codigo) throw new ErroDeCarga(`${rota} retornou HTTP ${resposta.status}; esperado ${codigo}.`);
    return resposta;
  }

  const raiz = await (await obter('/')).json();
  const docs = await (await obter('/docs/')).text();
  if (raiz.nome !== 'MercadoÁgil 2.0' || !docs.includes('swagger-ui')) {
    throw new ErroDeCarga('A identificação da API ou o conteúdo do Swagger não conferem.');
  }

  const { dados } = await (await obter('/api/produtos')).json();
  for (const produto of produtos) {
    if (!Array.isArray(dados) || !dados.some((item) => produtoConfere(item, produto))) {
      throw new ErroDeCarga('Um produto de demonstração não confere na listagem publicada.');
    }
    const detalhe = await (await obter(`/api/produtos/${produto.id}`)).json();
    if (!produtoConfere(detalhe.dados, produto)) {
      throw new ErroDeCarga('O detalhe publicado de um produto não confere com o banco.');
    }
  }
  for (const rota of ['/api/pedidos', '/api/cupons', '/api/relatorios/faturamento']) {
    const resposta = await obter(rota, 401);
    await resposta.body?.cancel();
  }
}

async function conferirBanco(url) {
  const { use_env_variable, ...config } = production;
  const sequelize = new Sequelize(url, config);
  try {
    return await lerEstado(sequelize);
  } finally {
    await sequelize.close();
  }
}

function imprimirEstado(etapa, { clientes, vendedores, produtos }) {
  console.log(`${etapa}: ${clientes} clientes, ${vendedores} vendedores, ${produtos.length} produtos de demonstração.`);
}

async function carregar() {
  if (!demonstracaoAutorizadaEmProducao()) throw new ErroDeCarga('A carga exige NODE_ENV=production e ALLOW_DEMO_SEED=true.');
  const [host, banco] = process.argv.slice(2);
  const url = validarDestino(process.env.DATABASE_URL, host, banco);
  let senhaDemo;
  try {
    senhaDemo = lerSenhaDemo();
  } catch (erro) {
    throw new ErroDeCarga(erro.message);
  }

  const antes = await conferirBanco(url);
  verificarBanco(antes, banco.trim());
  if (await bcrypt.compare(senhaDemo, antes.admin.senha_hash)) {
    throw new ErroDeCarga('DEMO_SEED_PASSWORD deve ser diferente da senha do administrador.');
  }
  console.log('Banco, migrations e administrador da carga inicial conferidos.');
  imprimirEstado('Antes', antes);
  await executarSeeders(url);

  const depois = await conferirBanco(url);
  verificarBanco(depois, banco.trim());
  verificarCarga(antes, depois);
  imprimirEstado('Depois', depois);
  await validarApi(apiRender, depois.produtos);
  console.log('API, Swagger, produtos e rotas protegidas conferidos.');
}

module.exports = { validarDestino, lerEstado, verificarCarga, executarSeeders, validarApi };

if (require.main === module) {
  carregar().catch((erro) => {
    console.error(erro instanceof ErroDeCarga ? erro.message : 'Falha na conexão ou na conferência da carga ou da API.');
    process.exitCode = 1;
  });
}
