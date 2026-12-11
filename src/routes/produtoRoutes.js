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
  return res.status(405).json({
    erros: ['Método não permitido para este recurso.'],
  });
}

/**
 * @openapi
 * components:
 *   schemas:
 *     CamposProduto:
 *       type: object
 *       additionalProperties: false
 *       properties:
 *         nome: { type: string, minLength: 2, maxLength: 150 }
 *         preco: { type: number, minimum: 0.01, maximum: 99999999.99, multipleOf: 0.01 }
 *         estoque: { type: integer, minimum: 0, maximum: 2147483647 }
 *         categoria_id: { type: integer, minimum: 1 }
 * /api/produtos:
 *   get:
 *     tags: [Produtos]
 *     summary: Lista os produtos do catálogo
 *     security: []
 *     parameters:
 *       - { in: query, name: busca, schema: { type: string } }
 *       - { in: query, name: categoria_id, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: vendedor_id, schema: { type: integer, minimum: 1 } }
 *     responses:
 *       200: { description: Produtos encontrados no banco }
 *       400: { description: Filtro inválido }
 *   post:
 *     tags: [Produtos]
 *     summary: Cadastra um produto para o vendedor autenticado
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             allOf:
 *               - $ref: '#/components/schemas/CamposProduto'
 *               - required: [nome, preco, categoria_id]
 *           example: { nome: 'Produto de teste', preco: 25.5, estoque: 5, categoria_id: 1 }
 *     responses:
 *       201: { description: Produto cadastrado }
 *       400: { description: Dados inválidos ou categoria inexistente }
 *       401: { description: Sessão ausente ou inválida }
 *       403: { description: Operação exclusiva de vendedor }
 * /api/produtos/{id}:
 *   parameters:
 *     - { in: path, name: id, required: true, schema: { type: integer, minimum: 1 } }
 *   get:
 *     tags: [Produtos]
 *     summary: Consulta um produto pelo ID
 *     security: []
 *     responses:
 *       200: { description: Produto encontrado }
 *       400: { description: ID inválido }
 *       404: { description: Produto inexistente }
 *   put:
 *     tags: [Produtos]
 *     summary: Atualiza os campos enviados pelo vendedor dono
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             allOf:
 *               - $ref: '#/components/schemas/CamposProduto'
 *               - minProperties: 1
 *           example: { estoque: 10 }
 *     responses:
 *       200: { description: Produto atualizado }
 *       400: { description: Dados inválidos ou categoria inexistente }
 *       401: { description: Sessão ausente ou inválida }
 *       403: { description: Operação exclusiva do vendedor dono }
 *       404: { description: Produto inexistente }
 *   patch:
 *     tags: [Produtos]
 *     summary: Atualiza parcialmente um produto do vendedor dono
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             allOf:
 *               - $ref: '#/components/schemas/CamposProduto'
 *               - minProperties: 1
 *           example: { estoque: 10 }
 *     responses:
 *       200: { description: Produto atualizado }
 *       400: { description: Dados inválidos ou categoria inexistente }
 *       401: { description: Sessão ausente ou inválida }
 *       403: { description: Operação exclusiva do vendedor dono }
 *       404: { description: Produto inexistente }
 *   delete:
 *     tags: [Produtos]
 *     summary: Exclui um produto do vendedor dono
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Produto excluído }
 *       400: { description: ID inválido }
 *       401: { description: Sessão ausente ou inválida }
 *       403: { description: Operação exclusiva do vendedor dono }
 *       404: { description: Produto inexistente }
 *       409: { description: Produto vinculado a um pedido }
 */
export function criarRotasProdutos() {
  const router = Router();
  const exigirVendedor = [autenticar, autorizar('vendedor')];

  router.get(
    '/',
    validar(produtoListagemQuerySchema, 'query'),
    produtoController.listar
  );

  router.post(
    '/',
    ...exigirVendedor,
    validar(produtoCriarSchema, 'body'),
    produtoController.criar
  );

  router.get(
    '/:id',
    validar(produtoIdParamSchema, 'params'),
    produtoController.obter
  );

  router.put(
    '/:id',
    ...exigirVendedor,
    validar(produtoIdParamSchema, 'params'),
    validar(produtoAtualizarSchema, 'body'),
    produtoController.atualizar
  );

  router.patch(
    '/:id',
    ...exigirVendedor,
    validar(produtoIdParamSchema, 'params'),
    validar(produtoAtualizarSchema, 'body'),
    produtoController.atualizar
  );

  router.delete(
    '/:id',
    ...exigirVendedor,
    validar(produtoIdParamSchema, 'params'),
    produtoController.excluir
  );

  router.use(metodoNaoPermitido);

  return router;
}

export const produtoRoutes = criarRotasProdutos();