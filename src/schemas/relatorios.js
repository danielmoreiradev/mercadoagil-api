import { z } from 'zod';

const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use AAAA-MM-DD');

export const relatoriosQuery = z
  .object({
    inicio: data.optional(),
    fim: data.optional(),
    vendedorId: z.coerce.number().int().positive().optional(),
  })
  .refine((q) => !q.inicio || !q.fim || q.inicio <= q.fim, {
    message: 'inicio não pode ser depois de fim',
  });

export const repasseQuery = relatoriosQuery;