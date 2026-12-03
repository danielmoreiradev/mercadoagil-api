module.exports = {
  async up(queryInterface) {
    const validadeFutura = new Date('2027-12-31T23:59:59Z');
    await queryInterface.bulkInsert('cupons', [
      { codigo: 'BEMVINDO10', tipo: 'percentual', valor: 10.00, valido_ate: validadeFutura, valor_minimo_pedido: 0, cumulativo: true, ativo: true },
      { codigo: 'PDA15', tipo: 'fixo', valor: 15.00, valido_ate: validadeFutura, valor_minimo_pedido: 50.00, cumulativo: true, ativo: true },
      { codigo: 'FRETEZERO', tipo: 'frete', valor: 0.00, valido_ate: validadeFutura, valor_minimo_pedido: 100.00, cumulativo: false, ativo: true },
    ]);
  },
  async down(queryInterface) {
    await queryInterface.bulkDelete('cupons', null, {});
  },
};
