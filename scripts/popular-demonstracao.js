import { pathToFileURL } from 'node:url';
import bcrypt from 'bcrypt';
import { ALIQUOTAS, COMISSOES, TAXA_FRETE_POR_REGIAO } from '../src/config/regras.js';
import { clientes, estoqueInicial, produtos, vendedores } from '../src/data/seed.js';
import {
  sequelize, CategoriaModel, ClienteModel, CupomModel, ProdutoModel,
  RegiaoModel, UsuarioModel, VendedorModel,
} from '../src/models/index.js';

const emailAdmin = 'admin@mercadoagil.com';
const nomesRegioes = ['Norte', 'Nordeste', 'Centro-Oeste', 'Sudeste', 'Sul'];
const cupons = [
  { codigo: 'BEMVINDO10', tipo: 'percentual', valor: 10, valor_minimo_pedido: 0, cumulativo: true },
  { codigo: 'PDA15', tipo: 'fixo', valor: 15, valor_minimo_pedido: 50, cumulativo: true },
  { codigo: 'FRETEZERO', tipo: 'frete', valor: 0, valor_minimo_pedido: 100, cumulativo: false },
];

class ErroCarga extends Error {}

function validarSenha(senha, variavel) {
  if (!senha || senha.length < 16 || Buffer.byteLength(senha) > 72) {
    throw new ErroCarga(`Configure ${variavel} com pelo menos 16 caracteres e até 72 bytes.`);
  }
}

export async function popularDemonstracao({ senhaDemo, senhaAdmin }) {
  validarSenha(senhaDemo, 'DEMO_PASSWORD');
  if (senhaDemo === senhaAdmin) {
    throw new ErroCarga('Use senhas diferentes para a demonstração e para o administrador.');
  }

  return sequelize.transaction(async (transaction) => {
    // Serializa execuções da carga. O catálogo não tem chave única por vendedor e nome.
    await sequelize.query('SELECT pg_advisory_xact_lock(20261213, 23)', { transaction });

    async function garantir(Model, where, campos, somenteCriacao = {}) {
      const defaults = { ...campos, ...somenteCriacao };
      const [registro] = await Model.findOrCreate({ where, defaults, transaction });
      for (const [campo, esperado] of Object.entries(campos)) {
        const atual = registro.get(campo);
        if ((typeof esperado === 'number' ? Number(atual) : String(atual)) !==
            (typeof esperado === 'number' ? esperado : String(esperado))) {
          throw new ErroCarga(`Cadastro existente incompatível em ${Model.tableName} (${campo}).`);
        }
      }
      return registro;
    }

    async function garantirUsuario(email, papel, senha) {
      const usuario = await UsuarioModel.findOne({ where: { email }, transaction });
      if (usuario) {
        if (usuario.papel !== papel || !await bcrypt.compare(senha, usuario.senha_hash)) {
          throw new ErroCarga('Conta existente incompatível com a carga de demonstração.');
        }
        return usuario.id;
      }
      const senha_hash = await bcrypt.hash(senha, 12);
      return (await UsuarioModel.create({ email, papel, senha_hash }, { transaction })).id;
    }

    const admin = await UsuarioModel.findOne({ where: { papel: 'admin' }, transaction });
    if (admin) {
      if (await bcrypt.compare(senhaDemo, admin.senha_hash)) {
        throw new ErroCarga('Use senhas diferentes para a demonstração e para o administrador.');
      }
    } else {
      validarSenha(senhaAdmin, 'SEED_PASSWORD');
      await garantirUsuario(emailAdmin, 'admin', senhaAdmin);
    }

    const regioes = new Map();
    for (const nome of nomesRegioes) {
      const chave = nome.toLowerCase();
      regioes.set(chave, (await garantir(RegiaoModel, { nome }, { frete_base: TAXA_FRETE_POR_REGIAO[chave] })).id);
    }

    const categorias = new Map();
    for (const nome of new Set(produtos.map(({ categoria }) => categoria))) {
      const categoria = await garantir(CategoriaModel, { nome }, {
        aliquota: ALIQUOTAS[nome] * 100,
        comissao: COMISSOES[nome] * 100,
      });
      categorias.set(nome, categoria.id);
    }

    for (const { id, nome, cpf, regiao } of clientes) {
      const usuario_id = await garantirUsuario(`cliente${id}@mercadoagil.example`, 'cliente', senhaDemo);
      await garantir(ClienteModel, { usuario_id }, { nome, cpf, regiao_entrega_id: regioes.get(regiao) });
    }

    const lojas = new Map();
    for (const { id, nomeLoja, cnpj } of vendedores) {
      const usuario_id = await garantirUsuario(`vendedor${id}@mercadoagil.example`, 'vendedor', senhaDemo);
      const loja = await garantir(VendedorModel, { usuario_id }, { nome_loja: nomeLoja, cnpj });
      lojas.set(id, loja.id);
    }

    for (const { id, nome, preco, categoria, vendedorId } of produtos) {
      const where = { nome, vendedor_id: lojas.get(vendedorId) };
      const categoria_id = categorias.get(categoria);
      const existentes = await ProdutoModel.findAll({ where, transaction, limit: 2 });
      if (existentes.length > 1 || existentes.some((produto) =>
        Number(produto.preco) !== preco || String(produto.categoria_id) !== String(categoria_id))) {
        throw new ErroCarga('Produto existente incompatível com o catálogo de demonstração.');
      }
      if (!existentes.length) {
        await ProdutoModel.create({ ...where, preco, categoria_id, estoque: estoqueInicial[id] }, { transaction });
      }
    }

    const valido_ate = new Date(Date.now() + 365 * 86_400_000);
    for (const { codigo, ...configuracao } of cupons) {
      const cupom = await garantir(CupomModel, { codigo }, { ...configuracao, ativo: true }, { valido_ate });
      if (cupom.valido_ate <= new Date()) throw new ErroCarga(`Cupom de demonstração expirado (${codigo}).`);
    }

    return {
      administradores: 1, clientes: clientes.length, vendedores: vendedores.length,
      produtos: produtos.length, categorias: categorias.size, cupons: cupons.length,
    };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const totais = await popularDemonstracao({
      senhaDemo: process.env.DEMO_PASSWORD,
      senhaAdmin: process.env.SEED_PASSWORD,
    });
    console.log('Carga de demonstração concluída.', JSON.stringify(totais));
  } catch (erro) {
    // Erros do driver podem conter texto da consulta ou valores sensíveis.
    console.error(erro instanceof ErroCarga ? erro.message : 'Carga de demonstração interrompida. Confira o banco, as migrations e possíveis conflitos de cadastro.');
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
}
