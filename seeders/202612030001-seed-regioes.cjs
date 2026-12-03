module.exports = {
  async up(queryInterface) {
    await queryInterface.bulkInsert('regioes', [
      { nome: 'Norte', frete_base: 35.00 },
      { nome: 'Nordeste', frete_base: 25.00 },
      { nome: 'Centro-Oeste', frete_base: 30.00 },
      { nome: 'Sudeste', frete_base: 20.00 },
      { nome: 'Sul', frete_base: 22.00 },
    ]);
  },
  async down(queryInterface) {
    await queryInterface.bulkDelete('regioes', null, {});
  },
};
