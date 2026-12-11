export function autorizar(...papeis) {
  return (req, res, next) => {
    if (!req.usuario) return res.status(401).json({ erros: ['Autenticação necessária.'] });
    if (!papeis.includes(req.usuario.papel)) {
      return res.status(403).json({ erros: ['Você não tem permissão para acessar este recurso.'] });
    }
    return next();
  };
}
