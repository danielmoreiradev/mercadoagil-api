// Executor de migrations.
//
// Guarda na tabela `migracoes` o nome de cada migration já aplicada.
// Assim, rodar migrar() várias vezes é seguro: só o que falta é executado.
import { agoraIso, transacao } from './conexao.js';
import { migrations as todas } from './migrations/index.js';

function prepararControle(banco) {
  banco.exec(`
    CREATE TABLE IF NOT EXISTS migracoes (
      nome         TEXT PRIMARY KEY,
      executada_em TEXT NOT NULL
    );
  `);
}

const aplicadas = (banco) =>
  banco.prepare('SELECT nome FROM migracoes ORDER BY rowid').all().map(({ nome }) => nome);

// Aplica as migrations pendentes, cada uma na sua transação.
// Devolve a lista de nomes aplicados agora (vazia se já estava tudo em dia).
export function migrar(banco, migrations = todas) {
  prepararControle(banco);
  const feitas = new Set(aplicadas(banco));
  const pendentes = migrations.filter(({ nome }) => !feitas.has(nome));

  pendentes.forEach((migration) =>
    transacao(banco, () => {
      migration.up(banco);
      banco.prepare('INSERT INTO migracoes (nome, executada_em) VALUES (?, ?)')
        .run(migration.nome, agoraIso());
    })
  );

  return pendentes.map(({ nome }) => nome);
}

// Desfaz a última migration aplicada (rollback). Devolve o nome ou null.
export function desfazerUltima(banco, migrations = todas) {
  prepararControle(banco);
  const ultima = aplicadas(banco).at(-1);
  if (!ultima) return null;

  const migration = migrations.find(({ nome }) => nome === ultima);
  if (!migration) throw new Error(`Migration ${ultima} não encontrada na lista.`);

  transacao(banco, () => {
    migration.down(banco);
    banco.prepare('DELETE FROM migracoes WHERE nome = ?').run(ultima);
  });
  return ultima;
}
