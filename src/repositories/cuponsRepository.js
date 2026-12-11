// Gerenciamento de cupons com Sequelize (issue #16).
//
// Só lê e grava. As regras de entrada ficam no cupomSchema (Zod), validado
// antes de chegar aqui. Respostas no padrão do projeto:
//   { ok: true, dados } ou { ok: false, erros, motivo }
//   motivo: validacao (400) | nao_encontrado (404) | conflito (409)
import { DatabaseError, ForeignKeyConstraintError, Op, UniqueConstraintError } from 'sequelize';
import { CupomModel } from '../models/index.js';

const falha = (motivo, ...erros) => ({ ok: false, erros, motivo });

// 23503 = foreign_key_violation; 23001 = restrict_violation (ON DELETE RESTRICT)
const CODIGOS_FK_RESTRITA = new Set(['23503', '23001']);

// Linha do banco -> objeto da API. BIGINT e DECIMAL chegam como texto do driver pg.
export function paraCupom(cupom) {
  return {
    id: Number(cupom.id),
    codigo: cupom.codigo,
    tipo: cupom.tipo,
    valor: Number(cupom.valor),
    validade: cupom.valido_ate,
    valorMinimo: Number(cupom.valor_minimo_pedido),
    cumulativo: cupom.cumulativo,
    ativo: cupom.ativo,
  };
}

// Escapa % e _ para a busca por trecho não virar curinga.
const escaparLike = (texto) => texto.replace(/[\\%_]/g, '\\$&');

export async function listarCupons({ busca } = {}) {
  const where = busca
    ? { codigo: { [Op.iLike]: `%${escaparLike(busca.trim())}%` } }
    : {};

  const cupons = await CupomModel.findAll({ where, order: [['id', 'ASC']] });
  return { ok: true, dados: cupons.map(paraCupom) };
}

export async function buscarCupom(id) {
  const cupom = await CupomModel.findByPk(id);
  if (!cupom) return falha('nao_encontrado', 'Cupom não encontrado.');
  return { ok: true, dados: paraCupom(cupom) };
}

// `dados` já chegou validado pelo cupomSchema (camelCase, validade como Date).
export async function criarCupom(dados) {
  try {
    const cupom = await CupomModel.create({
      codigo: dados.codigo,
      tipo: dados.tipo,
      valor: dados.valor,
      valido_ate: dados.validade,
      valor_minimo_pedido: dados.valorMinimo,
      cumulativo: dados.cumulativo,
    });
    return { ok: true, dados: paraCupom(cupom) };
  } catch (erro) {
    if (erro instanceof UniqueConstraintError) {
      return falha('conflito', 'Já existe um cupom cadastrado com esse código.');
    }
    // ex.: valor acima de DECIMAL(12,2) ou código acima de 50 caracteres
    if (erro instanceof DatabaseError) {
      return falha('validacao', 'Os dados do cupom estão fora dos limites aceitos pelo banco.');
    }
    throw erro;
  }
}

export async function excluirCupom(id) {
  const cupom = await CupomModel.findByPk(id);
  if (!cupom) return falha('nao_encontrado', 'Cupom não encontrado.');

  const removido = paraCupom(cupom);
  try {
    await cupom.destroy();
  } catch (erro) {
    // pedidos_cupons usa ON DELETE RESTRICT: cupom já usado em pedido fica preservado.
    // O Postgres devolve 23001 (restrict_violation) nesse caso; 23503 é a FK comum.
    if (erro instanceof ForeignKeyConstraintError || CODIGOS_FK_RESTRITA.has(erro.parent?.code)) {
      return falha('conflito', 'Cupom já foi usado em pedido e não pode ser excluído.');
    }
    throw erro;
  }
  return { ok: true, dados: removido };
}
