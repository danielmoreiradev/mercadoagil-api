import * as produtoService from '../services/produtoService.js';

// O controlador só recebe e responde. Toda regra fica no service.
// Qualquer erro vai para o middleware de erros via next().
export function criarProdutoController() {
  return {
    async listar(req, res, next) {
      try {
        const resultado = await produtoService.listar(req.queryValidada ?? req.query);
        return res.status(200).json(resultado);
      } catch (erro) {
        return next(erro);
      }
    },

    async obter(req, res, next) {
      try {
        const produto = await produtoService.buscar(req.params.id);
        return res.status(200).json(produto);
      } catch (erro) {
        return next(erro);
      }
    },

    async criar(req, res, next) {
      try {
        const produto = await produtoService.criar(req.body, req.usuario);
        return res.status(201).json(produto);
      } catch (erro) {
        return next(erro);
      }
    },

    async atualizar(req, res, next) {
      try {
        const produto = await produtoService.alterar(req.params.id, req.body, req.usuario);
        return res.status(200).json(produto);
      } catch (erro) {
        return next(erro);
      }
    },

    async excluir(req, res, next) {
      try {
        const resultado = await produtoService.excluir(req.params.id, req.usuario);
        return res.status(200).json(resultado);
      } catch (erro) {
        return next(erro);
      }
    },
  };
}

export const produtoController = criarProdutoController();