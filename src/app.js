
import express from 'express';

import { Marketplace } from './services/Marketplace.js';
import { criarRotasLegado } from './routes/legado.js';
import { registrarLog } from './middlewares/log.js';
import {
  rotaNaoEncontrada,
  tratarErros,
} from './middlewares/erros.js';

export function criarApp(
  marketplace = new Marketplace({ carregarDadosIniciais: true })
) {
  const app = express();

  app.disable('x-powered-by');
  app.use(registrarLog);
  app.use(express.json({ limit: '1mb' }));

  app.get('/', (req, res) => {
    return res.json({
      nome: 'MercadoÁgil 2.0',
    });
  });

  app.use('/api', criarRotasLegado(marketplace));

  app.use(rotaNaoEncontrada);
  app.use(tratarErros);

  return app;
}
