// Model da tabela `pedidos` e ponto de entrada dos relacionamentos:
//
//   pedido 1 ── N itens_pedido       (pedido.itens)
//   pedido N ── N cupons             (via pedido_cupons)
//   pedido 1 ── N repasses_pedido    (um por vendedor)
//
// buscarCompleto() junta tudo num objeto só, pronto para virar um Pedido.
import { agoraIso } from '../conexao.js';
import { ItemPedidoModel } from './ItemPedidoModel.js';
import { PedidoCupomModel } from './PedidoCupomModel.js';
import { RepassePedidoModel } from './RepassePedidoModel.js';

const paraObjeto = (linha) => linha && {
  id: linha.id,
  clienteId: linha.cliente_id,
  regiaoEntrega: linha.regiao_entrega,
  status: linha.status,
  subtotal: linha.subtotal,
  descontoTotal: linha.desconto_total,
  frete: linha.frete,
  total: linha.total,
  tributosAproximados: linha.tributos_aproximados,
  comissaoTotal: linha.comissao_total,
  criadoEm: linha.criado_em,
  atualizadoEm: linha.atualizado_em,
  confirmadoEm: linha.confirmado_em,
  canceladoEm: linha.cancelado_em,
};

export class PedidoModel {
  #banco;

  constructor(banco) {
    this.#banco = banco;
    // Relacionamentos expostos como propriedades: pedidoModel.itens.adicionar(...)
    this.itens = new ItemPedidoModel(banco);
    this.cupons = new PedidoCupomModel(banco);
    this.repasses = new RepassePedidoModel(banco);
  }

  criar({ clienteId, regiaoEntrega }) {
    const agora = agoraIso();
    const { lastInsertRowid } = this.#banco.prepare(`
      INSERT INTO pedidos (cliente_id, regiao_entrega, status, criado_em, atualizado_em)
      VALUES (?, ?, 'aberto', ?, ?)
    `).run(clienteId, regiaoEntrega, agora, agora);
    return Number(lastInsertRowid);
  }

  buscarPorId(id) {
    return paraObjeto(this.#banco.prepare('SELECT * FROM pedidos WHERE id = ?').get(id)) ?? null;
  }

  // Filtros opcionais: { clienteId, status }.
  listar({ clienteId, status } = {}) {
    const condicoes = [];
    const valores = [];
    if (clienteId !== undefined) { condicoes.push('cliente_id = ?'); valores.push(clienteId); }
    if (status !== undefined) { condicoes.push('status = ?'); valores.push(status); }
    const where = condicoes.length ? `WHERE ${condicoes.join(' AND ')}` : '';

    return this.#banco.prepare(`SELECT * FROM pedidos ${where} ORDER BY id`).all(...valores).map(paraObjeto);
  }

  // Pedido + itens + cupons + repasses.
  buscarCompleto(id) {
    const pedido = this.buscarPorId(id);
    if (!pedido) return null;
    return {
      ...pedido,
      itens: this.itens.listarPorPedido(id),
      cupons: this.cupons.listarPorPedido(id),
      repasses: this.repasses.listarPorPedido(id),
    };
  }

  // Grava a "foto" dos valores no momento da confirmação.
  confirmar(id, { subtotal, descontoTotal, frete, total, tributosAproximados, comissaoTotal }) {
    const agora = agoraIso();
    this.#banco.prepare(`
      UPDATE pedidos
         SET status = 'confirmado', subtotal = ?, desconto_total = ?, frete = ?, total = ?,
             tributos_aproximados = ?, comissao_total = ?, confirmado_em = ?, atualizado_em = ?
       WHERE id = ? AND status = 'aberto'
    `).run(subtotal, descontoTotal, frete, total, tributosAproximados, comissaoTotal, agora, agora, id);
  }

  cancelar(id) {
    const agora = agoraIso();
    this.#banco.prepare(`
      UPDATE pedidos SET status = 'cancelado', cancelado_em = ?, atualizado_em = ?
       WHERE id = ? AND status <> 'cancelado'
    `).run(agora, agora, id);
  }

  // Marca o pedido como alterado (ex.: item ou cupom novo).
  tocar(id) {
    this.#banco.prepare('UPDATE pedidos SET atualizado_em = ? WHERE id = ?').run(agoraIso(), id);
  }
}
