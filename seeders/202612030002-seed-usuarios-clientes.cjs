const bcrypt = require('bcryptjs');

module.exports = {
  async up(queryInterface) {
    const senhaHash = bcrypt.hashSync('Senha@123', 10);

    await queryInterface.bulkInsert('usuarios', [
      { email: 'admin@mercadoagil.com', senha_hash: senhaHash, papel: 'admin', criado_em: new Date() },
      { email: 'ana.souza@email.com', senha_hash: senhaHash, papel: 'cliente', criado_em: new Date() },
      { email: 'bruno.lima@email.com', senha_hash: senhaHash, papel: 'cliente', criado_em: new Date() },
      { email: 'carla.dias@email.com', senha_hash: senhaHash, papel: 'cliente', criado_em: new Date() },
      { email: 'vendedor1@mercadoagil.com', senha_hash: senhaHash, papel: 'vendedor', criado_em: new Date() },
      { email: 'vendedor2@mercadoagil.com', senha_hash: senhaHash, papel: 'vendedor', criado_em: new Date() },
      { email: 'vendedor3@mercadoagil.com', senha_hash: senhaHash, papel: 'vendedor', criado_em: new Date() },
    ]);

    const [usuarios] = await queryInterface.sequelize.query(
      "SELECT id, email FROM usuarios WHERE papel = 'cliente' ORDER BY id ASC;"
    );
    const [regioes] = await queryInterface.sequelize.query(
      'SELECT id, nome FROM regioes ORDER BY id ASC;'
    );

    const nordeste = regioes.find((r) => r.nome === 'Nordeste')?.id || regioes[0].id;
    const sudeste = regioes.find((r) => r.nome === 'Sudeste')?.id || regioes[0].id;
    const sul = regioes.find((r) => r.nome === 'Sul')?.id || regioes[0].id;

    await queryInterface.bulkInsert('clientes', [
      { usuario_id: usuarios[0].id, nome: 'Ana Souza', cpf: '12345678909', regiao_entrega_id: nordeste },
      { usuario_id: usuarios[1].id, nome: 'Bruno Lima', cpf: '98765432100', regiao_entrega_id: sudeste },
      { usuario_id: usuarios[2].id, nome: 'Carla Dias', cpf: '11122233396', regiao_entrega_id: sul },
    ]);
  },
  async down(queryInterface) {
    await queryInterface.bulkDelete('clientes', null, {});
    await queryInterface.bulkDelete('usuarios', null, {});
  },
};
