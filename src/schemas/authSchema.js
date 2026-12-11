import { z } from 'zod';
import { cpfSchema } from './cpfSchema.js';

const email = z.string().trim().toLowerCase().max(255).email('E-mail inválido.');
const senha = z.string().min(8, 'A senha deve ter pelo menos 8 caracteres.')
  .refine(valor => Buffer.byteLength(valor, 'utf8') <= 72, 'A senha deve ter até 72 bytes.');
const cnpj = z.string().trim()
  .regex(/^(?:\d{14}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})$/, 'Formato de CNPJ inválido.')
  .transform(valor => valor.replace(/\D/g, ''));
const regiao = z.string().trim().toLowerCase().pipe(
  z.enum(['norte', 'nordeste', 'centro-oeste', 'sudeste', 'sul'], { error: 'Região inválida.' })
);

export const registroSchema = z.discriminatedUnion('papel', [
  z.object({ email, senha, papel: z.literal('cliente'),
    nome: z.string().trim().min(2).max(150), cpf: cpfSchema, regiao }).strict(),
  z.object({ email, senha, papel: z.literal('vendedor'),
    nomeLoja: z.string().trim().min(3).max(150), cnpj }).strict(),
]);

export const loginSchema = z.object({
  email,
  senha: z.string().min(1, 'Informe a senha.')
    .refine(valor => Buffer.byteLength(valor, 'utf8') <= 72, 'Senha inválida.'),
}).strict();
