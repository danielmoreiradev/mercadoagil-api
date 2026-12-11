import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { subirBancoDeTeste } from './support/bancoPostgresTeste.js';

let banco;
let relatorios;

const admin = { papel: 'admin' };
const vendedor = { papel: 'vendedor', vendedorId: '1' };
const cliente = { papel: 'cliente', clienteId: '1' };

before(async () => {
  banco = await subirBancoDeTeste();

  relatorios = await import('../services/relatoriosSql.js');

  const repo = await import('../repositories/pedidosRepository.js');
  const { calcularPedido } = await import('../services/pedidosCalculo.js');

  const criado = await repo.criarPedido({
    clienteId: 1,
    itens: [
      { produtoId: 1, quantidade: 1 },
      { produtoId: 4, quantidade: 1 },
    ],
  });

  assert.equal(criado.ok, true);

  const id = criado.dados.id;

  await repo.vincularCupom(id, 1);
  await repo.vincularCupom(id, 2);

  const calculo = calcularPedido(await repo.buscarPedido(id));
  assert.equal(calculo.ok, true);

  const { subtotal, descontoTotal, frete, total, descontosPorCupom } = calculo.dados;

  const confirmado = await repo.confirmarPedido(id, {
    subtotal,
    descontos: descontoTotal,
    frete,
    total,
    descontosPorCupom,
  });

  assert.equal(confirmado.ok, true);
  assert.equal(confirmado.dados.total, 193);

  // Pedidos não confirmados não devem entrar nos relatórios.
  await repo.criarPedido({
    clienteId: 1,
    itens: [{ produtoId: 1, quantidade: 3 }],
  });

  const cancelado = await repo.criarPedido({
    clienteId: 1,
    itens: [{ produtoId: 4, quantidade: 2 }],
  });

  await repo.cancelarPedido(cancelado.dados.id);
});

after(async () => {
  await banco?.desligar();
});

test('Faturamento e ticket médio', async () => {
  const dados = await relatorios.consultarFaturamento({}, admin);

  assert.equal(dados.faturamento, 193);
  assert.equal(dados.quantidade, 1);
  assert.equal(dados.ticketMedio, 193);
});

test('Faturamento por categoria', async () => {
  const dados = await relatorios.consultarPorCategoria({}, admin);

  assert.equal(dados.length, 2);
  assert.equal(dados[0].faturamento, 120);
  assert.equal(dados[1].faturamento, 80);
});

test('Repasse e comissão dos vendedores', async () => {
  const dados = await relatorios.consultarRepasse({}, admin);

  assert.equal(dados.length, 2);
  assert.equal(dados[0].repasse, 110.4);
  assert.equal(dados[1].repasse, 68);
  assert.equal(dados[0].comissao, 9.6);
  assert.equal(dados[1].comissao, 12);
});

test('Produtos mais vendidos', async () => {
  const dados = await relatorios.consultarTopProdutos({}, admin);

  assert.equal(dados.length, 2);
  assert.equal(dados[0].produto, 'Mouse');
  assert.equal(dados[0].quantidade, 1);
  assert.equal(dados[1].quantidade, 1);
});

test('Vendedor consulta apenas o próprio repasse', async () => {
  const dados = await relatorios.consultarRepasse({}, vendedor);

  assert.equal(dados.length, 1);
  assert.equal(String(dados[0].id), '1');
  assert.equal(dados[0].repasse, 110.4);
});

test('Vendedor não consulta repasse de outro vendedor', async () => {
  await assert.rejects(
    relatorios.consultarRepasse({ vendedorId: '2' }, vendedor),
    { status: 403 }
  );
});

test('Vendedor não acessa outros relatórios', async () => {
  for (const consulta of [
    relatorios.consultarFaturamento,
    relatorios.consultarPorCategoria,
    relatorios.consultarTopProdutos,
  ]) {
    await assert.rejects(consulta({}, vendedor), { status: 403 });
  }
});

test('Cliente não acessa relatórios', async () => {
  for (const consulta of [
    relatorios.consultarFaturamento,
    relatorios.consultarPorCategoria,
    relatorios.consultarRepasse,
    relatorios.consultarTopProdutos,
  ]) {
    await assert.rejects(consulta({}, cliente), { status: 403 });
  }
});

test('Top 3 limita o resultado aos três produtos mais vendidos', async () => {
  const repo = await import('../repositories/pedidosRepository.js');
  const { calcularPedido } = await import('../services/pedidosCalculo.js');

  const criado = await repo.criarPedido({
    clienteId: 1,
    itens: [
      { produtoId: 2, quantidade: 3 },
      { produtoId: 3, quantidade: 2 },
    ],
  });

  assert.equal(criado.ok, true);

  const id = criado.dados.id;
  const calculo = calcularPedido(await repo.buscarPedido(id));

  assert.equal(calculo.ok, true);

  const { subtotal, descontoTotal, frete, total, descontosPorCupom } = calculo.dados;

  const confirmado = await repo.confirmarPedido(id, {
    subtotal,
    descontos: descontoTotal,
    frete,
    total,
    descontosPorCupom,
  });

  assert.equal(confirmado.ok, true);

  const dados = await relatorios.consultarTopProdutos({}, admin);

  assert.equal(dados.length, 3);
  assert.deepEqual(dados.map(item => item.quantidade), [3, 2, 1]);

  const cancelado = await repo.cancelarPedido(id);
  assert.equal(cancelado.ok, true);

  const resumo = await relatorios.consultarFaturamento({}, admin);

  assert.equal(resumo.faturamento, 193);
  assert.equal(resumo.quantidade, 1);
});

test('Rotas de relatórios com autenticação JWT', async (t) => {
  const segredo = 'segredo-exclusivo-para-testes-locais-123456';
  process.env.JWT_SECRET = segredo;

  const { default: jwt } = await import('jsonwebtoken');
  const { once } = await import('node:events');
  const { criarApp } = await import('../app.js');

  const usuarioAdmin = await banco.UsuarioModel.findOne({
    where: { papel: 'admin' },
  });

  const perfilVendedor = await banco.VendedorModel.findByPk(1);
  const perfilCliente = await banco.ClienteModel.findByPk(1);

  const gerarToken = (id, validade = '5m') =>
    jwt.sign({}, segredo, {
      subject: String(id),
      algorithm: 'HS256',
      expiresIn: validade,
    });

  const tokenAdmin = gerarToken(usuarioAdmin.id);
  const tokenVendedor = gerarToken(perfilVendedor.usuario_id);
  const tokenCliente = gerarToken(perfilCliente.usuario_id);

  const servidor = criarApp().listen(0, '127.0.0.1');
  await once(servidor, 'listening');

  const base = `http://127.0.0.1:${servidor.address().port}/api/relatorios`;

  const consultar = (rota, token) =>
    fetch(`${base}/${rota}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

  const rotas = [
    'faturamento',
    'por-categoria',
    'repasse',
    'top-produtos',
  ];

  try {
    await t.test('Admin acessa os quatro relatórios', async () => {
      for (const rota of rotas) {
        const resposta = await consultar(rota, tokenAdmin);
        assert.equal(resposta.status, 200, rota);

        const corpo = await resposta.json();
        assert.ok(corpo.dados);
      }
    });

    await t.test('Vendedor recebe apenas o próprio repasse', async () => {
      const resposta = await consultar('repasse', tokenVendedor);
      assert.equal(resposta.status, 200);

      const { dados } = await resposta.json();
      assert.equal(dados.length, 1);
      assert.equal(String(dados[0].id), '1');
      assert.equal(dados[0].repasse, 110.4);
    });

    await t.test('Vendedor não acessa os demais relatórios', async () => {
      for (const rota of rotas.filter(r => r !== 'repasse')) {
        const resposta = await consultar(rota, tokenVendedor);
        assert.equal(resposta.status, 403, rota);
      }
    });

    await t.test('Cliente não acessa relatórios', async () => {
      for (const rota of rotas) {
        const resposta = await consultar(rota, tokenCliente);
        assert.equal(resposta.status, 403, rota);
      }
    });

    await t.test('Requisição sem token retorna 401', async () => {
      for (const rota of rotas) {
        const resposta = await consultar(rota);
        assert.equal(resposta.status, 401, rota);
      }
    });

    await t.test('Token inválido ou expirado retorna 401', async () => {
      const invalido = await consultar('faturamento', 'token-invalido');
      assert.equal(invalido.status, 401);

      const expirado = await consultar(
        'faturamento',
        gerarToken(usuarioAdmin.id, -1)
      );

      assert.equal(expirado.status, 401);
    });
  } finally {
    await new Promise(resolve => servidor.close(resolve));
  }
});