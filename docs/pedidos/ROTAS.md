# API de Pedidos: referência das rotas

Base: `http://localhost:3000/api` (suba o servidor com `npm start`).

Os exemplos usam os dados do seed: cliente **1** (Ana Souza, Nordeste), cliente **2** (Bruno Lima, Sudeste), produto **1** (Mouse, R$ 120,00, estoque 10), produto **2** (Teclado Mecânico, R$ 250,00, estoque 1) e produto **4** (Livro de JavaScript, R$ 80,00, estoque 12).

Para testar no VS Code, use o arquivo [`marketplace.http`](../../marketplace.http), que já tem todas as chamadas abaixo em ordem.

## Identificação do cliente (propriedade)

Todas as rotas de pedidos exigem o cabeçalho:

```http
X-Cliente-Id: 1
```

- Cada cliente **só lista, consulta e altera os próprios pedidos**.
- Ao criar, o pedido pertence ao cliente do cabeçalho. Se o corpo trouxer outro `clienteId`, a resposta é `403`.

> **Atenção:** o cabeçalho identifica, mas **não autentica**: qualquer pessoa pode enviar qualquer número. Quando o projeto tiver login (por exemplo, JWT), basta trocar a função `identificarCliente()` em `src/routes/pedidosRoutes.js` para ler o id do token.

## Padrão das respostas

Sucesso:

```json
{ "ok": true, "dados": { ... } }
```

Erro (sempre com **todas** as mensagens de uma vez):

```json
{ "ok": false, "erros": ["mensagem 1", "mensagem 2"], "motivo": "validacao" }
```

| `motivo` | Status HTTP | Quando acontece |
| --- | --- | --- |
| `validacao` | 400 | Corpo inválido, produto ou cupom inexistente, cupom vencido ou abaixo do valor mínimo |
| `nao_autenticado` | 401 | Falta o `X-Cliente-Id` ou o cliente não existe |
| `proibido` | 403 | O pedido é de outro cliente |
| `nao_encontrado` | 404 | O pedido não existe |
| `conflito` | 409 | Estoque insuficiente ou mudança de status não permitida |

## Resumo das rotas

| Método | Rota | O que faz | Sucesso |
| --- | --- | --- | --- |
| `GET` | `/pedidos` | Lista os pedidos do cliente (`?status=` opcional) | 200 |
| `POST` | `/pedidos` | Cria um pedido | 201 |
| `GET` | `/pedidos/:id` | Consulta um pedido | 200 |
| `POST` | `/pedidos/:id/itens` | Adiciona um item (pedido aberto) | 200 |
| `POST` | `/pedidos/:id/cupons` | Aplica um cupom (pedido aberto) | 200 |
| `POST` | `/pedidos/:id/confirmar` | Confirma e dá baixa no estoque | 200 |
| `POST` | `/pedidos/:id/cancelar` | Cancela e devolve o estoque, se já confirmado | 200 |

---

## `POST /pedidos`: criar pedido

Cria o pedido com status **`aberto`**. O preço, o nome, a categoria e o vendedor de cada item são copiados do cadastro do produto **no momento da compra**: o cliente não envia preço.

**Corpo:**

| Campo | Tipo | Obrigatório | Regra |
| --- | --- | --- | --- |
| `itens` | lista | sim | pelo menos 1 item |
| `itens[].produtoId` | inteiro | sim | maior que zero; o produto precisa existir |
| `itens[].quantidade` | inteiro | sim | maior que zero |
| `cupons` | lista de textos | não | no máximo 2 códigos (maiúsculas ou minúsculas) |
| `confirmar` | booleano | não | `true` cria **e** confirma na mesma chamada (padrão: `false`) |
| `clienteId` | inteiro | não | se enviado, precisa ser igual ao `X-Cliente-Id` |

**Exemplo:**

```http
POST /api/pedidos
X-Cliente-Id: 1
Content-Type: application/json

{
  "itens": [
    { "produtoId": 1, "quantidade": 1 },
    { "produtoId": 4, "quantidade": 1 }
  ],
  "cupons": ["BEMVINDO10", "PDA15"]
}
```

**Resposta `201`:**

```json
{
  "ok": true,
  "dados": {
    "id": 1,
    "clienteId": 1,
    "itens": [
      { "produtoId": 1, "nome": "Mouse", "categoria": "eletronicos", "vendedorId": 1, "quantidade": 1, "precoUnitario": 120 },
      { "produtoId": 4, "nome": "Livro de JavaScript", "categoria": "livros", "vendedorId": 2, "quantidade": 1, "precoUnitario": 80 }
    ],
    "cupons": ["BEMVINDO10", "PDA15"],
    "descontos": [
      { "codigo": "BEMVINDO10", "tipo": "percentual", "valor": 20 },
      { "codigo": "PDA15", "tipo": "fixo", "valor": 15 }
    ],
    "subtotal": 200,
    "descontoTotal": 35,
    "frete": 28,
    "total": 193,
    "tributosAproximados": 14.4,
    "comissaoTotal": 21.6,
    "repasses": [
      { "vendedorId": 1, "valorBruto": 120, "comissao": 9.6, "valorRepasse": 110.4 },
      { "vendedorId": 2, "valorBruto": 80, "comissao": 12, "valorRepasse": 68 }
    ],
    "status": "aberto",
    "regiaoEntrega": "nordeste",
    "criadoEm": "2026-12-05T13:55:53.200Z",
    "confirmadoEm": null,
    "canceladoEm": null
  }
}
```

**Erros comuns:**

```jsonc
// 400: quantidade inválida
{ "ok": false, "erros": ["itens.0.quantidade: A quantidade precisa ser um número inteiro maior que zero."], "motivo": "validacao" }

// 409: "confirmar": true sem estoque (nada é gravado)
{ "ok": false, "erros": ["Estoque insuficiente: Teclado Mecanico (pedido 2, disponível 1)"], "motivo": "conflito" }
```

---

## `GET /pedidos`: listar pedidos do cliente

Devolve só os pedidos do cliente do cabeçalho, do mais antigo para o mais novo.

| Query | Valores |
| --- | --- |
| `status` (opcional) | `aberto`, `confirmado` ou `cancelado` |

```http
GET /api/pedidos?status=confirmado
X-Cliente-Id: 1
```

Resposta `200`: `{ "ok": true, "dados": [ ...pedidos no mesmo formato acima... ] }`.

Se um pedido aberto tiver um cupom que venceu, ele continua na lista com `id`, `clienteId`, `status` e o campo `erros` explicando por que o total não pôde ser calculado.

---

## `GET /pedidos/:id`: consultar pedido

```http
GET /api/pedidos/1
X-Cliente-Id: 1
```

- `200`: pedido completo.
- `403`: `{ "ok": false, "erros": ["Este pedido pertence a outro cliente."], "motivo": "proibido" }`
- `404`: `{ "ok": false, "erros": ["Pedido não encontrado."], "motivo": "nao_encontrado" }`

Para pedidos **confirmados ou cancelados**, os valores vêm da "foto" gravada na confirmação: mudanças posteriores de preço, cupom ou taxa não alteram o pedido.

---

## `POST /pedidos/:id/itens`: adicionar item

Só funciona com o pedido **aberto**. Se o produto já estiver no pedido, a quantidade é somada e o preço da primeira inclusão é mantido.

```http
POST /api/pedidos/2/itens
X-Cliente-Id: 2
Content-Type: application/json

{ "produtoId": 8, "quantidade": 2 }
```

Resposta `200` com o pedido atualizado.

---

## `POST /pedidos/:id/cupons`: aplicar cupom

Só funciona com o pedido **aberto**.

```http
POST /api/pedidos/1/cupons
X-Cliente-Id: 1
Content-Type: application/json

{ "codigo": "PDA15" }
```

Regras conferidas (todas as falhas voltam juntas, com status `400`):

1. o cupom existe e não está vencido;
2. o subtotal atinge o valor mínimo do cupom;
3. no máximo 2 cupons por pedido, sem repetir;
4. cupom não cumulativo só pode ser usado sozinho;
5. o desconto total nunca passa de 30% do subtotal.

---

## `POST /pedidos/:id/confirmar`: confirmar pedido

```http
POST /api/pedidos/1/confirmar
X-Cliente-Id: 1
```

O que acontece, nesta ordem:

1. confere se o status permite a confirmação (só `aberto`);
2. recalcula tudo: cupons (validade e mínimo de novo), frete, tributos e comissão;
3. confere o estoque de **todos** os itens. Se faltar qualquer um, responde `409` e **nada** sai do estoque;
4. dá baixa no estoque e grava os valores, os descontos por cupom e os repasses por vendedor.

Resposta `200` com `status: "confirmado"` e `confirmadoEm` preenchido.

---

## `POST /pedidos/:id/cancelar`: cancelar pedido

```http
POST /api/pedidos/1/cancelar
X-Cliente-Id: 1
```

| Status atual | Resultado | Estoque |
| --- | --- | --- |
| `aberto` | `200`, vira `cancelado` | não muda (`estoqueDevolvido: false`) |
| `confirmado` | `200`, vira `cancelado` | itens devolvidos (`estoqueDevolvido: true`) |
| `cancelado` | `409`: "O pedido já está cancelado." | não muda |

---

## Regras de status

```text
           confirmar              cancelar
 aberto ─────────────▶ confirmado ─────────▶ cancelado
   │                                            ▲
   └──────────────────── cancelar ──────────────┘
```

- Itens e cupons só mudam com o pedido `aberto`.
- `cancelado` é final: não volta a `aberto` nem a `confirmado`.
- A tabela de transições fica em `src/config/regras.js` (`TRANSICOES_STATUS`).
