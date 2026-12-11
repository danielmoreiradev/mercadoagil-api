import jwt from 'jsonwebtoken';
import { UsuarioModel, ClienteModel, VendedorModel } from '../models/index.js';
import { segredoJwt } from '../services/authService.js';

function naoAutorizado(res) {
  return res.status(401).json({ erros: ['Token ausente, inválido ou expirado.'] });
}

export async function autenticar(req, res, next) {
  const segredo = segredoJwt();
  const token = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') || '')?.[1];
  if (!token) return naoAutorizado(res);

  let payload;
  try {
    payload = jwt.verify(token, segredo, { algorithms: ['HS256'] });
  } catch {
    return naoAutorizado(res);
  }

  if (typeof payload !== 'object' || typeof payload.sub !== 'string' ||
    !/^[1-9]\d{0,18}$/.test(payload.sub) || BigInt(payload.sub) > 9223372036854775807n) {
    return naoAutorizado(res);
  }

  const usuario = await UsuarioModel.findByPk(payload.sub, {
    attributes: ['id', 'papel'],
  });
  if (!usuario || !['cliente', 'vendedor', 'admin'].includes(usuario.papel)) {
    return naoAutorizado(res);
  }

  const identidade = { id: String(usuario.id), papel: usuario.papel };

  if (usuario.papel !== 'admin') {
    const modelo = usuario.papel === 'cliente' ? ClienteModel : VendedorModel;
    const perfil = await modelo.findOne({ where: { usuario_id: usuario.id }, attributes: ['id'] });
    if (!perfil) return naoAutorizado(res);
    const campo = usuario.papel === 'cliente' ? 'clienteId' : 'vendedorId';
    identidade[campo] = String(perfil.id);
  }

  req.usuario = identidade;
  return next();
}
