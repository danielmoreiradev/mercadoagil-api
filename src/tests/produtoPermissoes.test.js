import 'dotenv/config';
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.TEST_BASE_URL ?? 'http://127.0.0.1:3000';
const SENHA = process.env.SEED_PASSWORD;

const online = await fetch(`${BASE}/docs`).then(() => true).catch(() => false);
const pular = !online ? 'API não está rodando' : !SENHA ? 'SEED_PASSWORD não definida' : false;

async function chamar(metodo, caminho, { token, corpo } = {}) {
  const resposta = await fetch(`${BASE}${caminho}`, {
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

async function login(email) {
  const { json } = await chamar('POST', '/api/auth/login', { corpo: { email, senha: SENHA } });
  return json.token ?? json.dados?.token;
}

describe('Produtos: somente o vendedor dono altera ou exclui', { skip: pular }, () => {
  let tokenA;
  let tokenB;
  let tokenCliente;
  let produtoId;

  before(async () => {
    tokenA = await login('vendedor1@mercadoagil.com');
    tokenB = await login('vendedor2@mercadoagil.com');
    tokenCliente = await login('ana.souza@email.com');

    const criado = await chamar('POST', '/api/produtos', {
      token: tokenA,
      corpo: { nome: 'Produto Teste Permissao', preco: 50, estoque: 5, categoriaId: 1 },
    });
    assert.equal(criado.status, 201);
    produtoId = criado.json.dados?.id ?? criado.json.id;
  });

  it('outro vendedor NÃO altera produto alheio (403)', async () => {
    const r = await chamar('PUT', `/api/produtos/${produtoId}`, { token: tokenB, corpo: { preco: 1 } });
    assert.equal(r.status, 403);
  });

  it('outro vendedor NÃO exclui produto alheio (403)', async () => {
    const r = await chamar('DELETE', `/api/produtos/${produtoId}`, { token: tokenB });
    assert.equal(r.status, 403);
  });

  it('cliente NÃO exclui produto (403)', async () => {
    const r = await chamar('DELETE', `/api/produtos/${produtoId}`, { token: tokenCliente });
    assert.equal(r.status, 403);
  });

  it('sem token recebe 401', async () => {
    const r = await chamar('DELETE', `/api/produtos/${produtoId}`);
    assert.equal(r.status, 401);
  });

  it('id inexistente retorna 404', async () => {
    const r = await chamar('PUT', '/api/produtos/999999', { token: tokenA, corpo: { preco: 10 } });
    assert.equal(r.status, 404);
  });

  it('vendedor dono altera o próprio produto (200)', async () => {
    const r = await chamar('PUT', `/api/produtos/${produtoId}`, { token: tokenA, corpo: { preco: 75 } });
    assert.equal(r.status, 200);
  });

  it('vendedor dono exclui o próprio produto (200)', async () => {
    const r = await chamar('DELETE', `/api/produtos/${produtoId}`, { token: tokenA });
    assert.equal(r.status, 200);
  });
});