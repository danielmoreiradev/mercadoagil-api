'use strict';

module.exports = {
  async up(queryInterface) {
    const [categorias] = await queryInterface.sequelize.query(
      "SELECT id, nome FROM categorias WHERE nome IN ('eletronicos', 'livros', 'alimentos') ORDER BY id ASC;"
    );
    const [vendedores] = await queryInterface.sequelize.query(
      "SELECT id, nome_loja FROM vendedores WHERE nome_loja IN ('TechBahia', 'Livraria Sol', 'Vendedor 3') ORDER BY id ASC;"
    );

    if (!categorias.length || !vendedores.length) {
      throw new Error('Categorias ou vendedores não encontrados antes de rodar o seeder de produtos.');
    }

    const eletronicos = categorias.find((c) => c.nome === 'eletronicos')?.id || categorias[0].id;
    const livros = categorias.find((c) => c.nome === 'livros')?.id || categorias[0].id;
    const alimentos = categorias.find((c) => c.nome === 'alimentos')?.id || categorias[0].id;

    const techBahia = vendedores.find((v) => v.nome_loja === 'TechBahia')?.id || vendedores[0].id;
    const livrariaSol = vendedores.find((v) => v.nome_loja === 'Livraria Sol')?.id || vendedores[0].id;
    const vendedor3 = vendedores.find((v) => v.nome_loja === 'Vendedor 3')?.id || vendedores[0].id;

    await queryInterface.bulkInsert(
      'produtos',
      [
        {
          nome: 'Mouse',
          preco: 120.0,
          estoque: 10,
          categoria_id: eletronicos,
          vendedor_id: techBahia,
        },
        {
          nome: 'Produto Eletrônico 2',
          preco: 150.0,
          estoque: 10,
          categoria_id: eletronicos,
          vendedor_id: techBahia,
        },
        {
          nome: 'Produto Eletrônico 3',
          preco: 200.0,
          estoque: 10,
          categoria_id: eletronicos,
          vendedor_id: techBahia,
        },
        {
          nome: 'Livro de JavaScript',
          preco: 80.0,
          estoque: 10,
          categoria_id: livros,
          vendedor_id: livrariaSol,
        },
        {
          nome: 'Livro 2',
          preco: 60.0,
          estoque: 10,
          categoria_id: livros,
          vendedor_id: livrariaSol,
        },
        {
          nome: 'Livro 3',
          preco: 70.0,
          estoque: 10,
          categoria_id: livros,
          vendedor_id: livrariaSol,
        },
        {
          nome: 'Alimento 1',
          preco: 25.0,
          estoque: 10,
          categoria_id: alimentos,
          vendedor_id: vendedor3,
        },
        {
          nome: 'Alimento 2',
          preco: 35.0,
          estoque: 10,
          categoria_id: alimentos,
          vendedor_id: vendedor3,
        },
      ],
      { ignoreDuplicates: true }
    );
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete('produtos', null, {});
  },
};