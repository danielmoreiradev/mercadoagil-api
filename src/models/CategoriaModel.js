import { DataTypes } from 'sequelize';
import { sequelize } from '../config/db.js';

export const CategoriaModel = sequelize.define(
  'Categoria',
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    nome: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
    },
    aliquota: {
      type: DataTypes.DECIMAL(5, 2),
      allowNull: false,
      defaultValue: 0,
    },
    comissao: {
      type: DataTypes.DECIMAL(5, 2),
      allowNull: false,
      defaultValue: 0,
    },
  },
  {
    tableName: 'categorias',
    timestamps: false,
    underscored: true,
  }
);