import { DataTypes } from 'sequelize';
import { sequelize } from '../config/db.js';

export const RegiaoModel = sequelize.define('Regiao', {
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  nome: { type: DataTypes.STRING(100), allowNull: false, unique: true },
  frete_base: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
}, { tableName: 'regioes', timestamps: false });
