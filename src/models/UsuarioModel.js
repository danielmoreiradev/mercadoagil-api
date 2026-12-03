import { DataTypes } from 'sequelize';
import { sequelize } from '../config/db.js';

export const UsuarioModel = sequelize.define('Usuario', {
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  email: { type: DataTypes.STRING(255), allowNull: false, unique: true },
  senha_hash: { type: DataTypes.STRING(255), allowNull: false },
  papel: { type: DataTypes.STRING(20), allowNull: false },
  criado_em: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
}, { tableName: 'usuarios', timestamps: false });
