import { z } from 'zod';

const idPositivoSchema = z.coerce
  .number({ message: 'O ID deve ser um número válido.' })
  .int('O ID deve ser um número inteiro.')
  .positive('O ID deve ser maior que zero.');

const numeroDoCorpo = (valor) =>
  typeof valor === 'string' && valor.trim() ? Number(valor) : valor;

export const produtoIdParamSchema = z.object({
  id: idPositivoSchema,
});

export const produtoListagemQuerySchema = z.object({
  busca: z.string().trim().min(1, 'A busca não pode ser vazia.').optional(),
  categoria_id: idPositivoSchema.optional(),
  vendedor_id: idPositivoSchema.optional(),
});

const produtoCamposSchema = z.object({
  nome: z
    .string({ message: 'O nome do produto é obrigatório.' })
    .trim()
    .min(2, 'O nome deve ter pelo menos 2 caracteres.')
    .max(150, 'O nome deve ter no máximo 150 caracteres.'),
  preco: z.preprocess(numeroDoCorpo, z
    .number({ message: 'O preço é obrigatório.' })
    .finite('O preço deve ser um número válido.')
    .positive('O preço do produto deve ser maior que zero.')
    .max(99999999.99, 'O preço excede o limite permitido.')
    .refine((preco) => Math.round(preco * 100) / 100 === preco, 'O preço deve ter até duas casas decimais.')),
  estoque: z.preprocess(numeroDoCorpo, z
    .number({ message: 'O estoque deve ser um número.' })
    .int('O estoque deve ser um número inteiro.')
    .min(0, 'O estoque deve ser maior ou igual a zero.')
    .max(2147483647, 'O estoque excede o limite permitido.')),
  categoria_id: z.preprocess(numeroDoCorpo, z.number().int().positive()),
}).strict();

export const produtoCriarSchema = produtoCamposSchema.extend({
  estoque: produtoCamposSchema.shape.estoque.default(0),
});

export const produtoAtualizarSchema = produtoCamposSchema
  .partial()
  .refine((dados) => Object.keys(dados).length > 0, {
    message: 'Informe ao menos um campo para atualizar o produto.',
  });

export const produtoSchema = z.object({
  id: z.number().int().positive().optional(),

  nome: z.string({ required_error: 'O nome do produto é obrigatório.' })
    .min(2, 'O nome deve ter pelo menos 2 caracteres.'),

  preco: z.number({ required_error: 'O preço é obrigatório.' })
    .positive('O preço do produto deve ser maior que zero.'),

  categoria: z.enum(['eletronicos', 'livros', 'alimentos', 'vestuario', 'casa'], {
    errorMap: () => ({ message: 'Categoria inválida.' }),
  }),

  vendedorId: z.number().int().positive('O ID do vendedor deve ser um número inteiro válido.')
});
