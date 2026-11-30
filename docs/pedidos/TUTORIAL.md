# Tutorial: pedidos e regras de negócio

Este tutorial explica, passo a passo, tudo o que foi acrescentado ao MercadoÁgil na entrega **"Pedidos e regras de negócio"**. A ideia é que qualquer pessoa do time consiga entender o porquê de cada arquivo, reproduzir as mudanças e dar continuidade.

| # | Atividade | Prazo | Seção |
| --- | --- | --- | --- |
| 1 | Models, migrations e relacionamentos de pedidos, itens e cupons, guardando o preço da compra | 05/12 | [Etapa 1](#etapa-1-models-migrations-e-relacionamentos) |
| 2 | Criação, listagem, consulta e aplicação de cupons; validação de dados e de propriedade | 08/12 | [Etapa 2](#etapa-2-criar-listar-consultar-e-aplicar-cupons) |
| 3 | Confirmação e cancelamento, estoque tudo ou nada, frete, tributos, descontos, comissão e regras de status | 10/12 | [Etapa 3](#etapa-3-confirmação-cancelamento-e-regras-de-status) |
| 4 | Testes do pedido de R$ 193,00, da falta de estoque e da devolução; documentação das rotas | 11/12 | [Etapa 4](#etapa-4-testes-e-documentação) |

---

## Visão geral

### Ponto de partida

Antes desta entrega, o projeto já tinha as regras de cálculo prontas na classe `Pedido` (frete, tributos, cupons, comissão, estoque tudo ou nada), mas:

- os pedidos e cupons viviam **só na memória** e sumiam ao fechar o programa;
- a API HTTP tinha apenas `GET` e `POST /api/pedidos`, e o `POST` já criava o pedido confirmado;
- não havia como consultar um pedido, aplicar cupom depois, confirmar ou cancelar pela API;
- qualquer pessoa via os pedidos de todos os clientes.

### Decisão principal: SQLite embutido no Node

Para criar models, migrations e relacionamentos **sem instalar nenhuma dependência nova**, usamos o módulo `node:sqlite`, que já vem no Node.js a partir da versão 22.13.

Por que ele:

- **Zero instalação:** não depende de compilação nativa nem de pacote externo.
- **Síncrono:** o `Marketplace`, o menu do terminal e os testes continuam chamando os métodos sem `await`. Nada do que já existia precisou virar assíncrono.
- **SQL de verdade:** chaves estrangeiras, `CHECK`, `UNIQUE` e transações funcionam como em qualquer banco relacional.

### Como as camadas conversam

```text
 Requisição HTTP                       Menu do terminal
       │                                      │
       ▼                                      │
 src/routes/pedidosRoutes.js                  │
 (identifica o cliente, escolhe o status HTTP)│
       │                                      │
       └──────────────┬───────────────────────┘
                      ▼
 src/services/Marketplace.js   (mesmos métodos de antes: criarPedido, confirmarPedido...)
                      │
                      ▼
 src/services/PedidosService.js
 (valida com Zod, confere propriedade, abre transação)
          │                              │
          ▼                              ▼
 src/models/Pedido.js            src/database/models/*
 (REGRAS: status, estoque,       (BANCO: lê e grava pedidos,
  cupons, frete, cálculos)        itens, cupons e repasses)
```

A regra de ouro do projeto continua valendo: **quem decide é a classe de domínio (`Pedido`)**. O serviço só carrega, pede a decisão e grava o resultado.

### Arquivos novos e alterados

| Arquivo | Situação | Etapa |
| --- | --- | --- |
| `src/database/conexao.js` | novo | 1 |
| `src/database/migrador.js` | novo | 1 |
| `src/database/migrar.js` | novo | 1 |
| `src/database/migrations/index.js` | novo | 1 |
| `src/database/migrations/001_criar_cupons.js` | novo | 1 |
| `src/database/migrations/002_criar_pedidos.js` | novo | 1 |
| `src/database/migrations/003_criar_itens_pedido.js` | novo | 1 |
| `src/database/migrations/004_criar_pedido_cupons.js` | novo | 1 |
| `src/database/migrations/005_criar_repasses_pedido.js` | novo | 1 |
| `src/database/models/CupomModel.js` | novo | 1 |
| `src/database/models/PedidoModel.js` | novo | 1 |
| `src/database/models/ItemPedidoModel.js` | novo | 1 |
| `src/database/models/PedidoCupomModel.js` | novo | 1 |
| `src/database/models/RepassePedidoModel.js` | novo | 1 |
| `src/schemas/pedidoSchema.js` | novo | 2 |
| `src/services/PedidosService.js` | novo | 2 e 3 |
| `src/routes/pedidosRoutes.js` | novo | 2 e 3 |
| `src/config/regras.js` | alterado | 3 |
| `src/models/Pedido.js` | alterado | 3 |
| `src/services/Marketplace.js` | alterado | 1, 2 e 3 |
| `src/index.js` | alterado | 2 |
| `src/tests/pedidos.test.js` | novo | 4 |
| `docs/pedidos/ROTAS.md` | novo | 4 |
| `docs/pedidos/TUTORIAL.md` | novo (este arquivo) | 4 |
| `marketplace.http` | alterado | 4 |
| `package.json` | alterado | 1 |
| `.gitignore` | alterado | 1 |

---

## Etapa 1: models, migrations e relacionamentos

> Prazo: 05/12

### 1.1 Conexão com o banco (`src/database/conexao.js`)

Três funções pequenas, usadas por todo o resto:

- **`abrirBanco(caminho)`**: abre o SQLite e liga `PRAGMA foreign_keys = ON`. Sem essa linha, o SQLite **ignora** as chaves estrangeiras. Por padrão, o banco é `:memory:` (temporário). Para gravar em disco, defina a variável `DB_PATH`.
- **`transacao(banco, operacao)`**: executa a operação entre `BEGIN` e `COMMIT`. Se a operação lançar erro **ou** devolver `{ ok: false }` (o padrão de resposta do projeto), faz `ROLLBACK`. Isso garante que um pedido nunca fique gravado pela metade.
- **`agoraIso()`**: data e hora atuais em ISO, usadas nos campos `criado_em`, `confirmado_em` etc.

### 1.2 Migrations (`src/database/migrations/`)

Uma migration é um arquivo que **cria ou altera a estrutura do banco** de forma versionada. Cada uma tem:

```js
export default {
  nome: '002_criar_pedidos',
  up(banco)   { /* cria */ },
  down(banco) { /* desfaz */ },
};
```

As cinco migrations, na ordem:

| Migration | Tabela | Para quê |
| --- | --- | --- |
| `001_criar_cupons` | `cupons` | Cupons de desconto, com `CHECK` no tipo e nos valores e `UNIQUE` no código |
| `002_criar_pedidos` | `pedidos` | Cabeçalho do pedido: dono, região de entrega, status, valores congelados e datas |
| `003_criar_itens_pedido` | `itens_pedido` | Itens com a **foto do produto e o preço da compra** |
| `004_criar_pedido_cupons` | `pedido_cupons` | Quais cupons cada pedido usou e quanto cada um descontou |
| `005_criar_repasses_pedido` | `repasses_pedido` | Quanto cada vendedor recebe em cada pedido confirmado |

A lista oficial e a ordem ficam em `migrations/index.js`. **Nunca altere uma migration que já rodou:** crie a próxima (`006_...`).

### 1.3 Executor de migrations (`src/database/migrador.js`)

- **`migrar(banco)`**: cria a tabela de controle `migracoes`, descobre quais migrations ainda não rodaram e aplica cada uma na sua própria transação. Rodar duas vezes é seguro, porque na segunda não acontece nada.
- **`desfazerUltima(banco)`**: executa o `down` da última migration aplicada (rollback).

O `Marketplace` chama `migrar()` no construtor, então o banco sempre nasce com as tabelas certas. Para rodar manualmente:

```bash
npm run db:migrate    # aplica as pendentes (banco em data/mercadoagil.sqlite)
npm run db:rollback   # desfaz a última
```

### 1.4 Relacionamentos

```text
 cupons 1 ──────────── N pedido_cupons N ──────────── 1 pedidos
                                                       │ 1
                                       ┌───────────────┼───────────────┐
                                       │ N                             │ N
                                  itens_pedido                  repasses_pedido
```

| Relacionamento | Tipo | Como está no banco | Comportamento ao apagar |
| --- | --- | --- | --- |
| Pedido → itens | 1:N | `itens_pedido.pedido_id REFERENCES pedidos` | `CASCADE`: os itens vão junto |
| Pedido ↔ cupons | N:N | tabela de ligação `pedido_cupons` | Pedido: `CASCADE`. Cupom: `RESTRICT` |
| Pedido → repasses | 1:N | `repasses_pedido.pedido_id REFERENCES pedidos` | `CASCADE` |

O `RESTRICT` no cupom é intencional: **um cupom que já foi usado não pode ser apagado**, para não perder o histórico do desconto concedido. O `Marketplace.excluirCupom()` confere isso antes e devolve uma mensagem amigável.

`cliente_id`, `produto_id` e `vendedor_id` ainda **não** têm chave estrangeira, porque clientes, produtos e vendedores continuam em memória (são de outras frentes do projeto). Quando essas tabelas existirem, basta uma migration nova adicionando as referências.

### 1.5 Guardando o preço da compra

Este é o ponto central da atividade 1. Quando um item entra no pedido, o serviço **copia** do cadastro do produto:

| Coluna em `itens_pedido` | Vem de |
| --- | --- |
| `preco_unitario` | `produto.preco` no momento da inclusão |
| `nome_produto` | `produto.nome` |
| `categoria` | `produto.categoria` (define tributo e comissão) |
| `vendedor_id` | `produto.vendedorId` (define o repasse) |

Assim, se o vendedor mudar o preço amanhã ou o produto for excluído, **o pedido de hoje continua com o valor que o cliente aceitou**. O cliente nunca envia o preço: ele vem sempre do cadastro, o que evita fraude no valor.

A mesma lógica de "foto" vale para:

- `pedidos.regiao_entrega`: se o cliente mudar de região, o frete do pedido antigo não muda;
- os valores (`subtotal`, `total`, `frete` etc.), gravados **na confirmação**;
- `pedido_cupons.codigo` e `valor_desconto`: quanto cada cupom realmente descontou;
- `repasses_pedido`: comissão e repasse congelados com a taxa vigente no dia.

### 1.6 Models (`src/database/models/`)

Cada model conhece **uma tabela** e traduz entre o banco (`snake_case`, datas em texto, `0/1`) e o formato que o domínio usa (`camelCase`, `Date`, `true/false`).

| Model | Principais métodos |
| --- | --- |
| `CupomModel` | `criar`, `criarSeNaoExistir` (seed), `listar`, `buscarPorId`, `buscarPorCodigo`, `atualizar`, `estaEmUso`, `excluir` |
| `PedidoModel` | `criar`, `buscarPorId`, `listar({ clienteId, status })`, `buscarCompleto`, `confirmar`, `cancelar`, `tocar` |
| `ItemPedidoModel` | `adicionar` (soma a quantidade se o produto já estiver no pedido), `listarPorPedido` |
| `PedidoCupomModel` | `vincular`, `registrarDescontos`, `listarPorPedido` (com `JOIN` em `cupons`) |
| `RepassePedidoModel` | `salvar`, `listarPorPedido` |

O `PedidoModel` expõe os relacionamentos como propriedades, o que deixa o uso bem legível:

```js
pedidos.itens.adicionar(pedidoId, item);
pedidos.cupons.vincular(pedidoId, cupomId, codigo);
pedidos.repasses.salvar(pedidoId, repasses);

const completo = pedidos.buscarCompleto(pedidoId); // pedido + itens + cupons + repasses
```

`CupomModel` devolve instâncias de `CupomDesconto`, a classe que já existia com as regras do cupom. Por isso, toda a lógica de validade, valor mínimo e cálculo foi reaproveitada sem mudanças.

### 1.7 Cupons no banco (`Marketplace.js`)

Os métodos `cadastrarCupom`, `listarCupons`, `buscarCupom`, `atualizarCupom` e `excluirCupom` mantiveram nome, entrada e saída, mas agora usam o `CupomModel`. Os cupons do seed (`BEMVINDO10`, `PDA15`, `FRETEZERO`, `UNICO20`) são inseridos com `INSERT OR IGNORE`, então não duplicam quando o banco é reaberto.

---

## Etapa 2: criar, listar, consultar e aplicar cupons

> Prazo: 08/12

### 2.1 Validação de dados com Zod (`src/schemas/pedidoSchema.js`)

Seguindo o padrão dos outros schemas do projeto, todas as entradas de pedido passam pelo Zod antes de qualquer regra:

| Schema | Valida |
| --- | --- |
| `criarPedidoSchema` | `itens` (mínimo 1), `produtoId` e `quantidade` inteiros e positivos, `cupons` (máximo 2, vindo de `MAX_CUPONS_POR_PEDIDO`), `confirmar` booleano |
| `itemPedidoSchema` | um item avulso (rota de adicionar item) |
| `aplicarCupomSchema` | `codigo` não vazio, já convertido para maiúsculas |
| `filtroPedidosSchema` | `status` da listagem (só `aberto`, `confirmado` ou `cancelado`) |
| `idPedidoSchema` | id do pedido na URL |

Ids e quantidades usam `z.coerce.number()`, porque o menu do terminal lê tudo como texto (`"2"`). As mensagens de erro são em português e indicam o campo, por exemplo: `itens.0.quantidade: A quantidade precisa ser um número inteiro maior que zero.`

### 2.2 Serviço de pedidos (`src/services/PedidosService.js`)

Toda operação segue os mesmos quatro passos:

1. **valida** a entrada com Zod;
2. **carrega** o pedido do banco e confere a **propriedade**;
3. **recria** a classe `Pedido` com `Pedido.restaurar()` e deixa ela decidir;
4. **grava** dentro de `transacao()`: ou grava tudo, ou nada.

Métodos públicos:

| Método | O que faz |
| --- | --- |
| `criar(entrada, { donoId })` | Cria o pedido com itens e cupons; se `confirmar: true`, confirma na mesma transação |
| `abrir(clienteId)` | Cria um pedido vazio (usado pelo menu, que monta item a item) |
| `listar({ clienteId, status })` | Lista com filtros |
| `consultar(id, { donoId })` | Devolve o pedido completo |
| `adicionarItem(id, item, { donoId })` | Inclui um item no pedido aberto |
| `aplicarCupom(id, codigo, { donoId })` | Aplica um cupom no pedido aberto |
| `confirmar(id, { donoId })` | Ver Etapa 3 |
| `cancelar(id, { donoId })` | Ver Etapa 3 |

Os erros seguem o padrão `{ ok: false, erros }` e ganharam o campo **`motivo`** (`validacao`, `proibido`, `nao_encontrado`, `conflito`). A rota HTTP usa esse campo para escolher o status (400, 403, 404, 409) sem precisar interpretar o texto da mensagem.

### 2.3 Validação de propriedade

"Propriedade" quer dizer: **o pedido pertence a um cliente, e só ele pode vê-lo ou alterá-lo.**

Onde a regra mora:

- **No serviço** (`#carregar`): se `donoId` foi informado e é diferente de `pedido.clienteId`, devolve `proibido` com a mensagem "Este pedido pertence a outro cliente.".
- **Na criação**: o pedido nasce com o dono identificado. Se o corpo tentar criar em nome de outro cliente, devolve `proibido`.
- **Na listagem**: a rota sempre filtra por `clienteId` do cliente identificado.

Como o cliente é identificado: pelo cabeçalho **`X-Cliente-Id`**, lido em `identificarCliente()` (`src/routes/pedidosRoutes.js`). Sem o cabeçalho, ou com um cliente inexistente, a resposta é `401`.

> **Importante:** o cabeçalho **identifica, mas não autentica**. É uma solução provisória até o projeto ter login. A troca é localizada: quando existir JWT, basta mudar `identificarCliente()` para ler o id do token. Serviço, regras e testes continuam iguais.

O menu do terminal não envia `donoId`, porque é usado pela equipe interna, que precisa enxergar todos os pedidos.

### 2.4 Rotas (`src/routes/pedidosRoutes.js` e `src/index.js`)

O `src/index.js` agora só encaminha tudo o que começa com `/api/pedidos` para `tratarPedidos()`, que concentra as rotas de pedido:

| Método | Rota | Ação |
| --- | --- | --- |
| `GET` | `/api/pedidos` | listar (com `?status=`) |
| `POST` | `/api/pedidos` | criar (nasce `aberto`) |
| `GET` | `/api/pedidos/:id` | consultar |
| `POST` | `/api/pedidos/:id/itens` | adicionar item |
| `POST` | `/api/pedidos/:id/cupons` | aplicar cupom |
| `POST` | `/api/pedidos/:id/confirmar` | confirmar |
| `POST` | `/api/pedidos/:id/cancelar` | cancelar |

**Mudança de comportamento:** antes, o `POST /api/pedidos` criava o pedido já confirmado. Agora, pela API, ele nasce **`aberto`**, e a confirmação é uma ação separada, como pede a atividade 3. Para manter o comportamento antigo numa única chamada, envie `"confirmar": true`.

Por compatibilidade, o método `Marketplace.criarPedido()` chamado direto (menu e testes antigos) continua confirmando por padrão.

Os exemplos completos de requisição e resposta estão em [`ROTAS.md`](./ROTAS.md).

---

## Etapa 3: confirmação, cancelamento e regras de status

> Prazo: 10/12

### 3.1 Regras de status centralizadas (`src/config/regras.js`)

Foi criada a tabela `TRANSICOES_STATUS`, que diz para onde cada status pode ir:

```js
export const TRANSICOES_STATUS = {
  aberto: ['confirmado', 'cancelado'],
  confirmado: ['cancelado'],
  cancelado: [],
};
```

```text
           confirmar              cancelar
 aberto ─────────────▶ confirmado ─────────▶ cancelado
   │                                            ▲
   └──────────────────── cancelar ──────────────┘
```

A classe `Pedido` ganhou `Pedido.podeMudarStatus(de, para)`, que consulta essa tabela. `confirmar()` e `cancelar()` passaram a usá-la em vez de comparações soltas. Para mudar uma regra de status, basta editar `regras.js`.

### 3.2 Ajustes na classe `Pedido` (`src/models/Pedido.js`)

Nenhuma regra de cálculo mudou. Os acréscimos foram:

| Mudança | Motivo |
| --- | --- |
| `static restaurar({...})` | Recria um pedido que veio do banco, com itens, cupons, status e a "foto" da confirmação |
| `static podeMudarStatus(de, para)` | Regra de status vinda de `regras.js` |
| Campo `motivo` nos erros de status e estoque | Para a API responder `409` |
| Campo `descontos` no resumo | Mostra quanto cada cupom descontou, e é isso que vai para `pedido_cupons.valor_desconto` |
| `cancelar()` devolve `estoqueDevolvido` | Deixa explícito se houve devolução ao estoque |

### 3.3 Confirmação, passo a passo

`PedidosService.confirmar()` faz:

1. carrega o pedido e confere a propriedade;
2. abre uma transação;
3. chama `pedido.confirmar()`, que:
   - confere se o status permite (só `aberto`);
   - confere se há itens;
   - **recalcula tudo** (ver 3.4), inclusive revalidando os cupons;
   - pede ao `Estoque` a baixa **tudo ou nada**;
4. se tudo deu certo, grava no banco: status e valores congelados (`pedidos`), quanto cada cupom descontou (`pedido_cupons`) e o repasse de cada vendedor (`repasses_pedido`);
5. se o banco falhar **depois** da baixa no estoque, o serviço devolve os itens ao estoque antes de propagar o erro, para não deixar estoque "sumido".

### 3.4 Regras de cálculo aplicadas na confirmação

Todas já existiam e foram mantidas; agora o resultado fica gravado.

| Regra | Onde está | Resumo |
| --- | --- | --- |
| **Estoque tudo ou nada** | `Estoque.darBaixa()` | Confere todos os itens; se faltar um, nenhum sai e a mensagem lista todos os que faltam |
| **Descontos** | `CupomDesconto` + `descontos.js` | Percentual, depois fixo, depois frete; máximo de 2 cupons; teto de 30% do subtotal |
| **Frete** | `calculos.js` | Taxa da região + R$ 1,50 por unidade; grátis a partir de R$ 300,00 (com desconto) ou com cupom de frete |
| **Tributos** | `calculos.js` | Por categoria, sobre o valor dos itens antes do desconto (informativo) |
| **Comissão e repasse** | `calculos.js` | Por categoria, sobre o valor dos itens antes do desconto; repasse = bruto − comissão |

### 3.5 Cancelamento e devolução

`PedidosService.cancelar()`:

| Status atual | O que acontece |
| --- | --- |
| `aberto` | Vira `cancelado`. Nada a devolver, pois o estoque nunca saiu (`estoqueDevolvido: false`) |
| `confirmado` | Vira `cancelado` e **devolve todos os itens** ao estoque (`estoqueDevolvido: true`) |
| `cancelado` | Recusa com `409`: "O pedido já está cancelado." |

Os valores congelados continuam gravados no pedido cancelado, para histórico. Os relatórios já consideram apenas pedidos `confirmado`, então o cancelado sai do faturamento automaticamente.

---

## Etapa 4: testes e documentação

> Prazo: 11/12

### 4.1 Testes (`src/tests/pedidos.test.js`)

Foram criados 18 testes com o executor nativo do Node (`node:test`), no mesmo estilo dos já existentes. A API é testada de verdade: o teste sobe o servidor numa porta livre e faz chamadas `fetch`.

**Banco**

- as migrations criam as cinco tabelas e não se repetem;
- o rollback desfaz a última migration;
- a chave estrangeira impede um item de apontar para um pedido inexistente;
- um cupom usado em pedido não pode ser excluído;
- os pedidos continuam salvos depois de fechar e reabrir o banco em arquivo.

**Preço da compra**

- depois de mudar o preço do Mouse para R$ 999,00, o pedido continua com R$ 120,00.

**Pedido de R$ 193,00** (cliente do Nordeste, Mouse + Livro de JavaScript, `BEMVINDO10` + `PDA15`)

```text
Subtotal                              R$ 200,00
(-) BEMVINDO10: 10% de R$ 200,00    - R$  20,00
(-) PDA15: desconto fixo            - R$  15,00
(+) Frete: R$ 25,00 + 2 x R$ 1,50   + R$  28,00
TOTAL                                 R$ 193,00

Tributos: R$ 14,40 | Comissão: R$ 21,60
Repasse: vendedor 1 = R$ 110,40 | vendedor 2 = R$ 68,00
```

O teste confere cada um desses valores, a baixa no estoque (Mouse −1, Livro −1) e que a consulta posterior, lida do banco, devolve exatamente o mesmo resultado.

**Falta de estoque**

- pedido com 1 Mouse (há estoque) e 2 Teclados (só há 1): a confirmação responde `409`, com a mensagem `Estoque insuficiente: Teclado Mecanico (pedido 2, disponível 1)`;
- **nenhum** dos dois produtos sai do estoque, nem o Mouse, e o pedido continua `aberto`;
- com `"confirmar": true` na criação, o pedido nem chega a ser gravado.

**Devolução**

- confirmar 3 Livros e cancelar: o estoque volta ao valor original e a resposta traz `estoqueDevolvido: true`;
- cancelar um pedido aberto não mexe no estoque.

**Rotas, propriedade e status**

- sem `X-Cliente-Id`: `401`;
- dados inválidos: `400` com a mensagem do campo;
- cliente 2 tentando ver, confirmar ou aplicar cupom no pedido do cliente 1: `403`;
- confirmar duas vezes, aplicar cupom em pedido confirmado, cancelar duas vezes ou confirmar um cancelado: `409`;
- filtro `?status=` e respostas `404`.

Para rodar:

```bash
npm test                                  # todos os testes (46)
node --test src/tests/pedidos.test.js     # só os de pedidos (18)
```

Os 28 testes que já existiam continuam passando sem nenhuma alteração.

### 4.2 Documentação

- [`ROTAS.md`](./ROTAS.md): referência de cada rota, com corpo, regras, exemplos de resposta e status HTTP;
- [`marketplace.http`](../../marketplace.http): roteiro clicável no VS Code (extensão REST Client), com o pedido de R$ 193,00, propriedade, falta de estoque e devolução;
- este tutorial.

---

## Como rodar

Requisito: **Node.js 22.13 ou mais novo** (por causa do `node:sqlite`). O `package.json` agora declara isso em `engines`.

```bash
npm install
npm test          # 46 testes
npm start         # API em http://localhost:3000/api
node index.js     # menu do terminal (igual a antes)
```

Para guardar os pedidos em arquivo, em vez de memória:

```bash
# Git Bash / Linux / macOS
DB_PATH=data/mercadoagil.sqlite npm start

# PowerShell
$env:DB_PATH = "data/mercadoagil.sqlite"; npm start
```

O arquivo do banco está no `.gitignore` e não vai para o repositório.

---

## Limitações conhecidas e próximos passos

Pontos que ficaram de fora do escopo desta entrega, de propósito, e merecem atenção do time:

1. **Clientes, vendedores, produtos e estoque ainda estão em memória.** Com `DB_PATH`, os pedidos ficam salvos, mas o estoque volta ao seed quando o programa reinicia. Por isso o padrão continua sendo o banco em memória. O próximo passo natural é migrar essas tabelas e adicionar as chaves estrangeiras de `cliente_id`, `produto_id` e `vendedor_id`.
2. **`X-Cliente-Id` não é autenticação.** Deve ser substituído por login (JWT ou sessão) assim que houver essa frente.
3. **Valores em `REAL`.** Os valores monetários são gravados com 2 casas, como já acontece no domínio. Uma evolução recomendada é guardar em centavos (`INTEGER`), para eliminar qualquer risco de arredondamento.
4. **Remover item** do pedido existe na classe `Pedido` (`removerItem`), mas ainda não foi exposto na API.
