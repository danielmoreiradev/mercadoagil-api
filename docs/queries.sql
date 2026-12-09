-- =====================================================================
-- Relatórios financeiros (M2) — consultas comentadas
-- Parâmetros: :inicio, :fim (datas, opcionais), :vendedorId (opcional)
-- Regras comuns:
--   * só pedidos com status = 'confirmado' entram; ao cancelar, o pedido
--     sai dos quatro relatórios;
--   * valor do item = ROUND(quantidade * preco_unitario, 2): o mesmo
--     arredondamento por item de src/services/calculo-pedido.js;
--   * comissão = ROUND(valor * i.comissao, 2), usando a taxa congelada em
--     itens_pedido, nunca a taxa atual da categoria (histórico imutável);
--   * repasse = bruto - comissão (sem descontar cupom nem frete).
-- =====================================================================

-- CTE compartilhada pelas consultas 2, 3 e 4.
-- JOIN itens_pedido -> pedidos: itens não têm status nem data; o pedido tem.
WITH itens_confirmados AS (
  SELECT i.pedido_id, i.produto_id, i.vendedor_id, i.categoria_id, i.quantidade,
         ROUND(i.quantidade * i.preco_unitario::numeric, 2) AS bruto,
         ROUND(ROUND(i.quantidade * i.preco_unitario::numeric, 2) * i.comissao::numeric, 2) AS comissao
  FROM itens_pedido i
  JOIN pedidos p ON p.id = i.pedido_id
  WHERE p.status = 'confirmado'
    AND (:inicio::date IS NULL OR p.criado_em >= :inicio::date)
    AND (:fim::date    IS NULL OR p.criado_em <  :fim::date + 1)
    AND (:vendedorId::int IS NULL OR i.vendedor_id = :vendedorId::int)
)

-- ---------------------------------------------------------------------
-- 1) FATURAMENTO, QUANTIDADE E TICKET MÉDIO  (SUM, COUNT, AVG)
-- Sem JOIN com itens: somar pedidos.total depois de juntar com itens
-- repetiria o total uma vez por item e DUPLICARIA o faturamento.
-- (Para vendedor, o serviço troca por SUM(bruto) sobre itens_confirmados.)
-- ---------------------------------------------------------------------
SELECT COALESCE(SUM(p.total), 0)         AS faturamento,
       COUNT(*)                          AS quantidade,
       COALESCE(ROUND(AVG(p.total), 2), 0) AS ticket_medio
FROM pedidos p
WHERE p.status = 'confirmado'
  AND (:inicio::date IS NULL OR p.criado_em >= :inicio::date)
  AND (:fim::date    IS NULL OR p.criado_em <  :fim::date + 1);

-- ---------------------------------------------------------------------
-- 2) FATURAMENTO POR CATEGORIA  (GROUP BY)
-- JOIN categorias: traz o nome; o item guarda só categoria_id.
-- ---------------------------------------------------------------------
SELECT c.id, c.nome, SUM(ic.bruto) AS faturamento
FROM itens_confirmados ic
JOIN categorias c ON c.id = ic.categoria_id
GROUP BY c.id, c.nome
ORDER BY faturamento DESC;

-- ---------------------------------------------------------------------
-- 3) REPASSE POR VENDEDOR  (bruto - comissão)
-- JOIN vendedores: nome e CNPJ. Comissão vem de i.comissao (congelada).
-- ---------------------------------------------------------------------
SELECT v.id, v.cnpj, v.nome,
       SUM(ic.bruto)                    AS bruto,
       SUM(ic.comissao)                 AS comissao,
       SUM(ic.bruto) - SUM(ic.comissao) AS repasse
FROM itens_confirmados ic
JOIN vendedores v ON v.id = ic.vendedor_id
GROUP BY v.id, v.cnpj, v.nome
ORDER BY repasse DESC;

-- ---------------------------------------------------------------------
-- 4) TOP 3 PRODUTOS  (ranking)
-- JOIN produtos: nome. Desempate determinístico: valor e depois id.
-- ---------------------------------------------------------------------
SELECT pr.id, pr.nome,
       SUM(ic.quantidade) AS quantidade,
       SUM(ic.bruto)      AS faturamento
FROM itens_confirmados ic
JOIN produtos pr ON pr.id = ic.produto_id
GROUP BY pr.id, pr.nome
ORDER BY quantidade DESC, faturamento DESC, pr.id
LIMIT 3;

-- ---------------------------------------------------------------------
-- CONFERÊNCIA: pedido de exemplo da rubrica confirmado
--   faturamento = 110,40   |   repasse (soma dos vendedores) = 68,00
-- Depois de cancelar o pedido, os quatro relatórios devem zerar/diminuir.
-- ---------------------------------------------------------------------
