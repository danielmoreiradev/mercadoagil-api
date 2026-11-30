import { z } from 'zod';
import { MAX_CUPONS_POR_PEDIDO, STATUS_PEDIDO } from '../config/regras.js';

// Ids e quantidades aceitam número ou texto numérico ("2"), porque o CLI lê
// tudo do teclado como texto. O z.coerce converte antes de validar.
const idPositivo = (campo) => z.coerce
  .number({ error: `${campo} precisa ser um número.` })
  .int(`${campo} precisa ser um número inteiro.`)
  .positive(`${campo} precisa ser maior que zero.`);

export const itemPedidoSchema = z.object({
  produtoId: idPositivo('produtoId'),
  quantidade: z.coerce
    .number({ error: 'A quantidade precisa ser um número.' })
    .int('A quantidade precisa ser um número inteiro maior que zero.')
    .positive('A quantidade precisa ser um número inteiro maior que zero.'),
});

const codigoCupom = z
  .string({ error: 'Cada cupom precisa ser informado pelo código em texto.' })
  .trim()
  .min(1, 'Informe o código do cupom.')
  .toUpperCase();

// Corpo do POST /api/pedidos
export const criarPedidoSchema = z.object({
  // Na API, o dono vem do cabeçalho X-Cliente-Id; o campo é opcional.
  clienteId: idPositivo('clienteId').optional(),
  itens: z
    .array(itemPedidoSchema, { error: 'itens precisa ser uma lista de produtos.' })
    .min(1, 'O pedido precisa ter pelo menos um item.'),
  cupons: z
    .array(codigoCupom, { error: 'cupons precisa ser uma lista de códigos.' })
    .max(MAX_CUPONS_POR_PEDIDO, `Máximo de ${MAX_CUPONS_POR_PEDIDO} cupons por pedido.`)
    .default([]),
  // true = cria e já confirma (dá baixa no estoque) na mesma chamada.
  confirmar: z.boolean({ error: 'confirmar precisa ser true ou false.' }).default(false),
});

// Corpo do POST /api/pedidos/:id/cupons
export const aplicarCupomSchema = z.object({
  codigo: z
    .string({ error: 'Informe o código do cupom.' })
    .trim()
    .min(1, 'Informe o código do cupom.')
    .toUpperCase(),
});

// Query string do GET /api/pedidos?status=...
export const filtroPedidosSchema = z.object({
  status: z
    .enum(STATUS_PEDIDO, { error: `status precisa ser: ${STATUS_PEDIDO.join(', ')}.` })
    .optional(),
});

export const idPedidoSchema = idPositivo('O id do pedido');
