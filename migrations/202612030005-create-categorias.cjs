module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('categorias', {
      id: { type: Sequelize.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      nome: { type: Sequelize.STRING(50), allowNull: false, unique: true },

      
      // Percentuais guardados como número: 12.00 significa 12%
      aliquota: { type: Sequelize.DECIMAL(5, 2), allowNull: false },
      comissao: { type: Sequelize.DECIMAL(5, 2), allowNull: false },
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('categorias');
  },
};