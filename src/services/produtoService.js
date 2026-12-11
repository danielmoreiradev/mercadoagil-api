import { Op, ForeignKeyConstraintError } from 'sequelize';
import { ProdutoModel as Produto, CategoriaModel as Categoria, VendedorModel as Vendedor } from '../models/index.js';

// Erro com status HTTP. O controller transforma em resposta { erros: [...] }.
function erroHttp(status, mensagem) {
  const erro = new Error(mensagem);
  erro.status = status;
  return erro;
}

// Descobre sozinho se os campos do model são camelCase ou snake_case.
const campoVendedor = Produto.rawAttributes.vendedorId ? 'vendedorId' : 'vendedor_id';
const campoCategoria = Produto.rawAttributes.categoriaId ? 'categoriaId' : 'categoria_id';
const campoUsuario = Vendedor.rawAttributes.usuarioId ? 'usuarioId' : 'usuario_id';

// Tira do corpo o que nunca pode ser alterado (vendedor, id, ativo)
// e padroniza o nome do campo da categoria.
function limparDados(dados = {}) {
  const { vendedorId, vendedor_id, ativo, id, categoriaId, categoria_id, ...resto } = dados;
  const categoria = categoriaId ?? categoria_id;
  return categoria === undefined ? resto : { ...resto, [campoCategoria]: categoria };
}

// O token traz o USUÁRIO; o produto pertence a um VENDEDOR (1:1).
async function obterVendedorId(usuario) {
  const direto = usuario?.vendedorId ?? usuario?.vendedor?.id;
  if (direto) return direto;

  const usuarioId = usuario?.id ?? usuario?.usuarioId;
  if (usuarioId) {
    const vendedor = await Vendedor.findOne({ where: { [campoUsuario]: usuarioId } });
    if (vendedor) return vendedor.id;
  }
  throw erroHttp(403, 'Usuário não possui perfil de vendedor.');
}

// Regra de dono: 404 se não existe, 403 se é de outro vendedor.
async function buscarProdutoDoDono(id, usuario) {
  const produto = await Produto.findByPk(Number(id));
  if (!produto) throw erroHttp(404, 'Produto não encontrado.');

  const vendedorId = await obterVendedorId(usuario);
  if (Number(produto[campoVendedor]) !== Number(vendedorId)) {
    throw erroHttp(403, 'Somente o vendedor dono pode alterar este produto.');
  }
  return produto;
}

async function exigirCategoria(categoriaId) {
  const categoria = await Categoria.findByPk(Number(categoriaId));
  if (!categoria) throw erroHttp(404, 'Categoria não encontrada.');
}

const formatar = (produto) => {
  const dados = produto.toJSON();
  return { ...dados, preco: Number(dados.preco).toFixed(2) };
};

export async function listar(query = {}) {
  const where = {};
  if (query.busca) where.nome = { [Op.iLike]: `%${query.busca}%` };

  const categoria = query.categoriaId ?? query.categoria_id;
  const vendedor = query.vendedorId ?? query.vendedor_id;
  if (categoria) where[campoCategoria] = categoria;
  if (vendedor) where[campoVendedor] = vendedor;

  const produtos = await Produto.findAll({ where, order: [['id', 'ASC']] });
  return { ok: true, dados: produtos.map(formatar) };
}

export async function buscar(id) {
  const produto = await Produto.findByPk(Number(id));
  if (!produto) throw erroHttp(404, 'Produto não encontrado.');
  return { ok: true, dados: formatar(produto) };
}

export async function criar(dados, usuario) {
  // o vendedor vem do TOKEN, nunca do corpo
  const vendedorId = await obterVendedorId(usuario);
  const permitidos = limparDados(dados);
  await exigirCategoria(permitidos[campoCategoria]);

  const produto = await Produto.create({ ...permitidos, [campoVendedor]: vendedorId });
  return { ok: true, dados: formatar(produto) };
}

export async function alterar(id, dados, usuario) {
  const produto = await buscarProdutoDoDono(id, usuario);
  const permitidos = limparDados(dados);

  // só confere a categoria se ela veio no corpo
  if (permitidos[campoCategoria] !== undefined) {
    await exigirCategoria(permitidos[campoCategoria]);
  }

  await produto.update(permitidos);
  return { ok: true, dados: formatar(produto) };
}

export async function excluir(id, usuario) {
  const produto = await buscarProdutoDoDono(id, usuario);
  try {
    await produto.destroy();
  } catch (erro) {
    // produto que já está em itens_pedido não pode sumir
    if (erro instanceof ForeignKeyConstraintError) {
      throw erroHttp(409, 'Produto não pode ser excluído: está vinculado a pedidos.');
    }
    throw erro;
  }
  return { ok: true, mensagem: 'Produto excluído com sucesso.' };
}