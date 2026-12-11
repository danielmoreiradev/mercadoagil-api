import {
  consultarFaturamento,
  consultarPorCategoria,
  consultarRepasse,
  consultarTopProdutos,
} from '../services/relatoriosSql.js';

function criarControlador(consulta) {
  return async (req, res, next) => {
    try {
      const dados = await consulta({}, req.usuario);
      return res.status(200).json({ dados });
    } catch (erro) {
      if (erro.status === 403) {
        return res.status(403).json({ erros: [erro.message] });
      }

      return next(erro);
    }
  };
}

export const faturamento = criarControlador(consultarFaturamento);
export const porCategoria = criarControlador(consultarPorCategoria);
export const repasse = criarControlador(consultarRepasse);
export const topProdutos = criarControlador(consultarTopProdutos);