// Valida a query string com Zod. Express 5 não deixa reescrever req.query,
// então o resultado validado vai para req.filtros.
export const validar = (schema) => (req, res, next) => {
  const resultado = schema.safeParse(req.query);
  if (!resultado.success) {
    return res.status(400).json({
      ok: false,
      erros: resultado.error.issues.map(
        (i) => `${i.path.join('.') || 'consulta'}: ${i.message}`
      ),
    });
  }
  req.filtros = resultado.data;
  return next();
};
