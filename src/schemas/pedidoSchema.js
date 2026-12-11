import { z } from 'zod';
import { STATUS_PEDIDO } from '../config/regras.js';

// Limite técnico da coluna itens_pedido.quantidade (INTEGER do PostgreSQL).
const MAX_INTEIRO_BANCO = 2_147_483_647;

const idPositivo = (campo) => z
  .number({ error: `${campo} precisa ser um número.` })
  .int(`${campo} precisa ser um número inteiro.`)
  .positive(`${campo} precisa ser maior que zero.`)
  .max(Number.MAX_SAFE_INTEGER, `${campo} é grande demais.`);

// Recusa campos que a rota não espera (ex.: clienteId ou preço vindos do cliente).
const camposNaoPermitidos = (issue) =>
  issue.code === 'unrecognized_keys' ? `Campo não permitido: ${issue.keys.join(', ')}.` : undefined;

const itemSchema = z.strictObject({
  produtoId: idPositivo('produtoId'),
  quantidade: z
    .number({ error: 'A quantidade precisa ser um número.' })
    .int('A quantidade precisa ser um número inteiro maior que zero.')
    .positive('A quantidade precisa ser um número inteiro maior que zero.')
    .max(MAX_INTEIRO_BANCO, 'A quantidade informada é grande demais.'),
}, { error: camposNaoPermitidos });

/**
 * POST /api/pedidos
 * O dono do pedido vem do token (JWT) e o preço vem do cadastro do produto:
 * por isso clienteId e preço NÃO são aceitos no corpo.
 */
export const criarPedidoSchema = z.strictObject({
  itens: z
    .array(itemSchema, { error: 'itens precisa ser uma lista de produtos.' })
    .min(1, 'O pedido precisa ter pelo menos um item.'),
}, { error: camposNaoPermitidos });

// POST /api/pedidos/:id/cupons
export const aplicarCupomSchema = z.strictObject({
  codigo: z
    .string({ error: 'Informe o código do cupom.' })
    .trim()
    .min(1, 'Informe o código do cupom.')
    .max(50, 'O código do cupom tem no máximo 50 caracteres.')
    .toUpperCase(),
}, { error: camposNaoPermitidos });

// :id nas rotas /api/pedidos/:id/...
export const idPedidoSchema = z.object({
  id: z.string().refine(
    (id) => /^\d+$/.test(id) && Number.isSafeInteger(Number(id)) && Number(id) > 0,
    'Informe um ID de pedido inteiro maior que zero.'
  ),
});

// GET /api/pedidos?status=...&clienteId=... (clienteId só vale para o admin)
export const filtroPedidosSchema = z.object({
  status: z.enum(STATUS_PEDIDO, { error: `status precisa ser: ${STATUS_PEDIDO.join(', ')}.` }).optional(),
  clienteId: z
    .string()
    .regex(/^[1-9]\d*$/, 'clienteId precisa ser um número inteiro maior que zero.')
    .optional(),
});
