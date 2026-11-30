// Rotas HTTP de pedidos (/api/pedidos/...).
//
// PROPRIEDADE: toda rota exige o cabeçalho X-Cliente-Id. Ele identifica quem
// está fazendo o pedido, e cada cliente só enxerga e altera os próprios pedidos.
//
// ATENÇÃO: o cabeçalho identifica, mas não autentica (qualquer um pode enviar
// qualquer número). Quando o projeto tiver login (ex.: JWT), troque apenas a
// função identificarCliente() para ler o id do token; o resto continua igual.
//
//   GET    /api/pedidos                 lista os pedidos do cliente (?status=aberto|confirmado|cancelado)
//   POST   /api/pedidos                 cria um pedido (aberto, ou confirmado se "confirmar": true)
//   GET    /api/pedidos/:id             consulta um pedido
//   POST   /api/pedidos/:id/itens       adiciona um item ao pedido aberto
//   POST   /api/pedidos/:id/cupons      aplica um cupom ao pedido aberto
//   POST   /api/pedidos/:id/confirmar   confirma (baixa no estoque, tudo ou nada)
//   POST   /api/pedidos/:id/cancelar    cancela (devolve o estoque se estava confirmado)

// motivo do erro (PedidosService) -> status HTTP
const STATUS_POR_MOTIVO = {
  validacao: 400,
  nao_autenticado: 401,
  proibido: 403,
  nao_encontrado: 404,
  conflito: 409,
};

const statusDoErro = (resultado) => STATUS_POR_MOTIVO[resultado.motivo] ?? 400;

// Ações em /api/pedidos/:id/<acao> que alteram o pedido (todas POST).
const ACOES = {
  itens: (marketplace, id, corpo, opcoes) =>
    marketplace.adicionarItemPedido(id, corpo?.produtoId, corpo?.quantidade, opcoes),
  cupons: (marketplace, id, corpo, opcoes) => marketplace.aplicarCupomPedido(id, corpo, opcoes),
  confirmar: (marketplace, id, _corpo, opcoes) => marketplace.confirmarPedido(id, opcoes),
  cancelar: (marketplace, id, _corpo, opcoes) => marketplace.cancelarPedido(id, opcoes),
};

function identificarCliente(req, marketplace) {
  const valor = req.headers['x-cliente-id'];
  const id = Number(valor);
  if (valor === undefined || !Number.isInteger(id) || id <= 0) {
    return {
      ok: false,
      motivo: 'nao_autenticado',
      erros: ['Informe o cabeçalho X-Cliente-Id com o id do cliente.'],
    };
  }
  if (!marketplace.buscarCliente(id).ok) {
    return { ok: false, motivo: 'nao_autenticado', erros: ['Cliente do cabeçalho X-Cliente-Id não encontrado.'] };
  }
  return { ok: true, dados: id };
}

/**
 * Trata a requisição de pedidos. Recebe as ferramentas do servidor
 * (responder e lerJson) para não duplicar código do src/index.js.
 */
export async function tratarPedidos({ req, res, url, partes, marketplace, responder, lerJson }) {
  const enviar = (resultado, statusSucesso = 200) =>
    responder(res, resultado.ok ? statusSucesso : statusDoErro(resultado), resultado);

  const cliente = identificarCliente(req, marketplace);
  if (!cliente.ok) return enviar(cliente);
  const opcoes = { donoId: cliente.dados };

  // partes: ['api', 'pedidos', ':id'?, 'acao'?]
  const [, , id, acao] = partes;

  try {
    if (partes.length === 2 && req.method === 'GET') {
      const status = url.searchParams.get('status') ?? undefined;
      return enviar(marketplace.listarPedidos({ clienteId: cliente.dados, status }));
    }

    if (partes.length === 2 && req.method === 'POST') {
      // Na API o pedido nasce ABERTO, salvo se o corpo pedir "confirmar": true.
      const corpo = await lerJson(req);
      const entrada = corpo && typeof corpo === 'object' && !Array.isArray(corpo)
        ? { confirmar: false, ...corpo }
        : corpo;
      return enviar(marketplace.criarPedido(entrada, opcoes), 201);
    }

    if (partes.length === 3 && req.method === 'GET') {
      return enviar(marketplace.resumoPedido(id, opcoes));
    }

    if (partes.length === 4 && req.method === 'POST' && Object.hasOwn(ACOES, acao)) {
      const corpo = acao === 'itens' || acao === 'cupons' ? await lerJson(req) : undefined;
      return enviar(ACOES[acao](marketplace, id, corpo, opcoes));
    }
  } catch (falha) {
    // lerJson rejeita JSON inválido ou corpo grande demais
    return enviar({ ok: false, motivo: 'validacao', erros: [falha.message] });
  }

  const rotaExiste = partes.length <= 3 || Object.hasOwn(ACOES, acao);
  return rotaExiste
    ? responder(res, 405, { ok: false, erros: ['Método não permitido para esta rota de pedidos.'] })
    : responder(res, 404, { ok: false, erros: ['Rota não encontrada.'] });
}
