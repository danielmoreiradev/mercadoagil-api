/*
 * TEMPORÁRIO: o projeto ainda não tem autenticação (usuarios/JWT).
 * Enquanto isso, o papel vem de cabeçalhos. NÃO é seguro (qualquer um forja).
 * Quando existir login, troque só identificarUsuario para preencher
 * req.usuario = { papel, vendedorId }; serviço e rotas não mudam.
 */
export function identificarUsuario(req, res, next) {
  const papel = req.get('x-papel');
  if (!papel) {
    return res.status(401).json({ ok: false, erros: ['Autenticação necessária.'] });
  }
  const vendedorId = req.get('x-vendedor-id');
  req.usuario = { papel, vendedorId: vendedorId ? Number(vendedorId) : null };
  return next();
}

export const autorizar = (...papeis) => (req, res, next) => {
  if (!papeis.includes(req.usuario?.papel)) {
    return res.status(403).json({ ok: false, erros: ['Acesso negado aos relatórios.'] });
  }
  return next();
};
