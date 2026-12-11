import {
  listarProdutos,
  buscarProdutoPorId,
  criarProduto,
  atualizarProduto,
  excluirProduto,
} from '../services/produtoService.js';

function responder(res, resultado) {
  const { status, ...payload } = resultado;
  return res.status(status).json(payload.ok ? payload : { erros: payload.erros });
}

function obterVendedorId(req) {
  return req.usuario?.vendedorId;
}

export const produtoController = {
  async listar(req, res, next) {
    try {
      const resultado = await listarProdutos(req.queryValidada ?? req.query);
      return responder(res, resultado);
    } catch (erro) {
      return next(erro);
    }
  },

  async obter(req, res, next) {
    try {
      const resultado = await buscarProdutoPorId(req.params.id);
      return responder(res, resultado);
    } catch (erro) {
      return next(erro);
    }
  },

  async criar(req, res, next) {
    try {
      const vendedorAutenticadoId = obterVendedorId(req);
      const resultado = await criarProduto(req.body, { vendedorAutenticadoId });
      return responder(res, resultado);
    } catch (erro) {
      return next(erro);
    }
  },

  async atualizar(req, res, next) {
    try {
      const vendedorAutenticadoId = obterVendedorId(req);
      const resultado = await atualizarProduto(req.params.id, req.body, {
        vendedorAutenticadoId,
      });
      return responder(res, resultado);
    } catch (erro) {
      return next(erro);
    }
  },

  async excluir(req, res, next) {
    try {
      const vendedorAutenticadoId = obterVendedorId(req);
      const resultado = await excluirProduto(req.params.id, {
        vendedorAutenticadoId,
      });
      return responder(res, resultado);
    } catch (erro) {
      return next(erro);
    }
  },
};

export function criarProdutoController() {
  return produtoController;
}