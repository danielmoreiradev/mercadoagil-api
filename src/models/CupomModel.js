import { DataTypes } from 'sequelize';
import { sequelize } from '../config/db.js';

export const CupomModel = sequelize.define('Cupom', {
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  codigo: { type: DataTypes.STRING(50), allowNull: false, unique: true },
  tipo: { type: DataTypes.STRING(20), allowNull: false },
  valor: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  valido_ate: { type: DataTypes.DATE, allowNull: false },
  valor_minimo_pedido: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
  cumulativo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  ativo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
}, { tableName: 'cupons', timestamps: false });
