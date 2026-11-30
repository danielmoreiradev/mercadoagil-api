// Migration 004: cupons usados em cada pedido (relacionamento N:N).
//
// Um pedido pode usar vários cupons (até 2, pela regra) e um cupom pode ser
// usado em vários pedidos. A tabela pedido_cupons liga os dois.
//
// ON DELETE RESTRICT no cupom: um cupom que já foi usado não pode ser
// apagado, para não perder o histórico do desconto concedido.
//
// codigo é uma foto do código no momento do uso; valor_desconto é gravado
// na confirmação (quanto aquele cupom realmente descontou).
export default {
  nome: '004_criar_pedido_cupons',

  up(banco) {
    banco.exec(`
      CREATE TABLE pedido_cupons (
        pedido_id      INTEGER NOT NULL REFERENCES pedidos (id) ON DELETE CASCADE,
        cupom_id       INTEGER NOT NULL REFERENCES cupons (id) ON DELETE RESTRICT,
        codigo         TEXT    NOT NULL,
        ordem          INTEGER NOT NULL,
        valor_desconto REAL,
        PRIMARY KEY (pedido_id, cupom_id)
      );
    `);
  },

  down(banco) {
    banco.exec('DROP TABLE pedido_cupons;');
  },
};
