// Script de linha de comando para as migrations.
//
//   npm run db:migrate    aplica as migrations pendentes
//   npm run db:rollback   desfaz a última migration
//
// O arquivo do banco vem de DB_PATH (padrão: data/mercadoagil.sqlite).
import { abrirBanco } from './conexao.js';
import { desfazerUltima, migrar } from './migrador.js';

const caminho = process.env.DB_PATH ?? 'data/mercadoagil.sqlite';
const banco = abrirBanco(caminho);

try {
  if (process.argv.includes('--desfazer')) {
    const nome = desfazerUltima(banco);
    console.log(nome ? `Desfeita: ${nome}` : 'Nenhuma migration para desfazer.');
  } else {
    const nomes = migrar(banco);
    console.log(nomes.length ? `Aplicadas:\n - ${nomes.join('\n - ')}` : 'Banco já está atualizado.');
  }
  console.log(`Banco: ${caminho}`);
} finally {
  banco.close();
}
