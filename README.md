# 🛒 MercadoÁgil: Microsserviço de Pedidos

![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES%20Modules-F7DF1E?logo=javascript&logoColor=black)
![Zod](https://img.shields.io/badge/Zod-4-3068B7?logo=zod&logoColor=white)
![Testes](https://img.shields.io/badge/testes-npm%20test-43853D)
![Licença](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)

Serviço de pedidos de um marketplace, feito em JavaScript puro com Node.js e executado no terminal. Projeto final do Módulo 1 do Programadores do Amanhã, desenvolvido pelo **SQUAD**.

O MercadoÁgil registrava pedidos numa planilha e tinha sempre os mesmos problemas: cupom aplicado errado, pedido confirmado sem estoque, frete calculado "no olho", repasse errado para o vendedor, ninguém sabia quanto faturou e o CPF do cliente aparecia em qualquer tela. Este serviço resolve cada um deles com regras testadas.

## Como rodar

Versão recomendada: Node.js 22 (LTS).

```bash
git clone [https://github.com/BrunaStefany/mercadoagil](https://github.com/BrunaStefany/mercadoagil)
cd mercadoagil
npm install
npm start

```

Ao abrir, o sistema carrega os dados de exemplo (`src/data/seed.js`) e mostra o menu principal:

```text
1. Clientes   2. Vendedores   3. Produtos   4. Cupons   5. Pedidos   6. Relatórios   0. Sair

```

Para rodar a suíte de testes automatizados (28 testes validando cálculo, estoque e LGPD):

```bash
npm test

```

### Roteiro rápido: o pedido de exemplo

1. `5` (Pedidos), `1` (Criar pedido), ID ou CPF do cliente (ex: Ana Souza, CPF `12345678909`).
2. `2` (Adicionar item): produto `1` (Mouse), quantidade `1`. Repita com o produto `4` (Livro de JavaScript), quantidade `1`.
3. `3` (Aplicar cupom): `BEMVINDO10`. Repita com `PDA15`.
4. `4` (Ver resumo): o total deve ser **R$ 193,00**.
5. `5` (Confirmar pedido), `0` para voltar, `6` (Relatórios), `1` (Exibir relatório completo).

## Banco de dados local — MercadoÁgil 2.0

Copie o arquivo `.env.example` para `.env` e configure `DATABASE_URL`, `SEED_PASSWORD` e `JWT_SECRET`.
Use um segredo de JWT com no mínimo 32 bytes.

Instale as dependências:

```bash
npm ci
```

Inicie o banco local:

```bash
npm run db:start
```

Em outro terminal, execute:

```bash
npm run db:migrate
npm run db:seed
npm start
```

Abra http://127.0.0.1:3000/docs para registrar e autenticar clientes e vendedores.
O usuário admin é criado pelo seeder.

Execute os seeders apenas uma vez em um banco vazio.
Utilize uma senha exclusiva para os dados de demonstração.

Não versione o arquivo .env nem a pasta pgdata.

Para executar os testes:

```bash
npm test
```

## Regras de negócio

### Estoque: tudo ou nada

* Ao confirmar, o pedido confere **todos os itens de uma vez** no estoque.
* Se faltar qualquer item, nada é confirmado e nada sai do estoque. A mensagem lista **todos** os itens em falta.
* Pedido confirmado dá baixa no estoque. Pedido confirmado e depois cancelado devolve os itens.
* O pedido só aceita mudanças (itens e cupons) enquanto estiver `aberto`. Os status são `aberto`, `confirmado` e `cancelado`.

### Cupons

| Tipo | O que faz | Exemplo |
| --- | --- | --- |
| `percentual` | tira uma porcentagem | `BEMVINDO10`: 10% |
| `fixo` | tira um valor em reais | `PDA15`: R$ 15,00 |
| `frete` | zera o frete | `FRETEZERO` |

1. Cupom vencido é recusado, mesmo que estivesse válido quando foi cadastrado (também é conferido de novo ao confirmar).
2. O subtotal precisa atingir o valor mínimo do cupom.
3. No máximo 2 cupons por pedido, e o mesmo cupom não entra duas vezes.
4. Cupom não cumulativo só pode ser usado sozinho.
5. O desconto total nunca passa de 30% do subtotal, e o total nunca fica negativo.

Cadastro e exclusão de cupons são exclusivos do admin (`/api/cupons`). Um cupom já usado em pedido não pode ser excluído (`409`), para preservar o histórico de descontos.

### Ordem de aplicação dos descontos

1. **Percentuais primeiro.** Se houver dois, o segundo incide sobre o que sobrou depois do primeiro.
2. **Fixos depois**, somados e limitados ao que ainda resta do subtotal.
3. **Frete por último:** o cupom de frete zera o frete e não entra na conta do desconto.
4. **Teto:** a soma de percentuais e fixos é cortada em 30% do subtotal.

### Frete

`taxa da região + R$ 1,50 por unidade`, um só por pedido, mesmo com vendedores diferentes.

| Norte | Nordeste | Centro-Oeste | Sudeste | Sul |
| --- | --- | --- | --- | --- |
| R$ 35,00 | R$ 25,00 | R$ 30,00 | R$ 20,00 | R$ 22,00 |

Frete grátis quando o valor já com descontos chega a **R$ 300,00**, ou quando o pedido usa cupom do tipo `frete`. Pedido vazio não paga frete.

### Tributos, comissão e repasse

Calculados sobre o valor dos itens, **antes dos descontos**. Cupom e frete são custo do marketplace e não diminuem o repasse.

| Categoria | eletronicos | livros | alimentos | vestuario | casa |
| --- | --- | --- | --- | --- | --- |
| Tributos (informativo, não soma no total) | 12% | 0% | 5% | 8% | 10% |
| Comissão do marketplace | 8% | 15% | 10% | 12% | 10% |

Repasse do vendedor = soma dos itens dele menos a comissão desses itens. Só pedidos **confirmados** geram repasse.

### Exemplo completo

Cliente do Nordeste compra 1 Mouse (eletrônicos, R$ 120,00) e 1 Livro de JavaScript (livros, R$ 80,00), com `BEMVINDO10` e `PDA15`:

```text
Subtotal                              R$ 200,00
(-) BEMVINDO10: 10% de R$ 200,00    - R$  20,00
(-) PDA15: desconto fixo            - R$  15,00
(+) Frete: R$ 25,00 + 2 x R$ 1,50   + R$  28,00
TOTAL                                 R$ 193,00

Desconto total: R$ 35,00 (dentro do teto de 30% = R$ 60,00)
Tributos aproximados: 12% x 120,00 + 0% x 80,00 = R$ 14,40

Repasse:
Vendedor 1    R$ 120,00 - comissão 8% (R$ 9,60)   = R$ 110,40
Vendedor 2    R$  80,00 - comissão 15% (R$ 12,00) = R$  68,00
Comissão total do marketplace: R$ 21,60

```

### Relatórios

Consideram **somente pedidos confirmados**: faturamento total, quantidade de pedidos, ticket médio, total de descontos, tributos e comissões, faturamento por categoria (valor dos itens antes dos descontos), repasse por vendedor (bruto, comissão e valor a repassar) e top 3 produtos mais vendidos.
## Modelagem do Banco de Dados e Normalização (3FN)

![Diagrama Entidade-Relacionamento - MercadoÁgil](docs/img/der-mercadoagil.png)

### Entidades, Chaves e Cardinalidades

O banco de dados relacional do **MercadoÁgil 2.0** é composto por **10 tabelas** normalizadas:

* **Relações 1:1 (Um-para-Um):**
  * `usuarios` (1) — (1) `clientes`: Cada conta de acesso pode possuir um perfil de cliente (`clientes.usuario_id` FK).
  * `usuarios` (1) — (1) `vendedores`: Cada conta de acesso pode possuir um perfil de vendedor (`vendedores.usuario_id` FK).
* **Relações 1:N (Um-para-Muitos):**
  * `regioes` (1) — (N) `clientes`: Uma região atende vários clientes (`clientes.regiao_entrega_id` FK), centralizando a taxa de frete base.
  * `clientes` (1) — (N) `pedidos`: Um cliente pode realizar vários pedidos (`pedidos.cliente_id` FK).
  * `pedidos` (1) — (N) `itens_pedido`: Um pedido contém vários itens (`itens_pedido.pedido_id` FK).
  * `produtos` (1) — (N) `itens_pedido`: Um produto pode integrar vários itens de pedidos (`itens_pedido.produto_id` FK).
  * `vendedores` (1) — (N) `produtos`: Um vendedor cadastra vários produtos (`produtos.vendedor_id` FK).
  * `categorias` (1) — (N) `produtos`: Uma categoria classifica vários produtos (`produtos.categoria_id` FK).
* **Relação N:N (Muitos-para-Muitos):**
  * `pedidos` (N) — (N) `cupons`: Resolvida pela tabela intermediária **`pedidos_cupons`** (`pedido_id` PK/FK, `cupom_id` PK/FK), registrando o `valor_desconto_aplicado` em cada aplicação.

### Justificativa da Terceira Forma Normal (3FN)

1. **1FN:** Todos os atributos são atômicos e grupos repetitivos foram isolados nas tabelas `itens_pedido` e `pedidos_cupons`.
2. **2FN:** Todos os atributos não-chave dependem integralmente da chave primária completa de suas respectivas tabelas (inclusive na tabela associativa `pedidos_cupons`).
3. **3FN:** Eliminaram-se dependências transitivas separando entidades independentes:
   * **`categorias` separada:** Evita a repetição de `aliquota_imposto` e `percentual_comissao` em cada produto.
   * **`regioes` separada:** Evita a duplicação de `frete_base` nos registros de clientes.
   * **Preço histórico em `itens_pedido`:** O atributo `preco_unitario` registra o valor praticado no momento da compra, impedindo que futuras alterações em `produtos.preco_atual` alterem pedidos já fechados.

## Estrutura de pastas

```text
.
├── index.js                  # ponto de entrada: abre o menu
├── package.json              # "type": "module"
├── src/
│   ├── cli/                  # menus e interação com o usuário
│   ├── config/               # regras de negócio centralizadas
│   ├── data/                 # seed.js e seedCupons.js
│   ├── models/               # Cliente, Vendedor, Produto, CupomDesconto, Estoque, Pedido
│   ├── schemas/              # validações estruturadas com Zod
│   ├── services/             # Marketplace.js e relatorios.js
│   └── tests/                # testes automatizados com npm test
└── docs/
    └── img/                  # prints e recursos visuais do projeto

```

## Decisões do squad

* **O menu só lê e mostra.** Quem decide é o `Marketplace` e as classes. As regras de negócio não se espalham pelas telas.
* **Toda resposta padronizada.** Nenhum dado inválido ou erro inesperado derruba o programa. As mensagens são amigáveis e em português.
* **Encapsulamento e Transacionalidade.** Estoque e status do pedido só mudam por métodos seguros (`confirmar()`, `cancelar()`), garantindo a regra "tudo ou nada".
* **Privacidade e LGPD.** O CPF é validado estritamente no cadastro, mas é omitido (`undefined`) em listagens e buscas públicas.
* **Testes Automatizados.** Suíte robusta construída com o executor nativo do Node.js (`node:test`), cobrindo cálculos, integridade de estoque e proteção de dados.


## Créditos e responsabilidades

O MercadoÁgil 2.0 é uma evolução do projeto desenvolvido no Módulo 1 do Programadores do Amanhã, preservando as contribuições da equipe original e incorporando as melhorias desenvolvidas pela Squad 3 no Módulo 2.

### Equipe original — Módulo 1 (M1)

| Integrante | Responsabilidades |
| --- | --- |
| **Johnson** | Classe Cliente, schemas de validação e suporte à orquestração de buscas. |
| **Marlon Neves** | Classe Vendedor, schemas e agregação de dados financeiros. |
| **Matheus Gregorio** | Classe Produto, schemas e centralização de regras matemáticas. |
| **Alef Barros** | Classes Estoque e Pedido, garantindo a integridade transacional. |
| **Laissa Vitória** | Classe CupomDesconto, schemas e aplicação de limites e tetos de desconto. |
| **Bruna Stefany** | `seed.js`, relatórios financeiros, testes automatizados, correções de integração e documentação. |

### Squad 3 — Módulo 2 (M2)

| Integrante | Responsabilidades |
| --- | --- |
| **Daniel Moreira** | Estruturação da API REST com Express, middlewares, autenticação, autorização, documentação Swagger, testes e integração. |
| **Patrick (patrickryam2)** | Configuração do PostgreSQL e Sequelize, modelagem do banco de dados, DER, normalização, migrations e seeders. |
| **viicmartns** | Modelagem do catálogo, migrations e seeders de categorias, vendedores e produtos, CRUD de produtos e validações com Zod. |
| **Sky Moura** | Implementação de rotas, controllers e consultas SQL dos relatórios, além da documentação sobre alternativas de banco de dados. |
| **Alexsandro Souza Menezes** | Modelagem de pedidos, aplicação de cupons, confirmação, cancelamento e implementação das regras de negócio. |
| **Allen Lee** | Gerenciamento de cupons pela API (`POST`, `GET` e `DELETE` em `/api/cupons`, só para admin) com Sequelize, testes de aceite e documentação Swagger das rotas de cupom. |
| **Maria Vitória Espínola Carneiro** | Organização dos créditos e responsabilidades, atualização das instruções do README e revisão da documentação da API e do Swagger. |

## Prints do Terminal

**Menu Principal:**

![Menu principal](./docs/img/1-Menu_Mercadoagil.png)

**Produtos Disponíveis:**

![Produtos disponíveis](./docs/img/2-Produtos.png)

**Resumo do Pedido (Exemplo de R$ 193,00):**

![Resumo do pedido](./docs/img/3-Resumo_pedido.png)

**Relatório de Repasse por Vendedor:**

![Repasse por vendedor](./docs/img/4-Repasse.png)

## Links

* Repositório: https://github.com/BrunaStefany/mercadoagil
* Post no LinkedIn:https://lnkd.in/p/deWfCyUZ

## Licença

MIT. Veja o arquivo `LICENSE`.
