module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('regioes', {
      id: { type: Sequelize.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      nome: { type: Sequelize.STRING(100), allowNull: false, unique: true },
      frete_base: { type: Sequelize.DECIMAL(10, 2), allowNull: false },
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('regioes');
  },
};
