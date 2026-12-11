// Apoio para testes da API de pedidos: banco em memória + app real + tokens JWT
// dos usuários do seed. Este arquivo não tem testes; ele só exporta funções.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { subirBancoDeTeste } from './bancoPostgresTeste.js';

// Valores só para teste (nunca use em produção).
process.env.JWT_SECRET ??= 'segredo-de-teste-com-pelo-menos-32-bytes!!';
process.env.SEED_PASSWORD ??= 'Senha@123';

const USUARIOS = {
  ana: 'ana.souza@email.com', // cliente 1, Nordeste
  bruno: 'bruno.lima@email.com', // cliente 2, Sudeste
  admin: 'admin@mercadoagil.com',
  vendedor: 'vendedor1@mercadoagil.com',
};

export async function subirApiDeTeste() {
  const banco = await subirBancoDeTeste();
  const { criarServidor } = await import('../../index.js');
  const { entrar } = await import('../../services/authService.js');

  const tokens = {};
  for (const [apelido, email] of Object.entries(USUARIOS)) {
    const login = await entrar({ email, senha: process.env.SEED_PASSWORD });
    assert.equal(login.status, 200, `login de ${email}`);
    tokens[apelido] = login.dados.token;
  }

  const servidor = criarServidor();
  servidor.listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  const base = `http://127.0.0.1:${servidor.address().port}/api`;

  async function chamar(metodo, rota, { token, corpo } = {}) {
    const headers = { 'content-type': 'application/json' };
    if (token) headers.authorization = `Bearer ${token}`;
    const resposta = await fetch(`${base}${rota}`, {
      method: metodo,
      headers,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    return { status: resposta.status, corpo: await resposta.json() };
  }

  const desligar = async () => {
    await new Promise((resolve) => servidor.close(resolve));
    await banco.desligar();
  };

  return { banco, tokens, chamar, desligar };
}
