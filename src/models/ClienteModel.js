import { DataTypes } from 'sequelize';
import { sequelize } from '../config/db.js';

export const ClienteModel = sequelize.define('Cliente', {
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  usuario_id: { type: DataTypes.BIGINT, allowNull: false, unique: true },
  nome: { type: DataTypes.STRING(150), allowNull: false },
  cpf: { type: DataTypes.STRING(11), allowNull: false, unique: true },
  regiao_entrega_id: { type: DataTypes.BIGINT, allowNull: false },
}, { tableName: 'clientes', timestamps: false });
