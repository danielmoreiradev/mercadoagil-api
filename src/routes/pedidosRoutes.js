// Rotas de pedidos (issues #15 e #20). Todas exigem JWT (middleware autenticar, #18).
//
//   GET  /api/pedidos                 cliente: os próprios | admin: todos (?status=, ?clienteId=)
//   POST /api/pedidos                 cliente: cria pedido aberto
//   GET  /api/pedidos/:id             dono ou admin
//   POST /api/pedidos/:id/cupons      dono, pedido aberto
//   POST /api/pedidos/:id/confirmar   dono: baixa no estoque (tudo ou nada) e grava os valores
//   POST /api/pedidos/:id/cancelar    dono: devolve o estoque se estava confirmado
//
// Os blocos @openapi abaixo são lidos pelo swagger-jsdoc (issue #22) e não
// executam nada: a documentação fica junto da rota que ela descreve.
import { Router } from 'express';
import { autenticar } from '../middlewares/autenticar.js';
import { autorizar } from '../middlewares/autorizar.js';
import { validar } from '../middlewares/validar.js';
import * as controlador from '../controllers/pedidosController.js';
import { aplicarCupomSchema, criarPedidoSchema, idPedidoSchema } from '../schemas/pedidoSchema.js';

function metodoNaoPermitido(req, res) {
  return res.status(405).json({ ok: false, erros: ['Método não permitido para esta rota de pedidos.'] });
}

/**
 * @openapi
 * components:
 *   securitySchemes:
 *     bearerAuth:
 *       type: http
 *       scheme: bearer
 *       bearerFormat: JWT
 *   schemas:
 *     ItemPedidoEntrada:
 *       type: object
 *       required: [produtoId, quantidade]
 *       additionalProperties: false
 *       properties:
 *         produtoId: { type: integer, minimum: 1, example: 1 }
 *         quantidade: { type: integer, minimum: 1, example: 1 }
 *     ItemPedido:
 *       type: object
 *       properties:
 *         produtoId: { type: integer, example: 1 }
 *         nome: { type: string, example: Mouse }
 *         categoria: { type: string, example: eletronicos }
 *         vendedorId: { type: integer, example: 1 }
 *         quantidade: { type: integer, example: 1 }
 *         precoUnitario: { type: number, description: Preço do momento da compra, example: 120 }
 *     CupomDoPedido:
 *       type: object
 *       properties:
 *         codigo: { type: string, example: BEMVINDO10 }
 *         tipo: { type: string, enum: [percentual, fixo, frete] }
 *         valorDescontoAplicado: { type: number, nullable: true, example: 20 }
 *     Repasse:
 *       type: object
 *       properties:
 *         vendedorId: { type: integer, example: 1 }
 *         valorBruto: { type: number, example: 120 }
 *         comissao: { type: number, example: 9.6 }
 *         valorRepasse: { type: number, example: 110.4 }
 *     Pedido:
 *       type: object
 *       description: >
 *         Aberto: valores previstos, calculados na hora. Confirmado ou cancelado:
 *         valores gravados na confirmação. O CPF do cliente nunca é retornado.
 *       properties:
 *         id: { type: integer, example: 1 }
 *         clienteId: { type: integer, example: 1 }
 *         status: { type: string, enum: [aberto, confirmado, cancelado] }
 *         itens: { type: array, items: { $ref: '#/components/schemas/ItemPedido' } }
 *         cupons: { type: array, items: { $ref: '#/components/schemas/CupomDoPedido' } }
 *         subtotal: { type: number, nullable: true, example: 200 }
 *         descontos: { type: number, nullable: true, example: 35 }
 *         frete: { type: number, nullable: true, example: 28 }
 *         total: { type: number, nullable: true, example: 193 }
 *         tributosAproximados: { type: number, description: 'Informativo: não soma no total', example: 14.4 }
 *         comissaoTotal: { type: number, example: 21.6 }
 *         repasses: { type: array, items: { $ref: '#/components/schemas/Repasse' } }
 *         avisos: { type: array, items: { type: string }, description: Só aparece se os valores não puderem ser calculados }
 *         criadoEm: { type: string, format: date-time }
 *         atualizadoEm: { type: string, format: date-time }
 *     RespostaPedido:
 *       type: object
 *       properties:
 *         ok: { type: boolean, example: true }
 *         dados: { $ref: '#/components/schemas/Pedido' }
 *     Erro:
 *       type: object
 *       properties:
 *         ok: { type: boolean, example: false }
 *         erros: { type: array, items: { type: string } }
 *   responses:
 *     NaoAutenticado:
 *       description: Token ausente, inválido ou expirado
 *       content: { application/json: { schema: { $ref: '#/components/schemas/Erro' } } }
 *     SemPermissao:
 *       description: Papel sem acesso ou pedido de outro cliente
 *       content: { application/json: { schema: { $ref: '#/components/schemas/Erro' } } }
 *     NaoEncontrado:
 *       description: Pedido, produto ou cupom não encontrado
 *       content: { application/json: { schema: { $ref: '#/components/schemas/Erro' } } }
 *     EntradaInvalida:
 *       description: Corpo ou parâmetro inválido
 *       content: { application/json: { schema: { $ref: '#/components/schemas/Erro' } } }
 *     RegraVioladaPedido:
 *       description: Regra de negócio violada (status, cupom ou estoque)
 *       content: { application/json: { schema: { $ref: '#/components/schemas/Erro' } } }
 *   parameters:
 *     IdPedido:
 *       name: id
 *       in: path
 *       required: true
 *       schema: { type: integer, minimum: 1 }
 */
export function criarRotasPedidos() {
  const rotas = Router();
  const validarId = validar(idPedidoSchema, 'params');

  rotas.use(autenticar);

  /**
   * @openapi
   * /api/pedidos:
   *   get:
   *     tags: [Pedidos]
   *     summary: Lista pedidos
   *     description: Cliente vê só os próprios pedidos. Admin vê todos e pode filtrar por cliente.
   *     security: [{ bearerAuth: [] }]
   *     parameters:
   *       - { name: status, in: query, schema: { type: string, enum: [aberto, confirmado, cancelado] } }
   *       - { name: clienteId, in: query, description: Só para admin, schema: { type: integer, minimum: 1 } }
   *     responses:
   *       200:
   *         description: Lista de pedidos
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 ok: { type: boolean, example: true }
   *                 dados: { type: array, items: { $ref: '#/components/schemas/Pedido' } }
   *       400: { $ref: '#/components/responses/EntradaInvalida' }
   *       401: { $ref: '#/components/responses/NaoAutenticado' }
   *       403: { $ref: '#/components/responses/SemPermissao' }
   *   post:
   *     tags: [Pedidos]
   *     summary: Cria um pedido aberto
   *     description: >
   *       Só cliente. O dono vem do token e o preço de cada item vem do cadastro do
   *       produto (fica gravado como preço da compra). clienteId e preço não são aceitos no corpo.
   *     security: [{ bearerAuth: [] }]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [itens]
   *             additionalProperties: false
   *             properties:
   *               itens:
   *                 type: array
   *                 minItems: 1
   *                 items: { $ref: '#/components/schemas/ItemPedidoEntrada' }
   *           example:
   *             itens: [{ produtoId: 1, quantidade: 1 }, { produtoId: 4, quantidade: 1 }]
   *     responses:
   *       201: { description: Pedido criado, content: { application/json: { schema: { $ref: '#/components/schemas/RespostaPedido' } } } }
   *       400: { $ref: '#/components/responses/EntradaInvalida' }
   *       401: { $ref: '#/components/responses/NaoAutenticado' }
   *       403: { $ref: '#/components/responses/SemPermissao' }
   *       404: { $ref: '#/components/responses/NaoEncontrado' }
   */
  rotas.get('/', autorizar('cliente', 'admin'), controlador.listar);
  rotas.post('/', autorizar('cliente'), validar(criarPedidoSchema), controlador.criar);

  /**
   * @openapi
   * /api/pedidos/{id}:
   *   get:
   *     tags: [Pedidos]
   *     summary: Consulta um pedido
   *     description: Dono do pedido ou admin.
   *     security: [{ bearerAuth: [] }]
   *     parameters: [{ $ref: '#/components/parameters/IdPedido' }]
   *     responses:
   *       200: { description: Pedido, content: { application/json: { schema: { $ref: '#/components/schemas/RespostaPedido' } } } }
   *       400: { $ref: '#/components/responses/EntradaInvalida' }
   *       401: { $ref: '#/components/responses/NaoAutenticado' }
   *       403: { $ref: '#/components/responses/SemPermissao' }
   *       404: { $ref: '#/components/responses/NaoEncontrado' }
   */
  rotas.get('/:id', autorizar('cliente', 'admin'), validarId, controlador.obter);

  /**
   * @openapi
   * /api/pedidos/{id}/cupons:
   *   post:
   *     tags: [Pedidos]
   *     summary: Aplica um cupom ao pedido aberto
   *     description: >
   *       Só o cliente dono. Confere existência, vencimento, valor mínimo,
   *       cumulatividade, repetição e o limite de dois cupons por pedido.
   *     security: [{ bearerAuth: [] }]
   *     parameters: [{ $ref: '#/components/parameters/IdPedido' }]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [codigo]
   *             additionalProperties: false
   *             properties:
   *               codigo: { type: string, example: PDA15 }
   *     responses:
   *       200: { description: Pedido com o cupom aplicado, content: { application/json: { schema: { $ref: '#/components/schemas/RespostaPedido' } } } }
   *       400: { $ref: '#/components/responses/EntradaInvalida' }
   *       401: { $ref: '#/components/responses/NaoAutenticado' }
   *       403: { $ref: '#/components/responses/SemPermissao' }
   *       404: { $ref: '#/components/responses/NaoEncontrado' }
   *       409: { $ref: '#/components/responses/RegraVioladaPedido' }
   */
  rotas.post('/:id/cupons', autorizar('cliente'), validarId, validar(aplicarCupomSchema), controlador.aplicarCupom);

  /**
   * @openapi
   * /api/pedidos/{id}/confirmar:
   *   post:
   *     tags: [Pedidos]
   *     summary: Confirma o pedido
   *     description: >
   *       Só o cliente dono e só pedido aberto. Revalida os cupons, confere o estoque
   *       de TODOS os itens e, se faltar qualquer um, lista todas as faltas e não altera
   *       nada. Com sucesso, dá baixa no estoque e grava subtotal, descontos, frete e total.
   *     security: [{ bearerAuth: [] }]
   *     parameters: [{ $ref: '#/components/parameters/IdPedido' }]
   *     responses:
   *       200: { description: Pedido confirmado, content: { application/json: { schema: { $ref: '#/components/schemas/RespostaPedido' } } } }
   *       400: { $ref: '#/components/responses/EntradaInvalida' }
   *       401: { $ref: '#/components/responses/NaoAutenticado' }
   *       403: { $ref: '#/components/responses/SemPermissao' }
   *       404: { $ref: '#/components/responses/NaoEncontrado' }
   *       409:
   *         description: 'Estoque insuficiente, cupom inválido ou pedido que não está aberto'
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/Erro' }
   *             example:
   *               ok: false
   *               erros: ['Estoque insuficiente: Livro de JavaScript (pedido 50, disponível 10)']
   */
  rotas.post('/:id/confirmar', autorizar('cliente'), validarId, controlador.confirmar);

  /**
   * @openapi
   * /api/pedidos/{id}/cancelar:
   *   post:
   *     tags: [Pedidos]
   *     summary: Cancela o pedido
   *     description: >
   *       Só o cliente dono. Pedido confirmado devolve os itens ao estoque;
   *       pedido aberto apenas muda de status. Pedido já cancelado é recusado (409).
   *     security: [{ bearerAuth: [] }]
   *     parameters: [{ $ref: '#/components/parameters/IdPedido' }]
   *     responses:
   *       200:
   *         description: Pedido cancelado
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 ok: { type: boolean, example: true }
   *                 dados:
   *                   allOf:
   *                     - $ref: '#/components/schemas/Pedido'
   *                     - type: object
   *                       properties:
   *                         estoqueDevolvido: { type: boolean, example: true }
   *       400: { $ref: '#/components/responses/EntradaInvalida' }
   *       401: { $ref: '#/components/responses/NaoAutenticado' }
   *       403: { $ref: '#/components/responses/SemPermissao' }
   *       404: { $ref: '#/components/responses/NaoEncontrado' }
   *       409: { $ref: '#/components/responses/RegraVioladaPedido' }
   */
  rotas.post('/:id/cancelar', autorizar('cliente'), validarId, controlador.cancelar);

  rotas.use(metodoNaoPermitido);
  return rotas;
}
