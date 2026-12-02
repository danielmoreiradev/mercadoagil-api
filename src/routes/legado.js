import { Router } from 'express';

import {
  criarControladorCadastro,
  criarControladorPedidos,
} from '../controllers/legado.js';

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

  for (const [nome, recurso] of Object.entries(recursos)) {
    const router = Router();
    const controlador = criarControladorCadastro(marketplace, recurso);

    router.get('/', controlador.listar);
    router.post('/', controlador.criar);
    router.get('/:id', controlador.obter);
    router.put('/:id', controlador.atualizar);
    router.delete('/:id', controlador.excluir);
    router.use(metodoNaoPermitido);

    rotas.use(`/${nome}`, router);
  }

  const pedidos = Router();
  const controladorPedidos = criarControladorPedidos(marketplace);

  pedidos.get('/', controladorPedidos.listar);
  pedidos.post('/', controladorPedidos.criar);
  pedidos.use(metodoNaoPermitido);

  rotas.use('/pedidos', pedidos);

  return rotas;
}