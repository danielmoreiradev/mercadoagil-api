const bcrypt = require('bcryptjs');

const emailAdmin = 'admin@mercadoagil.com';

const clientesDemo = [
  {
    email: 'ana.souza@email.com',
    nome: 'Ana Souza',
    cpf: '12345678909',
    regiao: 'Nordeste',
  },
  {
    email: 'bruno.lima@email.com',
    nome: 'Bruno Lima',
    cpf: '98765432100',
    regiao: 'Sudeste',
  },
  {
    email: 'carla.dias@email.com',
    nome: 'Carla Dias',
    cpf: '11122233396',
    regiao: 'Sul',
  },
];

const produtosDemo = [
  { nome: 'Mouse', categoria: 'eletronicos', vendedor: 'TechBahia', preco: 120.0 },
  { nome: 'Produto Eletrônico 2', categoria: 'eletronicos', vendedor: 'TechBahia', preco: 150.0 },
  { nome: 'Produto Eletrônico 3', categoria: 'eletronicos', vendedor: 'TechBahia', preco: 200.0 },
  { nome: 'Livro de JavaScript', categoria: 'livros', vendedor: 'Livraria Sol', preco: 80.0 },
  { nome: 'Livro 2', categoria: 'livros', vendedor: 'Livraria Sol', preco: 60.0 },
  { nome: 'Livro 3', categoria: 'livros', vendedor: 'Livraria Sol', preco: 70.0 },
  { nome: 'Alimento 1', categoria: 'alimentos', vendedor: 'Vendedor 3', preco: 25.0 },
  { nome: 'Alimento 2', categoria: 'alimentos', vendedor: 'Vendedor 3', preco: 35.0 },
];

const vendedoresDemo = [
  { email: 'vendedor1@mercadoagil.com', nome_loja: 'TechBahia', cnpj: '11111111000111' },
  { email: 'vendedor2@mercadoagil.com', nome_loja: 'Livraria Sol', cnpj: '22222222000122' },
  { email: 'vendedor3@mercadoagil.com', nome_loja: 'Vendedor 3', cnpj: '33333333000133' },
];

function ambienteLocal() {
  return ['development', 'test'].includes(process.env.NODE_ENV);
}

function demonstracaoAutorizadaEmProducao() {
  return process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED === 'true';
}

function verificarAmbienteDemonstracao({ rollback = false } = {}) {
  if (ambienteLocal() || (!rollback && demonstracaoAutorizadaEmProducao())) return;

  const ambiente = process.env.NODE_ENV || 'não definido';
  throw new Error(`Seeder de demonstração bloqueado para o ambiente: ${ambiente}.`);
}

function senhaValida(senha) {
  return Boolean(senha && senha.length >= 8 && Buffer.byteLength(senha) <= 72);
}

function lerSenhaDemo() {
  const senha = process.env.DEMO_SEED_PASSWORD;
  if (!senhaValida(senha) || !senha.trim()) {
    throw new Error('Configure uma DEMO_SEED_PASSWORD válida no ambiente.');
  }

  if (senha === process.env.SEED_PASSWORD) {
    throw new Error('DEMO_SEED_PASSWORD deve ser diferente da senha do administrador.');
  }

  return senha;
}

async function verificarSenhaDeUsuarioDemo(usuario, senha) {
  if (!(await bcrypt.compare(senha, usuario.senha_hash))) {
    throw new Error(`O usuário de demonstração ${usuario.email} existe com outra senha.`);
  }
}

module.exports = {
  ambienteLocal,
  demonstracaoAutorizadaEmProducao,
  verificarAmbienteDemonstracao,
  senhaValida,
  lerSenhaDemo,
  verificarSenhaDeUsuarioDemo,
  emailAdmin,
  clientesDemo,
  vendedoresDemo,
  produtosDemo,
};
