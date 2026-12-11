import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../app.js'; // ADAPTE: como o app é exportado
import { Produto } from '../models/index.js';

let servidor;
let base;
let tokenA;
let tokenB;
let tokenCliente;
let produtoDoA;

async function chamar(metodo, caminho, { token, corpo } = {}) {
  const resposta = await fetch(`${base}${caminho}`, {
    method: metodo,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const json = await resposta.json().catch(() => ({}));
  return { status: resposta.status, json };
}

async function login(email, senha) {
  const { json } = await chamar('POST', '/api/auth/login', { corpo: { email, senha } });
  return json.token; // ADAPTE: nome do campo do token
}

describe('Permissões de dono em /api/produtos', () => {
  before(async () => {
    servidor = app.listen(0);
    base = `http://127.0.0.1:${servidor.address().port}`;

    // ADAPTE: e-mails e senhas reais dos seeders
    tokenA = await login('vendedor1@email.com', 'Senha@123');
    tokenB = await login('vendedor2@email.com', 'Senha@123');
    tokenCliente = await login('cliente1@email.com', 'Senha@123');

    const criado = await chamar('POST', '/api/produtos', {
      token: tokenA,
      corpo: { nome: 'Produto de Teste A', preco: 50, estoque: 5, categoriaId: 1 },
    });
    assert.equal(criado.status, 201);
    produtoDoA = criado.json.id;
  });

  after(async () => {
    await Produto.destroy({ where: { id: produtoDoA } });
    servidor.close();
  });

  it('dono edita o próprio produto (200) e muda no banco', async () => {
    const r = await chamar('PUT', `/api/produtos/${produtoDoA}`, { token: tokenA, corpo: { preco: 75 } });
    assert.equal(r.status, 200);
    const noBanco = await Produto.findByPk(produtoDoA);
    assert.equal(Number(noBanco.preco), 75);
  });

  it('outro vendedor NÃO edita produto alheio (403) e o banco não muda', async () => {
    const r = await chamar('PUT', `/api/produtos/${produtoDoA}`, { token: tokenB, corpo: { preco: 1 } });
    assert.equal(r.status, 403);
    const noBanco = await Produto.findByPk(produtoDoA);
    assert.notEqual(Number(noBanco.preco), 1);
  });

  it('outro vendedor NÃO exclui produto alheio (403) e ele continua ativo', async () => {
    const r = await chamar('DELETE', `/api/produtos/${produtoDoA}`, { token: tokenB });
    assert.equal(r.status, 403);
    const noBanco = await Produto.findByPk(produtoDoA);
    assert.equal(noBanco.ativo, true);
  });

  it('cliente não edita nem exclui (403)', async () => {
    const put = await chamar('PUT', `/api/produtos/${produtoDoA}`, { token: tokenCliente, corpo: { preco: 1 } });
    const del = await chamar('DELETE', `/api/produtos/${produtoDoA}`, { token: tokenCliente });
    assert.equal(put.status, 403);
    assert.equal(del.status, 403);
  });

  it('sem token recebe 401', async () => {
    const put = await chamar('PUT', `/api/produtos/${produtoDoA}`, { corpo: { preco: 1 } });
    const del = await chamar('DELETE', `/api/produtos/${produtoDoA}`);
    assert.equal(put.status, 401);
    assert.equal(del.status, 401);
  });

  it('id inexistente retorna 404', async () => {
    const r = await chamar('PUT', '/api/produtos/999999', { token: tokenA, corpo: { preco: 10 } });
    assert.equal(r.status, 404);
  });

  it('PATCH só com o preço funciona (sem exigir categoria)', async () => {
    const r = await chamar('PATCH', `/api/produtos/${produtoDoA}`, { token: tokenA, corpo: { preco: 60 } });
    assert.equal(r.status, 200);
  });

  it('vendedorId enviado no corpo não troca o dono', async () => {
    const antes = await Produto.findByPk(produtoDoA);
    const r = await chamar('PUT', `/api/produtos/${produtoDoA}`, {
      token: tokenA,
      corpo: { preco: 80, vendedorId: 999 },
    });
    assert.ok([200, 400].includes(r.status)); // o Zod pode rejeitar (400) ou o service ignora (200)
    const depois = await Produto.findByPk(produtoDoA);
    assert.equal(depois.vendedorId, antes.vendedorId);
  });

  it('dono exclui o próprio produto (200) e ele sai do catálogo', async () => {
    const r = await chamar('DELETE', `/api/produtos/${produtoDoA}`, { token: tokenA });
    assert.equal(r.status, 200);
    const noBanco = await Produto.findByPk(produtoDoA);
    assert.equal(noBanco.ativo, false); // exclusão lógica
    const busca = await chamar('GET', `/api/produtos/${produtoDoA}`);
    assert.equal(busca.status, 404);
  });
});