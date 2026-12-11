// Serviço de pedidos da API (issues #15 e #20).
//
// Responsabilidades:
//   - PROPRIEDADE: cliente só cria, vê e altera os próprios pedidos; admin consulta todos;
//   - usar a classe Pedido herdada (via pedidosCalculo) para validar cupons e calcular valores;
//   - usar o pedidosRepository para ler e gravar no PostgreSQL.
//
// `usuario` é o que o middleware autenticar (#18) coloca em req.usuario:
//   { id, papel: 'cliente' | 'vendedor' | 'admin', clienteId? }
//
// Respostas: { ok: true, dados } ou { ok: false, erros, motivo }.
// motivo -> HTTP (no controller): validacao 400 | proibido 403 | nao_encontrado 404 | conflito 409
import { CupomModel } from '../models/index.js';
import * as repositorio from '../repositories/pedidosRepository.js';
import { calcularPedido } from './pedidosCalculo.js';
import { calcularComissoes, calcularTributos } from './calculos.js';
import { TRANSICOES_STATUS } from '../config/regras.js';

const falha = (motivo, ...erros) => ({ ok: false, erros, motivo });

// Regra de status centralizada em regras.js (TRANSICOES_STATUS).
const podeMudarStatus = (de, para) => (TRANSICOES_STATUS[de] ?? []).includes(para);

const ehDono = (usuario, pedido) =>
  usuario.papel === 'cliente' && String(pedido.clienteId) === String(usuario.clienteId);

// Leitura: o dono ou o admin. Alteração: só o dono.
const podeVer = (usuario, pedido) => usuario.papel === 'admin' || ehDono(usuario, pedido);

/**
 * Formato de resposta do pedido.
 * - Pedido aberto: valores PREVISTOS, calculados agora pela classe Pedido
 *   (no banco eles ficam em 0 até a confirmação).
 * - Pedido confirmado ou cancelado: valores GRAVADOS na confirmação.
 * Tributos, comissão e repasses são sempre calculados a partir dos itens
 * (preço da compra), pois o DER não tem colunas para eles (3FN).
 */
export function paraResposta(pedido) {
  const { tributosAproximados, comissaoTotal, repasses } = {
    tributosAproximados: calcularTributos(pedido.itens),
    ...calcularComissoes(pedido.itens),
  };
  const base = {
    id: pedido.id,
    clienteId: pedido.clienteId,
    status: pedido.status,
    itens: pedido.itens.map(({ produtoId, nome, categoria, vendedorId, quantidade, precoUnitario }) => ({
      produtoId, nome, categoria, vendedorId, quantidade, precoUnitario,
    })),
    tributosAproximados,
    comissaoTotal,
    repasses,
    criadoEm: pedido.criadoEm,
    atualizadoEm: pedido.atualizadoEm,
  };

  if (pedido.status !== 'aberto') {
    return {
      ...base,
      cupons: pedido.cupons.map(({ codigo, tipo, valorDescontoAplicado }) => ({ codigo, tipo, valorDescontoAplicado })),
      subtotal: pedido.subtotal,
      descontos: pedido.descontos,
      frete: pedido.frete,
      total: pedido.total,
    };
  }

  const calculo = calcularPedido(pedido);
  if (!calculo.ok) {
    // ex.: um cupom aplicado venceu. O pedido aparece, com o aviso do motivo.
    return {
      ...base,
      cupons: pedido.cupons.map(({ codigo, tipo }) => ({ codigo, tipo, valorDescontoAplicado: null })),
      subtotal: null,
      descontos: null,
      frete: null,
      total: null,
      avisos: calculo.erros,
    };
  }
  const { subtotal, descontoTotal, frete, total, descontosPorCupom } = calculo.dados;
  return {
    ...base,
    cupons: pedido.cupons.map(({ codigo, tipo }) => ({
      codigo,
      tipo,
      valorDescontoAplicado: descontosPorCupom.find((d) => d.codigo === codigo)?.valor ?? 0,
    })),
    subtotal,
    descontos: descontoTotal,
    frete,
    total,
  };
}

// Busca o pedido e confere quem pode acessá-lo.
async function carregar(usuario, pedidoId, { exigirDono = false } = {}) {
  const pedido = await repositorio.buscarPedido(pedidoId);
  if (!pedido) return falha('nao_encontrado', 'Pedido não encontrado.');
  const permitido = exigirDono ? ehDono(usuario, pedido) : podeVer(usuario, pedido);
  if (!permitido) return falha('proibido', 'Você não tem permissão para acessar este pedido.');
  return { ok: true, dados: pedido };
}

// ---------- #15: criação, listagem, consulta e cupons ----------

// Cria o pedido ABERTO para o cliente do token. Preço vem do cadastro do produto.
export async function criarPedido(usuario, { itens }) {
  const resultado = await repositorio.criarPedido({ clienteId: Number(usuario.clienteId), itens });
  return resultado.ok ? { ok: true, dados: paraResposta(resultado.dados) } : resultado;
}

// Cliente: só os próprios pedidos. Admin: todos (ou de um cliente, com ?clienteId=).
export async function listarPedidos(usuario, { status, clienteId } = {}) {
  if (usuario.papel !== 'admin' && clienteId !== undefined && String(clienteId) !== String(usuario.clienteId)) {
    return falha('proibido', 'Você só pode listar os próprios pedidos.');
  }
  const filtroCliente = usuario.papel === 'admin'
    ? (clienteId === undefined ? undefined : Number(clienteId))
    : Number(usuario.clienteId);

  const pedidos = await repositorio.listarPedidos({ clienteId: filtroCliente, status });
  return { ok: true, dados: pedidos.map(paraResposta) };
}

export async function consultarPedido(usuario, pedidoId) {
  const carga = await carregar(usuario, pedidoId);
  return carga.ok ? { ok: true, dados: paraResposta(carga.dados) } : carga;
}

/**
 * Aplica um cupom ao pedido aberto do próprio cliente.
 * Antes de gravar, simula o pedido com o cupom novo na classe Pedido, que confere:
 * vencimento, valor mínimo, limite de 2, repetição, cumulatividade e teto de 30%.
 */
export async function aplicarCupom(usuario, pedidoId, codigo) {
  const carga = await carregar(usuario, pedidoId, { exigirDono: true });
  if (!carga.ok) return carga;
  const pedido = carga.dados;
  if (pedido.status !== 'aberto') {
    return falha('conflito', `O pedido está ${pedido.status} e não aceita cupons.`);
  }

  const cupom = await CupomModel.findOne({ where: { codigo } });
  if (!cupom) return falha('nao_encontrado', `Cupom ${codigo} não encontrado.`);

  const simulacao = calcularPedido({ ...pedido, cupons: [...pedido.cupons, repositorio.cupomParaObjeto(cupom)] });
  if (!simulacao.ok) return falha('conflito', ...simulacao.erros);

  const vinculo = await repositorio.vincularCupom(pedido.id, cupom.id);
  return vinculo.ok ? { ok: true, dados: paraResposta(vinculo.dados) } : vinculo;
}

// ---------- #20: confirmação e cancelamento (e #1: estoque) ----------

const MENSAGEM_TRANSICAO = {
  'confirmado->confirmado': 'O pedido já está confirmado.',
  'cancelado->confirmado': 'Pedido cancelado não pode ser confirmado.',
  'cancelado->cancelado': 'O pedido já está cancelado.',
};

const transicaoInvalida = (de, para) =>
  falha('conflito', MENSAGEM_TRANSICAO[`${de}->${para}`] ?? `O pedido não pode passar de ${de} para ${para}.`);

/**
 * Confirma o pedido do próprio cliente.
 *   1. confere dono e status (só "aberto" pode ser confirmado);
 *   2. recalcula tudo pela classe Pedido, revalidando os cupons (um cupom pode
 *      ter vencido depois de aplicado);
 *   3. o repositório confere o estoque de TODOS os itens, dá baixa e grava os
 *      valores numa única transação. Se faltar qualquer item, nada muda.
 */
export async function confirmarPedido(usuario, pedidoId) {
  const carga = await carregar(usuario, pedidoId, { exigirDono: true });
  if (!carga.ok) return carga;
  const pedido = carga.dados;
  if (!podeMudarStatus(pedido.status, 'confirmado')) return transicaoInvalida(pedido.status, 'confirmado');

  const calculo = calcularPedido(pedido);
  if (!calculo.ok) return falha('conflito', ...calculo.erros);

  const { subtotal, descontoTotal, frete, total, descontosPorCupom } = calculo.dados;
  const confirmacao = await repositorio.confirmarPedido(pedido.id, {
    subtotal,
    descontos: descontoTotal,
    frete,
    total,
    descontosPorCupom,
  });
  return confirmacao.ok ? { ok: true, dados: paraResposta(confirmacao.dados) } : confirmacao;
}

/**
 * Cancela o pedido do próprio cliente.
 * Confirmado: devolve os itens ao estoque. Aberto: nada a devolver.
 * Cancelado: recusa (409), o que evita devolução duplicada.
 */
export async function cancelarPedido(usuario, pedidoId) {
  const carga = await carregar(usuario, pedidoId, { exigirDono: true });
  if (!carga.ok) return carga;
  const pedido = carga.dados;
  if (!podeMudarStatus(pedido.status, 'cancelado')) return transicaoInvalida(pedido.status, 'cancelado');

  const cancelamento = await repositorio.cancelarPedido(pedido.id);
  if (!cancelamento.ok) return cancelamento;
  const { estoqueDevolvido, ...dados } = cancelamento.dados;
  return { ok: true, dados: { ...paraResposta(dados), estoqueDevolvido } };
}
