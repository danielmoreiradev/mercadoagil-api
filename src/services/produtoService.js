import { ForeignKeyConstraintError, Op } from 'sequelize';
import {
  ProdutoModel,
  CategoriaModel,
  VendedorModel,
} from '../models/index.js';

function serializarProduto(instancia) {
  const plain = instancia.get ? instancia.get({ plain: true }) : instancia;
  const {
    id,
    nome,
    preco,
    estoque,
    categoria_id,
    vendedor_id,
    categoria,
    vendedor,
  } = plain;

  return {
    id: Number(id),
    nome,
    preco: Number(Number(preco).toFixed(2)),
    estoque: Number(estoque),
    categoria_id: Number(categoria_id),
    vendedor_id: Number(vendedor_id),
    ...(categoria
      ? { categoria: { id: Number(categoria.id), nome: categoria.nome } }
      : {}),
    ...(vendedor
      ? { vendedor: { id: Number(vendedor.id), nome_loja: vendedor.nome_loja } }
      : {}),
  };
}

async function validarCategoriaExiste(categoriaId) {
  const categoria = await CategoriaModel.findByPk(categoriaId);
  if (!categoria) {
    return ['A categoria informada não foi encontrada.'];
  }
  return [];
}

export async function listarProdutos({ busca, categoria_id, vendedor_id } = {}) {
  const where = {};

  if (categoria_id) {
    where.categoria_id = categoria_id;
  }

  if (vendedor_id) {
    where.vendedor_id = vendedor_id;
  }

  if (busca) {
    const termo = `%${busca}%`;
    where[Op.or] = [
      { nome: { [Op.iLike]: termo } },
      { '$categoria.nome$': { [Op.iLike]: termo } },
    ];
  }

  const produtos = await ProdutoModel.findAll({
    where,
    include: [
      {
        model: CategoriaModel,
        as: 'categoria',
        attributes: ['id', 'nome'],
        required: false,
      },
      {
        model: VendedorModel,
        as: 'vendedor',
        attributes: ['id', 'nome_loja'],
        required: false,
      },
    ],
    order: [['id', 'ASC']],
  });

  return {
    ok: true,
    status: 200,
    dados: produtos.map(serializarProduto),
  };
}

export async function buscarProdutoPorId(id) {
  const produto = await ProdutoModel.findByPk(id, {
    include: [
      { model: CategoriaModel, as: 'categoria', attributes: ['id', 'nome'] },
      { model: VendedorModel, as: 'vendedor', attributes: ['id', 'nome_loja'] },
    ],
  });

  if (!produto) {
    return { ok: false, status: 404, erros: ['Produto não encontrado.'] };
  }

  return {
    ok: true,
    status: 200,
    dados: serializarProduto(produto),
  };
}

export async function criarProduto(dados, { vendedorAutenticadoId } = {}) {
  const vendedor = await VendedorModel.findByPk(vendedorAutenticadoId);
  if (!vendedor) {
    return {
      ok: false,
      status: 403,
      erros: ['Perfil de vendedor não encontrado para o usuário autenticado.'],
    };
  }

  const { nome, preco, estoque, categoria_id } = dados;
  const errosCategoria = await validarCategoriaExiste(categoria_id);

  if (errosCategoria.length > 0) {
    return { ok: false, status: 400, erros: errosCategoria };
  }

  const criado = await ProdutoModel.create({
    nome,
    preco,
    estoque,
    categoria_id,
    vendedor_id: vendedorAutenticadoId,
  });

  const completo = await ProdutoModel.findByPk(criado.id, {
    include: [
      { model: CategoriaModel, as: 'categoria', attributes: ['id', 'nome'] },
      { model: VendedorModel, as: 'vendedor', attributes: ['id', 'nome_loja'] },
    ],
  });

  return {
    ok: true,
    status: 201,
    dados: serializarProduto(completo ?? criado),
  };
}

export async function atualizarProduto(id, dados, { vendedorAutenticadoId } = {}) {
  const produto = await ProdutoModel.findByPk(id);
  if (!produto) {
    return { ok: false, status: 404, erros: ['Produto não encontrado.'] };
  }

  if (String(produto.vendedor_id) !== String(vendedorAutenticadoId)) {
    return {
      ok: false,
      status: 403,
      erros: ['Você não tem permissão para alterar produtos de outro vendedor.'],
    };
  }

  const { vendedor_id, vendedorId, ...dadosPermitidos } = dados;

  if (dadosPermitidos.categoria_id !== undefined) {
    const errosCategoria = await validarCategoriaExiste(dadosPermitidos.categoria_id);
    if (errosCategoria.length > 0) {
      return { ok: false, status: 400, erros: errosCategoria };
    }
  }

  await produto.update(dadosPermitidos);

  const atualizado = await ProdutoModel.findByPk(id, {
    include: [
      { model: CategoriaModel, as: 'categoria', attributes: ['id', 'nome'] },
      { model: VendedorModel, as: 'vendedor', attributes: ['id', 'nome_loja'] },
    ],
  });

  return {
    ok: true,
    status: 200,
    dados: serializarProduto(atualizado ?? produto),
  };
}

export async function excluirProduto(id, { vendedorAutenticadoId } = {}) {
  const produto = await ProdutoModel.findByPk(id);
  if (!produto) {
    return { ok: false, status: 404, erros: ['Produto não encontrado.'] };
  }

  if (String(produto.vendedor_id) !== String(vendedorAutenticadoId)) {
    return {
      ok: false,
      status: 403,
      erros: ['Você não tem permissão para excluir produtos de outro vendedor.'],
    };
  }

  try {
    await produto.destroy();
    return {
      ok: true,
      status: 200,
      dados: { id: Number(id), removido: true },
    };
  } catch (erro) {
    if (erro instanceof ForeignKeyConstraintError || ['23503', '23001'].includes(erro.parent?.code)) {
      return {
        ok: false,
        status: 409,
        erros: ['Não é possível excluir o produto pois ele está vinculado a pedidos.'],
      };
    }
    throw erro;
  }
}