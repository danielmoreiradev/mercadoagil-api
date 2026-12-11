import * as produtoService from '../services/produtoService.js';

// O controller só recebe e responde. Erros com status viram { erros: [...] };
// qualquer outro erro vai para o middleware de erros (next).
function tratarErro(erro, res, next) {
  if (erro.status) {
    return res.status(erro.status).json({ erros: [erro.message] });
  }
  return next(erro);
}

export function criarProdutoController() {
  return {
    async listar(req, res, next) {
      try {
        const resultado = await produtoService.listar(req.queryValidada ?? req.query);
        return res.status(200).json(resultado);
      } catch (erro) {
        return tratarErro(erro, res, next);
      }
    },

    async obter(req, res, next) {
      try {
        const resultado = await produtoService.buscar(req.params.id);
        return res.status(200).json(resultado);
      } catch (erro) {
        return tratarErro(erro, res, next);
      }
    },

    async criar(req, res, next) {
      try {
        const resultado = await produtoService.criar(req.body, req.usuario);
        return res.status(201).json(resultado);
      } catch (erro) {
        return tratarErro(erro, res, next);
      }
    },

    async atualizar(req, res, next) {
      try {
        const resultado = await produtoService.alterar(req.params.id, req.body, req.usuario);
        return res.status(200).json(resultado);
      } catch (erro) {
        return tratarErro(erro, res, next);
      }
    },

    async excluir(req, res, next) {
      try {
        const resultado = await produtoService.excluir(req.params.id, req.usuario);
        return res.status(200).json(resultado);
      } catch (erro) {
        return tratarErro(erro, res, next);
      }
    },
  };
}

export const produtoController = criarProdutoController();