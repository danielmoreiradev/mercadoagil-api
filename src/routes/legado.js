
import { Router } from 'express';
import { z } from 'zod';

import {
  criarControladorCadastro,
  criarControladorPedidos,
} from '../controllers/legado.js';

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
  cupons: {
    listar: 'listarCupons',
    criar: 'cadastrarCupom',
    obter: 'buscarCupom',
    atualizar: 'atualizarCupom',
    excluir: 'excluirCupom',
  },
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

    router.get('/', controlador.listar);
    router.post('/', validarCorpo, controlador.criar);
    router.get('/:id', validarId, controlador.obter);
    router.put('/:id', validarId, validarCorpo, controlador.atualizar);
    router.delete('/:id', validarId, controlador.excluir);
    router.use(metodoNaoPermitido);

    rotas.use(`/${nome}`, router);
  }

  const pedidos = Router();
  const controladorPedidos = criarControladorPedidos(marketplace);

  pedidos.get('/', controladorPedidos.listar);
  pedidos.post('/', validarCorpo, controladorPedidos.criar);
  pedidos.use(metodoNaoPermitido);

  rotas.use('/pedidos', pedidos);

  return rotas;
}
