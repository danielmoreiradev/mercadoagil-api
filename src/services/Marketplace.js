import { Cliente } from '../models/Cliente.js';
import { CupomDesconto } from '../models/CupomDesconto.js';
import { Estoque } from '../models/Estoque.js';
import { Produto } from '../models/Produto.js';
import { Vendedor } from '../models/vendedor.js';
import {
  clientes,
  cupons,
  estoqueInicial,
  produtos,
  vendedores,
} from '../data/seed.js';
import { clienteSchema } from '../schemas/clienteSchema.js';
import { cupomSchema } from '../schemas/cupomSchema.js';
import { produtoSchema } from '../schemas/produtoSchema.js';
import { vendedorSchema } from '../schemas/vendedorSchema.js';
import { abrirBanco } from '../database/conexao.js';
import { migrar } from '../database/migrador.js';
import { CupomModel } from '../database/models/CupomModel.js';
import { PedidosService } from './PedidosService.js';

const validar = (schema, entrada) => {
  const resultado = schema.safeParse(entrada);
  if (resultado.success) return { ok: true, dados: resultado.data };
  return {
    ok: false,
    erros: resultado.error.issues.map(({ path, message }) =>
      path.length ? `${path.join('.')}: ${message}` : message
    ),
  };
};

const erro = (mensagem) => ({ ok: false, erros: [mensagem] });
const procurar = (registros, termo, campos) => {
  const busca = String(termo ?? '').trim().toLocaleLowerCase('pt-BR');
  return [...registros.values()]
    .map((registro) => registro.saida())
    .filter((registro) =>
      campos.some((campo) => String(registro[campo] ?? '').toLocaleLowerCase('pt-BR').includes(busca))
    );
};

export class Marketplace {
  #clientes = new Map();
  #vendedores = new Map();
  #produtos = new Map();
  #estoque = new Estoque();
  #proximoId = { cliente: 1, vendedor: 1, produto: 1 };

  // Pedidos, itens e cupons ficam no banco SQLite (src/database).
  #banco;
  #cupomModel;
  #pedidosService;

  /**
   * @param {object} [opcoes]
   * @param {boolean} [opcoes.carregarDadosIniciais] carrega clientes, vendedores e produtos do seed
   * @param {import('node:sqlite').DatabaseSync} [opcoes.banco] conexão pronta (os testes usam);
   *        sem ela, abre o banco de DB_PATH ou um banco em memória
   */
  constructor({ carregarDadosIniciais = false, banco = abrirBanco() } = {}) {
    this.#banco = banco;
    migrar(this.#banco); // cria as tabelas que faltarem
    this.#cupomModel = new CupomModel(this.#banco);
    cupons.forEach((cupom) => this.#cupomModel.criarSeNaoExistir(cupom));

    this.#pedidosService = new PedidosService({
      banco: this.#banco,
      cupomModel: this.#cupomModel,
      estoque: this.#estoque,
      buscarCliente: (id) => {
        const registro = this.#clientes.get(Number(id));
        return registro ? { id: registro.id, regiao: registro.modelo.regiao } : null;
      },
      buscarProduto: (id) => {
        const registro = this.#produtos.get(Number(id));
        if (!registro) return null;
        const { nome, preco, categoria, vendedorId } = registro.modelo;
        return { id: registro.id, nome, preco, categoria, vendedorId };
      },
    });

    if (!carregarDadosIniciais) return;

    for (const cliente of clientes) {
      const { id } = cliente;
      const modelo = new Cliente(cliente);
      this.#clientes.set(id, {
        id,
        modelo,
        saida: () => ({ id, nome: modelo.nome, email: modelo.email, regiao: modelo.regiao }),
      });
    }

    for (const vendedor of vendedores) {
      const { id } = vendedor;
      const modelo = new Vendedor(vendedor);
      this.#vendedores.set(id, {
        id,
        modelo,
        saida: () => ({ id, nomeLoja: modelo.nomeLoja, cnpj: modelo.cnpj, email: modelo.email }),
      });
    }

    for (const produto of produtos) {
      const { id } = produto;
      const modelo = new Produto(produto);
      this.#produtos.set(id, {
        id,
        modelo,
        saida: () => ({
          id,
          nome: modelo.nome,
          preco: modelo.preco,
          categoria: modelo.categoria,
          vendedorId: modelo.vendedorId,
          estoque: this.#estoque.obterQuantidade(id),
        }),
      });
      this.#estoque.definirQuantidade(id, estoqueInicial[id] ?? 0);
    }

    this.#proximoId.cliente = this.#proximoIdSeguinte(this.#clientes);
    this.#proximoId.vendedor = this.#proximoIdSeguinte(this.#vendedores);
    this.#proximoId.produto = this.#proximoIdSeguinte(this.#produtos);
  }

  #proximoIdSeguinte(mapa) {
    return mapa.size === 0 ? 1 : Math.max(...mapa.keys()) + 1;
  }

  #criar(tipo, mapa, entrada, schema, construir, saida, verificar = () => null) {
    const validacao = validar(schema, entrada);
    if (!validacao.ok) return validacao;

    const conflito = verificar(validacao.dados);
    if (conflito) return erro(conflito);

    const id = this.#proximoId[tipo]++;
    const modelo = construir({ ...validacao.dados, id });
    const registro = { id, modelo, saida: () => saida(id, modelo) };
    mapa.set(id, registro);
    return { ok: true, dados: registro.saida() };
  }

  #listar(mapa, busca, campos) {
    if (busca !== undefined && String(busca).trim()) {
      return { ok: true, dados: procurar(mapa, busca, campos) };
    }
    return { ok: true, dados: [...mapa.values()].map((registro) => registro.saida()) };
  }

  #obter(mapa, id, nome) {
    const registro = mapa.get(Number(id));
    return registro
      ? { ok: true, dados: registro.saida() }
      : erro(`${nome} não encontrado.`);
  }

  #excluir(mapa, id, nome) {
    const chave = Number(id);
    if (!mapa.has(chave)) return erro(`${nome} não encontrado.`);
    mapa.delete(chave);
    return { ok: true, dados: { id: chave, removido: true } };
  }

  #atualizar(mapa, id, nome, entrada, schema, base, construir, saida, verificar = () => null) {
    const chave = Number(id);
    const atual = mapa.get(chave);
    if (!atual) return erro(`${nome} não encontrado.`);
    if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) {
      return erro('O corpo da atualização precisa ser um objeto.');
    }

    const { id: idIgnorado, ...alteracoes } = entrada;
    const validacao = validar(schema, { ...base, ...alteracoes });
    if (!validacao.ok) return validacao;

    const conflito = verificar(validacao.dados, chave);
    if (conflito) return erro(conflito);

    const modelo = construir(validacao.dados);
    const registro = { id: chave, modelo, saida: () => saida(chave, modelo) };
    mapa.set(chave, registro);
    return { ok: true, dados: registro.saida() };
  }

  cadastrarCliente(entrada) {
    return this.#criar(
      'cliente',
      this.#clientes,
      entrada,
      clienteSchema,
      (dados) => new Cliente(dados),
      (id, cliente) => ({ id, nome: cliente.nome, email: cliente.email, regiao: cliente.regiao }),
      ({ cpf, email }) => {
        if ([...this.#clientes.values()].some(({ modelo }) => modelo.cpf === cpf)) {
          return 'Já existe um cliente cadastrado com esse CPF.';
        }
        if ([...this.#clientes.values()].some(({ modelo }) => modelo.email === email)) {
          return 'Já existe um cliente cadastrado com esse e-mail.';
        }
        return null;
      }
    );
  }

  listarClientes(busca) {
    if (busca === undefined || !String(busca).trim()) {
      return this.#listar(this.#clientes, busca, ['nome', 'email', 'regiao']);
    }

    const texto = String(busca).trim();
    const textoNormalizado = texto.toLocaleLowerCase('pt-BR');
    const clientesEncontrados = [...this.#clientes.values()]
      .filter(({ modelo }) => {
        const correspondeAoTexto = ['nome', 'email', 'regiao'].some((campo) =>
          String(modelo[campo] ?? '').toLocaleLowerCase('pt-BR').includes(textoNormalizado)
        );
        return correspondeAoTexto || modelo.cpf === texto;
      })
      .map(({ id, modelo }) => {
        const { cpf, ...clienteSemCpf } = {
          id,
          nome: modelo.nome,
          email: modelo.email,
          regiao: modelo.regiao,
          cpf: modelo.cpf,
        };
        return clienteSemCpf;
      });

    return { ok: true, dados: clientesEncontrados };
  }

  buscarCliente(id) { return this.#obter(this.#clientes, id, 'Cliente'); }
  excluirCliente(id) { return this.#excluir(this.#clientes, id, 'Cliente'); }

  atualizarCliente(id, entrada) {
    const atual = this.#clientes.get(Number(id));
    if (!atual) return erro('Cliente não encontrado.');
    return this.#atualizar(
      this.#clientes,
      id,
      'Cliente',
      entrada,
      clienteSchema,
      {
        nome: atual.modelo.nome,
        email: atual.modelo.email,
        cpf: atual.modelo.cpf,
        regiao: atual.modelo.regiao,
      },
      (dados) => new Cliente(dados),
      (chave, cliente) => ({
        id: chave,
        nome: cliente.nome,
        email: cliente.email,
        regiao: cliente.regiao,
      }),
      ({ cpf, email }, chave) => {
        if ([...this.#clientes.values()].some(({ id: outroId, modelo }) => outroId !== chave && modelo.cpf === cpf)) {
          return 'Já existe um cliente cadastrado com esse CPF.';
        }
        if ([...this.#clientes.values()].some(({ id: outroId, modelo }) => outroId !== chave && modelo.email === email)) {
          return 'Já existe um cliente cadastrado com esse e-mail.';
        }
        return null;
      }
    );
  }

  cadastrarVendedor(entrada) {
    return this.#criar(
      'vendedor',
      this.#vendedores,
      entrada,
      vendedorSchema,
      (dados) => new Vendedor(dados),
      (id, vendedor) => ({ id, nomeLoja: vendedor.nomeLoja, cnpj: vendedor.cnpj, email: vendedor.email }),
      ({ email, cnpj }) => {
        if ([...this.#vendedores.values()].some(({ modelo }) => modelo.email === email)) {
          return 'Já existe um vendedor cadastrado com esse e-mail.';
        }
        if ([...this.#vendedores.values()].some(({ modelo }) => modelo.cnpj === cnpj)) {
          return 'Já existe um vendedor cadastrado com esse CNPJ.';
        }
        return null;
      }
    );
  }

  listarVendedores(busca) { return this.#listar(this.#vendedores, busca, ['nomeLoja', 'email', 'cnpj']); }
  buscarVendedor(id) { return this.#obter(this.#vendedores, id, 'Vendedor'); }
  excluirVendedor(id) { return this.#excluir(this.#vendedores, id, 'Vendedor'); }

  atualizarVendedor(id, entrada) {
    const atual = this.#vendedores.get(Number(id));
    if (!atual) return erro('Vendedor não encontrado.');
    return this.#atualizar(
      this.#vendedores,
      id,
      'Vendedor',
      entrada,
      vendedorSchema,
      {
        nomeLoja: atual.modelo.nomeLoja,
        cnpj: atual.modelo.cnpj,
        email: atual.modelo.email,
      },
      (dados) => new Vendedor({ ...dados, id: Number(id) }),
      (chave, vendedor) => ({
        id: chave,
        nomeLoja: vendedor.nomeLoja,
        cnpj: vendedor.cnpj,
        email: vendedor.email,
      }),
      ({ email, cnpj }, chave) => {
        if ([...this.#vendedores.values()].some(({ id: outroId, modelo }) => outroId !== chave && modelo.email === email)) {
          return 'Já existe um vendedor cadastrado com esse e-mail.';
        }
        if ([...this.#vendedores.values()].some(({ id: outroId, modelo }) => outroId !== chave && modelo.cnpj === cnpj)) {
          return 'Já existe um vendedor cadastrado com esse CNPJ.';
        }
        return null;
      }
    );
  }

  cadastrarProduto(entrada) {
    if (!entrada || !Number.isInteger(entrada.estoque ?? 0) || (entrada.estoque ?? 0) < 0) {
      return erro('estoque: informe um número inteiro maior ou igual a zero.');
    }
    const vendedorId = Number(entrada.vendedorId);
    if (!this.#vendedores.has(vendedorId)) return erro('O vendedor informado não foi encontrado.');

    const resposta = this.#criar(
      'produto',
      this.#produtos,
      { ...entrada, vendedorId },
      produtoSchema,
      (dados) => new Produto(dados),
      (id, produto) => ({
        id,
        nome: produto.nome,
        preco: produto.preco,
        categoria: produto.categoria,
        vendedorId: produto.vendedorId,
        estoque: entrada.estoque ?? this.#estoque.obterQuantidade(id),
      })
    );

    if (resposta.ok) {
      this.#estoque.definirQuantidade(resposta.dados.id, entrada.estoque ?? 0);
      return { ok: true, dados: { ...resposta.dados, estoque: entrada.estoque ?? 0 } };
    }

    return resposta;
  }

  listarProdutos(busca) { return this.#listar(this.#produtos, busca, ['nome', 'categoria']); }
  buscarProduto(id) { return this.#obter(this.#produtos, id, 'Produto'); }
  atualizarProduto(id, entrada) {
    const chave = Number(id);
    const atual = this.#produtos.get(chave);
    if (!atual) return erro('Produto não encontrado.');
    if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) {
      return erro('O corpo da atualização precisa ser um objeto.');
    }

    const estoque = entrada.estoque ?? this.#estoque.obterQuantidade(chave);
    if (!Number.isInteger(estoque) || estoque < 0) {
      return erro('estoque: informe um número inteiro maior ou igual a zero.');
    }

    const vendedorId = entrada.vendedorId === undefined
      ? atual.modelo.vendedorId
      : Number(entrada.vendedorId);
    if (!this.#vendedores.has(vendedorId)) return erro('O vendedor informado não foi encontrado.');

    const { estoque: estoqueIgnorado, ...alteracoes } = entrada;
    const resposta = this.#atualizar(
      this.#produtos,
      chave,
      'Produto',
      { ...alteracoes, vendedorId },
      produtoSchema,
      {
        nome: atual.modelo.nome,
        preco: atual.modelo.preco,
        categoria: atual.modelo.categoria,
        vendedorId: atual.modelo.vendedorId,
      },
      (dados) => new Produto({ ...dados, id: chave }),
      (produtoId, produto) => ({
        id: produtoId,
        nome: produto.nome,
        preco: produto.preco,
        categoria: produto.categoria,
        vendedorId: produto.vendedorId,
        estoque,
      })
    );

    if (resposta.ok) this.#estoque.definirQuantidade(chave, estoque);
    return resposta;
  }

  excluirProduto(id) {
    const chave = Number(id);
    const resposta = this.#excluir(this.#produtos, chave, 'Produto');
    if (resposta.ok) this.#estoque.definirQuantidade(chave, 0);
    return resposta;
  }

  // ---------- Cupons (tabela `cupons` no banco) ----------

  #saidaCupom({ id, modelo }) {
    return { id, ...modelo.toJSON() };
  }

  #codigoEmUso(codigo, ignorarId) {
    const existente = this.#cupomModel.buscarPorCodigo(codigo);
    return Boolean(existente) && existente.id !== ignorarId;
  }

  cadastrarCupom(entrada) {
    const criado = CupomDesconto.criar(entrada);
    if (!criado.ok) return criado;
    if (this.#codigoEmUso(criado.dados.codigo)) return erro('Já existe um cupom cadastrado com esse código.');

    const id = this.#cupomModel.criar(criado.dados);
    return { ok: true, dados: this.#saidaCupom(this.#cupomModel.buscarPorId(id)) };
  }

  listarCupons(busca) {
    const todos = this.#cupomModel.listar().map((registro) => this.#saidaCupom(registro));
    const texto = String(busca ?? '').trim().toLocaleLowerCase('pt-BR');
    if (!texto) return { ok: true, dados: todos };
    return {
      ok: true,
      dados: todos.filter((cupom) =>
        ['codigo', 'tipo'].some((campo) => String(cupom[campo]).toLocaleLowerCase('pt-BR').includes(texto))
      ),
    };
  }

  buscarCupom(id) {
    const registro = this.#cupomModel.buscarPorId(Number(id));
    return registro ? { ok: true, dados: this.#saidaCupom(registro) } : erro('Cupom não encontrado.');
  }

  excluirCupom(id) {
    const chave = Number(id);
    if (!this.#cupomModel.buscarPorId(chave)) return erro('Cupom não encontrado.');
    // Regra do relacionamento (ON DELETE RESTRICT): cupom usado guarda o histórico.
    if (this.#cupomModel.estaEmUso(chave)) {
      return erro('Este cupom já foi usado em pedidos e não pode ser excluído.');
    }
    this.#cupomModel.excluir(chave);
    return { ok: true, dados: { id: chave, removido: true } };
  }

  atualizarCupom(id, entrada) {
    const chave = Number(id);
    const atual = this.#cupomModel.buscarPorId(chave);
    if (!atual) return erro('Cupom não encontrado.');
    if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) {
      return erro('O corpo da atualização precisa ser um objeto.');
    }

    const { id: idIgnorado, ...alteracoes } = entrada;
    const validacao = validar(cupomSchema, { ...atual.modelo.toJSON(), ...alteracoes });
    if (!validacao.ok) return validacao;
    if (this.#codigoEmUso(validacao.dados.codigo, chave)) {
      return erro('Já existe um cupom cadastrado com esse código.');
    }

    this.#cupomModel.atualizar(chave, new CupomDesconto(validacao.dados));
    return { ok: true, dados: this.#saidaCupom(this.#cupomModel.buscarPorId(chave)) };
  }

  // ---------- Pedidos (delegados ao PedidosService) ----------
  // `opcoes.donoId` liga a checagem de propriedade (usada pela API HTTP).
  // O menu do terminal não envia donoId, pois é operado pela equipe interna.

  /**
   * Cria um pedido. Por compatibilidade com o menu e os testes antigos,
   * aqui o padrão é criar JÁ CONFIRMADO; envie `confirmar: false` para
   * deixar o pedido aberto (é o padrão da rota POST /api/pedidos).
   */
  criarPedido(entrada, opcoes = {}) {
    const corpo = entrada && typeof entrada === 'object' && !Array.isArray(entrada)
      ? { confirmar: true, ...entrada }
      : entrada;
    return this.#pedidosService.criar(corpo, opcoes);
  }

  criarPedidoRascunho(clienteId, opcoes = {}) {
    return this.#pedidosService.abrir(clienteId, opcoes);
  }

  adicionarItemPedido(pedidoId, produtoId, quantidade, opcoes = {}) {
    return this.#pedidosService.adicionarItem(pedidoId, { produtoId, quantidade }, opcoes);
  }

  aplicarCupomPedido(pedidoId, codigo, opcoes = {}) {
    return this.#pedidosService.aplicarCupom(pedidoId, codigo, opcoes);
  }

  resumoPedido(pedidoId, opcoes = {}) {
    return this.#pedidosService.consultar(pedidoId, opcoes);
  }

  confirmarPedido(pedidoId, opcoes = {}) {
    return this.#pedidosService.confirmar(pedidoId, opcoes);
  }

  cancelarPedido(pedidoId, opcoes = {}) {
    return this.#pedidosService.cancelar(pedidoId, opcoes);
  }

  // filtros opcionais: { clienteId, status }
  listarPedidos(filtros = {}) {
    return this.#pedidosService.listar(filtros);
  }

  // Fecha a conexão com o banco (útil em testes com arquivo e no desligamento do servidor).
  fechar() {
    if (this.#banco.isOpen) this.#banco.close();
  }
}
