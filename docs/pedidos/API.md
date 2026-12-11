# API de pedidos

Issues **#15** (criação, consulta e cupons), **#20** (confirmação, cancelamento e regras), **#1** (estoque) e **#22** (documentação). Dupla vermelha: Alexsandro e Allen.

Base: `http://localhost:3000/api`. A persistência está explicada em [`PERSISTENCIA.md`](./PERSISTENCIA.md).

## Como rodar

```bash
npm install
npm run db:start                     # PostgreSQL local (PGlite) na porta 5544; deixe aberto
# em outro terminal, com .env configurado (DATABASE_URL, JWT_SECRET, SEED_PASSWORD):
npx sequelize-cli db:migrate --options-path .sequelizerc.cjs
npx sequelize-cli db:seed:all --options-path .sequelizerc.cjs
npm start
```

Para testar no VS Code (extensão REST Client), use a seção **PEDIDOS** do [`marketplace.http`](../../marketplace.http). Ela faz login, cria o pedido de R$ 193,00, confirma e cancela. A senha vem do `SEED_PASSWORD` do `.env`.

## Autenticação e permissões

Todas as rotas exigem `Authorization: Bearer <token>`. O token sai de `POST /api/auth/login` (#18).

| Rota | cliente | admin | vendedor |
| --- | --- | --- | --- |
| `GET /pedidos` | os próprios | todos (`?clienteId=` opcional) | 403 |
| `POST /pedidos` | cria para si | 403 | 403 |
| `GET /pedidos/:id` | só os próprios | qualquer um | 403 |
| `POST /pedidos/:id/cupons` | só os próprios | 403 | 403 |
| `POST /pedidos/:id/confirmar` | só os próprios | 403 | 403 |
| `POST /pedidos/:id/cancelar` | só os próprios | 403 | 403 |

O dono do pedido vem do **token**, nunca do corpo. O CPF e a senha nunca aparecem nas respostas.

## Status HTTP

| Status | Quando |
| --- | --- |
| 200 / 201 | sucesso (201 na criação) |
| 400 | corpo ou parâmetro inválido (Zod) |
| 401 | token ausente, inválido ou expirado |
| 403 | papel sem acesso ou pedido de outro cliente |
| 404 | pedido, produto ou cupom não encontrado |
| 409 | regra de negócio: estoque, cupom (vencido, mínimo, limite, repetido, cumulativo) ou status |

Formato: `{ "ok": true, "dados": ... }` ou `{ "ok": false, "erros": ["..."] }`, com **todas** as mensagens de uma vez.

## Rotas

### `POST /api/pedidos`: criar pedido aberto

```json
{ "itens": [{ "produtoId": 1, "quantidade": 1 }, { "produtoId": 4, "quantidade": 1 }] }
```

- `itens`: pelo menos 1; `produtoId` e `quantidade` inteiros maiores que zero.
- `clienteId`, preço ou qualquer outro campo é recusado (400 "Campo não permitido").
- O preço de cada item é copiado do produto e fica gravado como **preço da compra**.
- Itens e cupons só mudam enquanto o pedido está `aberto`.

Resposta `201` (pedido aberto: valores **previstos**, calculados na hora):

```json
{
  "ok": true,
  "dados": {
    "id": 1, "clienteId": 1, "status": "aberto",
    "itens": [
      { "produtoId": 1, "nome": "Mouse", "categoria": "eletronicos", "vendedorId": 1, "quantidade": 1, "precoUnitario": 120 },
      { "produtoId": 4, "nome": "Livro de JavaScript", "categoria": "livros", "vendedorId": 2, "quantidade": 1, "precoUnitario": 80 }
    ],
    "cupons": [],
    "subtotal": 200, "descontos": 0, "frete": 28, "total": 228,
    "tributosAproximados": 14.4, "comissaoTotal": 21.6,
    "repasses": [
      { "vendedorId": 1, "valorBruto": 120, "comissao": 9.6, "valorRepasse": 110.4 },
      { "vendedorId": 2, "valorBruto": 80, "comissao": 12, "valorRepasse": 68 }
    ],
    "criadoEm": "2026-12-09T12:00:00.000Z", "atualizadoEm": "2026-12-09T12:00:00.000Z"
  }
}
```

### `GET /api/pedidos` e `GET /api/pedidos/:id`

Filtros: `?status=aberto|confirmado|cancelado` e, para admin, `?clienteId=`. Um pedido aberto com cupom que venceu aparece com os valores `null` e o campo `avisos` explicando o motivo.

### `POST /api/pedidos/:id/cupons`

```json
{ "codigo": "PDA15" }
```

A classe `Pedido` herdada confere, antes de gravar: existência (404), vencimento, valor mínimo, limite de 2 cupons, repetição e cumulatividade (409). Ordem dos descontos: percentual → fixo → frete, com teto de 30% do subtotal.

### `POST /api/pedidos/:id/confirmar`

Em uma única transação no banco:

1. confere o dono e o status (só `aberto`);
2. recalcula tudo e **revalida os cupons**;
3. trava os produtos e confere o estoque de **todos** os itens. Se faltar qualquer um, responde 409 com **todas** as faltas e não altera nada;
4. dá baixa no estoque e grava `subtotal`, `descontos`, `frete`, `total` e o desconto de cada cupom.

```json
{ "ok": false, "erros": [
  "Estoque insuficiente: Livro de JavaScript (pedido 50, disponível 10)",
  "Estoque insuficiente: Alimento 1 (pedido 40, disponível 10)"
] }
```

### `POST /api/pedidos/:id/cancelar`

| Status atual | Resultado |
| --- | --- |
| `aberto` | `cancelado`, `estoqueDevolvido: false` |
| `confirmado` | `cancelado`, itens devolvidos ao estoque, `estoqueDevolvido: true` |
| `cancelado` | 409 "O pedido já está cancelado.", sem devolver de novo |

## Regras de status

```text
           confirmar              cancelar
 aberto ─────────────▶ confirmado ─────────▶ cancelado
   │                                            ▲
   └──────────────────── cancelar ──────────────┘
```

A tabela fica em `src/config/regras.js` (`TRANSICOES_STATUS`).

## Regras de cálculo (preservadas da lógica herdada)

| Regra | Como funciona |
| --- | --- |
| Frete | taxa da região (Norte 35, Nordeste 25, Centro-Oeste 30, Sudeste 20, Sul 22) + R$ 1,50 por unidade; grátis a partir de R$ 300 após desconto ou com cupom `frete` |
| Tributos | por categoria, sobre os itens antes do desconto; informativos, **não somam** no total |
| Comissão | por categoria, sobre os itens antes do desconto; repasse = bruto − comissão |
| Total | subtotal − descontos + frete, nunca negativo |

## Pedido de exemplo (R$ 193,00)

Ana (Nordeste), Mouse (R$ 120) + Livro de JavaScript (R$ 80), cupons `BEMVINDO10` e `PDA15`:

```text
Subtotal                              R$ 200,00
(-) BEMVINDO10: 10%                 - R$  20,00
(-) PDA15                           - R$  15,00
(+) Frete: R$ 25,00 + 2 x R$ 1,50   + R$  28,00
TOTAL                                 R$ 193,00
Tributos R$ 14,40 | Comissão R$ 21,60 | Repasses R$ 110,40 e R$ 68,00
```

## Issue #1: estoque

A consulta e a baixa usam a **mesma fonte**: a coluna `produtos.estoque` no PostgreSQL. O roteiro da issue (estoque 10 → confirma 1 → 9 → cancela → 10) está coberto em `src/tests/pedidos-confirmacao.test.js`.

> `GET /api/produtos` ainda é a rota legada em memória. Ela passa a mostrar o estoque do banco quando o CRUD de produtos da #14 usar o `ProdutoModel`. Nenhuma regra nova de estoque é necessária, como pede a issue.

## Swagger (#22)

As rotas estão documentadas em blocos `@openapi` no próprio `src/routes/pedidosRoutes.js`. Quando a configuração base do Swagger existir, basta incluir `./src/routes/*.js` no `apis` do `swagger-jsdoc`. A especificação foi validada com `swagger-jsdoc` e `@apidevtools/swagger-parser`: 6 operações, 7 schemas, sem erros.

## Testes

```bash
npm test
```

| Arquivo | Cobre |
| --- | --- |
| `pedidos-persistencia.test.js` | migrations, associações, restrições do banco, preço da compra (#13) |
| `pedidos-api.test.js` | JWT, papéis, propriedade, Zod, criação, consulta e cupons (#15) |
| `pedidos-confirmacao.test.js` | R$ 193,00, falta de estoque, cupom vencido na confirmação, frete, devolução, status, log (#20 e #1) |

Todos rodam num PostgreSQL em memória (PGlite), com as migrations e os seeders reais, sem `.env` nem banco instalado.
