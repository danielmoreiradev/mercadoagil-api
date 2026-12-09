import { consultar } from '../services/relatorios.js';

// relatorio('repasse') devolve o handler da rota correspondente.
export const relatorio = (tipo) => async (req, res, next) => {
  try {
    const dados = await consultar(tipo, req.filtros, req.usuario);
    return res.json({ ok: true, dados });
  } catch (erro) {
    // Erros de regra (ex.: 403) usam o formato { ok, erros } do projeto.
    if (erro.status) {
      return res.status(erro.status).json({ ok: false, erros: [erro.message] });
    }
    return next(erro);
  }
};