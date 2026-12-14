'use strict';

const {
  demonstracaoAutorizadaEmProducao,
  verificarAmbienteDemonstracao,
  lerSenhaDemo,
  verificarSenhaDeUsuarioDemo,
  vendedoresDemo,
} = require('../config/seed-demonstracao.cjs');

async function carregarVendedores(queryInterface, transaction) {
  const emails = vendedoresDemo.map((vendedor) => vendedor.email);
  const [usuarios] = await queryInterface.sequelize.query(
    "SELECT id, email, senha_hash FROM usuarios WHERE papel = 'vendedor' AND email IN (:emails)",
    { replacements: { emails }, transaction }
  );
  const usuariosPorEmail = new Map(usuarios.map((usuario) => [usuario.email, usuario]));
  const vendedoresParaInserir = vendedoresDemo.map((vendedor) => {
    const usuario = usuariosPorEmail.get(vendedor.email);
    if (!usuario) {
      throw new Error(`Usuário vendedor não encontrado: ${vendedor.email}`);
    }

    return {
      usuario_id: usuario.id,
      nome_loja: vendedor.nome_loja,
      cnpj: vendedor.cnpj,
    };
  });

  if (!transaction) {
    await queryInterface.bulkInsert('vendedores', vendedoresParaInserir);
    return;
  }

  const senhaDemo = lerSenhaDemo();
  for (const usuario of usuarios) await verificarSenhaDeUsuarioDemo(usuario, senhaDemo);

  const [perfis] = await queryInterface.sequelize.query(
    `SELECT usuario_id, cnpj, nome_loja FROM vendedores
     WHERE usuario_id IN (:ids) OR cnpj IN (:cnpjs) OR nome_loja IN (:lojas)`,
    {
      replacements: {
        ids: vendedoresParaInserir.map((vendedor) => vendedor.usuario_id),
        cnpjs: vendedoresParaInserir.map((vendedor) => vendedor.cnpj),
        lojas: vendedoresParaInserir.map((vendedor) => vendedor.nome_loja),
      },
      transaction,
    }
  );

  const novosVendedores = vendedoresParaInserir.filter((vendedor) => {
    const existente = perfis.find((perfil) => perfil.usuario_id === vendedor.usuario_id);
    const conflito = existente
      ? existente.cnpj !== vendedor.cnpj
      : perfis.some((perfil) => perfil.cnpj === vendedor.cnpj || perfil.nome_loja === vendedor.nome_loja);

    if (conflito) throw new Error(`Há um conflito de identidade no perfil da loja ${vendedor.nome_loja}.`);

    return !existente;
  });

  if (novosVendedores.length > 0) {
    await queryInterface.bulkInsert('vendedores', novosVendedores, { transaction });
  }
}

module.exports = {
  async up(queryInterface) {
    verificarAmbienteDemonstracao();

    if (!demonstracaoAutorizadaEmProducao()) {
      await carregarVendedores(queryInterface);
      return;
    }

    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        'LOCK TABLE vendedores IN SHARE ROW EXCLUSIVE MODE',
        { transaction }
      );
      await carregarVendedores(queryInterface, transaction);
    });
  },

  async down(queryInterface, Sequelize) {
    verificarAmbienteDemonstracao({ rollback: true });

    await queryInterface.bulkDelete('vendedores', {
      cnpj: {
        [Sequelize.Op.in]: vendedoresDemo.map((vendedor) => vendedor.cnpj),
      },
    });
  },
};
