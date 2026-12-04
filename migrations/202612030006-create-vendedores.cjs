module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('vendedores', {
      id: { type: Sequelize.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      // unique = relação 1:1 (cada usuário tem no máximo um perfil de vendedor)
      usuario_id: {
        type: Sequelize.BIGINT,
        allowNull: false,
        unique: true,
        references: { model: 'usuarios', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
      nome_loja: { type: Sequelize.STRING(150), allowNull: false },
      cnpj: { type: Sequelize.STRING(14), allowNull: false, unique: true },
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('vendedores');
  },
};