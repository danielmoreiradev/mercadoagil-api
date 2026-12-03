module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('clientes', {
      id: { type: Sequelize.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      usuario_id: {
        type: Sequelize.BIGINT,
        allowNull: false,
        unique: true,
        references: { model: 'usuarios', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
      nome: { type: Sequelize.STRING(150), allowNull: false },
      cpf: { type: Sequelize.STRING(11), allowNull: false, unique: true },
      regiao_entrega_id: {
        type: Sequelize.BIGINT,
        allowNull: false,
        references: { model: 'regioes', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('clientes');
  },
};
