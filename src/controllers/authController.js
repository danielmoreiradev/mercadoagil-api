import { registrar, entrar } from '../services/authService.js';

function responder(res, resultado) {
  const { status, erros, dados } = resultado;
  return res.status(status).json(erros ? { erros } : dados);
}

export async function registro(req, res) {
  return responder(res, await registrar(req.body));
}

export async function login(req, res) {
  return responder(res, await entrar(req.body));
}
