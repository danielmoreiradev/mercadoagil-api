import express from 'express';
import { Marketplace } from './services/Marketplace.js';
import { criarRotasLegado } from './routes/legado.js';

export function criarApp(
  marketplace = new Marketplace({ carregarDadosIniciais: true })
) {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/', (req, res) => {
    return res.json({
      nome: 'MercadoÁgil 2.0',
    });
  });

  app.use('/api', criarRotasLegado(marketplace));

  app.use((req, res) => {
    return res.status(404).json({
      ok: false,
      erros: ['Rota não encontrada.'],
    });
  });

  app.use((erro, req, res, next) => {
    if (res.headersSent) {
      return next(erro);
    }

    if (erro.type === 'entity.parse.failed') {
      return res.status(400).json({
        ok: false,
        erros: ['O corpo da requisição precisa ser um JSON válido.'],
      });
    }

    if (erro.type === 'entity.too.large') {
      return res.status(413).json({
        ok: false,
        erros: ['O corpo da requisição excede o limite de 1 MB.'],
      });
    }

    return res.status(500).json({
      ok: false,
      erros: ['Erro interno do servidor.'],
    });
  });

  return app;
}