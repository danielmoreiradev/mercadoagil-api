import { Router } from 'express';
import { autenticar } from '../middlewares/autenticar.js';
import { autorizar } from '../middlewares/autorizar.js';
import {
  faturamento,
  porCategoria,
  repasse,
  topProdutos,
} from '../controllers/relatoriosController.js';

/**
 * @openapi
 * /api/relatorios/faturamento:
 *   get:
 *     tags: [Relatórios]
 *     summary: Consulta o faturamento total
 *     description: Exclusivo para administradores. Considera somente pedidos confirmados.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Faturamento, quantidade de pedidos e ticket médio.
 *         content:
 *           application/json:
 *             example:
 *               dados:
 *                 faturamento: 193
 *                 quantidade: 1
 *                 ticketMedio: 193
 *       401:
 *         description: Token ausente, inválido ou expirado.
 *       403:
 *         description: Acesso não permitido.
 *
 * /api/relatorios/por-categoria:
 *   get:
 *     tags: [Relatórios]
 *     summary: Consulta o faturamento por categoria
 *     description: Exclusivo para administradores. Valores antes dos descontos.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Faturamento agrupado por categoria.
 *         content:
 *           application/json:
 *             example:
 *               dados:
 *                 - id: '1'
 *                   categoria: Eletrônicos
 *                   faturamento: 120
 *       401:
 *         description: Token ausente, inválido ou expirado.
 *       403:
 *         description: Acesso não permitido.
 *
 * /api/relatorios/repasse:
 *   get:
 *     tags: [Relatórios]
 *     summary: Consulta o repasse dos vendedores
 *     description: Administradores consultam todos os vendedores. Cada vendedor consulta apenas o próprio repasse.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Valor bruto, comissão e repasse líquido.
 *         content:
 *           application/json:
 *             example:
 *               dados:
 *                 - id: '1'
 *                   cnpj: '00000000000000'
 *                   nome: TechBahia
 *                   bruto: 120
 *                   comissao: 9.6
 *                   repasse: 110.4
 *       401:
 *         description: Token ausente, inválido ou expirado.
 *       403:
 *         description: Acesso não permitido.
 *
 * /api/relatorios/top-produtos:
 *   get:
 *     tags: [Relatórios]
 *     summary: Consulta os três produtos mais vendidos
 *     description: Exclusivo para administradores. Ordenado pela quantidade vendida.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Lista com até três produtos mais vendidos.
 *         content:
 *           application/json:
 *             example:
 *               dados:
 *                 - id: '1'
 *                   produto: Mouse
 *                   quantidade: 1
 *                   faturamento: 120
 *       401:
 *         description: Token ausente, inválido ou expirado.
 *       403:
 *         description: Acesso não permitido.
 */

const router = Router();

router.use(autenticar);

router.get('/faturamento', autorizar('admin'), faturamento);
router.get('/por-categoria', autorizar('admin'), porCategoria);
router.get('/repasse', autorizar('admin', 'vendedor'), repasse);
router.get('/top-produtos', autorizar('admin'), topProdutos);

export default router;