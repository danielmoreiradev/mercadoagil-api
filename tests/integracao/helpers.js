import { sequelize } from '../../src/models/index.js';

export async function limparPedidos() {
  await sequelize.query('DELETE FROM pedidos_cupons');
  await sequelize.query('DELETE FROM itens_pedido');
  await sequelize.query('DELETE FROM pedidos');
}

export async function criarPedidoExemplo() {
  // Pedido confirmado da Ana Souza (total 193,00)
  const [[pedido]] = await sequelize.query(`
    INSERT INTO pedidos (cliente_id, status, total)
    VALUES ((SELECT c.id FROM clientes c JOIN usuarios u ON u.id = c.usuario_id
             WHERE u.email = 'ana.souza@exemplo.com'), 'confirmado', 193.00)
    RETURNING id`);

  // Mouse (vendedor 1, eletrônicos, 8%) e Livro de JavaScript (vendedor 2, livros, 15%)
  await sequelize.query(
    `INSERT INTO itens_pedido
       (pedido_id, produto_id, vendedor_id, categoria_id, quantidade, preco_unitario, comissao)
     VALUES
       (:id, 1, 1, (SELECT id FROM categorias WHERE nome = 'eletronicos'), 1, 120.00, 0.08),
       (:id, 4, 2, (SELECT id FROM categorias WHERE nome = 'livros'),      1,  80.00, 0.15)`,
    { replacements: { id: pedido.id } }
  );
  return { id: pedido.id };
}

export async function cancelarPedido(id) {
  await sequelize.query(`UPDATE pedidos SET status = 'cancelado' WHERE id = :id`, {
    replacements: { id },
  });
}