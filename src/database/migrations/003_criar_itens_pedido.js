// Migration 003: itens do pedido (relacionamento 1:N com pedidos).
//
// Um pedido TEM MUITOS itens; cada item PERTENCE A um pedido.
// ON DELETE CASCADE: se um pedido for apagado, os itens vão junto.
//
// "Guardar o preço da compra": preco_unitario, nome_produto, categoria e
// vendedor_id são copiados do produto no momento em que o item entra no
// pedido. Se o vendedor mudar o preço amanhã, o pedido de hoje não muda.
//
// UNIQUE (pedido_id, produto_id): o mesmo produto não aparece duas vezes
// no mesmo pedido; adicionar de novo soma a quantidade.
export default {
  nome: '003_criar_itens_pedido',

  up(banco) {
    banco.exec(`
      CREATE TABLE itens_pedido (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        pedido_id      INTEGER NOT NULL REFERENCES pedidos (id) ON DELETE CASCADE,
        produto_id     INTEGER NOT NULL,
        vendedor_id    INTEGER NOT NULL,
        nome_produto   TEXT    NOT NULL,
        categoria      TEXT    NOT NULL,
        quantidade     INTEGER NOT NULL CHECK (quantidade > 0),
        preco_unitario REAL    NOT NULL CHECK (preco_unitario > 0),
        UNIQUE (pedido_id, produto_id)
      );

      CREATE INDEX idx_itens_pedido_pedido ON itens_pedido (pedido_id);
    `);
  },

  down(banco) {
    banco.exec('DROP TABLE itens_pedido;');
  },
};
