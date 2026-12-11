
import { Router } from 'express';
import { validar } from '../middlewares/validar.js';
import { registroSchema, loginSchema } from '../schemas/authSchema.js';
import { registro, login } from '../controllers/authController.js';

const rotas = Router();

/**
 * @openapi
 * components:
 *   securitySchemes:
 *     bearerAuth:
 *       type: http
 *       scheme: bearer
 *       bearerFormat: JWT
 *   schemas:
 *     UsuarioPublico:
 *       type: object
 *       required: [id, email, papel]
 *       properties:
 *         id: { type: string, example: '1' }
 *         email: { type: string, format: email }
 *         papel: { type: string, enum: [cliente, vendedor, admin] }
 *     ErroAutenticacao:
 *       type: object
 *       required: [erros]
 *       properties:
 *         erros:
 *           type: array
 *           items: { type: string }
 *     RegistroCliente:
 *       type: object
 *       additionalProperties: false
 *       required: [email, senha, papel, nome, cpf, regiao]
 *       properties:
 *         email: { type: string, format: email, maxLength: 255 }
 *         senha: { type: string, format: password, minLength: 8, description: Máximo de 72 bytes }
 *         papel: { type: string, enum: [cliente] }
 *         nome: { type: string, minLength: 2, maxLength: 150 }
 *         cpf: { type: string, description: CPF com ou sem pontuação }
 *         regiao:
 *           type: string
 *           enum: [norte, nordeste, centro-oeste, sudeste, sul]
 *     RegistroVendedor:
 *       type: object
 *       additionalProperties: false
 *       required: [email, senha, papel, nomeLoja, cnpj]
 *       properties:
 *         email: { type: string, format: email, maxLength: 255 }
 *         senha: { type: string, format: password, minLength: 8, description: Máximo de 72 bytes }
 *         papel: { type: string, enum: [vendedor] }
 *         nomeLoja: { type: string, minLength: 3, maxLength: 150 }
 *         cnpj: { type: string, description: CNPJ com ou sem pontuação }
 *     LoginEntrada:
 *       type: object
 *       additionalProperties: false
 *       required: [email, senha]
 *       properties:
 *         email: { type: string, format: email, maxLength: 255 }
 *         senha: { type: string, format: password, minLength: 1, description: Máximo de 72 bytes }
 *     LoginResposta:
 *       type: object
 *       required: [token, usuario]
 *       properties:
 *         token: { type: string, description: Token JWT de acesso }
 *         usuario: { $ref: '#/components/schemas/UsuarioPublico' }
 *   responses:
 *     DadosAuthInvalidos:
 *       description: Dados inválidos
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/ErroAutenticacao' }
 *     CredenciaisInvalidas:
 *       description: E-mail ou senha inválidos
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/ErroAutenticacao' }
 *     CadastroDuplicado:
 *       description: E-mail, documento ou nome de loja já cadastrado
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/ErroAutenticacao' }
 */

/**
 * @openapi
 * /api/auth/registro:
 *   post:
 *     tags: [Autenticação]
 *     summary: Registra cliente ou vendedor
 *     description: Cadastro público. Administradores não podem ser cadastrados por esta rota.
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             oneOf:
 *               - $ref: '#/components/schemas/RegistroCliente'
 *               - $ref: '#/components/schemas/RegistroVendedor'
 *             discriminator:
 *               propertyName: papel
 *               mapping:
 *                 cliente: '#/components/schemas/RegistroCliente'
 *                 vendedor: '#/components/schemas/RegistroVendedor'
 *           examples:
 *             cliente:
 *               summary: Cadastro de cliente
 *               value:
 *                 email: cliente@example.com
 *                 senha: SenhaExemplo123
 *                 papel: cliente
 *                 nome: Cliente Exemplo
 *                 cpf: '00000123456'
 *                 regiao: nordeste
 *             vendedor:
 *               summary: Cadastro de vendedor
 *               value:
 *                 email: vendedor@example.com
 *                 senha: SenhaExemplo123
 *                 papel: vendedor
 *                 nomeLoja: Loja Exemplo
 *                 cnpj: '00000000123456'
 *     responses:
 *       201:
 *         description: Usuário cadastrado
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/UsuarioPublico' }
 *       400: { $ref: '#/components/responses/DadosAuthInvalidos' }
 *       409: { $ref: '#/components/responses/CadastroDuplicado' }
 */
rotas.post('/registro', validar(registroSchema), registro);

/**
 * @openapi
 * /api/auth/login:
 *   post:
 *     tags: [Autenticação]
 *     summary: Autentica um usuário
 *     description: Valida as credenciais e retorna um JWT para acessar as rotas protegidas.
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/LoginEntrada' }
 *           example:
 *             email: cliente@example.com
 *             senha: SenhaExemplo123
 *     responses:
 *       200:
 *         description: Autenticação realizada
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/LoginResposta' }
 *       400: { $ref: '#/components/responses/DadosAuthInvalidos' }
 *       401: { $ref: '#/components/responses/CredenciaisInvalidas' }
 */
rotas.post('/login', validar(loginSchema), login);

export default rotas;
