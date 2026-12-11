
export function validar(schema, origem = 'body') {
  return (req, res, next) => {
    const resultado = schema.safeParse(req[origem]);

    if (!resultado.success) {
      const erros = resultado.error.issues.map(({ path, message }) =>
        path.length ? `${path.join('.')}: ${message}` : message
      );

      return res.status(400).json({
        erros,
      });
    }

    const destino = origem === 'query' ? 'queryValidada' : origem;
    req[destino] = resultado.data;

    return next();
  };
}
