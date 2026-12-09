import { QueryTypes } from 'sequelize';
import { sequelize } from '../models/index.js';

/*
 * Relatórios financeiros em SQL (substitui as agregações em memória do M1).
 * Funções públicas: faturamento, porCategoria, repasse, top3 e consultar(tipo).
 * Todas passam por resolverFiltros(): é ali que ficam as permissões.
 */

// Item confirmado com valores congelados na compra (ver docs/queries.sql).
const CTE = `
  WITH itens_confirmados AS (
    SELECT i.pedido_id, i.produto_id, i.vendedor_id, i.categoria_id, i.quantidade,
           ROUND(i.quantidade * i.preco_unitario::numeric, 2) AS bruto,
           ROUND(ROUND(i.quantidade * i.preco_unitario::numeric, 2) * i.comissao::numeric, 2) AS comissao
    FROM itens_pedido i
    JOIN pedidos p ON p.id = i.pedido_id
    WHERE p.status = 'confirmado'
      AND (:inicio::date IS NULL OR p.criado_em >= :inicio::date)
      AND (:fim::date IS NULL OR p.criado_em < :fim::date + 1)
      AND (:vendedorId::int IS NULL OR i.vendedor_id = :vendedorId::int)
  )`;

const num = (v) => Number(v ?? 0);
const arredondar = (v) => Math.round(v * 100) / 100;
const run = (sql, replacements) =>
  sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

function erroHttp(status, mensagem) {
  const erro = new Error(mensagem);
  erro.status = status;
  return erro;
}

// Permissões: admin consulta tudo (ou um vendedor específico);
// vendedor só enxerga o próprio ID; qualquer outro papel é negado.
function resolverFiltros(filtros = {}, usuario) {
  let vendedorId = filtros.vendedorId ?? null;

  if (usuario?.papel === 'vendedor') {
    if (vendedorId && Number(vendedorId) !== Number(usuario.vendedorId)) {
      throw erroHttp(403, 'Vendedor não pode consultar relatório de outro vendedor');
    }
    vendedorId = usuario.vendedorId;
  } else if (usuario?.papel !== 'admin') {
    throw erroHttp(403, 'Acesso negado aos relatórios');
  }

  return { inicio: filtros.inicio ?? null, fim: filtros.fim ?? null, vendedorId };
}

export async function faturamento(filtros, usuario) {
  const r = resolverFiltros(filtros, usuario);
  // Admin: soma pedidos.total sem JOIN com itens (evita duplicar).
  // Vendedor/filtro por vendedor: soma só os itens dele.
  const sql = r.vendedorId
    ? `${CTE}
       SELECT COALESCE(SUM(bruto), 0) AS faturamento,
              COUNT(DISTINCT pedido_id) AS quantidade
       FROM itens_confirmados`
    : `SELECT COALESCE(SUM(p.total), 0) AS faturamento, COUNT(*) AS quantidade
       FROM pedidos p
       WHERE p.status = 'confirmado'
         AND (:inicio::date IS NULL OR p.criado_em >= :inicio::date)
         AND (:fim::date IS NULL OR p.criado_em < :fim::date + 1)`;
  const [row] = await run(sql, r);
  const total = num(row.faturamento);
  const quantidade = num(row.quantidade);
  return {
    faturamento: total,
    quantidade,
    ticketMedio: quantidade ? arredondar(total / quantidade) : 0,
  };
}

export async function porCategoria(filtros, usuario) {
  const r = resolverFiltros(filtros, usuario);
  const rows = await run(
    `${CTE}
     SELECT c.id, c.nome, SUM(ic.bruto) AS faturamento
     FROM itens_confirmados ic
     JOIN categorias c ON c.id = ic.categoria_id
     GROUP BY c.id, c.nome
     ORDER BY faturamento DESC`, r);
  return rows.map((x) => ({ id: x.id, categoria: x.nome, faturamento: num(x.faturamento) }));
}

// Chamada diretamente pela rota de repasse: roda só esta consulta,
// mantendo a validação de permissão e do ID do vendedor.
export async function repasse(filtros, usuario) {
  const r = resolverFiltros(filtros, usuario);
  const rows = await run(
    `${CTE}
     SELECT v.id, v.cnpj, v.nome,
            SUM(ic.bruto) AS bruto,
            SUM(ic.comissao) AS comissao,
            SUM(ic.bruto) - SUM(ic.comissao) AS repasse
     FROM itens_confirmados ic
     JOIN vendedores v ON v.id = ic.vendedor_id
     GROUP BY v.id, v.cnpj, v.nome
     ORDER BY repasse DESC`, r);
  return rows.map((x) => ({
    id: x.id, cnpj: x.cnpj, nome: x.nome,
    bruto: num(x.bruto), comissao: num(x.comissao), repasse: num(x.repasse),
  }));
}

export async function top3(filtros, usuario) {
  const r = resolverFiltros(filtros, usuario);
  const rows = await run(
    `${CTE}
     SELECT pr.id, pr.nome, SUM(ic.quantidade) AS quantidade, SUM(ic.bruto) AS faturamento
     FROM itens_confirmados ic
     JOIN produtos pr ON pr.id = ic.produto_id
     GROUP BY pr.id, pr.nome
     ORDER BY quantidade DESC, faturamento DESC, pr.id
     LIMIT 3`, r);
  return rows.map((x) => ({
    id: x.id, produto: x.nome, quantidade: num(x.quantidade), faturamento: num(x.faturamento),
  }));
}

const consultas = { faturamento, categorias: porCategoria, repasse, 'top-produtos': top3 };

export function consultar(tipo, filtros, usuario) {
  const consulta = consultas[tipo];
  if (!consulta) throw erroHttp(404, `Relatório desconhecido: ${tipo}`);
  return consulta(filtros, usuario);
}
