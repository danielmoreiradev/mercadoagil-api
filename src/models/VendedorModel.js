import { DataTypes } from 'sequelize';
import { sequelize } from '../config/db.js';

export const VendedorModel = sequelize.define(
  'Vendedor',
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    usuario_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    nome_loja: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
    },
    cnpj: {
      type: DataTypes.STRING(14),
      allowNull: false,
      unique: true,
    },
  },
  {
    tableName: 'vendedores',
    timestamps: false,
    underscored: true,
  }
);