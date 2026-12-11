// Controller de pedidos: traduz a resposta do serviço em HTTP.
// Mantém o formato dos middlewares da API: { ok, dados } ou { ok: false, erros }.
import * as servico from '../services/pedidosService.js';
import { filtroPedidosSchema } from '../schemas/pedidoSchema.js';

const STATUS_POR_MOTIVO = {
  validacao: 400,
  proibido: 403,
  nao_encontrado: 404,
  conflito: 409,
};

// `motivo` é interno: decide o status e não vai no corpo.
function enviar(res, resultado, statusSucesso = 200) {
  if (resultado.ok) return res.status(statusSucesso).json(resultado);
  const { motivo, ...corpo } = resultado;
  return res.status(STATUS_POR_MOTIVO[motivo] ?? 400).json(corpo);
}

export async function listar(req, res) {
  // req.query é somente leitura no Express 5: valida aqui em vez do middleware validar.
  const filtro = filtroPedidosSchema.safeParse(req.query);
  if (!filtro.success) {
    return res.status(400).json({ ok: false, erros: filtro.error.issues.map(({ message }) => message) });
  }
  return enviar(res, await servico.listarPedidos(req.usuario, filtro.data));
}

export async function criar(req, res) {
  return enviar(res, await servico.criarPedido(req.usuario, req.body), 201);
}

export async function obter(req, res) {
  return enviar(res, await servico.consultarPedido(req.usuario, req.params.id));
}

export async function aplicarCupom(req, res) {
  return enviar(res, await servico.aplicarCupom(req.usuario, req.params.id, req.body.codigo));
}

export async function confirmar(req, res) {
  return enviar(res, await servico.confirmarPedido(req.usuario, req.params.id));
}

export async function cancelar(req, res) {
  return enviar(res, await servico.cancelarPedido(req.usuario, req.params.id));
}
