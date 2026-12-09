import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { criarApp } from '../../src/app.js';
import { criarPedidoExemplo, cancelarPedido, limparPedidos } from './helpers.js';

/*
 * Pedido de exemplo da rubrica (README): total R$ 193,00.
 *   Vendedor 1: 120,00 - comissão 8%  (9,60)  = repasse 110,40
 *   Vendedor 2:  80,00 - comissão 15% (12,00) = repasse  68,00
 */
const admin = { 'x-papel': 'admin' };
const vendedor = (id) => ({ 'x-papel': 'vendedor', 'x-vendedor-id': String(id) });

describe('Relatórios financeiros', () => {
  let servidor, base, pedido;

  const get = async (rota, headers = admin, query = '') => {
    const res = await fetch(`${base}/api/relatorios/${rota}${query}`, { headers });
    return { status: res.status, corpo: await res.json() };
  };
  const proximo = (n, esperado) => assert.ok(Math.abs(n - esperado) < 0.005, `${n} != ${esperado}`);

  before(async () => {
    servidor = criarApp().listen(0);
    base = `http://127.0.0.1:${servidor.address().port}`;
    await limparPedidos();
    pedido = await criarPedidoExemplo();
  });
  after(() => servidor.close());

  test('faturamento = 193,00, 1 pedido, ticket médio 193,00', async () => {
    const { status, corpo } = await get('faturamento');
    assert.equal(status, 200);
    proximo(corpo.dados.faturamento, 193);
    assert.equal(corpo.dados.quantidade, 1);
    proximo(corpo.dados.ticketMedio, 193);
  });

  test('por categoria: eletrônicos 120,00 e livros 80,00 (antes dos descontos)', async () => {
    const { corpo } = await get('categorias');
    const por = Object.fromEntries(corpo.dados.map((c) => [c.categoria, c.faturamento]));
    proximo(por.eletronicos, 120);
    proximo(por.livros, 80);
  });

  test('repasse: 110,40 (vendedor 1) e 68,00 (vendedor 2), sem cupom nem frete', async () => {
    const { corpo } = await get('repasse');
    const por = Object.fromEntries(corpo.dados.map((v) => [v.id, v]));
    proximo(por[1].repasse, 110.4);
    proximo(por[1].comissao, 9.6);
    proximo(por[2].repasse, 68);
    proximo(por[2].comissao, 12);
    proximo(corpo.dados.reduce((s, v) => s + v.comissao, 0), 21.6);
  });

  test('top 3 tem no máximo 3 produtos', async () => {
    const { corpo } = await get('top-produtos');
    assert.ok(corpo.dados.length >= 1 && corpo.dados.length <= 3);
  });

  test('período sem pedidos devolve zero', async () => {
    const { corpo } = await get('faturamento', admin, '?inicio=2000-01-01&fim=2000-01-02');
    assert.equal(corpo.dados.faturamento, 0);
    assert.equal(corpo.dados.ticketMedio, 0);
  });

  test('vendedor vê só o próprio repasse e o próprio faturamento', async () => {
    const r = await get('repasse', vendedor(1));
    assert.equal(r.corpo.dados.length, 1);
    proximo(r.corpo.dados[0].repasse, 110.4);
    const f = await get('faturamento', vendedor(1));
    proximo(f.corpo.dados.faturamento, 120);
  });

  test('vendedor consultando outro vendedor recebe 403', async () => {
    const { status, corpo } = await get('repasse', vendedor(1), '?vendedorId=2');
    assert.equal(status, 403);
    assert.equal(corpo.ok, false);
  });

  test('sem identificação 401; papel cliente 403; filtro inválido 400', async () => {
    assert.equal((await get('repasse', {})).status, 401);
    assert.equal((await get('repasse', { 'x-papel': 'cliente' })).status, 403);
    assert.equal((await get('repasse', admin, '?vendedorId=abc')).status, 400);
    assert.equal((await get('faturamento', admin, '?inicio=2026-02-01&fim=2026-01-01')).status, 400);
  });

  test('método não permitido recebe 405', async () => {
    const res = await fetch(`${base}/api/relatorios/repasse`, { method: 'POST', headers: admin });
    assert.equal(res.status, 405);
  });

  test('depois de cancelar, os quatro relatórios deixam de contar o pedido', async () => {
    await cancelarPedido(pedido.id);
    const f = await get('faturamento');
    assert.equal(f.corpo.dados.faturamento, 0);
    assert.equal(f.corpo.dados.quantidade, 0);
    assert.deepEqual((await get('categorias')).corpo.dados, []);
    assert.deepEqual((await get('repasse')).corpo.dados, []);
    assert.deepEqual((await get('top-produtos')).corpo.dados, []);
  });
});