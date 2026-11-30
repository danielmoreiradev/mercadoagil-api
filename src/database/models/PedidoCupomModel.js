// Model da tabela `pedido_cupons` (ligação N:N entre pedidos e cupons).
import { paraDominio } from './CupomModel.js';

export class PedidoCupomModel {
  #banco;

  constructor(banco) {
    this.#banco = banco;
  }

  // Liga o cupom ao pedido. `ordem` guarda a sequência em que foi aplicado.
  vincular(pedidoId, cupomId, codigo) {
    const { proxima } = this.#banco.prepare(
      'SELECT COALESCE(MAX(ordem), 0) + 1 AS proxima FROM pedido_cupons WHERE pedido_id = ?'
    ).get(pedidoId);
    this.#banco.prepare(
      'INSERT INTO pedido_cupons (pedido_id, cupom_id, codigo, ordem) VALUES (?, ?, ?, ?)'
    ).run(pedidoId, cupomId, codigo, proxima);
  }

  // Na confirmação: grava quanto cada cupom descontou de fato.
  registrarDescontos(pedidoId, descontos) {
    const atualizar = this.#banco.prepare(
      'UPDATE pedido_cupons SET valor_desconto = ? WHERE pedido_id = ? AND codigo = ?'
    );
    descontos.forEach(({ codigo, valor }) => atualizar.run(valor, pedidoId, codigo));
  }

  /**
   * Cupons do pedido com os dados atuais do cadastro (JOIN com `cupons`).
   * Devolve instâncias de CupomDesconto, que é o que a classe Pedido espera.
   */
  listarPorPedido(pedidoId) {
    return this.#banco.prepare(`
      SELECT pc.codigo AS codigo_usado, pc.valor_desconto, c.*
        FROM pedido_cupons pc
        JOIN cupons c ON c.id = pc.cupom_id
       WHERE pc.pedido_id = ?
       ORDER BY pc.ordem
    `).all(pedidoId).map((linha) => ({
      codigoUsado: linha.codigo_usado,
      valorDesconto: linha.valor_desconto,
      cupom: paraDominio(linha),
    }));
  }
}
