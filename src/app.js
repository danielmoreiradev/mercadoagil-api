
import express from 'express';

import rotasAutenticacao from './routes/authRoutes.js';
import { criarRotasPedidos } from './routes/pedidosRoutes.js';
import { criarRotasProdutos } from './routes/produtoRoutes.js';
import { criarRotasCupons } from './routes/cupons.js';
import rotasRelatorios from './routes/relatoriosRoutes.js';
import { registrarLog } from './middlewares/log.js';
import { configurarSwagger } from './swagger/index.js';
import {
  rotaNaoEncontrada,
  tratarErros,
} from './middlewares/erros.js';

export function criarApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(registrarLog);
  app.use(express.json({ limit: '1mb' }));

  /**
   * @openapi
   * /:
   *   get:
   *     tags: [API]
   *     summary: Identifica a API
   *     security: []
   *     responses:
   *       200:
   *         description: API disponível
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 nome:
   *                   type: string
   *                   example: MercadoÁgil 2.0
   */
  app.get('/', (req, res) => {
    return res.json({
      nome: 'MercadoÁgil 2.0',
    });
  });

  configurarSwagger(app);

  app.use('/api/auth', rotasAutenticacao);
  app.use('/api/pedidos', criarRotasPedidos());
  app.use('/api/produtos', criarRotasProdutos());
  app.use('/api/cupons', criarRotasCupons());
  app.use('/api/relatorios', rotasRelatorios);

  app.use(rotaNaoEncontrada);
  app.use(tratarErros);

  return app;
}
