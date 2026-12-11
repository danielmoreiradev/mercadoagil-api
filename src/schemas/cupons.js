import { z } from 'zod';
import { cupomSchema } from './cupomSchema.js';

// Schema de entrada do POST /api/cupons (admin).
// Reaproveita o cupomSchema do M1: tipo permitido (percentual, fixo, frete)
// e validade em data futura já estão lá.
export const criarCupomSchema = cupomSchema;

// Schema do parâmetro :id nas rotas /api/cupons/:id.
// Aceita só inteiros positivos ("abc" ou "0" viram erro 400).
export const idCupomSchema = z.coerce
  .number({ message: 'O id do cupom precisa ser um número.' })
  .int('O id do cupom precisa ser um número inteiro.')
  .positive('O id do cupom precisa ser maior que zero.');
