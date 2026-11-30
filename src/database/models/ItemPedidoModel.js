// Model da tabela `itens_pedido` (lado "muitos" de pedido -> itens).
export class ItemPedidoModel {
  #banco;

  constructor(banco) {
    this.#banco = banco;
  }

  /**
   * Adiciona o item ao pedido guardando a "foto" do produto (nome, categoria,
   * vendedor e PREÇO DA COMPRA). Se o produto já estiver no pedido, só soma a
   * quantidade e mantém o preço registrado na primeira vez, igual à classe Pedido.
   */
  adicionar(pedidoId, { produtoId, vendedorId, nome, categoria, quantidade, precoUnitario }) {
    this.#banco.prepare(`
      INSERT INTO itens_pedido
        (pedido_id, produto_id, vendedor_id, nome_produto, categoria, quantidade, preco_unitario)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (pedido_id, produto_id)
      DO UPDATE SET quantidade = quantidade + excluded.quantidade
    `).run(pedidoId, produtoId, vendedorId, nome, categoria, quantidade, precoUnitario);
  }

  // Devolve no mesmo formato de item que a classe Pedido usa.
  listarPorPedido(pedidoId) {
    return this.#banco.prepare(`
      SELECT produto_id, vendedor_id, nome_produto, categoria, quantidade, preco_unitario
        FROM itens_pedido
       WHERE pedido_id = ?
       ORDER BY id
    `).all(pedidoId).map((linha) => ({
      produtoId: linha.produto_id,
      nome: linha.nome_produto,
      categoria: linha.categoria,
      vendedorId: linha.vendedor_id,
      quantidade: linha.quantidade,
      precoUnitario: linha.preco_unitario,
    }));
  }
}
