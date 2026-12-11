import { Router } from 'express';
import { produtoController } from '../controllers/produtoController.js';
import { validar } from '../middlewares/validar.js';
import { autenticar } from '../middlewares/autenticar.js';
import { autorizar } from '../middlewares/autorizar.js';
import {
  produtoCriarSchema,
  produtoAtualizarSchema,
  produtoIdParamSchema,
  produtoListagemQuerySchema,
} from '../schemas/produtoSchema.js';

function metodoNaoPermitido(req, res) {
  return res.status(405).json({ erros: ['Método não permitido para este recurso.'] });
}

export function criarRotasProdutos() {
  const router = Router();
  // ordem: 401 (autenticar) -> 403 (papel) -> 400 (validação)
  const protegerVendedor = [autenticar, autorizar('vendedor')];

  /**
   * @openapi
   * /api/produtos:
   *   get:
   *     tags: [Produtos]
   *     summary: Lista todos os produtos (público)
   *     security: []
   *     parameters:
   *       - in: query
   *         name: busca
   *         schema: { type: string }
   *       - in: query
   *         name: categoriaId
   *         schema: { type: integer }
   *       - in: query
   *         name: vendedorId
   *         schema: { type: integer }
   *     responses:
   *       200: { description: Lista de produtos }
   *       400: { description: Parâmetros de filtro inválidos }
   */
  router.get('/', validar(produtoListagemQuerySchema, 'query'), produtoController.listar);

  /**
   * @openapi
   * /api/produtos:
   *   post:
   *     tags: [Produtos]
   *     summary: Cadastra produto para o vendedor autenticado
   *     description: O vendedor dono é obtido do token. Não envie vendedorId no corpo.
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [nome, preco, categoriaId]
   *             properties:
   *               nome: { type: string, example: Mouse Gamer }
   *               preco: { type: number, example: 120.00 }
   *               estoque: { type: integer, example: 10 }
   *               categoriaId: { type: integer, example: 1 }
   *     responses:
   *       201: { description: Produto criado }
   *       400: { description: Dados inválidos }
   *       401: { description: Não autenticado }
   *       403: { description: Apenas vendedores podem cadastrar produtos }
   *       404: { description: Categoria não encontrada }
   */
  router.post('/', ...protegerVendedor, validar(produtoCriarSchema, 'body'), produtoController.criar);

  /**
   * @openapi
   * /api/produtos/{id}:
   *   get:
   *     tags: [Produtos]
   *     summary: Busca um produto pelo ID (público)
   *     security: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: integer }
   *     responses:
   *       200: { description: Produto encontrado }
   *       400: { description: ID inválido }
   *       404: { description: Produto não encontrado }
   */
  router.get('/:id', validar(produtoIdParamSchema, 'params'), produtoController.obter);

  /**
   * @openapi
   * /api/produtos/{id}:
   *   put:
   *     tags: [Produtos]
   *     summary: Altera um produto (somente o vendedor dono)
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: integer }
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               nome: { type: string, example: Mouse Gamer Pro }
   *               preco: { type: number, example: 149.90 }
   *               estoque: { type: integer, example: 15 }
   *               categoriaId: { type: integer, example: 1 }
   *     responses:
   *       200: { description: Produto atualizado }
   *       400: { description: Dados inválidos }
   *       401: { description: Não autenticado }
   *       403: { description: Produto de outro vendedor ou usuário não é vendedor }
   *       404: { description: Produto ou categoria não encontrados }
   *   patch:
   *     tags: [Produtos]
   *     summary: Altera parcialmente um produto (somente o vendedor dono)
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: integer }
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               preco: { type: number, example: 99.90 }
   *     responses:
   *       200: { description: Produto atualizado }
   *       400: { description: Dados inválidos }
   *       401: { description: Não autenticado }
   *       403: { description: Produto de outro vendedor ou usuário não é vendedor }
   *       404: { description: Produto não encontrado }
   */
  router.put(
    '/:id',
    ...protegerVendedor,
    validar(produtoIdParamSchema, 'params'),
    validar(produtoAtualizarSchema, 'body'),
    produtoController.atualizar
  );

  router.patch(
    '/:id',
    ...protegerVendedor,
    validar(produtoIdParamSchema, 'params'),
    validar(produtoAtualizarSchema, 'body'),
    produtoController.atualizar
  );

  /**
   * @openapi
   * /api/produtos/{id}:
   *   delete:
   *     tags: [Produtos]
   *     summary: Exclui um produto (somente o vendedor dono)
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: integer }
   *     responses:
   *       200: { description: Produto excluído do catálogo }
   *       401: { description: Não autenticado }
   *       403: { description: Produto de outro vendedor ou usuário não é vendedor }
   *       404: { description: Produto não encontrado }
   *       409: { description: Produto está em pedido aberto }
   */
  router.delete(
    '/:id',
    ...protegerVendedor,
    validar(produtoIdParamSchema, 'params'),
    produtoController.excluir
  );

  router.use(metodoNaoPermitido);

  return router;
}

export const produtoRoutes = criarRotasProdutos();