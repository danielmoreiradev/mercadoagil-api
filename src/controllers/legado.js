export function criarControladorCadastro(marketplace, recurso) {
  return {
    listar(req, res) {
      const busca = req.query.busca;
      const resultado = marketplace[recurso.listar](
        Array.isArray(busca) ? busca[0] : busca
      );

      return res.status(200).json(resultado);
    },

    criar(req, res) {
      const resultado = marketplace[recurso.criar](req.body ?? {});
      return res.status(resultado.ok ? 201 : 400).json(resultado);
    },

    obter(req, res) {
      const resultado = marketplace[recurso.obter](req.params.id);
      return res.status(resultado.ok ? 200 : 404).json(resultado);
    },

    atualizar(req, res) {
      const atual = marketplace[recurso.obter](req.params.id);

      if (!atual.ok) {
        return res.status(404).json(atual);
      }

      const resultado = marketplace[recurso.atualizar](
        req.params.id,
        req.body ?? {}
      );

      return res.status(resultado.ok ? 200 : 400).json(resultado);
    },

    excluir(req, res) {
      const resultado = marketplace[recurso.excluir](req.params.id);
      return res.status(resultado.ok ? 200 : 404).json(resultado);
    },
  };
}

export function criarControladorPedidos(marketplace) {
  return {
    listar(req, res) {
      return res.status(200).json(marketplace.listarPedidos());
    },

    criar(req, res) {
      const resultado = marketplace.criarPedido(req.body ?? {});
      return res.status(resultado.ok ? 201 : 400).json(resultado);
    },
  };
}