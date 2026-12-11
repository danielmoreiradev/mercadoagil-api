// API de pedidos (issue #15): criação, listagem, consulta e aplicação de cupons,
// com JWT (#18), propriedade do pedido e validação com Zod.
//
// Sobe o app real com PostgreSQL em memória (PGlite), migrations e seeders do projeto.
// Usuários do seed: ana.souza (cliente 1, Nordeste), bruno.lima (cliente 2),
// admin@mercadoagil.com e vendedor1@mercadoagil.com.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { subirApiDeTeste } from './support/apiPedidosTeste.js';

let api;
let banco;
let tokens;
const chamar = (...args) => api.chamar(...args);
const criarPedido = (token, itens) => chamar('POST', '/pedidos', { token, corpo: { itens } });

before(async () => {
  api = await subirApiDeTeste();
  ({ banco, tokens } = api);
});

after(async () => {
  await api?.desligar();
});

describe('Autenticação e papéis', () => {
  test('sem token ou com token inválido: 401', async () => {
    assert.equal((await chamar('GET', '/pedidos')).status, 401);
    assert.equal((await chamar('GET', '/pedidos', { token: 'invalido' })).status, 401);
    assert.equal((await criarPedido(undefined, [{ produtoId: 1, quantidade: 1 }])).status, 401);
  });

  test('vendedor não acessa pedidos de cliente: 403', async () => {
    assert.equal((await chamar('GET', '/pedidos', { token: tokens.vendedor })).status, 403);
    assert.equal((await criarPedido(tokens.vendedor, [{ produtoId: 1, quantidade: 1 }])).status, 403);
  });

  test('admin consulta, mas não cria pedido: 403', async () => {
    assert.equal((await criarPedido(tokens.admin, [{ produtoId: 1, quantidade: 1 }])).status, 403);
  });
});

describe('POST /api/pedidos', () => {
  test('cria pedido aberto com preço do cadastro e valores previstos', async () => {
    const { status, corpo } = await criarPedido(tokens.ana, [
      { produtoId: 1, quantidade: 1 },
      { produtoId: 4, quantidade: 1 },
    ]);
    assert.equal(status, 201);
    const pedido = corpo.dados;
    assert.equal(pedido.status, 'aberto');
    assert.equal(pedido.clienteId, 1, 'o dono vem do token');
    assert.deepEqual(pedido.itens.map(({ nome, precoUnitario }) => ({ nome, precoUnitario })), [
      { nome: 'Mouse', precoUnitario: 120 },
      { nome: 'Livro de JavaScript', precoUnitario: 80 },
    ]);
    assert.equal(pedido.subtotal, 200);
    assert.equal(pedido.frete, 28, 'Nordeste: 25 + 2 x 1,50');
    assert.equal(pedido.total, 228);
    assert.equal(JSON.stringify(corpo).includes('12345678909'), false, 'sem CPF');
    assert.equal(JSON.stringify(corpo).includes('senha'), false, 'sem senha');
  });

  test('valida o corpo com Zod: 400', async () => {
    const casos = [
      [{ itens: [] }, /pelo menos um item/],
      [{ itens: [{ produtoId: '1', quantidade: 1 }] }, /produtoId/],
      [{ itens: [{ produtoId: 1, quantidade: 0 }] }, /quantidade/i],
      [{ itens: [{ produtoId: 1, quantidade: 1.5 }] }, /quantidade/i],
      [{ clienteId: 2, itens: [{ produtoId: 1, quantidade: 1 }] }, /Campo não permitido: clienteId/],
      [{ itens: [{ produtoId: 1, quantidade: 1, precoUnitario: 1 }] }, /Campo não permitido: precoUnitario/],
      [[], /./],
    ];
    for (const [corpo, mensagem] of casos) {
      const resposta = await chamar('POST', '/pedidos', { token: tokens.ana, corpo });
      assert.equal(resposta.status, 400, JSON.stringify(corpo));
      assert.deepEqual(Object.keys(resposta.corpo), ['erros']);
      assert.match(resposta.corpo.erros.join(' '), mensagem, JSON.stringify(corpo));
    }
  });

  test('produto inexistente: 404 e nada é gravado', async () => {
    const antes = await banco.PedidoModel.count();
    const resposta = await criarPedido(tokens.ana, [{ produtoId: 999, quantidade: 1 }]);
    assert.equal(resposta.status, 404);
    assert.match(resposta.corpo.erros[0], /Produto 999 não encontrado/);
    assert.equal(await banco.PedidoModel.count(), antes);
  });
});

describe('GET /api/pedidos e /api/pedidos/:id', () => {
  let pedidoDaAna;
  let pedidoDoBruno;

  before(async () => {
    pedidoDaAna = (await criarPedido(tokens.ana, [{ produtoId: 1, quantidade: 1 }])).corpo.dados;
    pedidoDoBruno = (await criarPedido(tokens.bruno, [{ produtoId: 4, quantidade: 1 }])).corpo.dados;
  });

  test('cliente lista só os próprios pedidos', async () => {
    const { status, corpo } = await chamar('GET', '/pedidos', { token: tokens.ana });
    assert.equal(status, 200);
    assert.ok(corpo.dados.length >= 1);
    assert.ok(corpo.dados.every(({ clienteId }) => clienteId === 1));
  });

  test('admin lista todos e pode filtrar por cliente', async () => {
    const todos = await chamar('GET', '/pedidos', { token: tokens.admin });
    assert.ok(todos.corpo.dados.some(({ clienteId }) => clienteId === 1));
    assert.ok(todos.corpo.dados.some(({ clienteId }) => clienteId === 2));

    const doBruno = await chamar('GET', '/pedidos?clienteId=2', { token: tokens.admin });
    assert.ok(doBruno.corpo.dados.every(({ clienteId }) => clienteId === 2));
  });

  test('cliente não lista pedidos de outro cliente: 403', async () => {
    assert.equal((await chamar('GET', '/pedidos?clienteId=2', { token: tokens.ana })).status, 403);
  });

  test('filtro de status inválido: 400', async () => {
    const resposta = await chamar('GET', '/pedidos?status=pago', { token: tokens.ana });
    assert.equal(resposta.status, 400);
  });

  test('dono e admin consultam; outro cliente recebe 403', async () => {
    assert.equal((await chamar('GET', `/pedidos/${pedidoDaAna.id}`, { token: tokens.ana })).status, 200);
    assert.equal((await chamar('GET', `/pedidos/${pedidoDaAna.id}`, { token: tokens.admin })).status, 200);
    assert.equal((await chamar('GET', `/pedidos/${pedidoDaAna.id}`, { token: tokens.bruno })).status, 403);
    assert.equal((await chamar('GET', `/pedidos/${pedidoDoBruno.id}`, { token: tokens.ana })).status, 403);
  });

  test('pedido inexistente: 404; id inválido: 400', async () => {
    assert.equal((await chamar('GET', '/pedidos/99999', { token: tokens.ana })).status, 404);
    assert.equal((await chamar('GET', '/pedidos/abc', { token: tokens.ana })).status, 400);
  });
});

describe('POST /api/pedidos/:id/cupons', () => {
  test('pedido de exemplo: BEMVINDO10 + PDA15 chegam a R$ 193,00', async () => {
    const criado = await criarPedido(tokens.ana, [{ produtoId: 1, quantidade: 1 }, { produtoId: 4, quantidade: 1 }]);
    const { id } = criado.corpo.dados;

    const primeiro = await chamar('POST', `/pedidos/${id}/cupons`, { token: tokens.ana, corpo: { codigo: 'bemvindo10' } });
    assert.equal(primeiro.status, 200);
    assert.equal(primeiro.corpo.dados.descontos, 20);

    const segundo = await chamar('POST', `/pedidos/${id}/cupons`, { token: tokens.ana, corpo: { codigo: 'PDA15' } });
    assert.equal(segundo.status, 200);
    const pedido = segundo.corpo.dados;
    assert.equal(pedido.descontos, 35);
    assert.equal(pedido.frete, 28);
    assert.equal(pedido.total, 193);
    assert.equal(pedido.tributosAproximados, 14.4);
    assert.equal(pedido.comissaoTotal, 21.6);
    assert.deepEqual(
      pedido.cupons.map(({ codigo, valorDescontoAplicado }) => ({ codigo, valorDescontoAplicado })),
      [{ codigo: 'BEMVINDO10', valorDescontoAplicado: 20 }, { codigo: 'PDA15', valorDescontoAplicado: 15 }]
    );

    // regras de combinação: 409
    const repetido = await chamar('POST', `/pedidos/${id}/cupons`, { token: tokens.ana, corpo: { codigo: 'PDA15' } });
    assert.equal(repetido.status, 409);
    const terceiro = await chamar('POST', `/pedidos/${id}/cupons`, { token: tokens.ana, corpo: { codigo: 'FRETEZERO' } });
    assert.equal(terceiro.status, 409);
    assert.match(terceiro.corpo.erros.join(' '), /Máximo de 2 cupons|não é cumulativo/);
  });

  test('cupom abaixo do valor mínimo: 409', async () => {
    // Alimento 1 custa R$ 25; PDA15 exige R$ 50
    const criado = await criarPedido(tokens.ana, [{ produtoId: 7, quantidade: 1 }]);
    const resposta = await chamar('POST', `/pedidos/${criado.corpo.dados.id}/cupons`, {
      token: tokens.ana,
      corpo: { codigo: 'PDA15' },
    });
    assert.equal(resposta.status, 409);
    assert.match(resposta.corpo.erros.join(' '), /subtotal mínimo/);
  });

  test('cupom vencido: 409', async () => {
    await banco.CupomModel.create({
      codigo: 'VENCIDO5', tipo: 'fixo', valor: 5, valido_ate: new Date('2020-01-01'),
      valor_minimo_pedido: 0, cumulativo: true, ativo: true,
    });
    const criado = await criarPedido(tokens.ana, [{ produtoId: 1, quantidade: 1 }]);
    const resposta = await chamar('POST', `/pedidos/${criado.corpo.dados.id}/cupons`, {
      token: tokens.ana,
      corpo: { codigo: 'VENCIDO5' },
    });
    assert.equal(resposta.status, 409);
    assert.match(resposta.corpo.erros.join(' '), /vencido/);
  });

  test('cupom inexistente: 404; corpo inválido: 400', async () => {
    const criado = await criarPedido(tokens.ana, [{ produtoId: 1, quantidade: 1 }]);
    const { id } = criado.corpo.dados;
    assert.equal((await chamar('POST', `/pedidos/${id}/cupons`, { token: tokens.ana, corpo: { codigo: 'NAOEXISTE' } })).status, 404);
    assert.equal((await chamar('POST', `/pedidos/${id}/cupons`, { token: tokens.ana, corpo: {} })).status, 400);
  });

  test('só o dono aplica cupom: outro cliente e admin recebem 403', async () => {
    const criado = await criarPedido(tokens.ana, [{ produtoId: 1, quantidade: 1 }]);
    const { id } = criado.corpo.dados;
    const corpo = { codigo: 'BEMVINDO10' };
    assert.equal((await chamar('POST', `/pedidos/${id}/cupons`, { token: tokens.bruno, corpo })).status, 403);
    assert.equal((await chamar('POST', `/pedidos/${id}/cupons`, { token: tokens.admin, corpo })).status, 403);
  });
});
