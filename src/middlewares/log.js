function identificarRota(caminho) {
  if (caminho === '/') return '/';

  if (/^\/docs(?:\/|$)/i.test(caminho)) return '/docs';

  const autenticacao = /^\/api\/auth\/(registro|login)\/?$/i.exec(caminho);
  if (autenticacao) return `/api/auth/${autenticacao[1].toLowerCase()}`;

  const relatorio = /^\/api\/relatorios\/(faturamento|por-categoria|repasse|top-produtos)\/?$/i.exec(caminho);
  if (relatorio) return '/api/relatorios/' + relatorio[1].toLowerCase();

  // Ações de pedido (#15/#20): o id continua mascarado.
  const acaoPedido = /^\/api\/pedidos\/[^/]+\/(cupons|confirmar|cancelar)\/?$/i.exec(caminho);
  if (acaoPedido) return `/api/pedidos/:id/${acaoPedido[1].toLowerCase()}`;

  const correspondencia = /^\/api\/(clientes|vendedores|produtos|cupons|pedidos)(?:\/([^/]+))?\/?$/i.exec(caminho);

  if (!correspondencia) return '/rota-nao-identificada';

  const [, recurso, id] = correspondencia;
  const rota = `/api/${recurso.toLowerCase()}`;

  return id ? `${rota}/:id` : rota;
}

export function registrarLog(req, res, next) {
  const rota = identificarRota(req.path);

  res.once('finish', () => {
    console.info(`${req.method} ${rota} - ${res.statusCode}`);
  });

  return next();
}