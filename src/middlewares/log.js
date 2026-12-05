
export function registrarLog(req, res, next) {
  res.once('finish', () => {
    const rota = req.route?.path
      ? `${req.baseUrl}${req.route.path}`
      : 'rota não identificada';

    console.info(`${req.method} ${rota} - ${res.statusCode}`);
  });

  return next();
}
