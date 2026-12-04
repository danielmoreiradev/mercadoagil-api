module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('produtos', {
      id: { type: Sequelize.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      nome: { type: Sequelize.STRING(150), allowNull: false },
      preco: { type: Sequelize.DECIMAL(10, 2), allowNull: false },
      estoque: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      categoria_id: {
        type: Sequelize.BIGINT,
        allowNull: false,
        references: { model: 'categorias', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
      vendedor_id: {
        type: Sequelize.BIGINT,
        allowNull: false,
        references: { model: 'vendedores', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('produtos');
  },
};