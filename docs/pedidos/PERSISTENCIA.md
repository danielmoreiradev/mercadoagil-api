# Persistência de pedidos com Sequelize e PostgreSQL

Issue **#13**, com apoio a **#15** e **#20**. Dupla vermelha: Alexsandro e Allen.

Este guia explica o que foi criado para gravar pedidos, itens e cupons aplicados no PostgreSQL, seguindo o DER aprovado (#7) e a base Sequelize (#11 / #32).

## Resumo

| O quê | Arquivo |
| --- | --- |
| Migration de pedidos | `migrations/202612030008-create-pedidos.cjs` |
| Migration de itens | `migrations/202612030009-create-itens-pedido.cjs` |
| Migration do vínculo com cupons | `migrations/202612030010-create-pedidos-cupons.cjs` |
| Models | `src/models/PedidoModel.js`, `ItemPedidoModel.js`, `PedidoCupomModel.js` |
| Associações | `src/models/index.js` (bloco "Pedidos (#13)") |
| Leitura e gravação | `src/repositories/pedidosRepository.js` |
| Ponte com as regras herdadas | `src/services/pedidosCalculo.js` |
| Testes | `src/tests/pedidos-persistencia.test.js` |
| PostgreSQL em memória para testes | `src/tests/support/bancoPostgresTeste.js` |

## 1. Tabelas (iguais ao DER)

```text
 clientes 1 ──── N pedidos 1 ──── N itens_pedido N ──── 1 produtos
                     │
                     N
               pedidos_cupons
                     N
                     │
                  cupons
```

**`pedidos`**

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | BIGINT | PK |
| `cliente_id` | BIGINT | FK → `clientes`. `RESTRICT`: cliente com pedido não é apagado |
| `status` | VARCHAR(20) | `aberto` (padrão), `confirmado` ou `cancelado` (`CHECK`) |
| `subtotal`, `descontos`, `frete`, `total` | NUMERIC(12,2) | começam em 0 e são gravados na confirmação; `total >= 0` (`CHECK`) |
| `criado_em`, `atualizado_em` | TIMESTAMP | preenchidos automaticamente |

**`itens_pedido`**

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | BIGINT | PK |
| `pedido_id` | BIGINT | FK → `pedidos`. `CASCADE`: apagar o pedido apaga os itens |
| `produto_id` | BIGINT | FK → `produtos`. `RESTRICT`: produto vendido não é apagado |
| `quantidade` | INTEGER | maior que zero (`CHECK`) |
| `preco_unitario` | NUMERIC(12,2) | **preço da compra**, maior que zero (`CHECK`) |

O par (`pedido_id`, `produto_id`) é único: o mesmo produto aparece uma vez por pedido, e adicionar de novo soma a quantidade.

**`pedidos_cupons`** (tabela intermediária do N:N)

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `pedido_id` | BIGINT | PK + FK → `pedidos` (`CASCADE`) |
| `cupom_id` | BIGINT | PK + FK → `cupons`. `RESTRICT`: cupom usado não é apagado |
| `valor_desconto_aplicado` | NUMERIC(12,2) | quanto aquele cupom descontou, gravado na confirmação |

A PK composta impede o mesmo cupom duas vezes no pedido.

## 2. Preço da compra

Quando o item entra no pedido, o repositório **copia `produtos.preco` para `itens_pedido.preco_unitario`**. O cliente nunca envia preço. Se o produto mudar de preço depois, o pedido continua com o valor da compra. Há teste para isso.

## 3. Associações (`src/models/index.js`)

| Associação | Uso |
| --- | --- |
| `ClienteModel.hasMany(PedidoModel, { as: 'pedidos' })` | pedidos de um cliente |
| `PedidoModel.belongsTo(ClienteModel, { as: 'cliente' })` | dono do pedido |
| `PedidoModel.hasMany(ItemPedidoModel, { as: 'itens' })` | itens do pedido |
| `ItemPedidoModel.belongsTo(ProdutoModel, { as: 'produto' })` | produto do item |
| `PedidoModel.belongsToMany(CupomModel, { through: PedidoCupomModel, as: 'cupons' })` | cupons do pedido |
| `CupomModel.belongsToMany(PedidoModel, { ..., as: 'pedidos' })` | pedidos que usaram o cupom |
| `PedidoModel.hasMany(PedidoCupomModel, { as: 'vinculosCupons' })` | ler e gravar `valor_desconto_aplicado` |

Exemplo:

```js
const pedido = await PedidoModel.findByPk(id, {
  include: ['cliente', { association: 'itens', include: ['produto'] }, 'cupons'],
});
```

Os models de pedido convertem `NUMERIC` em número (o driver `pg` entrega como texto, `'193.00'`).

## 4. Repositório (`src/repositories/pedidosRepository.js`)

Só lê e grava. Quem decide os valores é a classe `Pedido` herdada.

| Função | O que faz |
| --- | --- |
| `criarPedido({ clienteId, itens })` | cria o pedido aberto e os itens com o preço da compra |
| `adicionarItem(pedidoId, { produtoId, quantidade })` | inclui ou soma um item (só pedido aberto) |
| `vincularCupom(pedidoId, cupomId)` | grava o vínculo (só pedido aberto) |
| `buscarPedido(pedidoId)` | pedido completo: itens, cupons e região, **sem CPF** |
| `listarPedidos({ clienteId, status })` | filtros opcionais; sem `clienteId`, lista todos (para o admin) |
| `confirmarPedido(pedidoId, valores)` | confirma em transação (ver abaixo) |
| `cancelarPedido(pedidoId)` | cancela e devolve o estoque se estava confirmado |

**Confirmação em uma transação**

1. trava o pedido (`SELECT ... FOR UPDATE`) e confere se está aberto;
2. trava os produtos em ordem de id (evita deadlock) e confere o estoque de **todos** os itens;
3. se faltar qualquer um, devolve **todas** as faltas e não altera nada;
4. dá baixa no estoque, grava `subtotal`, `descontos`, `frete`, `total` e o `valor_desconto_aplicado` de cada cupom.

O bloqueio de linha garante o "tudo ou nada" mesmo com dois pedidos confirmando ao mesmo tempo, e evita devolução duplicada em dois cancelamentos simultâneos.

As respostas seguem o padrão do projeto: `{ ok: true, dados }` ou `{ ok: false, erros, motivo }`, com `motivo` igual a `validacao`, `nao_encontrado` ou `conflito`. O serviço e as rotas usam o motivo para escolher 400, 404 ou 409.

## 5. Ponte com as regras (`src/services/pedidosCalculo.js`)

`calcularPedido(pedidoDoBanco)` monta a classe `Pedido` e devolve subtotal, descontos (ordem percentual → fixo → frete, teto de 30%), frete, tributos, comissão, repasses e `descontosPorCupom`. Nenhuma regra foi reescrita.

Fluxo que o serviço de confirmação (#20) vai usar:

```js
const pedido = await buscarPedido(id);
const calculo = calcularPedido(pedido);            // regras herdadas
if (!calculo.ok) return calculo;                   // cupom vencido, mínimo etc.
const { subtotal, descontoTotal, frete, total, descontosPorCupom } = calculo.dados;
return confirmarPedido(id, { subtotal, descontos: descontoTotal, frete, total, descontosPorCupom });
```

**Tributos e comissão** não têm coluna no DER, por causa da 3FN: são calculados a partir de `itens_pedido.preco_unitario` e da categoria do produto. Se a equipe quiser congelar também esses valores, é preciso uma migration nova, combinada com quem cuida do DER.

## 6. Como testar

```bash
npm install
npm test
```

Os testes de pedidos sobem um **PostgreSQL em memória** (PGlite) e aplicam as migrations e os seeders reais. Não precisa de `pgdata`, `.env` nem banco instalado.

| Teste | Resultado esperado |
| --- | --- |
| Colunas das 3 tabelas | iguais ao DER |
| Associações | pedido → cliente, itens → produto, cupons; cliente → pedidos; cupom → pedidos |
| Restrições do banco | recusa status inválido, quantidade 0, cupom repetido; FKs impedem apagar cupom usado e produto vendido |
| Preço da compra | o pedido mantém R$ 80,00 depois que o livro passa a custar R$ 999,00 |
| Pedido de exemplo | total **R$ 193,00**, descontos R$ 35,00, frete R$ 28,00, tributos R$ 14,40, comissão R$ 21,60, repasses R$ 110,40 e R$ 68,00 |
| Falta de estoque | as duas faltas listadas juntas; nenhum produto sai do estoque |
| Devolução | o estoque volta ao cancelar o pedido confirmado; um segundo cancelamento é recusado sem devolver de novo |
| Rollback | desfazer as migrations remove todas as tabelas |

Pelo `sequelize-cli`, com o banco local ligado (`npm run db:start`) e o `DATABASE_URL` configurado:

```bash
npx sequelize-cli db:migrate --options-path .sequelizerc.cjs
npx sequelize-cli db:seed:all --options-path .sequelizerc.cjs
npx sequelize-cli db:migrate:undo --options-path .sequelizerc.cjs   # desfaz a última
```

> No Node.js 26, o `sequelize-cli` só lê a configuração se o arquivo se chamar `.sequelizerc.cjs`. Essa correção está na #35. Sem ela, use um `--options-path` apontando para uma cópia `.cjs` do `.sequelizerc`.

## 7. Rotas

As rotas que usam este repositório (#15, #20 e #1) estão em [`API.md`](./API.md).

Seeder de pedidos não foi criado: a rubrica (#11) não pede pedidos no seed.
