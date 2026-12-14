'use strict';

const {
  demonstracaoAutorizadaEmProducao,
  verificarAmbienteDemonstracao,
  lerSenhaDemo,
  verificarSenhaDeUsuarioDemo,
  vendedoresDemo,
  produtosDemo,
} = require('../config/seed-demonstracao.cjs');

async function consultarVendedoresDemo(queryInterface, transaction) {
  const [perfis] = await queryInterface.sequelize.query(
    `SELECT v.id, v.cnpj, u.email, u.senha_hash
     FROM vendedores v JOIN usuarios u ON u.id = v.usuario_id
     WHERE u.papel = 'vendedor' AND u.email IN (:emails)`,
    {
      replacements: { emails: vendedoresDemo.map((vendedor) => vendedor.email) },
      transaction,
    }
  );

  const senhaDemo = lerSenhaDemo();
  const vendedores = [];
  for (const vendedor of vendedoresDemo) {
    const perfil = perfis.find((item) => item.email === vendedor.email && item.cnpj === vendedor.cnpj);
    if (!perfil) continue;

    await verificarSenhaDeUsuarioDemo(perfil, senhaDemo);
    vendedores.push({ id: perfil.id, nome_loja: vendedor.nome_loja });
  }
  return vendedores;
}

async function carregarProdutos(queryInterface, transaction) {
  const categoriasEsperadas = ['eletronicos', 'livros', 'alimentos'];
  const vendedoresEsperados = ['TechBahia', 'Livraria Sol', 'Vendedor 3'];

  const [categorias] = await queryInterface.sequelize.query(
    'SELECT id, nome FROM categorias',
    { transaction }
  );

  const vendedores = transaction
    ? await consultarVendedoresDemo(queryInterface, transaction)
    : (await queryInterface.sequelize.query('SELECT id, nome_loja FROM vendedores'))[0];

  const mapaCategorias = Object.fromEntries(
    categorias.map((categoria) => [categoria.nome, categoria.id])
  );

  const categoriasAusentes = categoriasEsperadas.filter(
    (nome) => mapaCategorias[nome] === undefined
  );

  if (categoriasAusentes.length > 0) {
    throw new Error(
      `Categorias obrigatórias não encontradas antes de rodar o seeder de produtos: ${categoriasAusentes.join(', ')}.`
    );
  }

  const mapaVendedores = Object.fromEntries(
    vendedores.map((vendedor) => [vendedor.nome_loja, vendedor.id])
  );

  const vendedoresAusentes = vendedoresEsperados.filter(
    (nomeLoja) => mapaVendedores[nomeLoja] === undefined
  );

  if (vendedoresAusentes.length > 0) {
    throw new Error(
      `Vendedores obrigatórios não encontrados antes de rodar o seeder de produtos: ${vendedoresAusentes.join(', ')}.`
    );
  }

  const produtosParaInserir = produtosDemo.map((produto) => ({
    nome: produto.nome,
    preco: produto.preco,
    estoque: 10,
    categoria_id: mapaCategorias[produto.categoria],
    vendedor_id: mapaVendedores[produto.vendedor],
  }));

  if (!transaction) {
    await queryInterface.bulkInsert('produtos', produtosParaInserir);
    return;
  }

  const [existentes] = await queryInterface.sequelize.query(
    'SELECT nome, vendedor_id, categoria_id FROM produtos WHERE vendedor_id IN (:ids) AND nome IN (:nomes)',
    {
      replacements: {
        ids: Object.values(mapaVendedores),
        nomes: produtosDemo.map((produto) => produto.nome),
      },
      transaction,
    }
  );

  const novosProdutos = produtosParaInserir.filter((produto) => {
    const encontrados = existentes.filter(
      (existente) => existente.vendedor_id === produto.vendedor_id && existente.nome === produto.nome
    );
    if (encontrados.length > 1 || (encontrados[0] && encontrados[0].categoria_id !== produto.categoria_id)) {
      throw new Error(`Há um conflito de identidade no produto de demonstração ${produto.nome}.`);
    }

    return encontrados.length === 0;
  });

  if (novosProdutos.length > 0) {
    await queryInterface.bulkInsert('produtos', novosProdutos, { transaction });
  }
}

module.exports = {
  async up(queryInterface) {
    verificarAmbienteDemonstracao();

    if (!demonstracaoAutorizadaEmProducao()) {
      await carregarProdutos(queryInterface);
      return;
    }

    await queryInterface.sequelize.transaction(async (transaction) => {
      // O catálogo não tem uma restrição única para nome e vendedor.
      await queryInterface.sequelize.query(
        'LOCK TABLE produtos IN SHARE ROW EXCLUSIVE MODE',
        { transaction }
      );
      await carregarProdutos(queryInterface, transaction);
    });
  },

  async down(queryInterface, Sequelize) {
    verificarAmbienteDemonstracao({ rollback: true });

    await queryInterface.sequelize.transaction(async (transaction) => {
      const [produtos] = await queryInterface.sequelize.query(
        `SELECT p.id, p.nome, p.vendedor_id
         FROM produtos p
         INNER JOIN vendedores v ON v.id = p.vendedor_id
         WHERE
           (v.cnpj = '11111111000111' AND p.nome IN
             ('Mouse', 'Produto Eletrônico 2', 'Produto Eletrônico 3'))
           OR
           (v.cnpj = '22222222000122' AND p.nome IN
             ('Livro de JavaScript', 'Livro 2', 'Livro 3'))
           OR
           (v.cnpj = '33333333000133' AND p.nome IN
             ('Alimento 1', 'Alimento 2'))`,
        { transaction }
      );

      const identificadores = produtos.map(
        (produto) => `${produto.vendedor_id}:${produto.nome}`
      );

      if (new Set(identificadores).size !== identificadores.length) {
        throw new Error('Rollback interrompido: produtos duplicados.');
      }

      if (produtos.length > 0) {
        await queryInterface.bulkDelete(
          'produtos',
          {
            id: {
              [Sequelize.Op.in]: produtos.map((produto) => produto.id),
            },
          },
          { transaction }
        );
      }
    });
  },
};
