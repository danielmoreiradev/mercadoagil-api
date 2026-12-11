import { Router } from 'express';
import { autenticar } from '../middlewares/autenticar.js';
import { autorizar } from '../middlewares/autorizar.js';
import { criarControladorCupons } from '../controllers/cupons.js';

/**
 * @openapi
 * components:
 *   schemas:
 *     CupomEntrada:
 *       type: object
 *       required: [codigo, tipo, valor, validade]
 *       properties:
 *         codigo:
 *           type: string
 *           minLength: 3
 *           maxLength: 50
 *           example: NATAL15
 *           description: Código salvo em maiúsculas.
 *         tipo:
 *           type: string
 *           enum: [percentual, fixo, frete]
 *         valor:
 *           type: number
 *           minimum: 0
 *           maximum: 9999999999.99
 *           example: 15
 *           description: Percentual até 100 (tipo percentual); valor em R$ (tipo fixo).
 *         validade:
 *           type: string
 *           format: date-time
 *           example: 2027-12-31T23:59:59Z
 *           description: Precisa ser uma data futura.
 *         valorMinimo:
 *           type: number
 *           default: 0
 *           example: 50
 *         cumulativo:
 *           type: boolean
 *           default: true
 *     Cupom:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           example: 4
 *         codigo:
 *           type: string
 *           example: NATAL15
 *         tipo:
 *           type: string
 *           example: fixo
 *         valor:
 *           type: number
 *           example: 15
 *         validade:
 *           type: string
 *           format: date-time
 *         valorMinimo:
 *           type: number
 *           example: 50
 *         cumulativo:
 *           type: boolean
 *           example: true
 *         ativo:
 *           type: boolean
 *           example: true
 *     ErroCupom:
 *       type: object
 *       properties:
 *         ok:
 *           type: boolean
 *           example: false
 *         erros:
 *           type: array
 *           items:
 *             type: string
 */
export function criarRotasCupons(controlador = criarControladorCupons()) {
  const router = Router();

  // toda a rota de cupom passa pelos dois middlewares, na ordem: 401 → 403
  router.use(autenticar, autorizar('admin'));

  /**
   * @openapi
   * /api/cupons:
   *   get:
   *     tags: [Cupons (admin)]
   *     summary: Lista os cupons (admin)
   *     description: Aceita o filtro `busca` por trecho do código, sem diferenciar maiúsculas.
   *     security: [{ bearerAuth: [] }]
   *     parameters:
   *       - in: query
   *         name: busca
   *         schema:
   *           type: string
   *         example: natal
   *     responses:
   *       200:
   *         description: Lista de cupons
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 ok: { type: boolean, example: true }
   *                 dados:
   *                   type: array
   *                   items: { $ref: '#/components/schemas/Cupom' }
   *       401:
   *         description: Sem login
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/ErroCupom' }
   *       403:
   *         description: Usuário logado sem papel admin
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/ErroCupom' }
   */
  router.get('/', controlador.listar);

  /**
   * @openapi
   * /api/cupons/{id}:
   *   get:
   *     tags: [Cupons (admin)]
   *     summary: Busca um cupom pelo id (admin)
   *     security: [{ bearerAuth: [] }]
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: integer, minimum: 1 }
   *     responses:
   *       200:
   *         description: Cupom encontrado
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 ok: { type: boolean, example: true }
   *                 dados: { $ref: '#/components/schemas/Cupom' }
   *       400:
   *         description: Id inválido
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/ErroCupom' }
   *       401:
   *         description: Sem login
   *       403:
   *         description: Sem papel admin
   *       404:
   *         description: Cupom não encontrado
   */
  router.get('/:id', controlador.obter);

  /**
   * @openapi
   * /api/cupons:
   *   post:
   *     tags: [Cupons (admin)]
   *     summary: Cadastra um cupom (admin)
   *     description: Valida tipo, valor, validade futura e limites do banco. Código repetido gera 409.
   *     security: [{ bearerAuth: [] }]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema: { $ref: '#/components/schemas/CupomEntrada' }
   *     responses:
   *       201:
   *         description: Cupom criado
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 ok: { type: boolean, example: true }
   *                 dados: { $ref: '#/components/schemas/Cupom' }
   *       400:
   *         description: Dados inválidos (tipo, validade no passado, valor etc.)
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/ErroCupom' }
   *       401:
   *         description: Sem login
   *       403:
   *         description: Sem papel admin
   *       409:
   *         description: Já existe cupom com esse código
   */
  router.post('/', controlador.criar);

  /**
   * @openapi
   * /api/cupons/{id}:
   *   delete:
   *     tags: [Cupons (admin)]
   *     summary: Exclui um cupom (admin)
   *     description: Cupom já usado em algum pedido não pode ser excluído (409), para preservar o histórico de descontos.
   *     security: [{ bearerAuth: [] }]
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: integer, minimum: 1 }
   *     responses:
   *       200:
   *         description: Cupom excluído
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 ok: { type: boolean, example: true }
   *                 dados: { $ref: '#/components/schemas/Cupom' }
   *       400:
   *         description: Id inválido
   *       401:
   *         description: Sem login
   *       403:
   *         description: Sem papel admin
   *       404:
   *         description: Cupom não encontrado
   *       409:
   *         description: Cupom já usado em pedido
   */
  router.delete('/:id', controlador.excluir);

  // PUT e outros métodos não fazem parte desta entrega
  router.use((req, res) =>
    res.status(405).json({ ok: false, erros: ['Método não permitido para este recurso.'] })
  );

  return router;
}
