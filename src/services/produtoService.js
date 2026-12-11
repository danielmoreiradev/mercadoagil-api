import { Op } from 'sequelize';
import { sequelize } from '../config/db.js';
import { Produto, Categoria, Vendedor, ItemPedido, Pedido } from '../models/index.js';
import { intervalo } from '../schemas/comuns.js';
import { exigir } from '../utils/erro-http.js';

const incluir = [
  { model: Categoria, as: 'categoria', attributes: ['id', 'nome'] },
  { model: Vendedor, as: 'vendedor', attributes: ['id', 'nomeLoja'] },
];

export const saidaProduto = (produto) => {
  const { ativo, ...dados } = produto.toJSON();
  return { ...dados, preco: Number(dados.preco).toFixed(2) };
};

// Descobre o vendedor do usuário logado. Quem não tem perfil de vendedor recebe 403.
function vendedorIdDoUsuario(usuario) {
  const vendedorId = usuario?.vendedor?.id ?? usuario?.vendedorId;
  exigir(vendedorId, 403, 'Usuário não possui perfil de vendedor.');
  return vendedorId;
}

// Regra de dono, usada por alterar e excluir: 404 se não existe, 403 se é de outro vendedor.
async function buscarProdutoDoDono(id, usuario, transaction) {
  const vendedorId = vendedorIdDoUsuario(usuario);
  const produto = await Produto.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  exigir(produto?.ativo, 404, 'Produto não encontrado.');
  exigir(produto.vendedorId === vendedorId, 403, 'Somente o vendedor dono pode alterar este produto.');
  return produto;
}

export async function listar(query) {
  const where = { ativo: true };
  if (query.busca) where.nome = { [Op.iLike]: `%${query.busca}%` };
  if (query.categoriaId) where.categoriaId = query.categoriaId;
  if (query.vendedorId) where.vendedorId = query.vendedorId;
  const { rows, count } = await Produto.findAndCountAll({
    where,
    include: incluir,
    ...intervalo(query),
    order: [['id', 'ASC']],
  });
  return { dados: rows.map(saidaProduto), total: count, pagina: query.pagina, limite: query.limite };
}

export async function buscar(id) {
  const produto = await Produto.findOne({ where: { id, ativo: true }, include: incluir });
  exigir(produto, 404, 'Produto não encontrado.');
  return saidaProduto(produto);
}

export async function criar(dados, usuario) {
  // o vendedor vem do TOKEN, nunca do corpo da requisição
  const vendedorId = vendedorIdDoUsuario(usuario);
  const { vendedorId: _ignorado, ativo: _ativo, ...permitidos } = dados; // rest: descarta campos proibidos
  exigir(await Categoria.findByPk(permitidos.categoriaId), 404, 'Categoria não encontrada.');
  const produto = await Produto.create({ ...permitidos, vendedorId });
  return buscar(produto.id);
}

export async function alterar(id, dados, usuario) {
  // o vendedor dono nunca muda
  const { vendedorId: _ignorado, ativo: _ativo, ...permitidos } = dados;
  return sequelize.transaction(async (transaction) => {
    const produto = await buscarProdutoDoDono(id, usuario, transaction);
    // só confere a categoria se ela veio no corpo (senão editar só o preço dava 404)
    if (permitidos.categoriaId !== undefined) {
      exigir(await Categoria.findByPk(permitidos.categoriaId, { transaction }), 404, 'Categoria não encontrada.');
    }
    await produto.update(permitidos, { transaction });
    return saidaProduto(produto);
  });
}

export async function excluir(id, usuario) {
  return sequelize.transaction(async (transaction) => {
    const produto = await buscarProdutoDoDono(id, usuario, transaction);
    const vinculo = await ItemPedido.findOne({
      where: { produtoId: id },
      include: [{ model: Pedido, as: 'pedido', where: { status: 'aberto' } }],
      transaction,
    });
    exigir(!vinculo, 409, 'O produto está em um pedido aberto. Conclua ou cancele o pedido antes de excluir.');
    await produto.update({ ativo: false }, { transaction });
    return { mensagem: 'Produto excluído do catálogo.' };
  });
}

export const categorias = () =>
  Categoria.findAll({ attributes: ['id', 'nome', 'aliquota', 'comissao'], order: [['id', 'ASC']] });