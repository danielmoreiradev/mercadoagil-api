import { criarCupomSchema, idCupomSchema } from '../schemas/cupons.js';

// Controlador: valida a entrada e chama o repositório (Sequelize).
// As regras de validade, tipo e limites ficam no cupomSchema.

// Carregado sob demanda: importar o repositório logo de início abriria a conexão
// com o banco ao importar app.js. Assim o app (Swagger, legado, testes) sobe sem banco.
const carregarRepositorio = () => import('../repositories/cuponsRepository.js');

const erroValidacao = (res, erros) => res.status(400).json({ ok: false, erros });

// motivo do repositório -> status HTTP
const STATUS = { validacao: 400, nao_encontrado: 404, conflito: 409 };

const responder = (res, resultado, sucesso = 200) =>
  res.status(resultado.ok ? sucesso : STATUS[resultado.motivo] ?? 400).json(resultado);

export function criarControladorCupons() {
  return {
    async listar(req, res) {
      const cupons = await carregarRepositorio();
      const busca = Array.isArray(req.query.busca) ? req.query.busca[0] : req.query.busca;
      return responder(res, await cupons.listarCupons({ busca }));
    },

    async obter(req, res) {
      const id = idCupomSchema.safeParse(req.params.id);
      if (!id.success) return erroValidacao(res, [id.error.issues[0].message]);

      const cupons = await carregarRepositorio();
      return responder(res, await cupons.buscarCupom(id.data));
    },

    async criar(req, res) {
      const entrada = criarCupomSchema.safeParse(req.body ?? {});
      if (!entrada.success) {
        return erroValidacao(
          res,
          entrada.error.issues.map(({ path, message }) =>
            path.length ? `${path.join('.')}: ${message}` : message
          )
        );
      }

      const cupons = await carregarRepositorio();
      return responder(res, await cupons.criarCupom(entrada.data), 201);
    },

    async excluir(req, res) {
      const id = idCupomSchema.safeParse(req.params.id);
      if (!id.success) return erroValidacao(res, [id.error.issues[0].message]);

      const cupons = await carregarRepositorio();
      return responder(res, await cupons.excluirCupom(id.data));
    },
  };
}
