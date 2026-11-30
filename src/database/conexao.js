// Conexão com o banco SQLite embutido no Node.js (módulo node:sqlite).
// Não precisa instalar nada: basta Node.js 22.13 ou mais novo.
//
// O DatabaseSync é síncrono, então o Marketplace, o CLI e os testes continuam
// chamando os métodos sem await, exatamente como já faziam.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// ':memory:' cria um banco temporário, que some quando o programa fecha.
// Para guardar os dados em disco, defina DB_PATH (ex.: DB_PATH=data/mercadoagil.sqlite).
export const CAMINHO_PADRAO = process.env.DB_PATH ?? ':memory:';

export function abrirBanco(caminho = CAMINHO_PADRAO) {
  if (caminho !== ':memory:') mkdirSync(dirname(caminho), { recursive: true });

  const banco = new DatabaseSync(caminho);
  // O SQLite só respeita chaves estrangeiras (REFERENCES) com esta opção ligada.
  banco.exec('PRAGMA foreign_keys = ON;');
  return banco;
}

/**
 * Executa `operacao` dentro de uma transação: ou tudo é gravado, ou nada é.
 *
 * Desfaz (ROLLBACK) em dois casos:
 *   - a operação lança um erro (o erro continua subindo);
 *   - a operação devolve { ok: false } (padrão de resposta do projeto).
 */
export function transacao(banco, operacao) {
  banco.exec('BEGIN');
  try {
    const resultado = operacao();
    banco.exec(resultado?.ok === false ? 'ROLLBACK' : 'COMMIT');
    return resultado;
  } catch (falha) {
    banco.exec('ROLLBACK');
    throw falha;
  }
}

// Data/hora atual no formato ISO (ex.: 2026-12-05T14:30:00.000Z).
export const agoraIso = () => new Date().toISOString();
