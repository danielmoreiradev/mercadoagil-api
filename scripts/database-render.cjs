module.exports = {
  production: {
    use_env_variable: 'DATABASE_URL',
    dialect: 'postgres',
    logging: false,
    pool: { max: 1, min: 0 },
    dialectOptions: {
      ssl: { rejectUnauthorized: true },
      connectionTimeoutMillis: 15000,
    },
  },
};
