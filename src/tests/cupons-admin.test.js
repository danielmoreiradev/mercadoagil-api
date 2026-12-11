// Cupons do admin (issue #16): POST, GET e DELETE com Sequelize.
// Roda contra o PostgreSQL em memória (PGlite) com as migrations e seeders reais.
//
// Seeds usados: BEMVINDO10 (percentual), PDA15 (fixo), FRETEZERO (frete).
// Os papéis são verificados com tokens emitidos pelo login da API.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { subirBancoDeTeste } from './support/bancoPostgresTeste.js';

let banco;
let servidor;
let base;
const tokens = {};

before(async () => {
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  banco = await subirBancoDeTeste();

  const { criarApp } = await import('../app.js');
  servidor = criarApp().listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  base = `http://127.0.0.1:${servidor.address().port}/api`;

  for (const [papel, email] of Object.entries({
    admin: 'admin@mercadoagil.com',
    cliente: 'ana.souza@email.com',
    vendedor: 'vendedor1@mercadoagil.com',
  })) {
    const resposta = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, senha: process.env.SEED_PASSWORD }),
    });
    assert.equal(resposta.status, 200, `login de ${papel}`);
    const { token } = await resposta.json();
    assert.equal(typeof token, 'string');
    tokens[papel] = token;
  }
});

after(async () => {
  if (servidor) await new Promise((ok) => servidor.close(ok));
  await banco?.desligar();
});

const chamar = (metodo, caminho, { papel, corpo, token = tokens[papel] } = {}) =>
  fetch(`${base}/cupons${caminho}`, {
    method: metodo,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(corpo ? { 'Content-Type': 'application/json' } : {}),
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });

const cupomValido = {
  codigo: 'TESTEADMIN10',
  tipo: 'percentual',
  valor: 10,
  validade: '2099-12-31',
};

describe('acesso', () => {
  test('sem login: 401 em todas as rotas de cupom', async () => {
    assert.equal((await chamar('GET', '')).status, 401);
    assert.equal((await chamar('POST', '', { corpo: cupomValido })).status, 401);
    assert.equal((await chamar('DELETE', '/1')).status, 401);
  });

  test('cliente logado recebe 403 em todas as rotas de cupom', async () => {
    assert.equal((await chamar('GET', '', { papel: 'cliente' })).status, 403);
    assert.equal((await chamar('POST', '', { papel: 'cliente', corpo: cupomValido })).status, 403);
    assert.equal((await chamar('DELETE', '/1', { papel: 'cliente' })).status, 403);
  });

  test('token inválido recebe 401 e vendedor autenticado recebe 403', async () => {
    assert.equal((await chamar('GET', '', { token: 'token-invalido' })).status, 401);
    assert.equal((await chamar('GET', '', { papel: 'vendedor' })).status, 403);
  });

  test('PUT responde 405 para admin (fora desta entrega)', async () => {
    const resposta = await chamar('PUT', '/1', { papel: 'admin', corpo: { valor: 5 } });
    assert.equal(resposta.status, 405);
  });
});

describe('listagem e busca', () => {
  test('admin lista os cupons do seed, em ordem de id', async () => {
    const resposta = await chamar('GET', '', { papel: 'admin' });
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    assert.equal(corpo.ok, true);
    assert.deepEqual(
      corpo.dados.slice(0, 3).map((c) => c.codigo),
      ['BEMVINDO10', 'PDA15', 'FRETEZERO'],
    );
  });

  test('busca por trecho do código, sem diferenciar maiúsculas', async () => {
    const corpo = await (await chamar('GET', '?busca=pda', { papel: 'admin' })).json();
    assert.deepEqual(corpo.dados.map((c) => c.codigo), ['PDA15']);
  });

  test('busca trata % como texto, não como curinga', async () => {
    const corpo = await (await chamar('GET', '?busca=%25', { papel: 'admin' })).json();
    assert.deepEqual(corpo.dados, []);
  });

  test('id inválido na busca: 400; id inexistente: 404', async () => {
    assert.equal((await chamar('GET', '/abc', { papel: 'admin' })).status, 400);
    assert.equal((await chamar('GET', '/9999', { papel: 'admin' })).status, 404);
  });
});

describe('cadastro', () => {
  test('admin cria cupom válido: 201 e grava no banco', async () => {
    const resposta = await chamar('POST', '', { papel: 'admin', corpo: cupomValido });
    assert.equal(resposta.status, 201);

    const corpo = await resposta.json();
    assert.equal(corpo.dados.codigo, 'TESTEADMIN10');
    assert.equal(corpo.dados.valor, 10);
    assert.equal(corpo.dados.valorMinimo, 0);
    assert.equal(corpo.dados.cumulativo, true);

    const gravado = await banco.CupomModel.findOne({ where: { codigo: 'TESTEADMIN10' } });
    assert.ok(gravado, 'cupom deve existir no banco');
    assert.equal(gravado.tipo, 'percentual');
  });

  test('código é salvo em maiúsculas', async () => {
    const resposta = await chamar('POST', '', {
      papel: 'admin',
      corpo: { ...cupomValido, codigo: 'minusc10' },
    });
    assert.equal(resposta.status, 201);
    assert.equal((await resposta.json()).dados.codigo, 'MINUSC10');
  });

  test('validade no passado é recusada: 400', async () => {
    const resposta = await chamar('POST', '', {
      papel: 'admin',
      corpo: { ...cupomValido, codigo: 'VENCIDO10', validade: '2020-01-01' },
    });
    assert.equal(resposta.status, 400);
    const corpo = await resposta.json();
    assert.ok(corpo.erros.some((e) => e.includes('futura')));
    assert.equal(await banco.CupomModel.count({ where: { codigo: 'VENCIDO10' } }), 0);
  });

  test('tipo fora da lista é recusado: 400', async () => {
    const resposta = await chamar('POST', '', {
      papel: 'admin',
      corpo: { ...cupomValido, codigo: 'TIPOERRADO', tipo: 'brinde' },
    });
    assert.equal(resposta.status, 400);
  });

  test('código repetido é recusado: 409', async () => {
    const resposta = await chamar('POST', '', { papel: 'admin', corpo: cupomValido });
    assert.equal(resposta.status, 409);
  });

  test('valor acima do limite do banco é recusado: 400, sem erro 500', async () => {
    const resposta = await chamar('POST', '', {
      papel: 'admin',
      corpo: { ...cupomValido, codigo: 'GRANDE', tipo: 'fixo', valor: 10_000_000_000 },
    });
    assert.equal(resposta.status, 400);
  });
});

describe('exclusão', () => {
  test('admin exclui cupom e ele some da listagem', async () => {
    const criado = await (await chamar('POST', '', {
      papel: 'admin',
      corpo: { ...cupomValido, codigo: 'APAGAR10' },
    })).json();
    const id = criado.dados.id;

    assert.equal((await chamar('DELETE', `/${id}`, { papel: 'admin' })).status, 200);
    assert.equal((await chamar('GET', `/${id}`, { papel: 'admin' })).status, 404);
    assert.equal((await chamar('DELETE', `/${id}`, { papel: 'admin' })).status, 404);
  });

  test('cupom já usado em pedido não pode ser excluído: 409', async () => {
    const cupom = await banco.CupomModel.findOne({ where: { codigo: 'BEMVINDO10' } });
    const pedido = await banco.PedidoModel.create({ cliente_id: 1, status: 'confirmado' });
    await banco.PedidoCupomModel.create({
      pedido_id: pedido.id,
      cupom_id: cupom.id,
      valor_desconto_aplicado: 5,
    });

    const resposta = await chamar('DELETE', `/${cupom.id}`, { papel: 'admin' });
    assert.equal(resposta.status, 409);
    assert.ok(await banco.CupomModel.findByPk(cupom.id), 'cupom usado deve continuar no banco');
  });
});
