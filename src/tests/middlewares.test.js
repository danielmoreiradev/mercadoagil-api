import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';

import express from 'express';
import { createServer } from 'node:http';
import { Marketplace } from '../services/Marketplace.js';
import { criarRotasLegado } from '../routes/legado.js';
import { registrarLog } from '../middlewares/log.js';
import { rotaNaoEncontrada, tratarErros } from '../middlewares/erros.js';

function criarServidor(marketplace = new Marketplace({ carregarDadosIniciais: true })) {
  const app = express();
  app.use(registrarLog);
  app.use(express.json({ limit: '1mb' }));
  app.get('/', (req, res) => res.json({ nome: 'MercadoÁgil 2.0' }));
  app.use('/api', criarRotasLegado(marketplace));
  app.use(rotaNaoEncontrada, tratarErros);
  return createServer(app);
}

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

  await t.test('Rejeita JSON malformado', async (contexto) => {
    const log = contexto.mock.method(console, 'info', () => {});

    const resposta = await fetch(`${url}/api/clientes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{',
    });

    assert.equal(resposta.status, 400);
    assert.ok((await resposta.json()).erros.length > 0);

    assert.ok(log.mock.calls.some(({ arguments: args }) =>
      args[0] === 'POST /api/clientes - 400'
    ));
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
      args[0] === 'GET /api/produtos/:id - 200'
    ));

    assert.ok(log.mock.calls.every(({ arguments: args }) =>
      !args.join(' ').includes('valor-sigiloso')
    ));
  });

  await t.test('Rejeita charset não suportado', async () => {
    const resposta = await fetch(`${url}/api/clientes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=iso-8859-1',
      },
      body: '{}',
    });

    const dados = await resposta.json();

    assert.equal(resposta.status, 415);
    assert.ok(dados.erros.length > 0);
  });

  await t.test('Trata erros internos sem derrubar a API', async (contexto) => {
    const log = contexto.mock.method(console, 'info', () => {});

    const servidorTeste = criarServidor({
      listarProdutos() {
        throw new Error('Falha interna simulada');
      },
    });

    servidorTeste.listen(0, '127.0.0.1');
    await once(servidorTeste, 'listening');

    contexto.after(() =>
      new Promise((resolve) => servidorTeste.close(resolve))
    );

    const endereco = `http://127.0.0.1:${servidorTeste.address().port}`;

    const resposta = await fetch(`${endereco}/api/produtos`);
    const dados = await resposta.json();

    assert.equal(resposta.status, 500);
    assert.deepEqual(dados, {
      erros: ['Erro interno do servidor.'],
    });

    assert.ok(log.mock.calls.some(({ arguments: args }) =>
      args[0] === 'GET /api/produtos - 500'
    ));

    const verificacao = await fetch(endereco);

    assert.equal(verificacao.status, 200);
    await verificacao.json();
  });

    const idInvalido = { toString: null, valueOf: null };

  const casosInvalidos = [
    {
      nome: 'Rejeita vendedorId inválido no cadastro',
      metodo: 'POST',
      rota: '/api/produtos',
      corpo: { vendedorId: idInvalido },
    },
    {
      nome: 'Rejeita vendedorId inválido na atualização',
      metodo: 'PUT',
      rota: '/api/produtos/1',
      corpo: { vendedorId: idInvalido },
    },
    // Os casos de pedido foram para src/tests/pedidos-api.test.js: as rotas de
    // pedidos agora exigem JWT (401 sem token) e o clienteId vem do token (#15).
  ];

  for (const caso of casosInvalidos) {
    await t.test(caso.nome, async () => {
      const resposta = await fetch(`${url}${caso.rota}`, {
        method: caso.metodo,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(caso.corpo),
      });

      const dados = await resposta.json();

      assert.equal(resposta.status, 400);
      assert.ok(dados.erros.length > 0);
    });
  }

  await t.test('Oculta dados sensíveis no caminho da URL', async (contexto) => {
    const log = contexto.mock.method(console, 'info', () => {});
    const valorSensivel = 'token-ficticio-teste';

    const resposta = await fetch(
      `${url}/api/produtos/${valorSensivel}`
    );

    await resposta.json();

    assert.equal(resposta.status, 400);

    assert.ok(log.mock.calls.some(({ arguments: args }) =>
      args[0] === 'GET /api/produtos/:id - 400'
    ));

    assert.ok(log.mock.calls.every(({ arguments: args }) =>
      !args.join(' ').includes(valorSensivel)
    ));
  });

  await t.test('Rejeita corpo acima do limite permitido', async () => {
    const resposta = await fetch(`${url}/api/clientes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'a'.repeat(1024 * 1024 + 1),
      }),
    });

    const dados = await resposta.json();

    assert.equal(resposta.status, 413);
    assert.ok(dados.erros.length > 0);
  });

  await t.test('Rejeita URLs com codificação inválida', async () => {
    const caminhosInvalidos = ['%ZZ', '%', '%E0%A4%A'];

    for (const caminho of caminhosInvalidos) {
      const resposta = await fetch(
        `${url}/api/produtos/${caminho}`
      );

      const dados = await resposta.json();

      assert.equal(resposta.status, 400);
      assert.ok(dados.erros.length > 0);
    }
  });

  await t.test('Servidor continua funcionando após erros', async () => {
    const resposta = await fetch(url);

    assert.equal(resposta.status, 200);
    assert.equal((await resposta.json()).nome, 'MercadoÁgil 2.0');
  });
});