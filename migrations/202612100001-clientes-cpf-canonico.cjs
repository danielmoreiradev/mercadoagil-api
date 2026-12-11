const restricao = 'clientes_cpf_11_digitos';

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(
      `ALTER TABLE clientes ADD CONSTRAINT ${restricao} CHECK (cpf ~ '^[0-9]{11}$')`
    );
  },

  async down(queryInterface) {
    await queryInterface.removeConstraint('clientes', restricao);
  },
};
