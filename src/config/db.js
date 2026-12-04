import { Sequelize } from 'sequelize';
import 'dotenv/config';

const isProduction = process.env.NODE_ENV === 'production';

export const sequelize = new Sequelize(process.env.DATABASE_URL, {
  dialect: 'postgres',
  logging: false,
  ...(isProduction
    ? {
        dialectOptions: {
          ssl: { require: true, rejectUnauthorized: false },
        },
      }
    : {
        pool: { max: 1, min: 0, idle: 10000 },
        dialectOptions: { ssl: false },
      }),
});
