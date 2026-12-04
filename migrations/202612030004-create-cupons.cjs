module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('cupons', {
      id: { type: Sequelize.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      codigo: { type: Sequelize.STRING(50), allowNull: false, unique: true },
      tipo: { type: Sequelize.STRING(20), allowNull: false },
      valor: { type: Sequelize.DECIMAL(12, 2), allowNull: false },
      valido_ate: { type: Sequelize.DATE, allowNull: false },
      valor_minimo_pedido: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
      cumulativo: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      ativo: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('cupons');
  },
};
