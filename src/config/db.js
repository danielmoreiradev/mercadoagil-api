import { Sequelize } from 'sequelize';
import 'dotenv/config';
import configuracoes from '../../config/database.cjs';

const ambiente = process.env.NODE_ENV || 'development';
const { use_env_variable, ...opcoes } =
  configuracoes[ambiente] ?? configuracoes.development;

const url = process.env[use_env_variable] ?? (ambiente === 'production'
  ? undefined
  : 'postgres://postgres:postgres@127.0.0.1:5544/postgres');

if (!url) throw new Error('Configure DATABASE_URL no ambiente.');

export const sequelize = new Sequelize(
  url,
  opcoes
);
