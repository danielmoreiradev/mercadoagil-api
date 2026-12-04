import { DataTypes } from 'sequelize';
import { sequelize } from '../config/db.js';

export const ProdutoModel = sequelize.define(
  'Produto',
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    nome: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    preco: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
    },
    estoque: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    categoria_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    vendedor_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
  },
  {
    tableName: 'produtos',
    timestamps: false,
    underscored: true,
  }
);