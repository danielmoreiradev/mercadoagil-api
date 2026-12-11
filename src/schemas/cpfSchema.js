import { z } from 'zod';

const formatoCpf = /^(?:\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/;

export const cpfSchema = z.string({ error: 'Informe o CPF como texto.' })
  .trim()
  .regex(formatoCpf, 'Formato de CPF inválido.')
  .transform((valor) => valor.replace(/[.-]/g, ''));
