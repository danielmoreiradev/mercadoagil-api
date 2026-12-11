import 'dotenv/config';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { UniqueConstraintError } from 'sequelize';
import { sequelize, UsuarioModel, ClienteModel, VendedorModel, RegiaoModel } from '../models/index.js';

function falha(status, mensagem) {
  return { status, erros: [mensagem] };
}

function usuarioPublico(usuario) {
  return { id: String(usuario.id), email: usuario.email, papel: usuario.papel };
}

export function segredoJwt() {
  const segredo = process.env.JWT_SECRET;
  if (!segredo || Buffer.byteLength(segredo, 'utf8') < 32) {
    throw new Error('Configure JWT_SECRET com pelo menos 32 bytes.');
  }
  return segredo;
}

export async function registrar(dados) {
  if (!['cliente', 'vendedor'].includes(dados.papel)) {
    return falha(400, 'Papel inválido para registro público.');
  }

  const senha_hash = await bcrypt.hash(dados.senha, 12);

  try {
    return await sequelize.transaction(async transaction => {
      let regiao;
      if (dados.papel === 'cliente') {
        const nome = dados.regiao.charAt(0).toUpperCase() + dados.regiao.slice(1);
        // Os seeders usam nomes com inicial maiúscula.
        regiao = await RegiaoModel.findOne({ where: { nome: nome === 'Centro-oeste' ? 'Centro-Oeste' : nome }, transaction });
        if (!regiao) return falha(400, 'Região de entrega não encontrada.');
      }

      const usuario = await UsuarioModel.create({
        email: dados.email, senha_hash, papel: dados.papel,
      }, { transaction });

      if (dados.papel === 'cliente') {
        await ClienteModel.create({ usuario_id: usuario.id, nome: dados.nome,
          cpf: dados.cpf, regiao_entrega_id: regiao.id }, { transaction });
      } else {
        await VendedorModel.create({ usuario_id: usuario.id,
          nome_loja: dados.nomeLoja, cnpj: dados.cnpj }, { transaction });
      }

      return { status: 201, dados: usuarioPublico(usuario) };
    });
  } catch (erro) {
    if (erro instanceof UniqueConstraintError) {
      return falha(409, 'E-mail, documento ou nome de loja já cadastrado.');
    }
    throw erro;
  }
}

export async function entrar({ email, senha }) {
  const segredo = segredoJwt();
  const usuario = await UsuarioModel.findOne({ where: { email } });
  if (!usuario || !await bcrypt.compare(senha, usuario.senha_hash)) {
    return falha(401, 'E-mail ou senha inválidos.');
  }

  const token = jwt.sign({}, segredo, {
    algorithm: 'HS256', subject: String(usuario.id),
    expiresIn: process.env.JWT_EXPIRES_IN || '2h',
  });

  return { status: 200, dados: { token, usuario: usuarioPublico(usuario) } };
}
