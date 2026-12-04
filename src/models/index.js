import { sequelize } from '../config/db.js';
import { UsuarioModel } from './UsuarioModel.js';
import { RegiaoModel } from './RegiaoModel.js';
import { ClienteModel } from './ClienteModel.js';
import { CupomModel } from './CupomModel.js';
import { CategoriaModel } from './CategoriaModel.js';
import { VendedorModel } from './VendedorModel.js';
import { ProdutoModel } from './ProdutoModel.js';

UsuarioModel.hasOne(ClienteModel, { foreignKey: 'usuario_id', as: 'cliente' });
ClienteModel.belongsTo(UsuarioModel, { foreignKey: 'usuario_id', as: 'usuario' });

UsuarioModel.hasOne(VendedorModel, { foreignKey: 'usuario_id', as: 'vendedor' });
VendedorModel.belongsTo(UsuarioModel, { foreignKey: 'usuario_id', as: 'usuario' });

RegiaoModel.hasMany(ClienteModel, { foreignKey: 'regiao_entrega_id', as: 'clientes' });
ClienteModel.belongsTo(RegiaoModel, { foreignKey: 'regiao_entrega_id', as: 'regiao' });

CategoriaModel.hasMany(ProdutoModel, { foreignKey: 'categoria_id', as: 'produtos' });
ProdutoModel.belongsTo(CategoriaModel, { foreignKey: 'categoria_id', as: 'categoria' });

VendedorModel.hasMany(ProdutoModel, { foreignKey: 'vendedor_id', as: 'produtos' });
ProdutoModel.belongsTo(VendedorModel, { foreignKey: 'vendedor_id', as: 'vendedor' });

export {
  sequelize,
  UsuarioModel,
  RegiaoModel,
  ClienteModel,
  CupomModel,
  CategoriaModel,
  VendedorModel,
  ProdutoModel,
};
