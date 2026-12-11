// Persistência de pedidos com Sequelize (PostgreSQL).
//
// Este arquivo só lê e grava. Quem DECIDE os valores (descontos, frete, total)
// continua sendo a classe de domínio Pedido; veja services/pedidosCalculo.js.
//
// O que fica aqui por ser responsabilidade do banco:
//   - copiar o PREÇO DA COMPRA do produto para o item;
//   - confirmar e cancelar em TRANSAÇÃO, com bloqueio de linha (FOR UPDATE),
//     para o estoque "tudo ou nada" valer mesmo com dois pedidos ao mesmo tempo;
//   - impedir mudanças em pedido que não está aberto (valores já congelados).
//
// Respostas no padrão do projeto: { ok: true, dados } ou { ok: false, erros, motivo }.
// motivo: validacao (400) | nao_encontrado (404) | conflito (409).
import { UniqueConstraintError } from 'sequelize';
import {
  sequelize,
  CategoriaModel,
  ClienteModel,
  CupomModel,
  ItemPedidoModel,
  PedidoCupomModel,
  PedidoModel,
  ProdutoModel,
  RegiaoModel,
} from '../models/index.js';

const falha = (motivo, ...erros) => ({ ok: false, erros, motivo });

// Tudo o que um pedido precisa para ser exibido ou calculado.
// O CPF do cliente nunca é carregado (LGPD).
const INCLUDE_COMPLETO = [
  {
    model: ClienteModel,
    as: 'cliente',
    attributes: ['id', 'nome'],
    include: [{ model: RegiaoModel, as: 'regiao', attributes: ['nome'] }],
  },
  {
    model: ItemPedidoModel,
    as: 'itens',
    include: [{
      model: ProdutoModel,
      as: 'produto',
      attributes: ['id', 'nome', 'vendedor_id'],
      include: [{ model: CategoriaModel, as: 'categoria', attributes: ['nome'] }],
    }],
  },
  {
    model: PedidoCupomModel,
    as: 'vinculosCupons',
    include: [{ model: CupomModel, as: 'cupom' }],
  },
];

const ORDEM_COMPLETA = [
  [{ model: ItemPedidoModel, as: 'itens' }, 'id', 'ASC'],
  [{ model: PedidoCupomModel, as: 'vinculosCupons' }, 'cupom_id', 'ASC'],
];

// Cupom do Sequelize -> objeto simples (usado aqui e pelo pedidosService).
export const cupomParaObjeto = (cupom) => ({
  id: Number(cupom.id),
  codigo: cupom.codigo,
  tipo: cupom.tipo,
  valor: Number(cupom.valor),
  validade: cupom.valido_ate,
  valorMinimo: Number(cupom.valor_minimo_pedido),
  cumulativo: cupom.cumulativo,
  ativo: cupom.ativo,
});

// Linha do Sequelize -> objeto simples, no formato que a classe Pedido usa.
// BIGINT e DECIMAL chegam como texto do driver pg: convertidos para número aqui.
function paraObjeto(pedido) {
  return {
    id: Number(pedido.id),
    clienteId: Number(pedido.cliente_id),
    regiao: pedido.cliente.regiao.nome.toLowerCase(), // 'Nordeste' -> 'nordeste' (chave de regras.js)
    status: pedido.status,
    subtotal: pedido.subtotal,
    descontos: pedido.descontos,
    frete: pedido.frete,
    total: pedido.total,
    criadoEm: pedido.criado_em,
    atualizadoEm: pedido.atualizado_em,
    itens: pedido.itens.map((item) => ({
      produtoId: Number(item.produto_id),
      nome: item.produto.nome,
      categoria: item.produto.categoria.nome,
      vendedorId: Number(item.produto.vendedor_id),
      quantidade: item.quantidade,
      precoUnitario: item.preco_unitario,
    })),
    cupons: pedido.vinculosCupons.map(({ cupom, valor_desconto_aplicado: valorDescontoAplicado }) => ({
      ...cupomParaObjeto(cupom),
      valorDescontoAplicado,
    })),
  };
}

// Soma quantidades do mesmo produto: [{1,2},{1,1}] -> Map { 1 => 3 }
const agruparPorProduto = (itens) =>
  itens.reduce(
    (mapa, { produtoId, quantidade }) => mapa.set(Number(produtoId), (mapa.get(Number(produtoId)) ?? 0) + quantidade),
    new Map()
  );

// Bloqueia o pedido até o fim da transação e confere se ele pode mudar.
async function travarPedido(pedidoId, transaction) {
  const pedido = await PedidoModel.findByPk(pedidoId, { transaction, lock: transaction.LOCK.UPDATE });
  return pedido ?? null;
}

const exigirAberto = (pedido) =>
  pedido.status === 'aberto'
    ? null
    : falha('conflito', `O pedido está ${pedido.status} e não aceita mudanças.`);

// ---------- Consultas ----------

export async function buscarPedido(pedidoId, { transaction } = {}) {
  const pedido = await PedidoModel.findByPk(pedidoId, {
    include: INCLUDE_COMPLETO,
    order: ORDEM_COMPLETA,
    transaction,
  });
  return pedido ? paraObjeto(pedido) : null;
}

// Filtros opcionais: { clienteId, status }. Sem clienteId, lista todos (uso do admin).
export async function listarPedidos({ clienteId, status } = {}) {
  const where = {
    ...(clienteId !== undefined && { cliente_id: clienteId }),
    ...(status !== undefined && { status }),
  };
  const pedidos = await PedidoModel.findAll({
    where,
    include: INCLUDE_COMPLETO,
    order: [['id', 'ASC'], ...ORDEM_COMPLETA],
  });
  return pedidos.map(paraObjeto);
}

// ---------- Criação e alterações (pedido aberto) ----------

/**
 * Cria o pedido ABERTO com seus itens. O preço de cada item vem do cadastro
 * do produto (nunca do cliente) e fica gravado como preço da compra.
 */
export async function criarPedido({ clienteId, itens }) {
  const resultado = await sequelize.transaction(async (transaction) => {
    const cliente = await ClienteModel.findByPk(clienteId, { attributes: ['id'], transaction });
    if (!cliente) return falha('nao_encontrado', 'O cliente informado não foi encontrado.');

    const quantidades = agruparPorProduto(itens);
    const produtos = await ProdutoModel.findAll({
      where: { id: [...quantidades.keys()] },
      attributes: ['id', 'preco'],
      transaction,
    });
    const precos = new Map(produtos.map(({ id, preco }) => [Number(id), preco]));
    const ausentes = [...quantidades.keys()].filter((id) => !precos.has(id));
    if (ausentes.length) return falha('nao_encontrado', ...ausentes.map((id) => `Produto ${id} não encontrado.`));

    const pedido = await PedidoModel.create({ cliente_id: clienteId }, { transaction });
    await ItemPedidoModel.bulkCreate(
      [...quantidades].map(([produtoId, quantidade]) => ({
        pedido_id: pedido.id,
        produto_id: produtoId,
        quantidade,
        preco_unitario: precos.get(produtoId), // preço da compra
      })),
      { transaction }
    );
    return { ok: true, dados: { id: Number(pedido.id) } };
  });

  return resultado.ok ? { ok: true, dados: await buscarPedido(resultado.dados.id) } : resultado;
}

// Adiciona um item; se o produto já estiver no pedido, soma a quantidade e mantém o preço original.
export async function adicionarItem(pedidoId, { produtoId, quantidade }) {
  const resultado = await sequelize.transaction(async (transaction) => {
    const pedido = await travarPedido(pedidoId, transaction);
    if (!pedido) return falha('nao_encontrado', 'Pedido não encontrado.');
    const bloqueio = exigirAberto(pedido);
    if (bloqueio) return bloqueio;

    const produto = await ProdutoModel.findByPk(produtoId, { attributes: ['id', 'preco'], transaction });
    if (!produto) return falha('nao_encontrado', `Produto ${produtoId} não encontrado.`);

    const existente = await ItemPedidoModel.findOne({
      where: { pedido_id: pedidoId, produto_id: produtoId },
      transaction,
    });
    if (existente) {
      await existente.increment('quantidade', { by: quantidade, transaction });
    } else {
      await ItemPedidoModel.create(
        { pedido_id: pedidoId, produto_id: produtoId, quantidade, preco_unitario: produto.preco },
        { transaction }
      );
    }
    await pedido.update({ atualizado_em: new Date() }, { transaction });
    return { ok: true };
  });

  return resultado.ok ? { ok: true, dados: await buscarPedido(pedidoId) } : resultado;
}

// Liga o cupom ao pedido. As regras do cupom (vencido, mínimo, limite de 2...)
// são conferidas ANTES pela classe Pedido; aqui só se grava o vínculo.
export async function vincularCupom(pedidoId, cupomId) {
  const resultado = await sequelize.transaction(async (transaction) => {
    const pedido = await travarPedido(pedidoId, transaction);
    if (!pedido) return falha('nao_encontrado', 'Pedido não encontrado.');
    const bloqueio = exigirAberto(pedido);
    if (bloqueio) return bloqueio;

    try {
      await PedidoCupomModel.create({ pedido_id: pedidoId, cupom_id: cupomId }, { transaction });
    } catch (erro) {
      if (erro instanceof UniqueConstraintError) return falha('conflito', 'Este cupom já foi aplicado ao pedido.');
      throw erro;
    }
    await pedido.update({ atualizado_em: new Date() }, { transaction });
    return { ok: true };
  });

  return resultado.ok ? { ok: true, dados: await buscarPedido(pedidoId) } : resultado;
}

// ---------- Mudanças de status ----------

/**
 * Confirma o pedido numa única transação:
 *   1. trava o pedido e confere se está aberto;
 *   2. trava os produtos (em ordem de id, para evitar deadlock) e confere o
 *      estoque de TODOS os itens. Se faltar qualquer um, lista todas as faltas
 *      e não altera nada;
 *   3. dá baixa no estoque, grava os valores calculados e o desconto de cada cupom.
 *
 * @param {number} pedidoId
 * @param {{ subtotal, descontos, frete, total, descontosPorCupom?: {codigo, valor}[] }} valores
 *        calculados pela classe Pedido (services/pedidosCalculo.js)
 */
export async function confirmarPedido(pedidoId, { subtotal, descontos, frete, total, descontosPorCupom = [] }) {
  const resultado = await sequelize.transaction(async (transaction) => {
    const pedido = await travarPedido(pedidoId, transaction);
    if (!pedido) return falha('nao_encontrado', 'Pedido não encontrado.');
    if (pedido.status !== 'aberto') {
      return falha('conflito', `O pedido está ${pedido.status} e não pode ser confirmado.`);
    }

    const itens = await ItemPedidoModel.findAll({ where: { pedido_id: pedidoId }, transaction });
    if (itens.length === 0) return falha('validacao', 'Não dá para confirmar um pedido sem itens.');

    const quantidades = agruparPorProduto(itens.map((i) => ({ produtoId: i.produto_id, quantidade: i.quantidade })));
    const produtos = await ProdutoModel.findAll({
      where: { id: [...quantidades.keys()] },
      order: [['id', 'ASC']],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    // tudo ou nada: junta TODAS as faltas antes de decidir
    const faltas = produtos
      .filter((produto) => produto.estoque < quantidades.get(Number(produto.id)))
      .map((produto) =>
        `Estoque insuficiente: ${produto.nome} (pedido ${quantidades.get(Number(produto.id))}, disponível ${produto.estoque})`
      );
    if (faltas.length) return falha('conflito', ...faltas);

    for (const produto of produtos) {
      await produto.decrement('estoque', { by: quantidades.get(Number(produto.id)), transaction });
    }

    await pedido.update(
      { status: 'confirmado', subtotal, descontos, frete, total, atualizado_em: new Date() },
      { transaction }
    );

    if (descontosPorCupom.length) {
      const vinculos = await PedidoCupomModel.findAll({
        where: { pedido_id: pedidoId },
        include: [{ model: CupomModel, as: 'cupom', attributes: ['codigo'] }],
        transaction,
      });
      for (const vinculo of vinculos) {
        const aplicado = descontosPorCupom.find(({ codigo }) => codigo === vinculo.cupom.codigo);
        if (aplicado) await vinculo.update({ valor_desconto_aplicado: aplicado.valor }, { transaction });
      }
    }
    return { ok: true };
  });

  return resultado.ok ? { ok: true, dados: await buscarPedido(pedidoId) } : resultado;
}

/**
 * Cancela o pedido. Se ele estava confirmado, devolve os itens ao estoque.
 * O bloqueio do pedido evita devolução duplicada em dois cancelamentos simultâneos.
 */
export async function cancelarPedido(pedidoId) {
  const resultado = await sequelize.transaction(async (transaction) => {
    const pedido = await travarPedido(pedidoId, transaction);
    if (!pedido) return falha('nao_encontrado', 'Pedido não encontrado.');
    if (pedido.status === 'cancelado') return falha('conflito', 'O pedido já está cancelado.');

    const estoqueDevolvido = pedido.status === 'confirmado';
    if (estoqueDevolvido) {
      const itens = await ItemPedidoModel.findAll({ where: { pedido_id: pedidoId }, transaction });
      for (const [produtoId, quantidade] of agruparPorProduto(
        itens.map((i) => ({ produtoId: i.produto_id, quantidade: i.quantidade }))
      )) {
        await ProdutoModel.increment('estoque', { by: quantidade, where: { id: produtoId }, transaction });
      }
    }

    await pedido.update({ status: 'cancelado', atualizado_em: new Date() }, { transaction });
    return { ok: true, dados: { estoqueDevolvido } };
  });

  if (!resultado.ok) return resultado;
  return { ok: true, dados: { ...(await buscarPedido(pedidoId)), estoqueDevolvido: resultado.dados.estoqueDevolvido } };
}
