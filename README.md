# 🛒 MercadoÁgil 2.0 — API de Pedidos

![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES%20Modules-F7DF1E?logo=javascript&logoColor=black)
![Zod](https://img.shields.io/badge/Zod-4-3068B7?logo=zod&logoColor=white)
![Testes](https://img.shields.io/badge/testes-npm%20test-43853D)
![Licença](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)

API REST de pedidos de um marketplace, desenvolvida em JavaScript com Node.js, Express, PostgreSQL, Sequelize, Zod e JWT. Projeto final do Módulo 2 do Programadores do Amanhã, desenvolvido pela **Squad 3**, a partir do projeto original do Módulo 1.

O MercadoÁgil registrava pedidos numa planilha e tinha sempre os mesmos problemas: cupom aplicado errado, pedido confirmado sem estoque, frete calculado "no olho", repasse errado para o vendedor, ninguém sabia quanto faturou e o CPF do cliente aparecia em qualquer tela. Este serviço resolve cada um deles com regras testadas.

## Como rodar — MercadoÁgil 2.0

Versão recomendada: Node.js 22 (LTS).

```bash
git clone https://github.com/danielmoreiradev/mercadoagil-api.git
cd mercadoagil-api
npm ci
```

Copie `.env.example` para `.env` (Linux/macOS: `cp .env.example .env`; PowerShell: `Copy-Item .env.example .env`). Para o PGlite local, mantenha os valores de conexão do exemplo (porta 5544, DB_LOCAL=pglite, DB_SSL=false). Preencha JWT_SECRET com um segredo de pelo menos 32 bytes e SEED_PASSWORD com uma senha exclusiva de demonstração (mínimo 8 caracteres, máximo 72 bytes).

No primeiro terminal, inicie o banco local:

```bash
npm run db:start
```

Em outro terminal, na pasta do projeto:

```bash
npm run db:migrate
npm run db:seed
npm start
```

Execute os seeders apenas uma vez em um banco vazio de desenvolvimento. O administrador é criado pelo seeder. Não versione .env nem pgdata.

Abra o [Swagger local](http://127.0.0.1:3000/docs). Para testar, com o banco local disponível, execute `npm test` em outro terminal. A validação de integração registrada na issue #21 em 13/12/2026 teve 148 testes aprovados.

### Roteiro rápido pelo Swagger

1. Autentique um cliente da região Nordeste em `POST /api/auth/login` e use o token no botão Authorize.
2. Consulte os produtos em `GET /api/produtos`. Crie um pedido com uma unidade do Mouse (R$ 120,00) e uma do Livro de JavaScript (R$ 80,00), usando os IDs retornados e o corpo indicado no Swagger.
3. Aplique BEMVINDO10 e PDA15 pelas operações de cupom do pedido.
4. Confira o total de R$ 193,00 e confirme o pedido.
5. Autentique-se como administrador para consultar os relatórios; como vendedor, consulte apenas o próprio repasse.

### Ambiente publicado

- [API no Render](https://mercadoagil-api-0rwh.onrender.com)
- [Swagger público](https://mercadoagil-api-0rwh.onrender.com/docs)

O serviço usa PostgreSQL no Render e executa migrations antes de iniciar (`npm run db:migrate && npm start`). A carga inicial e a validação final em produção são acompanhadas na issue #23.

### Completar a carga de demonstração no Render (Issue #23)

Execute após o merge e a publicação da versão corrigida, na raiz do clone oficial e com a árvore de trabalho limpa. No painel do PostgreSQL usado pelo serviço, confirme o **Hostname** externo, o **Database** e a **External Database URL**. A conexão externa precisa estar permitida para seu IP. Use uma senha de demonstração exclusiva, com pelo menos 8 caracteres e até 72 bytes, diferente da senha do administrador. Guarde a senha para retomar a carga, caso necessário. [Conexão externa ao Render Postgres](https://render.com/docs/postgresql-creating-connecting#external-connections)

```powershell
& {
    $ErrorActionPreference = 'Stop'
    $origem = git remote get-url origin
    if ($LASTEXITCODE -ne 0 -or $origem -notin @(
        'https://github.com/danielmoreiradev/mercadoagil-api.git',
        'https://github.com/danielmoreiradev/mercadoagil-api',
        'git@github.com:danielmoreiradev/mercadoagil-api.git'
    )) { throw 'Execute no clone oficial da Squad 3.' }

    $alteracoes = git status --porcelain
    if ($LASTEXITCODE -ne 0 -or $alteracoes) { throw 'Use um clone sem alterações pendentes.' }
    git switch main
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao trocar para a main local.' }
    git pull --ff-only origin main
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao atualizar a main por fast-forward.' }
    $local = git rev-parse HEAD
    $oficial = git rev-parse FETCH_HEAD
    if ($LASTEXITCODE -ne 0 -or $local -ne $oficial -or
        !(Test-Path -LiteralPath '.\scripts\carga-demonstracao-render.cjs' -PathType Leaf)) {
        throw 'A main local precisa coincidir com a main oficial já corrigida.'
    }

    npm.cmd ci --ignore-scripts --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar as dependências do lockfile.' }

    function Ler-Segredo($rotulo) {
        $segredo = Read-Host $rotulo -AsSecureString
        try { [System.Net.NetworkCredential]::new('', $segredo).Password }
        finally { $segredo.Dispose() }
    }

    $variaveis = 'NODE_ENV', 'ALLOW_DEMO_SEED', 'DEMO_SEED_PASSWORD', 'DATABASE_URL', 'DB_LOCAL'
    $anterior = @{}
    foreach ($nome in $variaveis) {
        $anterior[$nome] = [Environment]::GetEnvironmentVariable($nome, 'Process')
    }

    try {
        $hostRender = Read-Host 'Hostname externo exibido no painel do PostgreSQL'
        $bancoRender = Read-Host 'Nome do banco (Database) exibido no mesmo painel'
        $env:DATABASE_URL = Ler-Segredo 'External Database URL'
        $env:DEMO_SEED_PASSWORD = Ler-Segredo 'Senha exclusiva de demonstração'
        $env:NODE_ENV = 'production'
        $env:ALLOW_DEMO_SEED = 'true'
        Remove-Item Env:DB_LOCAL -ErrorAction SilentlyContinue

        node .\scripts\carga-demonstracao-render.cjs "$hostRender" "$bancoRender"
        if ($LASTEXITCODE -ne 0) { throw 'Carga ou conferência interrompida.' }
    }
    finally {
        foreach ($nome in $variaveis) {
            if ($null -eq $anterior[$nome]) {
                Remove-Item -LiteralPath "Env:$nome" -ErrorAction SilentlyContinue
            }
            else {
                [Environment]::SetEnvironmentVariable($nome, $anterior[$nome], 'Process')
            }
        }
    }
}
```

O script confere o banco, as migrations do repositório e o administrador criado na carga inicial. Antes e depois da execução, informa as quantidades dos registros esperados, sem contar dados de outros usuários. Executa, na ordem, os seeders `202612030002-seed-usuarios-clientes.cjs`, `202612030005-seed-vendedores.cjs` e `202612030006-seed-produtos.cjs`, com TLS e verificação do certificado. As variáveis da sessão são restauradas ao sair.

Ao terminar, confira no terminal **3 clientes, 3 vendedores e 8 produtos**. O script também confirma a preservação do administrador, verifica `/`, `/docs/`, a listagem e os oito detalhes de produto, além do HTTP 401 nas rotas protegidas sem token. Se houver erro, corrija a causa e repita com a mesma senha de demonstração. A validação completa da issue #23 ainda inclui login, acesso por papel e persistência após reinício no Render.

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

Consideram **somente pedidos confirmados**: faturamento total, quantidade de pedidos, ticket médio, faturamento por categoria (valor dos itens antes dos descontos), repasse por vendedor (bruto, comissão e valor a repassar) e top 3 produtos mais vendidos.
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
   * **`categorias` separada:** Evita a repetição de `aliquota` e `comissao` em cada produto.
   * **`regioes` separada:** Evita a duplicação de `frete_base` nos registros de clientes.
   * **Preço histórico em `itens_pedido`:** O atributo `preco_unitario` registra o valor praticado no momento da compra, impedindo que futuras alterações em `produtos.preco` alterem pedidos já fechados.

## Estrutura de pastas

```text
.
├── config/             # configuração do Sequelize CLI
├── migrations/         # criação e evolução das tabelas
├── seeders/            # dados iniciais
├── src/
│   ├── index.js        # inicialização do servidor
│   ├── app.js          # configuração do Express
│   ├── config/         # configurações
│   ├── controllers/    # requisições e respostas HTTP
│   ├── middlewares/    # autenticação, autorização e validação
│   ├── models/         # modelos Sequelize
│   ├── repositories/   # acesso aos dados
│   ├── routes/         # rotas da API
│   ├── schemas/        # validações Zod
│   ├── services/       # regras de negócio
│   ├── swagger/        # documentação OpenAPI
│   ├── tests/          # testes automatizados
│   ├── cli/            # legado do M1
│   └── data/           # dados do projeto original
└── docs/               # DER, consultas SQL e documentação
```

## Decisões da squad

* Separação entre rotas, controllers, services e repositories.
* Validação com Zod e respostas de erro padronizadas.
* Autenticação JWT e autorização por perfil e propriedade dos recursos.
* Transações no PostgreSQL para confirmação e cancelamento de pedidos, preservando a integridade do estoque.
* Senhas protegidas por hash e CPF omitido das respostas.
* Testes automatizados com node:test.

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

## Histórico do Módulo 1 — prints do terminal

As imagens abaixo registram a versão original do projeto, não a interface atual da API.

**Menu Principal:**

![Menu principal](./docs/img/1-Menu_Mercadoagil.png)

**Produtos Disponíveis:**

![Produtos disponíveis](./docs/img/2-Produtos.png)

**Resumo do Pedido (Exemplo de R$ 193,00):**

![Resumo do pedido](./docs/img/3-Resumo_pedido.png)

**Relatório de Repasse por Vendedor:**

![Repasse por vendedor](./docs/img/4-Repasse.png)

## Links

* Repositório da Squad 3: https://github.com/danielmoreiradev/mercadoagil-api
* API: https://mercadoagil-api-0rwh.onrender.com
* Swagger: https://mercadoagil-api-0rwh.onrender.com/docs
* Repositório original (M1): https://github.com/BrunaStefany/mercadoagil
* Post no LinkedIn do projeto original: https://lnkd.in/p/deWfCyUZ

## Licença

MIT. Veja o arquivo `LICENSE`.
