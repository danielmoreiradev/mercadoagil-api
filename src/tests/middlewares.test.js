
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';

import { criarServidor } from '../index.js';

test('Middlewares da API', async (t) => {
  const servidor = criarServidor();

  servidor.listen(0, '127.0.0.1');
  await once(servidor, 'listening');

  t.after(() => new Promise((resolve) => servidor.close(resolve)));

  const url = `http://127.0.0.1:${servidor.address().port}`;

  await t.test('Rejeita parâmetros inválidos', async () => {
    const resposta = await fetch(`${url}/api/produtos/abc`);
    const dados = await resposta.json();

    assert.equal(resposta.status, 400);
    assert.equal(dados.ok, false);
    assert.ok(dados.erros.length > 0);
  });

  await t.test('Rejeita corpo com estrutura inválida', async () => {
    const resposta = await fetch(`${url}/api/clientes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '[]',
    });

    assert.equal(resposta.status, 400);
    assert.ok((await resposta.json()).erros.length > 0);
  });

  await t.test('Rejeita JSON malformado', async () => {
    const resposta = await fetch(`${url}/api/clientes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{',
    });

    assert.equal(resposta.status, 400);
    assert.ok((await resposta.json()).erros.length > 0);
  });

  await t.test('Retorna 404 para rota inexistente', async () => {
    const resposta = await fetch(`${url}/api/inexistente`);

    assert.equal(resposta.status, 404);
    assert.ok((await resposta.json()).erros.length > 0);
  });

  await t.test('Registra logs sem expor dados sensíveis', async (contexto) => {
    const log = contexto.mock.method(console, 'info', () => {});

    const resposta = await fetch(
      `${url}/api/produtos/1?token=valor-sigiloso`
    );

    await resposta.json();

    assert.equal(resposta.status, 200);

    assert.ok(log.mock.calls.some(({ arguments: args }) =>
      String(args[0]).includes('GET /api/produtos/:id - 200')
    ));

    assert.ok(log.mock.calls.every(({ arguments: args }) =>
      !args.join(' ').includes('valor-sigiloso')
    ));
  });

  await t.test('Servidor continua funcionando após erros', async () => {
    const resposta = await fetch(url);

    assert.equal(resposta.status, 200);
    assert.equal((await resposta.json()).nome, 'MercadoÁgil 2.0');
  });
});
