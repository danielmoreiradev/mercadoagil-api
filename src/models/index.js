import { sequelize } from '../config/db.js';
import { UsuarioModel } from './UsuarioModel.js';
import { RegiaoModel } from './RegiaoModel.js';
import { ClienteModel } from './ClienteModel.js';
import { CupomModel } from './CupomModel.js';

UsuarioModel.hasOne(ClienteModel, { foreignKey: 'usuario_id', as: 'cliente' });
ClienteModel.belongsTo(UsuarioModel, { foreignKey: 'usuario_id', as: 'usuario' });

RegiaoModel.hasMany(ClienteModel, { foreignKey: 'regiao_entrega_id', as: 'clientes' });
ClienteModel.belongsTo(RegiaoModel, { foreignKey: 'regiao_entrega_id', as: 'regiao' });

export { sequelize, UsuarioModel, RegiaoModel, ClienteModel, CupomModel };
