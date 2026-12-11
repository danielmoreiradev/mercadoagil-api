import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { subirBancoDeTeste } from './support/bancoPostgresTeste.js';

test('Catálogo de produtos com Sequelize e permissões por vendedor', async (t) => {
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  const banco = await subirBancoDeTeste();
  t.after(() => banco.desligar());

  const { criarApp } = await import('../app.js');
  const servidor = criarApp().listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => servidor.close(resolve)));
  await once(servidor, 'listening');
  const base = 'http://127.0.0.1:' + servidor.address().port;

  async function chamar(rota, { metodo = 'GET', token, corpo } = {}) {
    const resposta = await fetch(base + '/api' + rota, {
      method: metodo,
      headers: {
        ...(token && { Authorization: 'Bearer ' + token }),
        ...(corpo !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    return { status: resposta.status, corpo: await resposta.json() };
  }

  async function entrar(email) {
    const { status, corpo } = await chamar('/auth/login', {
      metodo: 'POST',
      corpo: { email, senha: process.env.SEED_PASSWORD },
    });
    assert.equal(status, 200);
    assert.equal(typeof corpo.token, 'string');
    return corpo.token;
  }

  const vendedor = await entrar('vendedor1@mercadoagil.com');
  const outroVendedor = await entrar('vendedor2@mercadoagil.com');
  const cliente = await entrar('ana.souza@email.com');
  const admin = await entrar('admin@mercadoagil.com');
  const mouse = await banco.ProdutoModel.findOne({ where: { nome: 'Mouse' } });
  const dados = { nome: 'Produto de teste', preco: 25.5, estoque: 5, categoria_id: Number(mouse.categoria_id) };
  const rotaMouse = '/produtos/' + mouse.id;

  await t.test('GET é público e lê preços, filtros e estoque do banco', async () => {
    const lista = await chamar('/produtos?busca=Mouse&categoria_id=' + mouse.categoria_id);
    assert.equal(lista.status, 200);
    assert.deepEqual(lista.corpo.dados.map(({ nome }) => nome), [mouse.nome]);
    const item = await chamar(rotaMouse);
    assert.equal(item.status, 200);
    assert.equal(item.corpo.dados.estoque, mouse.estoque);
    assert.equal((await chamar('/produtos?categoria_id=abc')).status, 400);
    assert.equal((await chamar('/produtos/abc')).status, 400);
    assert.equal((await chamar('/produtos/99999')).status, 404);
  });

  await t.test('escritas exigem sessão e papel de vendedor', async () => {
    for (const [metodo, rota, corpo] of [
      ['POST', '/produtos', dados],
      ['PUT', rotaMouse, { estoque: 1 }],
      ['PATCH', rotaMouse, { estoque: 1 }],
      ['DELETE', rotaMouse, undefined],
    ]) {
      assert.equal((await chamar(rota, { metodo, corpo })).status, 401);
      assert.equal((await chamar(rota, { metodo, corpo, token: cliente })).status, 403);
      assert.equal((await chamar(rota, { metodo, corpo, token: admin })).status, 403);
    }
    assert.equal((await banco.ProdutoModel.findByPk(mouse.id)).estoque, mouse.estoque);
  });

  await t.test('Zod recusa proprietário no corpo, tipos indevidos e limites do banco', async () => {
    for (const alteracao of [
      { vendedor_id: Number(mouse.vendedor_id) },
      { vendedorId: Number(mouse.vendedor_id) },
      { preco: true },
      { preco: 100_000_000 },
      { preco: 25.501 },
      { estoque: 2_147_483_648 },
      { categoria_id: 99999 },
    ]) {
      const resposta = await chamar('/produtos', { metodo: 'POST', token: vendedor, corpo: { ...dados, ...alteracao } });
      assert.equal(resposta.status, 400);
      assert.ok(resposta.corpo.erros.length);
    }
  });

  await t.test('somente o dono cria, altera e exclui com persistência', async () => {
    const criacao = await chamar('/produtos', { metodo: 'POST', token: vendedor, corpo: dados });
    assert.equal(criacao.status, 201);
    const { id, vendedor_id } = criacao.corpo.dados;
    assert.equal(String(vendedor_id), String(mouse.vendedor_id));
    const rota = '/produtos/' + id;

    for (const [metodo, corpo] of [['PUT', { nome: 'Nome indevido' }], ['PATCH', { estoque: 1 }], ['DELETE', undefined]]) {
      const resposta = await chamar(rota, { metodo, token: outroVendedor, corpo });
      assert.equal(resposta.status, 403);
    }
    const persistido = await banco.ProdutoModel.findByPk(id);
    assert.equal(persistido.nome, dados.nome);
    assert.equal(persistido.estoque, dados.estoque);

    const trocaVendedor = await chamar(rota, { metodo: 'PUT', token: vendedor, corpo: { nome: 'Outro nome', vendedor_id: 2 } });
    assert.equal(trocaVendedor.status, 400);

    const atualizacao = await chamar(rota, { metodo: 'PUT', token: vendedor, corpo: { nome: 'Produto atualizado' } });
    assert.equal(atualizacao.status, 200);
    assert.equal(atualizacao.corpo.dados.estoque, dados.estoque);
    const ajusteEstoque = await chamar(rota, { metodo: 'PATCH', token: vendedor, corpo: { estoque: 3 } });
    assert.equal(ajusteEstoque.status, 200);
    assert.equal((await chamar(rota)).corpo.dados.estoque, 3);

    const exclusao = await chamar(rota, { metodo: 'DELETE', token: vendedor });
    assert.equal(exclusao.status, 200);
    assert.equal(await banco.ProdutoModel.findByPk(id), null);
    assert.equal((await chamar(rota)).status, 404);
  });

  await t.test('o catálogo acompanha o estoque do pedido e preserva a referência', async () => {
    const perfil = await banco.ClienteModel.findOne();
    const { buscarPedido, cancelarPedido, confirmarPedido, criarPedido } = await import('../repositories/pedidosRepository.js');
    const { calcularPedido } = await import('../services/pedidosCalculo.js');
    const pedido = await criarPedido({
      clienteId: Number(perfil.id),
      itens: [{ produtoId: Number(mouse.id), quantidade: 1 }],
    });
    assert.equal(pedido.ok, true);
    const id = pedido.dados.id;
    assert.equal((await chamar(rotaMouse, { metodo: 'DELETE', token: vendedor })).status, 409);

    const calculo = calcularPedido(await buscarPedido(id));
    assert.equal(calculo.ok, true);
    const { subtotal, descontoTotal, frete, total } = calculo.dados;
    assert.equal((await confirmarPedido(id, { subtotal, descontos: descontoTotal, frete, total })).ok, true);
    assert.equal((await chamar(rotaMouse)).corpo.dados.estoque, mouse.estoque - 1);

    assert.equal((await cancelarPedido(id)).ok, true);
    assert.equal((await chamar(rotaMouse)).corpo.dados.estoque, mouse.estoque);
  });

  await t.test('falha no banco chega ao middleware de erros', async (contexto) => {
    const consulta = contexto.mock.method(banco.ProdutoModel, 'findAll', async () => {
      throw Object.assign(new Error('Falha de banco simulada'), { name: 'SequelizeConnectionError' });
    });
    try {
      const resposta = await chamar('/produtos');
      assert.equal(resposta.status, 500);
      assert.deepEqual(resposta.corpo, { erros: ['Erro interno do servidor.'] });
    } finally {
      consulta.mock.restore();
    }
  });
});
