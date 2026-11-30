// Model da tabela `cupons`.
//
// Faz a ponte entre a linha do banco (snake_case, datas em texto, 0/1)
// e a classe de domínio CupomDesconto (que guarda as regras do cupom).
import { CupomDesconto } from '../../models/CupomDesconto.js';
import { agoraIso } from '../conexao.js';

// Exportada para o PedidoCupomModel reaproveitar no JOIN com `cupons`.
export const paraDominio = (linha) => new CupomDesconto({
  codigo: linha.codigo,
  tipo: linha.tipo,
  valor: linha.valor,
  validade: new Date(linha.validade),
  valorMinimo: linha.valor_minimo,
  cumulativo: linha.cumulativo === 1,
});

const paraRegistro = (linha) => (linha ? { id: linha.id, modelo: paraDominio(linha) } : null);

const paraColunas = (cupom) => [
  cupom.codigo,
  cupom.tipo,
  cupom.valor,
  new Date(cupom.validade).toISOString(),
  cupom.valorMinimo,
  cupom.cumulativo ? 1 : 0,
];

export class CupomModel {
  #banco;

  constructor(banco) {
    this.#banco = banco;
  }

  // Recebe um CupomDesconto já validado e devolve o id gerado.
  criar(cupom) {
    const agora = agoraIso();
    const { lastInsertRowid } = this.#banco.prepare(`
      INSERT INTO cupons (codigo, tipo, valor, validade, valor_minimo, cumulativo, criado_em, atualizado_em)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(...paraColunas(cupom), agora, agora);
    return Number(lastInsertRowid);
  }

  // Usado pelo seed: não duplica se o código já existir no banco.
  criarSeNaoExistir(cupom) {
    const agora = agoraIso();
    this.#banco.prepare(`
      INSERT OR IGNORE INTO cupons (codigo, tipo, valor, validade, valor_minimo, cumulativo, criado_em, atualizado_em)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(...paraColunas(cupom), agora, agora);
  }

  listar() {
    return this.#banco.prepare('SELECT * FROM cupons ORDER BY id').all().map(paraRegistro);
  }

  buscarPorId(id) {
    return paraRegistro(this.#banco.prepare('SELECT * FROM cupons WHERE id = ?').get(id));
  }

  buscarPorCodigo(codigo) {
    return paraRegistro(this.#banco.prepare('SELECT * FROM cupons WHERE codigo = ?').get(codigo));
  }

  atualizar(id, cupom) {
    this.#banco.prepare(`
      UPDATE cupons
         SET codigo = ?, tipo = ?, valor = ?, validade = ?, valor_minimo = ?, cumulativo = ?, atualizado_em = ?
       WHERE id = ?
    `).run(...paraColunas(cupom), agoraIso(), id);
  }

  // Relacionamento: um cupom pode estar em vários pedidos (pedido_cupons).
  estaEmUso(id) {
    return Boolean(this.#banco.prepare('SELECT 1 FROM pedido_cupons WHERE cupom_id = ? LIMIT 1').get(id));
  }

  excluir(id) {
    return this.#banco.prepare('DELETE FROM cupons WHERE id = ?').run(id).changes > 0;
  }
}
