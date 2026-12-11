-- Relatório de faturamento total, quantidade de pedidos e ticket médio.
-- Considera somente pedidos confirmados, sem duplicar seus valores.

SELECT
    COALESCE(SUM(p.total), 0) AS faturamento,
    COUNT(*) AS quantidade,
    COALESCE(ROUND(AVG(p.total), 2), 0) AS ticket_medio
FROM pedidos p
WHERE p.status = 'confirmado';


-- Faturamento por categoria.
-- Usa o preço registrado no momento da compra, antes dos descontos.

SELECT
    c.id,
    c.nome,
    SUM(i.quantidade * i.preco_unitario) AS faturamento
FROM itens_pedido i
JOIN pedidos p ON p.id = i.pedido_id
JOIN produtos pr ON pr.id = i.produto_id
JOIN categorias c ON c.id = pr.categoria_id
WHERE p.status = 'confirmado'
GROUP BY c.id, c.nome
ORDER BY faturamento DESC;


-- Repasse por vendedor.
-- A comissão é calculada sobre o valor bruto dos itens.

WITH itens_confirmados AS (
    SELECT
        pr.vendedor_id,
        ROUND(i.quantidade * i.preco_unitario, 2) AS bruto,
        ROUND(
            ROUND(i.quantidade * i.preco_unitario, 2)
            * c.comissao / 100, 2
        ) AS comissao
    FROM itens_pedido i
    JOIN pedidos p ON p.id = i.pedido_id
    JOIN produtos pr ON pr.id = i.produto_id
    JOIN categorias c ON c.id = pr.categoria_id
    WHERE p.status = 'confirmado'
)
SELECT
    v.id,
    v.cnpj,
    v.nome_loja AS nome,
    SUM(ic.bruto) AS bruto,
    SUM(ic.comissao) AS comissao,
    SUM(ic.bruto) - SUM(ic.comissao) AS repasse
FROM itens_confirmados ic
JOIN vendedores v ON v.id = ic.vendedor_id
GROUP BY v.id, v.cnpj, v.nome_loja
ORDER BY repasse DESC;


-- Top 3 produtos mais vendidos.
-- Agrupa os produtos e ordena pela quantidade total vendida.

SELECT
    pr.id,
    pr.nome,
    SUM(i.quantidade) AS quantidade,
    SUM(i.quantidade * i.preco_unitario) AS faturamento
FROM itens_pedido i
JOIN pedidos p ON p.id = i.pedido_id
JOIN produtos pr ON pr.id = i.produto_id
WHERE p.status = 'confirmado'
GROUP BY pr.id, pr.nome
ORDER BY quantidade DESC, faturamento DESC, pr.id
LIMIT 3;