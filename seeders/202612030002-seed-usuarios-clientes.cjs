const bcrypt = require('bcryptjs');
const {
  ambienteLocal,
  demonstracaoAutorizadaEmProducao,
  senhaValida,
  lerSenhaDemo,
  verificarSenhaDeUsuarioDemo,
  emailAdmin,
  clientesDemo: clientes,
  vendedoresDemo,
} = require('../config/seed-demonstracao.cjs');

const usuarios = [
  { email: emailAdmin, papel: 'admin' },
  { email: 'ana.souza@email.com', papel: 'cliente' },
  { email: 'bruno.lima@email.com', papel: 'cliente' },
  { email: 'carla.dias@email.com', papel: 'cliente' },
  ...vendedoresDemo.map(({ email }) => ({ email, papel: 'vendedor' })),
];

async function inserirUsuarios(queryInterface, usuariosNovos, senha, transacao) {
  if (usuariosNovos.length === 0) return;

  const registros = await Promise.all(
    usuariosNovos.map(async (usuario) => ({
      ...usuario,
      senha_hash: await bcrypt.hash(senha, 10),
      criado_em: new Date(),
    }))
  );

  await queryInterface.bulkInsert('usuarios', registros, { transaction: transacao });
}

async function inserirClientes(queryInterface, transacao, producao = false) {
  const [usuariosCadastrados] = await queryInterface.sequelize.query(
    "SELECT id, email FROM usuarios WHERE papel = 'cliente' AND email IN (:emails)",
    {
      replacements: { emails: clientes.map((cliente) => cliente.email) },
      transaction: transacao,
    }
  );

  const [regioes] = await queryInterface.sequelize.query(
    'SELECT id, nome FROM regioes',
    { transaction: transacao }
  );

  const registrosClientes = clientes.map((cliente) => {
    const usuario = usuariosCadastrados.find(
      (item) => item.email === cliente.email
    );

    const regiao = regioes.find(
      (item) => item.nome === cliente.regiao
    );

    if (!usuario || !regiao) {
      throw new Error(`Vinculo invalido para ${cliente.nome}.`);
    }

    return {
      usuario_id: usuario.id,
      nome: cliente.nome,
      cpf: cliente.cpf,
      regiao_entrega_id: regiao.id,
    };
  });

  let novosClientes = registrosClientes;
  if (producao) {
    const [perfis] = await queryInterface.sequelize.query(
      'SELECT usuario_id, cpf FROM clientes WHERE usuario_id IN (:ids) OR cpf IN (:cpfs)',
      {
        replacements: {
          ids: registrosClientes.map((cliente) => cliente.usuario_id),
          cpfs: registrosClientes.map((cliente) => cliente.cpf),
        },
        transaction: transacao,
      }
    );

    novosClientes = registrosClientes.filter((cliente) => {
      const existente = perfis.find((perfil) => perfil.usuario_id === cliente.usuario_id);
      const cpfEmOutroPerfil = perfis.some(
        (perfil) => perfil.cpf === cliente.cpf && perfil.usuario_id !== cliente.usuario_id
      );
      if (cpfEmOutroPerfil || (existente && existente.cpf !== cliente.cpf)) {
        throw new Error('Há um conflito de identidade em um perfil de cliente de demonstração.');
      }

      return !existente;
    });
  }

  if (novosClientes.length > 0) {
    await queryInterface.bulkInsert('clientes', novosClientes, { transaction: transacao });
  }
}

async function carregarProducao(queryInterface) {
  const demonstracao = demonstracaoAutorizadaEmProducao();
  const senhaAdmin = process.env.SEED_PASSWORD;
  const senhaDemo = demonstracao ? lerSenhaDemo() : undefined;
  const [admin, ...usuariosDemo] = usuarios;
  const esperados = demonstracao ? usuarios : [admin];

  await queryInterface.sequelize.transaction(async (transacao) => {
    // Serializa duas cargas simultâneas antes de consultar os usuários existentes.
    await queryInterface.sequelize.query(
      'LOCK TABLE usuarios IN SHARE ROW EXCLUSIVE MODE',
      { transaction: transacao }
    );

    const [cadastrados] = await queryInterface.sequelize.query(
      'SELECT email, papel, senha_hash FROM usuarios WHERE email IN (:emails)',
      {
        replacements: { emails: esperados.map((usuario) => usuario.email) },
        transaction: transacao,
      }
    );
    const porEmail = new Map(cadastrados.map((usuario) => [usuario.email, usuario]));

    for (const usuario of esperados) {
      const existente = porEmail.get(usuario.email);
      if (existente && existente.papel !== usuario.papel) {
        throw new Error(`O e-mail ${usuario.email} está cadastrado com outro papel.`);
      }
    }

    const adminExistente = porEmail.get(admin.email);
    if (demonstracao && adminExistente && await bcrypt.compare(senhaDemo, adminExistente.senha_hash)) {
      throw new Error('DEMO_SEED_PASSWORD deve ser diferente da senha do administrador.');
    }

    if (!adminExistente && !senhaValida(senhaAdmin)) {
      throw new Error('Configure uma SEED_PASSWORD valida no ambiente.');
    }

    if (demonstracao) {
      for (const usuario of usuariosDemo) {
        const existente = porEmail.get(usuario.email);
        if (existente) await verificarSenhaDeUsuarioDemo(existente, senhaDemo);
      }
    }

    if (!adminExistente) await inserirUsuarios(queryInterface, [admin], senhaAdmin, transacao);
    if (!demonstracao) return;

    const novosUsuarios = usuariosDemo.filter((usuario) => !porEmail.has(usuario.email));
    await inserirUsuarios(queryInterface, novosUsuarios, senhaDemo, transacao);
    await inserirClientes(queryInterface, transacao, true);
  });
}

module.exports = {
  async up(queryInterface) {
    if (process.env.NODE_ENV === 'production') {
      await carregarProducao(queryInterface);
      return;
    }

    const senha = process.env.SEED_PASSWORD;
    if (!senhaValida(senha)) {
      throw new Error('Configure uma SEED_PASSWORD valida no ambiente.');
    }

    const demonstracao = ambienteLocal();
    const usuariosNovos = demonstracao ? usuarios : usuarios.filter(({ papel }) => papel === 'admin');

    await queryInterface.sequelize.transaction(async (transacao) => {
      await inserirUsuarios(queryInterface, usuariosNovos, senha, transacao);
      if (demonstracao) await inserirClientes(queryInterface, transacao);
    });
  },

  async down(queryInterface) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Rollback do seeder de usuários bloqueado em produção.');
    }

    const demonstracao = ambienteLocal();

    const emails = [emailAdmin];

    if (demonstracao) {
      emails.push(
        'ana.souza@email.com',
        'bruno.lima@email.com',
        'carla.dias@email.com',
        'vendedor1@mercadoagil.com',
        'vendedor2@mercadoagil.com',
        'vendedor3@mercadoagil.com'
      );
    }

    await queryInterface.sequelize.transaction(async (transacao) => {
      const [usuarios] = await queryInterface.sequelize.query(
        'SELECT id FROM usuarios WHERE email IN (:emails)',
        {
          replacements: { emails },
          transaction: transacao,
        }
      );

      const ids = usuarios.map((usuario) => usuario.id);

      if (!ids.length) return;

      if (demonstracao) {
        await queryInterface.bulkDelete('clientes', {
          usuario_id: ids,
          cpf: ['12345678909', '98765432100', '11122233396'],
        }, { transaction: transacao });
      }

      await queryInterface.bulkDelete('usuarios', {
        id: ids,
      }, { transaction: transacao });
    });
  },
};