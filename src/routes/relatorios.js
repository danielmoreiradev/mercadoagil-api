import { Router } from 'express';
import { identificarUsuario, autorizar } from '../middlewares/auth.js';
import { validar } from '../middlewares/validar.js';
import { relatoriosQuery, repasseQuery } from '../schemas/relatorios.js';
import { relatorio } from '../controllers/relatorios.js';

function metodoNaoPermitido(req, res) {
  return res.status(405).json({
    ok: false,
    erros: ['Método não permitido para este recurso.'],
  });
}

export function criarRotasRelatorios() {
  const rotas = Router();

  // Somente admin e vendedor; o filtro por vendedor é aplicado no serviço.
  rotas.use(identificarUsuario, autorizar('admin', 'vendedor'));

  rotas.route('/faturamento')
    .get(validar(relatoriosQuery), relatorio('faturamento'))
    .all(metodoNaoPermitido);
  rotas.route('/categorias')
    .get(validar(relatoriosQuery), relatorio('categorias'))
    .all(metodoNaoPermitido);
  rotas.route('/repasse')
    .get(validar(repasseQuery), relatorio('repasse'))
    .all(metodoNaoPermitido);
  rotas.route('/top-produtos')
    .get(validar(relatoriosQuery), relatorio('top-produtos'))
    .all(metodoNaoPermitido);

  return rotas;
}