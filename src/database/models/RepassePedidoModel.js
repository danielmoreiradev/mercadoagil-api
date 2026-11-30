// Model da tabela `repasses_pedido` (um registro por vendedor em cada pedido).
export class RepassePedidoModel {
  #banco;

  constructor(banco) {
    this.#banco = banco;
  }

  salvar(pedidoId, repasses) {
    const inserir = this.#banco.prepare(`
      INSERT INTO repasses_pedido (pedido_id, vendedor_id, valor_bruto, comissao, valor_repasse)
      VALUES (?, ?, ?, ?, ?)
    `);
    repasses.forEach(({ vendedorId, valorBruto, comissao, valorRepasse }) =>
      inserir.run(pedidoId, vendedorId, valorBruto, comissao, valorRepasse)
    );
  }

  listarPorPedido(pedidoId) {
    return this.#banco.prepare(`
      SELECT vendedor_id, valor_bruto, comissao, valor_repasse
        FROM repasses_pedido
       WHERE pedido_id = ?
       ORDER BY rowid
    `).all(pedidoId).map((linha) => ({
      vendedorId: linha.vendedor_id,
      valorBruto: linha.valor_bruto,
      comissao: linha.comissao,
      valorRepasse: linha.valor_repasse,
    }));
  }
}
