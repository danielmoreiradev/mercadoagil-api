// Confirmação, cancelamento e regras de negócio dos pedidos (issue #20)
// e estoque após confirmar/cancelar (issue #1), pela API real com JWT.
//
// Seeds: produto 1 = Mouse R$ 120 | 4 = Livro de JavaScript R$ 80 | 7 = Alimento 1 R$ 25
// Todos os produtos começam com estoque 10. Ana = cliente 1 (Nordeste).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { subirApiDeTeste } from './support/apiPedidosTeste.js';

let api;
let banco;
let tokens;
const chamar = (...args) => api.chamar(...args);

const estoqueDe = async (produtoId) => (await banco.ProdutoModel.findByPk(produtoId)).estoque;

async function novoPedido(itens, cupons = [], token = tokens.ana) {
  const { corpo } = await chamar('POST', '/pedidos', { token, corpo: { itens } });
  for (const codigo of cupons) {
    const aplicado = await chamar('POST', `/pedidos/${corpo.dados.id}/cupons`, { token, corpo: { codigo } });
    assert.equal(aplicado.status, 200, `cupom ${codigo}: ${aplicado.corpo.erros}`);
  }
  return corpo.dados.id;
}

const confirmar = (id, token = tokens.ana) => chamar('POST', `/pedidos/${id}/confirmar`, { token });
const cancelar = (id, token = tokens.ana) => chamar('POST', `/pedidos/${id}/cancelar`, { token });

before(async () => {
  api = await subirApiDeTeste();
  ({ banco, tokens } = api);
});

after(async () => {
  await api?.desligar();
});

describe('Issue #1: estoque após confirmar e cancelar', () => {
  test('estoque 10, confirma 1 unidade, consulta 9, cancela e volta a 10', async () => {
    // O roteiro da issue usa o produto com estoque inicial 10 (Mouse).
    assert.equal(await estoqueDe(1), 10);

    const id = await novoPedido([{ produtoId: 1, quantidade: 1 }]);
    assert.equal(await estoqueDe(1), 10, 'pedido aberto ainda não baixa estoque');

    assert.equal((await confirmar(id)).status, 200);
    assert.equal(await estoqueDe(1), 9, 'a consulta lê a mesma fonte que a confirmação atualizou');

    const cancelado = await cancelar(id);
    assert.equal(cancelado.status, 200);
    assert.equal(cancelado.corpo.dados.estoqueDevolvido, true);
    assert.equal(await estoqueDe(1), 10);
  });
});

describe('Issue #20: confirmação', () => {
  test('pedido de exemplo: R$ 193,00 gravado, tributos R$ 14,40, comissão R$ 21,60 e repasses', async () => {
    const mouseAntes = await estoqueDe(1);
    const livroAntes = await estoqueDe(4);
    const id = await novoPedido([{ produtoId: 1, quantidade: 1 }, { produtoId: 4, quantidade: 1 }], ['BEMVINDO10', 'PDA15']);

    const { status, corpo } = await confirmar(id);
    assert.equal(status, 200);
    const pedido = corpo.dados;
    assert.equal(pedido.status, 'confirmado');
    assert.equal(pedido.subtotal, 200);
    assert.equal(pedido.descontos, 35);
    assert.equal(pedido.frete, 28);
    assert.equal(pedido.total, 193);
    assert.equal(pedido.tributosAproximados, 14.4);
    assert.equal(pedido.comissaoTotal, 21.6);
    assert.deepEqual(pedido.repasses, [
      { vendedorId: 1, valorBruto: 120, comissao: 9.6, valorRepasse: 110.4 },
      { vendedorId: 2, valorBruto: 80, comissao: 12, valorRepasse: 68 },
    ]);
    assert.deepEqual(
      pedido.cupons.map(({ codigo, valorDescontoAplicado }) => ({ codigo, valorDescontoAplicado })),
      [{ codigo: 'BEMVINDO10', valorDescontoAplicado: 20 }, { codigo: 'PDA15', valorDescontoAplicado: 15 }]
    );
    assert.equal(await estoqueDe(1), mouseAntes - 1);
    assert.equal(await estoqueDe(4), livroAntes - 1);

    // Os valores ficam gravados no banco, não só na resposta.
    const linha = await banco.PedidoModel.findByPk(id);
    assert.deepEqual([linha.subtotal, linha.descontos, linha.frete, linha.total], [200, 35, 28, 193]);
  });

  test('falta de estoque: lista todas as faltas e nenhum item sai do estoque (409)', async () => {
    const antes = { mouse: await estoqueDe(1), livro: await estoqueDe(4), alimento: await estoqueDe(7) };
    const id = await novoPedido([
      { produtoId: 1, quantidade: 1 },
      { produtoId: 4, quantidade: 50 },
      { produtoId: 7, quantidade: 40 },
    ]);

    const { status, corpo } = await confirmar(id);
    assert.equal(status, 409);
    assert.equal(corpo.erros.length, 2, 'as duas faltas aparecem juntas');
    assert.match(corpo.erros.join(' '), /Livro de JavaScript \(pedido 50, disponível \d+\)/);
    assert.match(corpo.erros.join(' '), /Alimento 1 \(pedido 40, disponível \d+\)/);

    assert.deepEqual(
      { mouse: await estoqueDe(1), livro: await estoqueDe(4), alimento: await estoqueDe(7) },
      antes,
      'nem o Mouse, que tinha estoque, sai'
    );
    assert.equal((await chamar('GET', `/pedidos/${id}`, { token: tokens.ana })).corpo.dados.status, 'aberto');
  });

  test('cupom que venceu depois de aplicado é recusado na confirmação (409) e nada muda', async () => {
    const cupom = await banco.CupomModel.create({
      codigo: 'RELAMPAGO', tipo: 'fixo', valor: 5, valido_ate: new Date(Date.now() + 3_600_000),
      valor_minimo_pedido: 0, cumulativo: true, ativo: true,
    });
    const id = await novoPedido([{ produtoId: 1, quantidade: 1 }], ['RELAMPAGO']);
    await cupom.update({ valido_ate: new Date('2020-01-01') });
    const mouseAntes = await estoqueDe(1);

    const { status, corpo } = await confirmar(id);
    assert.equal(status, 409);
    assert.match(corpo.erros.join(' '), /vencido/);
    assert.equal(await estoqueDe(1), mouseAntes);
  });

  test('frete grátis a partir de R$ 300 após desconto, e tributos não somam no total', async () => {
    // 3 Mouses = R$ 360; sem cupom, frete grátis
    const id = await novoPedido([{ produtoId: 1, quantidade: 3 }]);
    const { corpo } = await confirmar(id);
    assert.equal(corpo.dados.frete, 0);
    assert.equal(corpo.dados.total, 360);
    assert.equal(corpo.dados.tributosAproximados, 43.2, '12% de 360, apenas informativo');
  });

  test('cupom de frete zera o frete', async () => {
    // FRETEZERO exige R$ 100 e não é cumulativo: Livro (80) + Alimento (25) = 105
    const id = await novoPedido([{ produtoId: 4, quantidade: 1 }, { produtoId: 7, quantidade: 1 }], ['FRETEZERO']);
    const { corpo } = await confirmar(id);
    assert.equal(corpo.dados.frete, 0);
    assert.equal(corpo.dados.total, 105);
  });
});

describe('Issue #20: cancelamento e regras de status', () => {
  test('cancelar pedido aberto não mexe no estoque', async () => {
    const antes = await estoqueDe(4);
    const id = await novoPedido([{ produtoId: 4, quantidade: 2 }]);
    const { status, corpo } = await cancelar(id);
    assert.equal(status, 200);
    assert.equal(corpo.dados.status, 'cancelado');
    assert.equal(corpo.dados.estoqueDevolvido, false);
    assert.equal(await estoqueDe(4), antes);
  });

  test('transições inválidas respondem 409 e não devolvem estoque duas vezes', async () => {
    const id = await novoPedido([{ produtoId: 4, quantidade: 1 }]);
    const antes = await estoqueDe(4);

    assert.equal((await confirmar(id)).status, 200);
    const confirmarDeNovo = await confirmar(id);
    assert.equal(confirmarDeNovo.status, 409);
    assert.match(confirmarDeNovo.corpo.erros[0], /já está confirmado/);

    const cupomDepois = await chamar('POST', `/pedidos/${id}/cupons`, { token: tokens.ana, corpo: { codigo: 'BEMVINDO10' } });
    assert.equal(cupomDepois.status, 409, 'confirmado não aceita cupom');

    assert.equal((await cancelar(id)).status, 200);
    assert.equal(await estoqueDe(4), antes);

    const cancelarDeNovo = await cancelar(id);
    assert.equal(cancelarDeNovo.status, 409);
    assert.equal(await estoqueDe(4), antes, 'sem devolução duplicada');

    const confirmarCancelado = await confirmar(id);
    assert.equal(confirmarCancelado.status, 409);
    assert.match(confirmarCancelado.corpo.erros[0], /cancelado não pode ser confirmado/);
  });

  test('só o dono confirma ou cancela: outro cliente e admin recebem 403', async () => {
    const id = await novoPedido([{ produtoId: 1, quantidade: 1 }]);
    assert.equal((await confirmar(id, tokens.bruno)).status, 403);
    assert.equal((await confirmar(id, tokens.admin)).status, 403);
    assert.equal((await cancelar(id, tokens.bruno)).status, 403);
    assert.equal((await cancelar(id, tokens.vendedor)).status, 403);
    assert.equal((await chamar('POST', '/pedidos/1/confirmar')).status, 401, 'sem token');
  });

  test('pedido inexistente: 404', async () => {
    assert.equal((await confirmar(99999)).status, 404);
    assert.equal((await cancelar(99999)).status, 404);
  });

  test('o log registra a ação do pedido sem expor o id', async (contexto) => {
    const log = contexto.mock.method(console, 'info', () => {});
    await confirmar(424242);
    // o log é escrito no evento 'finish' da resposta
    await new Promise((resolve) => setImmediate(resolve));
    const linhas = log.mock.calls.map(({ arguments: [linha] }) => linha);
    assert.ok(linhas.includes('POST /api/pedidos/:id/confirmar - 404'), linhas.join(' | '));
    assert.ok(linhas.every((linha) => !linha.includes('424242')));
  });
});
