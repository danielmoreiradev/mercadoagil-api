// Migration 005: repasse de cada vendedor em cada pedido confirmado.
//
// Gravar o repasse na confirmação congela a comissão vigente naquele dia.
// Se a taxa de comissão mudar em regras.js, os pedidos antigos continuam
// mostrando o valor que de fato foi combinado com o vendedor.
export default {
  nome: '005_criar_repasses_pedido',

  up(banco) {
    banco.exec(`
      CREATE TABLE repasses_pedido (
        pedido_id     INTEGER NOT NULL REFERENCES pedidos (id) ON DELETE CASCADE,
        vendedor_id   INTEGER NOT NULL,
        valor_bruto   REAL    NOT NULL,
        comissao      REAL    NOT NULL,
        valor_repasse REAL    NOT NULL,
        PRIMARY KEY (pedido_id, vendedor_id)
      );
    `);
  },

  down(banco) {
    banco.exec('DROP TABLE repasses_pedido;');
  },
};
