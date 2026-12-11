import 'dotenv/config';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { criarApp } from './app.js';
import { segredoJwt } from './services/authService.js';

export function criarServidor() {
  return createServer(criarApp());
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  segredoJwt();
  if (!process.env.DATABASE_URL) throw new Error('Configure DATABASE_URL no ambiente.');
  const servidor = criarServidor();
  const porta = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';

  servidor.listen(porta, host, () => {
    console.log(`MercadoÁgil disponível em http://${host}:${porta}`);
  });
}