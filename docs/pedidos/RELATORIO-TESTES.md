# Relatório de testes: pedidos (#13, #15, #20, #1 e #22)

Validação da versão final da `main` (commit `9832863`), feita em 15/12/2026 pela dupla vermelha (Alexsandro e Allen).

## Resultado

| Verificação | Resultado |
| --- | --- |
| Suíte automatizada (`npm test`) | **158 de 158** testes aprovados, 18 suítes, cerca de 24 s |
| Roteiro de ponta a ponta com a API no ar | **33 de 33** verificações aprovadas |
| Erros no log da API durante o roteiro | Nenhum |

## Ambiente

- Node.js 26.15.0, dependências instaladas com `npm ci`.
- Banco PostgreSQL local com `pglite-server`, criado do zero a cada rodada.
- `npm run db:migrate`: 11 migrations. `npm run db:seed`: 6 seeders.
- Variáveis iguais às do `.env.example`: `NODE_ENV=development`, `DATABASE_URL`, `JWT_SECRET` e `SEED_PASSWORD`.

## Como reproduzir

```bash
cp .env.example .env          # ajuste JWT_SECRET e SEED_PASSWORD
npm ci
npm run db:start              # em outro terminal
npm run db:migrate
npm run db:seed
npm test                      # suíte automatizada
npm start                     # em outro terminal
node scripts/roteiro-e2e-pedidos.mjs http://localhost:3000 "$SEED_PASSWORD"
```

O roteiro cria, confirma e cancela pedidos. Use apenas um banco local ou descartável.

## O que o roteiro de ponta a ponta verifica

| Área | Verificação | Obtido |
| --- | --- | --- |
| Saúde | `GET /` e Swagger em `/docs` | 200 e 200 |
| Autenticação | Login de admin, de dois clientes e de um vendedor | 200 |
| Autenticação | Senha errada | 401 |
| Acesso | Pedidos sem token | 401 |
| Acesso | Vendedor em `/api/pedidos` | 403 |
| #15 | Criar pedido com Mouse e Livro | 201, status `aberto`, subtotal 200 |
| #15 | Resposta sem CPF do cliente | Confirmado |
| #15 | `clienteId` enviado no corpo | 400 |
| #15 | Aplicar BEMVINDO10 e PDA15 | 200; total previsto 208 e depois 193 |
| #15 | Terceiro cupom | 409, "Máximo de 2 cupons por pedido." |
| #15 | Outro cliente consulta o pedido | 403 |
| #15 | Admin consulta o pedido | 200 |
| #20 | Confirmar o pedido | 200; subtotal 200, descontos 35, frete 28, **total 193** |
| #20 | Tributos e comissão | 14,40 e 21,60 |
| #20 | Repasses aos vendedores | 110,40 e 68,00 |
| #20 | Confirmar de novo | 409 |
| #1 | `GET /api/produtos` após confirmar | Mouse e Livro de 10 para 9 |
| Relatórios | Faturamento após a confirmação | faturamento 193, 1 pedido, ticket médio 193 |
| #1 | Confirmar pedido sem estoque (500 livros) | 409, "Estoque insuficiente: Livro de JavaScript (pedido 500, disponível 9)" |
| #1 | Estoque após a falha | Inalterado (Mouse continua 9) |
| #20 | Cancelar o pedido confirmado | 200, `estoqueDevolvido: true` |
| #1 | Estoque após cancelar | Mouse e Livro de volta a 10 |
| #20 | Cancelar de novo | 409 |
| Cupons | Admin lista cupons / cliente tenta criar | 200 / 403 |
| #15 | Cliente lista pedidos | Somente os próprios |

## Pontos de atenção para o time

1. **`JWT_SECRET` no teste do seed de demonstração.** Numa cópia limpa, sem `.env`, `npm test` fica em 156 de 158: os dois testes de `src/tests/seed-demonstracao-producao.test.js` sobem a API sem `JWT_SECRET`, e `/api/pedidos` responde 500 em vez do 401 esperado. Com `.env` ou `JWT_SECRET` definido, todos passam. Não é defeito da API. Sugestão: definir `process.env.JWT_SECRET ??= '...'` no próprio teste, como já fazem os testes de pedidos.
2. **`NODE_ENV` nos seeds.** Desde a #23, os seeders de demonstração exigem `NODE_ENV` definido. Sem a variável, `npm run db:seed` para no seeder de categorias, depois de rodar só três dos seis ("Seeder de demonstração bloqueado para o ambiente: não definido"), e os logins de cliente e vendedor deixam de funcionar. O `.env.example` já traz `NODE_ENV=development`, então basta seguir o README.
