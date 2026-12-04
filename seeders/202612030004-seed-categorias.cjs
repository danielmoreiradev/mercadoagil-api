'use strict';

module.exports = {
  async up(queryInterface) {
    await queryInterface.bulkInsert(
      'categorias',
      [
        { nome: 'eletronicos', aliquota: 12.0, comissao: 8.0 },
        { nome: 'livros', aliquota: 0.0, comissao: 15.0 },
        { nome: 'alimentos', aliquota: 5.0, comissao: 10.0 },
        { nome: 'vestuario', aliquota: 8.0, comissao: 12.0 },
        { nome: 'casa', aliquota: 10.0, comissao: 10.0 },
      ],
      { ignoreDuplicates: true }
    );
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete('categorias', null, {});
  },
};