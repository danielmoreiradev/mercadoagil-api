
# Revisão da documentação — Swagger e README

## Identificação

- Projeto: MercadoÁgil 2.0
- Issue: #22
- Responsável pela revisão: Maria Vitória Espínola Carneiro
- Data: 11/12/2026
- Commit revisado: `fa6c894`
- Branch de revisão: `docs/swagger-revisao`

## 1. Objetivo

Revisar a documentação da API, verificar a correspondência entre as rotas implementadas e o Swagger, validar os exemplos de pedidos e conferir a documentação do banco de dados e do README.

## 2. Ambiente de validação

| Componente | Configuração |
| --- | --- |
| Sistema operacional | Windows 11 |
| Node.js | v24.20.0 |
| npm | 11.19.0 |
| Banco local | PGlite |
| ORM | Sequelize 6.37.8 |
| API | http://127.0.0.1:3000 |
| Swagger | http://127.0.0.1:3000/docs |
| OpenAPI | 3.0.3 |

## 3. Validação do Swagger

A interface Swagger foi acessada com sucesso na rota `/docs`.

Foram verificadas as seguintes informações:

- Título: MercadoÁgil 2.0.
- Versão: 2.0.0.
- Especificação OpenAPI 3.0.3.
- Disponibilidade do botão de autorização Bearer JWT.
- Documentação da rota `GET /`.

### Cobertura da documentação

| Recurso | Operações implementadas | Operações documentadas |
| --- | ---: | ---: |
| Identificação da API | 1 | 1 |
| Clientes | 5 | 0 |
| Vendedores | 5 | 0 |
| Produtos | 5 | 0 |
| Cupons | 5 | 0 |
| Pedidos | 2 | 0 |
| Total | 23 | 1 |

A versão analisada apresenta cobertura documental de aproximadamente 4,35%, considerando as operações HTTP explicitamente definidas na API.

A ausência das operações foi confirmada pela inspeção de `src/routes/legado.js` e de `documentoSwagger.paths`.

## 4. Testes manuais da API

| Método | Endpoint | Resultado |
| --- | --- | --- |
| GET | `/` | HTTP 200 |
| GET | `/api/clientes` | HTTP 200 — 3 clientes |
| GET | `/api/vendedores` | HTTP 200 — 3 vendedores |
| GET | `/api/produtos` | HTTP 200 — 8 produtos |
| GET | `/api/cupons` | HTTP 200 — 4 cupons |
| GET | `/api/pedidos` | HTTP 200 — lista inicialmente vazia |
| POST | `/api/pedidos` | Pedido criado e confirmado |
| GET | `/api/pedidos` | Pedido criado retornado na listagem |
| GET | `/rota-nao-identificada` | HTTP 404 |

As requisições GET de listagem retornaram `ok: true`.

A listagem de clientes não apresentou o CPF, respeitando a regra de privacidade prevista no projeto.

As rotas de listagem responderam sem o envio de token. É necessário verificar com a equipe quais operações deverão exigir autenticação após a integração das funcionalidades de autorização.

## 5. Validação do pedido de exemplo

Foi utilizada a rota `POST /api/pedidos` com o seguinte corpo:

```json
{
  "clienteId": 1,
  "itens": [
    {
      "produtoId": 1,
      "quantidade": 1
    },
    {
      "produtoId": 4,
      "quantidade": 1
    }
  ],
  "cupons": ["BEMVINDO10", "PDA15"]
}
```

### Comparação dos resultados

| Informação | Esperado | Obtido |
| --- | ---: | ---: |
| Subtotal | R$ 200,00 | R$ 200,00 |
| Desconto total | R$ 35,00 | R$ 35,00 |
| Frete | R$ 28,00 | R$ 28,00 |
| Total | R$ 193,00 | R$ 193,00 |
| Tributos aproximados | R$ 14,40 | R$ 14,40 |
| Comissão total | R$ 21,60 | R$ 21,60 |
| Repasse vendedor 1 | R$ 110,40 | R$ 110,40 |
| Repasse vendedor 2 | R$ 68,00 | R$ 68,00 |

O pedido retornou com status `confirmado`.

Todos os valores corresponderam ao exemplo apresentado no README.

A consulta posterior retornou o pedido criado. Entretanto, esse teste não comprova a persistência do pedido no PostgreSQL após o reinício da aplicação.

## 6. Revisão do banco de dados

Foram consultados:

- `docs/decisoes-banco.md`
- `docs/pedidos/PERSISTENCIA.md`
- `docs/img/der-mercadoagil.png`
- `src/models/index.js`
- Diretório `migrations/`

### Entidades

Foram identificadas 10 migrations e os models correspondentes às entidades:

- usuarios
- regioes
- clientes
- cupons
- categorias
- vendedores
- produtos
- pedidos
- itens_pedido
- pedidos_cupons

### Relacionamentos

| Relacionamento | Cardinalidade |
| --- | --- |
| Usuário e cliente | 1:1 |
| Usuário e vendedor | 1:1 |
| Região e clientes | 1:N |
| Categoria e produtos | 1:N |
| Vendedor e produtos | 1:N |
| Cliente e pedidos | 1:N |
| Pedido e itens | 1:N |
| Produto e itens | 1:N |
| Pedidos e cupons | N:N |

As associações do Sequelize estão coerentes com as cardinalidades descritas no README.

### Normalização

A documentação apresenta justificativas para a Primeira, Segunda e Terceira Formas Normais.

Foram identificados os seguintes pontos:

- Separação dos itens dos pedidos.
- Utilização da tabela intermediária `pedidos_cupons`.
- Separação das categorias e regiões.
- Armazenamento do preço histórico dos produtos nos itens dos pedidos.

A revisão verificou a coerência geral da documentação. Não foi realizada uma auditoria exaustiva de todas as dependências funcionais, colunas e restrições do banco.

## 7. Revisão do README

| Item | Situação |
| --- | --- |
| Instruções de instalação | Atualização proposta no PR #48 |
| Variáveis de ambiente | Documentação proposta no PR #48 |
| Inicialização da API | Atualização proposta no PR #48 |
| Link local do Swagger | Inclusão proposta no PR #48 |
| Créditos dos integrantes | Atualização proposta no PR #47 |
| Imagem do DER | Arquivo existente |
| Documentação da normalização | Presente |
| Imagens do terminal | Referentes à versão original |
| Link do repositório na seção Links | Necessita atualização ou identificação como repositório original |
| Link do LinkedIn | Não testado |
| Endereço público da API | Não confirmado |

## 8. Inconsistências e recomendações

| ID | Inconsistência ou observação | Recomendação |
| --- | --- | --- |
| INC-01 | 22 operações HTTP não documentadas no Swagger da versão analisada | Complementar a documentação OpenAPI após a integração das rotas |
| INC-02 | README apresenta instruções da versão original executada pelo terminal | Revisar e integrar as alterações propostas no PR #48 |
| INC-03 | Rotas de listagem respondem sem token, apesar da configuração Bearer JWT no Swagger | Conferir os requisitos de autenticação e autorização da Issue #18 |
| INC-04 | Rotas específicas de confirmação, cancelamento e aplicação de cupons em pedidos não estão disponíveis na versão analisada | Revisar após a integração das Issues #15 e #20 |
| INC-05 | Link na seção Links aponta para o repositório original | Identificar o repositório M1 e acrescentar o repositório M2 |
| INC-06 | Imagens do README representam a interface de terminal do M1 | Identificar como registros históricos ou complementar com imagens da API |
| INC-07 | Endereço público da API ainda não confirmado | Acrescentar o endereço após confirmação da publicação |

## 9. Testes automatizados

Durante a validação local da Issue #5, foram obtidos os seguintes resultados:

- 69 testes executados.
- 69 testes aprovados.
- 0 falhas.
- 0 testes ignorados.
- 6 suítes de testes.
- Tempo de execução: aproximadamente 6,81 segundos.

A aprovação da suíte existente não significa que todas as operações da API estejam documentadas ou que todas as funcionalidades das demais branches tenham sido integradas.

## 10. Conclusão

A API e a interface Swagger estavam acessíveis no ambiente local durante a revisão.

Os endpoints de listagem testados funcionaram corretamente, e o pedido de exemplo apresentou todos os valores esperados.

A documentação do banco de dados apresentou coerência geral com as entidades e associações analisadas.

O principal ponto identificado foi a baixa cobertura da documentação OpenAPI na versão revisada.

Recomenda-se uma nova validação após a integração das funcionalidades desenvolvidas nas demais branches e a aprovação dos PRs de documentação.

Nenhum código-fonte da aplicação foi alterado durante esta revisão.
