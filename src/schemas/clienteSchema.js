import { z } from 'zod';
import { cpfSchema } from './cpfSchema.js';

export const clienteSchema = z.object({
  nome: z.string().min(2, 'O nome deve ter pelo menos 2 caracteres.'),
  email: z.email({ error: 'Formato de e-mail inválido.' }),
  cpf: cpfSchema,

  regiao: z.string().trim().toLowerCase().refine((valor) =>
    ['norte', 'nordeste', 'centro-oeste', 'sudeste', 'sul'].includes(valor),
    {
      message: 'Região inválida. Escolha entre: Norte, Nordeste, Centro-Oeste, Sudeste ou Sul.',
    }
  )
});
