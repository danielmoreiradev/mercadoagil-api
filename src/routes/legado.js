
import { Router } from 'express';
import { z } from 'zod';

import { criarControladorCadastro } from '../controllers/legado.js';

import { validar } from '../middlewares/validar.js';

// Preserva os campos validados pelos serviços.
const corpoSchema = z.object({}, {
  error: 'O corpo da requisição precisa ser um objeto.',
}).passthrough();

const parametrosSchema = z.object({
  id: z.string().refine(
    (id) =>
      /^\d+$/.test(id) &&
      Number.isSafeInteger(Number(id)) &&
      Number(id) > 0,
    'Informe um ID inteiro maior que zero.'
  ),
});

const idCorpoSchema = z.union([
  z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  parametrosSchema.shape.id,
], {
  error: 'Informe um ID inteiro maior que zero.',
});

const cadastroProdutoSchema = corpoSchema.extend({
  vendedorId: idCorpoSchema,
});

const atualizacaoProdutoSchema = corpoSchema.extend({
  vendedorId: idCorpoSchema.optional(),
});


const recursos = {
  clientes: {
    listar: 'listarClientes',
    criar: 'cadastrarCliente',
    obter: 'buscarCliente',
    atualizar: 'atualizarCliente',
    excluir: 'excluirCliente',
  },
  vendedores: {
    listar: 'listarVendedores',
    criar: 'cadastrarVendedor',
    obter: 'buscarVendedor',
    atualizar: 'atualizarVendedor',
    excluir: 'excluirVendedor',
  },
  produtos: {
    listar: 'listarProdutos',
    criar: 'cadastrarProduto',
    obter: 'buscarProduto',
    atualizar: 'atualizarProduto',
    excluir: 'excluirProduto',
  },
  // Cupons agora usam o banco e JWT em src/routes/cupons.js.
};

function metodoNaoPermitido(req, res) {
  return res.status(405).json({
    ok: false,
    erros: ['Método não permitido para este recurso.'],
  });
}

export function criarRotasLegado(marketplace) {
  const rotas = Router();
  const validarCorpo = validar(corpoSchema);
  const validarId = validar(parametrosSchema, 'params');

  for (const [nome, recurso] of Object.entries(recursos)) {
    const router = Router();
    const controlador = criarControladorCadastro(marketplace, recurso);

    const validarCriacao = nome === 'produtos'
      ? validar(cadastroProdutoSchema)
      : validarCorpo;

    const validarAtualizacao = nome === 'produtos'
      ? validar(atualizacaoProdutoSchema)
      : validarCorpo;

    router.get('/', controlador.listar);
    router.post('/', validarCriacao, controlador.criar);
    router.get('/:id', validarId, controlador.obter);
    router.put('/:id', validarId, validarAtualizacao, controlador.atualizar);
    router.delete('/:id', validarId, controlador.excluir);
    router.use(metodoNaoPermitido);

    rotas.use(`/${nome}`, router);
  }

  // Pedidos saíram daqui: agora usam banco e JWT em src/routes/pedidosRoutes.js (#15).

  return rotas;
}
