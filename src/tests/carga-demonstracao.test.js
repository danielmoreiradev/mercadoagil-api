import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { subirBancoDeTeste } from './support/bancoPostgresTeste.js';

const senha = () => randomBytes(24).toString('base64url');

test('carga de demonstração: rollback, aceite HTTP e reexecução sem duplicar nem repor estoque', async (contexto) => {
  const banco = await subirBancoDeTeste({ seeders: false });
  contexto.after(banco.desligar);
  const { popularDemonstracao } = await import('../../scripts/popular-demonstracao.js');
  const credenciais = { senhaDemo: senha(), senhaAdmin: senha() };
  const tabelas = [
    banco.UsuarioModel, banco.ClienteModel, banco.VendedorModel,
    banco.ProdutoModel, banco.CategoriaModel, banco.CupomModel, banco.RegiaoModel,
  ];
  const contagens = () => Promise.all(tabelas.map((Model) => Model.count()));

  await assert.rejects(popularDemonstracao({ ...credenciais, senhaDemo: credenciais.senhaAdmin }), /diferentes/);
  await assert.rejects(popularDemonstracao({ senhaDemo: credenciais.senhaDemo }), /SEED_PASSWORD/);
  const cupomConflitante = await banco.CupomModel.create({
    codigo: 'FRETEZERO', tipo: 'frete', valor: 0, valor_minimo_pedido: 50,
    cumulativo: false, valido_ate: new Date(Date.now() + 60_000),
  });
  await assert.rejects(popularDemonstracao(credenciais), /cupons/);
  assert.deepEqual(await contagens(), [0, 0, 0, 0, 0, 1, 0]);
  assert.equal(Number((await cupomConflitante.reload()).valor_minimo_pedido), 50);
  await cupomConflitante.destroy();

  await popularDemonstracao(credenciais);
  assert.deepEqual(await contagens(), [7, 3, 3, 8, 3, 3, 5]);
  assert.equal(await banco.UsuarioModel.count({ where: { papel: 'admin' } }), 1);

  process.env.JWT_SECRET = senha() + senha();
  const { criarServidor } = await import('../index.js');
  const servidor = criarServidor();
  servidor.listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  contexto.after(() => new Promise((resolve) => servidor.close(resolve)));

  async function chamar(metodo, rota, status, { token, corpo } = {}) {
    const headers = { 'content-type': 'application/json' };
    if (token) headers.authorization = `Bearer ${token}`;
    const resposta = await fetch(`http://127.0.0.1:${servidor.address().port}/api${rota}`, {
      method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    assert.equal(resposta.status, status, `${metodo} ${rota}`);
    return resposta.json();
  }

  async function entrar(email, senha, papel) {
    const dados = await chamar('POST', '/auth/login', 200, { corpo: { email, senha } });
    assert.equal(dados.usuario.papel, papel);
    assert.deepEqual(Object.keys(dados.usuario).sort(), ['email', 'id', 'papel']);
    return dados.token;
  }

  const tokens = {
    admin: await entrar('admin@mercadoagil.com', credenciais.senhaAdmin, 'admin'),
    cliente: await entrar('cliente1@mercadoagil.example', credenciais.senhaDemo, 'cliente'),
    outroCliente: await entrar('cliente2@mercadoagil.example', credenciais.senhaDemo, 'cliente'),
    vendedor: await entrar('vendedor1@mercadoagil.example', credenciais.senhaDemo, 'vendedor'),
  };
  await chamar('GET', '/cupons', 200, { token: tokens.admin });
  await chamar('GET', '/cupons', 403, { token: tokens.cliente });
  await chamar('GET', '/pedidos', 403, { token: tokens.vendedor });

  const { dados: catalogo } = await chamar('GET', '/produtos', 200);
  const mouse = catalogo.find(({ nome }) => nome === 'Mouse');
  const livro = catalogo.find(({ nome }) => nome === 'Livro de JavaScript');
  assert.deepEqual([mouse.preco, livro.preco].map(Number), [120, 80]);
  const itens = [mouse, livro].map(({ id }) => ({ produtoId: Number(id), quantidade: 1 }));
  const { dados: pedido } = await chamar('POST', '/pedidos', 201, { token: tokens.cliente, corpo: { itens } });
  const rota = `/pedidos/${pedido.id}`;
  await chamar('GET', rota, 403, { token: tokens.outroCliente });
  for (const codigo of ['BEMVINDO10', 'PDA15']) {
    await chamar('POST', `${rota}/cupons`, 200, { token: tokens.cliente, corpo: { codigo } });
  }
  const { dados: confirmado } = await chamar('POST', `${rota}/confirmar`, 200, { token: tokens.cliente });
  assert.equal(confirmado.status, 'confirmado');
  assert.deepEqual(
    [confirmado.subtotal, confirmado.descontos, confirmado.frete, confirmado.total,
      confirmado.tributosAproximados, confirmado.comissaoTotal],
    [200, 35, 28, 193, 14.4, 21.6],
  );
  assert.deepEqual(confirmado.repasses.map(({ valorRepasse }) => valorRepasse), [110.4, 68]);
  const { dados: repasses } = await chamar('GET', '/relatorios/repasse', 200, { token: tokens.vendedor });
  assert.deepEqual(repasses.map(({ repasse }) => repasse), [110.4]);

  const estado = async () => {
    const estoque = await Promise.all(itens.map(({ produtoId }) => banco.ProdutoModel.findByPk(produtoId)));
    const registro = await banco.PedidoModel.findByPk(pedido.id);
    return [Number(registro.total), registro.status, ...estoque.map(({ estoque }) => estoque)];
  };
  assert.deepEqual(await estado(), [193, 'confirmado', mouse.estoque - 1, livro.estoque - 1]);

  const usuario = await banco.UsuarioModel.findOne({ where: { email: 'admin@mercadoagil.com' } });
  const hashInicial = usuario.senha_hash;
  await popularDemonstracao({ senhaDemo: credenciais.senhaDemo });
  assert.deepEqual(await contagens(), [7, 3, 3, 8, 3, 3, 5]);
  assert.deepEqual(await estado(), [193, 'confirmado', mouse.estoque - 1, livro.estoque - 1]);
  assert.ok((await usuario.reload()).senha_hash === hashInicial, 'o hash existente deve ser preservado');
});
