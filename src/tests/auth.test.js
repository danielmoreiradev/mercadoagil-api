
import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

import { subirBancoDeTeste } from './support/bancoPostgresTeste.js';

let banco;
let servidor;
let base;

const senha = randomUUID();
const segredo = randomBytes(32).toString('hex');

const cliente = {
  email: 'cliente.auth@example.com',
  senha,
  papel: 'cliente',
  nome: 'Cliente Teste',
  cpf: '000.001.234-56',
  regiao: 'nordeste',
};

const vendedor = {
  email: 'vendedor.auth@example.com',
  senha,
  papel: 'vendedor',
  nomeLoja: 'Loja Teste Auth',
  cnpj: '00.000.000/1234-56',
};

async function chamar(rota, { corpo, token } = {}) {
  const resposta = await fetch(`${base}${rota}`, {
    method: corpo === undefined ? 'GET' : 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });

  return {
    status: resposta.status,
    dados: await resposta.json(),
  };
}

function conferirPrivacidade(dados) {
  const resposta = JSON.stringify(dados);

  assert.doesNotMatch(resposta, /"(cpf|senha|senha_hash)"\s*:/i);
}

async function login(email, senhaInformada = senha) {
  return chamar('/api/auth/login', {
    corpo: { email, senha: senhaInformada },
  });
}

before(async () => {
  process.env.SEED_PASSWORD = senha;
  process.env.JWT_SECRET = segredo;
  process.env.JWT_EXPIRES_IN = '2h';
  process.env.DB_SSL = 'false';

  banco = await subirBancoDeTeste();

  const { criarApp } = await import('../app.js');
  const { autenticar } = await import('../middlewares/autenticar.js');
  const { autorizar } = await import('../middlewares/autorizar.js');

  const app = express();

  // Rotas exclusivas para testar os middlewares.
  for (const papel of ['cliente', 'vendedor', 'admin']) {
    app.get(`/teste/${papel}`, autenticar, autorizar(papel), (req, res) => {
      res.json(req.usuario);
    });
  }

  app.use(criarApp());

  servidor = app.listen(0, '127.0.0.1');
  await once(servidor, 'listening');

  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(async () => {
  try {
    if (servidor) {
      await new Promise(resolve => servidor.close(resolve));
    }
  } finally {
    await banco?.desligar();
  }
});

test('Registra cliente e vendedor com hash e documentos normalizados', async () => {
  for (const corpo of [cliente, vendedor]) {
    const resposta = await chamar('/api/auth/registro', { corpo });

    assert.equal(resposta.status, 201);
    assert.equal(resposta.dados.papel, corpo.papel);
    conferirPrivacidade(resposta.dados);

    const usuario = await banco.UsuarioModel.findOne({
      where: { email: corpo.email },
    });

    assert.ok(usuario);
    assert.notEqual(usuario.senha_hash, senha);
    assert.ok(await bcrypt.compare(senha, usuario.senha_hash));

    const autenticacao = await login(corpo.email);

    assert.equal(autenticacao.status, 200);
    assert.ok(autenticacao.dados.token);
    conferirPrivacidade(autenticacao.dados);
  }

  const perfilCliente = await banco.ClienteModel.findOne({
    where: { cpf: '00000123456' },
  });

  const perfilVendedor = await banco.VendedorModel.findOne({
    where: { cnpj: '00000000123456' },
  });

  assert.ok(perfilCliente);
  assert.ok(perfilVendedor);
});

test('Recusa duplicidades sem deixar usuários órfãos', async () => {
  const totalAntes = await banco.UsuarioModel.count();

  const casos = [
    cliente,
    {
      ...cliente,
      email: 'cpf.duplicado@example.com',
      cpf: '00000123456',
    },
    {
      ...cliente,
      email: 'cpf.formatado@example.com',
    },
    {
      ...vendedor,
      email: 'cnpj.duplicado@example.com',
      nomeLoja: 'Outra Loja',
      cnpj: '00000000123456',
    },
  ];

  for (const corpo of casos) {
    const resposta = await chamar('/api/auth/registro', { corpo });

    assert.equal(resposta.status, 409);
    assert.ok(Array.isArray(resposta.dados.erros));
  }

  assert.equal(await banco.UsuarioModel.count(), totalAntes);
});

test('Recusa CPF, CNPJ e papel inválidos', async () => {
  const casos = [
    { ...cliente, cpf: 'a11122233344' },
    { ...cliente, cpf: '123456' },
    { ...vendedor, cnpj: '123ABC' },
    { ...cliente, papel: 'admin' },
  ];

  for (const corpo of casos) {
    const resposta = await chamar('/api/auth/registro', { corpo });

    assert.equal(resposta.status, 400);
    assert.ok(Array.isArray(resposta.dados.erros));
  }
});

test('Autentica os três papéis e gera JWT válido', async () => {
  const usuarios = {
    cliente: 'ana.souza@email.com',
    vendedor: 'vendedor1@mercadoagil.com',
    admin: 'admin@mercadoagil.com',
  };

  for (const [papel, email] of Object.entries(usuarios)) {
    const resposta = await login(email);

    assert.equal(resposta.status, 200);
    assert.equal(resposta.dados.usuario.papel, papel);
    conferirPrivacidade(resposta.dados);

    const payload = jwt.verify(resposta.dados.token, segredo, {
      algorithms: ['HS256'],
    });

    assert.ok(payload.sub);
    assert.ok(payload.exp > Math.floor(Date.now() / 1000));
  }
});

test('Recusa credenciais incorretas', async () => {
  assert.equal(
    (await login('ana.souza@email.com', 'senha-incorreta')).status,
    401
  );

  assert.equal(
    (await login('inexistente@example.com')).status,
    401
  );
});

test('Recusa tokens ausentes, inválidos, expirados ou adulterados', async () => {
  const { dados } = await login('ana.souza@email.com');
  const { sub } = jwt.verify(dados.token, segredo);

  const expirado = jwt.sign({}, segredo, {
    subject: sub,
    expiresIn: -1,
  });

  const adulterado = jwt.sign({}, randomUUID(), {
    subject: sub,
    expiresIn: '2h',
  });

  for (const token of [undefined, 'invalido', expirado, adulterado]) {
    const resposta = await chamar('/teste/cliente', { token });

    assert.equal(resposta.status, 401);
    assert.ok(Array.isArray(resposta.dados.erros));
  }
});

test('Autoriza somente os papéis permitidos', async () => {
  const usuarios = {
    cliente: 'ana.souza@email.com',
    vendedor: 'vendedor1@mercadoagil.com',
    admin: 'admin@mercadoagil.com',
  };

  for (const [papel, email] of Object.entries(usuarios)) {
    const { dados } = await login(email);
    const token = dados.token;

    for (const destino of Object.keys(usuarios)) {
      const resposta = await chamar(`/teste/${destino}`, { token });

      assert.equal(resposta.status, papel === destino ? 200 : 403);

      if (papel === destino) {
        assert.equal(resposta.dados.papel, papel);
        assert.ok(resposta.dados.id);

        if (papel === 'cliente') assert.ok(resposta.dados.clienteId);
        if (papel === 'vendedor') assert.ok(resposta.dados.vendedorId);

        conferirPrivacidade(resposta.dados);
      }
    }
  }
});

test('Registra logs de autenticação sem expor informações sensíveis', async () => {
  const logs = [];
  const infoOriginal = console.info;

  console.info = (...dados) => logs.push(dados.join(' '));

  try {
    await login('ana.souza@email.com');

    await chamar('/api/auth/registro', {
      corpo: { ...cliente, papel: 'admin' },
    });

    const saida = logs.join('\n');

    assert.match(saida, /POST \/api\/auth\/login - 200/);
    assert.match(saida, /POST \/api\/auth\/registro - 400/);
    assert.ok(!saida.includes(senha));
    assert.ok(!saida.includes('ana.souza@email.com'));
    assert.ok(!saida.includes(cliente.cpf));
  } finally {
    console.info = infoOriginal;
  }
});
