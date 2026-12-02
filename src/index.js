import 'dotenv/config';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { criarApp } from './app.js';

export function criarServidor(marketplace) {
  return createServer(criarApp(marketplace));
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const servidor = criarServidor();
  const porta = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';

  servidor.listen(porta, host, () => {
    console.log(`MercadoÁgil disponível em http://${host}:${porta}`);
  });
}