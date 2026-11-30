// Migration 002: tabela de pedidos.
//
// cliente_id não tem REFERENCES porque os clientes ainda vivem em memória
// (no Marketplace). Quando a tabela de clientes existir, basta uma nova
// migration adicionando a chave estrangeira.
//
// regiao_entrega é uma "foto" da região do cliente no momento do pedido:
// se o cliente mudar de endereço depois, o frete do pedido não muda.
//
// Os valores (subtotal, total etc.) ficam vazios enquanto o pedido está
// aberto e são gravados na confirmação, congelando o que o cliente pagou.
export default {
  nome: '002_criar_pedidos',

  up(banco) {
    banco.exec(`
      CREATE TABLE pedidos (
        id                   INTEGER PRIMARY KEY AUTOINCREMENT,
        cliente_id           INTEGER NOT NULL,
        regiao_entrega       TEXT    NOT NULL,
        status               TEXT    NOT NULL DEFAULT 'aberto'
                                     CHECK (status IN ('aberto', 'confirmado', 'cancelado')),
        subtotal             REAL,
        desconto_total       REAL,
        frete                REAL,
        total                REAL CHECK (total IS NULL OR total >= 0),
        tributos_aproximados REAL,
        comissao_total       REAL,
        criado_em            TEXT    NOT NULL,
        atualizado_em        TEXT    NOT NULL,
        confirmado_em        TEXT,
        cancelado_em         TEXT
      );

      CREATE INDEX idx_pedidos_cliente ON pedidos (cliente_id);
      CREATE INDEX idx_pedidos_status  ON pedidos (status);
    `);
  },

  down(banco) {
    banco.exec('DROP TABLE pedidos;');
  },
};
