// Migration 001: tabela de cupons de desconto.
// As regras (tipo válido, valor >= 0) também ficam no banco como CHECK,
// para que nenhum dado inválido entre nem por fora do Zod.
export default {
  nome: '001_criar_cupons',

  up(banco) {
    banco.exec(`
      CREATE TABLE cupons (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        codigo        TEXT    NOT NULL UNIQUE,
        tipo          TEXT    NOT NULL CHECK (tipo IN ('percentual', 'fixo', 'frete')),
        valor         REAL    NOT NULL CHECK (valor >= 0),
        validade      TEXT    NOT NULL,
        valor_minimo  REAL    NOT NULL DEFAULT 0 CHECK (valor_minimo >= 0),
        cumulativo    INTEGER NOT NULL DEFAULT 1 CHECK (cumulativo IN (0, 1)),
        criado_em     TEXT    NOT NULL,
        atualizado_em TEXT    NOT NULL
      );
    `);
  },

  down(banco) {
    banco.exec('DROP TABLE cupons;');
  },
};
