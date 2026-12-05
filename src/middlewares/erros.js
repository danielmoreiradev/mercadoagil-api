
export function rotaNaoEncontrada(req, res) {
  return res.status(404).json({
    ok: false,
    erros: ['Rota não encontrada.'],
  });
}

export function tratarErros(erro, req, res, next) {
  if (res.headersSent) {
    return next(erro);
  }

  if (erro.type === 'entity.parse.failed') {
    return res.status(400).json({
      ok: false,
      erros: ['O corpo da requisição precisa ser um JSON válido.'],
    });
  }

  if (erro.type === 'entity.too.large') {
    return res.status(413).json({
      ok: false,
      erros: ['O corpo da requisição excede o limite de 1 MB.'],
    });
  }

  return res.status(500).json({
    ok: false,
    erros: ['Erro interno do servidor.'],
  });
}
