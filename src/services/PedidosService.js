// Serviço de pedidos: liga as regras de negócio (classe Pedido) ao banco (models).
//
// Fluxo de toda operação:
//   1. valida a entrada com Zod (pedidoSchema.js);
//   2. carrega o pedido do banco e confere se pertence a quem pediu (propriedade);
//   3. recria a classe Pedido e deixa ELA decidir (status, estoque, cupons, cálculos);
//   4. grava o resultado numa transação: ou grava tudo, ou não grava nada.
//
// Toda resposta segue o padrão do projeto: { ok: true, dados } ou { ok: false, erros }.
// Os erros trazem também `motivo`, que a rota HTTP usa para escolher o status:
//   validacao (400) | proibido (403) | nao_encontrado (404) | conflito (409)
import { transacao } from '../database/conexao.js';
import { PedidoModel } from '../database/models/PedidoModel.js';
import { Pedido } from '../models/Pedido.js';
import {
  aplicarCupomSchema,
  criarPedidoSchema,
  filtroPedidosSchema,
  idPedidoSchema,
  itemPedidoSchema,
} from '../schemas/pedidoSchema.js';

const falha = (motivo, ...erros) => ({ ok: false, erros, motivo });

const validar = (schema, entrada) => {
  const resultado = schema.safeParse(entrada);
  if (resultado.success) return { ok: true, dados: resultado.data };
  return falha(
    'validacao',
    ...resultado.error.issues.map(({ path, message }) => (path.length ? `${path.join('.')}: ${message}` : message))
  );
};

const ehObjeto = (valor) => Boolean(valor) && typeof valor === 'object' && !Array.isArray(valor);

const paraEstoque = (itens) => itens.map(({ produtoId, quantidade }) => ({ produtoId, quantidade }));

export class PedidosService {
  #banco;
  #pedidos;
  #cupons;
  #estoque;
  #buscarCliente;
  #buscarProduto;

  /**
   * @param {object} deps
   * @param {import('node:sqlite').DatabaseSync} deps.banco
   * @param {import('../database/models/CupomModel.js').CupomModel} deps.cupomModel
   * @param {import('../models/Estoque.js').Estoque} deps.estoque
   * @param {(id: number) => ({ id: number, regiao: string } | null)} deps.buscarCliente
   * @param {(id: number) => ({ id, nome, preco, categoria, vendedorId } | null)} deps.buscarProduto
   */
  constructor({ banco, cupomModel, estoque, buscarCliente, buscarProduto }) {
    this.#banco = banco;
    this.#pedidos = new PedidoModel(banco);
    this.#cupons = cupomModel;
    this.#estoque = estoque;
    this.#buscarCliente = buscarCliente;
    this.#buscarProduto = buscarProduto;
  }

  // ---------- Criação ----------

  /**
   * Cria um pedido com itens (e cupons, se vierem).
   * - donoId: cliente identificado na requisição. Se informado, o pedido é dele.
   * - confirmar: true cria e confirma na mesma chamada; se a confirmação falhar
   *   (ex.: falta de estoque), nada é gravado.
   */
  criar(entrada, { donoId } = {}) {
    if (!ehObjeto(entrada)) return falha('validacao', 'O corpo do pedido precisa ser um objeto.');
    const validacao = validar(criarPedidoSchema, entrada);
    if (!validacao.ok) return validacao;

    const { clienteId: clienteInformado, itens, cupons, confirmar } = validacao.dados;
    if (donoId !== undefined && clienteInformado !== undefined && clienteInformado !== donoId) {
      return falha('proibido', 'Você só pode criar pedidos para o seu próprio cadastro.');
    }
    const clienteId = donoId ?? clienteInformado;
    if (clienteId === undefined) return falha('validacao', 'Informe o cliente do pedido (clienteId).');

    const cliente = this.#buscarCliente(clienteId);
    if (!cliente) return falha('nao_encontrado', 'O cliente informado não foi encontrado.');

    const gravacao = transacao(this.#banco, () => {
      const id = this.#pedidos.criar({ clienteId, regiaoEntrega: cliente.regiao });
      const pedido = new Pedido({ id, clienteId, regiao: cliente.regiao, estoque: this.#estoque });

      const errosItens = itens.flatMap((item) => this.#incluirItem(pedido, item).erros ?? []);
      if (errosItens.length) return falha('validacao', ...errosItens);

      const errosCupons = cupons.flatMap((codigo) => this.#incluirCupom(pedido, codigo).erros ?? []);
      if (errosCupons.length) return falha('validacao', ...errosCupons);

      if (confirmar) {
        const confirmacao = this.#confirmar(pedido);
        if (!confirmacao.ok) return confirmacao;
      }
      return { ok: true, dados: { id } };
    });

    return gravacao.ok ? this.#detalhar(gravacao.dados.id) : gravacao;
  }

  // Pedido vazio, para montar item a item (usado pelo menu do terminal).
  abrir(clienteId, { donoId } = {}) {
    const id = Number(clienteId);
    if (donoId !== undefined && id !== donoId) {
      return falha('proibido', 'Você só pode criar pedidos para o seu próprio cadastro.');
    }
    const cliente = this.#buscarCliente(id);
    if (!cliente) return falha('nao_encontrado', 'O cliente informado não foi encontrado.');

    const pedidoId = this.#pedidos.criar({ clienteId: cliente.id, regiaoEntrega: cliente.regiao });
    return { ok: true, dados: { id: pedidoId, status: 'aberto', clienteId: cliente.id } };
  }

  // ---------- Consulta ----------

  listar({ clienteId, status } = {}) {
    const filtro = validar(filtroPedidosSchema, { status });
    if (!filtro.ok) return filtro;

    const dados = this.#pedidos.listar({ clienteId, status: filtro.dados.status }).map(({ id, clienteId: dono, status: atual }) => {
      const detalhe = this.#detalhar(id);
      // Um pedido aberto com cupom que venceu não consegue calcular o total;
      // mesmo assim ele aparece na lista, com o aviso.
      return detalhe.ok ? detalhe.dados : { id, clienteId: dono, status: atual, erros: detalhe.erros };
    });
    return { ok: true, dados };
  }

  consultar(pedidoId, { donoId } = {}) {
    const carga = this.#carregar(pedidoId, donoId);
    return carga.ok ? this.#detalhar(carga.dados.registro.id) : carga;
  }

  // ---------- Alterações (só com o pedido aberto) ----------

  adicionarItem(pedidoId, entrada, { donoId } = {}) {
    const validacao = validar(itemPedidoSchema, entrada ?? {});
    if (!validacao.ok) return validacao;
    const carga = this.#carregar(pedidoId, donoId);
    if (!carga.ok) return carga;

    const { pedido } = carga.dados;
    const gravacao = transacao(this.#banco, () => this.#incluirItem(pedido, validacao.dados));
    return gravacao.ok ? this.#detalhar(pedido.id) : gravacao;
  }

  aplicarCupom(pedidoId, entrada, { donoId } = {}) {
    const corpo = typeof entrada === 'string' ? { codigo: entrada } : entrada ?? {};
    const validacao = validar(aplicarCupomSchema, corpo);
    if (!validacao.ok) return validacao;
    const carga = this.#carregar(pedidoId, donoId);
    if (!carga.ok) return carga;

    const { pedido } = carga.dados;
    const gravacao = transacao(this.#banco, () => this.#incluirCupom(pedido, validacao.dados.codigo));
    return gravacao.ok ? this.#detalhar(pedido.id) : gravacao;
  }

  // ---------- Mudanças de status ----------

  confirmar(pedidoId, { donoId } = {}) {
    const carga = this.#carregar(pedidoId, donoId);
    if (!carga.ok) return carga;

    const { pedido } = carga.dados;
    const gravacao = transacao(this.#banco, () => this.#confirmar(pedido));
    return gravacao.ok ? this.#detalhar(pedido.id) : gravacao;
  }

  cancelar(pedidoId, { donoId } = {}) {
    const carga = this.#carregar(pedidoId, donoId);
    if (!carga.ok) return carga;

    const { pedido } = carga.dados;
    const gravacao = transacao(this.#banco, () => {
      const cancelamento = pedido.cancelar(); // devolve o estoque se estava confirmado
      if (!cancelamento.ok) return cancelamento;
      try {
        this.#pedidos.cancelar(pedido.id);
      } catch (erro) {
        // o banco falhou: desfaz a devolução para o estoque não ficar inflado
        if (cancelamento.dados.estoqueDevolvido) this.#estoque.darBaixa(paraEstoque(pedido.itens));
        throw erro;
      }
      return cancelamento;
    });
    if (!gravacao.ok) return gravacao;

    const detalhe = this.#detalhar(pedido.id);
    const dados = detalhe.ok ? detalhe.dados : gravacao.dados;
    return { ok: true, dados: { ...dados, estoqueDevolvido: gravacao.dados.estoqueDevolvido } };
  }

  // ---------- Apoio interno ----------

  // Busca o pedido e confere a PROPRIEDADE: só o dono enxerga e altera.
  #carregar(pedidoId, donoId) {
    const id = idPedidoSchema.safeParse(pedidoId);
    if (!id.success) return falha('validacao', 'O id do pedido precisa ser um número inteiro maior que zero.');

    const registro = this.#pedidos.buscarCompleto(id.data);
    if (!registro) return falha('nao_encontrado', 'Pedido não encontrado.');
    if (donoId !== undefined && registro.clienteId !== donoId) {
      return falha('proibido', 'Este pedido pertence a outro cliente.');
    }
    return { ok: true, dados: { registro, pedido: this.#restaurar(registro) } };
  }

  // Linha do banco -> classe Pedido (com a "foto" da confirmação, se houver).
  #restaurar(registro) {
    const resumoFinal = registro.subtotal === null ? null : {
      id: registro.id,
      clienteId: registro.clienteId,
      itens: registro.itens,
      cupons: registro.cupons.map(({ codigoUsado }) => codigoUsado),
      descontos: registro.cupons
        .filter(({ valorDesconto }) => valorDesconto !== null)
        .sort((a, b) => a.cupom.ordemDeAplicacao - b.cupom.ordemDeAplicacao)
        .map(({ codigoUsado, cupom, valorDesconto }) => ({ codigo: codigoUsado, tipo: cupom.tipo, valor: valorDesconto })),
      subtotal: registro.subtotal,
      descontoTotal: registro.descontoTotal,
      frete: registro.frete,
      total: registro.total,
      tributosAproximados: registro.tributosAproximados,
      comissaoTotal: registro.comissaoTotal,
      repasses: registro.repasses,
    };

    return Pedido.restaurar({
      id: registro.id,
      clienteId: registro.clienteId,
      regiao: registro.regiaoEntrega,
      estoque: this.#estoque,
      status: registro.status,
      itens: registro.itens,
      cupons: registro.cupons.map(({ cupom }) => cupom),
      resumoFinal,
    });
  }

  // Resposta completa do pedido: resumo calculado + datas.
  #detalhar(pedidoId) {
    const registro = this.#pedidos.buscarCompleto(pedidoId);
    const resumo = this.#restaurar(registro).resumo();
    if (!resumo.ok) return resumo;
    return {
      ok: true,
      dados: {
        ...resumo.dados,
        regiaoEntrega: registro.regiaoEntrega,
        criadoEm: registro.criadoEm,
        confirmadoEm: registro.confirmadoEm,
        canceladoEm: registro.canceladoEm,
      },
    };
  }

  // Copia o produto para o item (PREÇO DA COMPRA) e grava no banco.
  #incluirItem(pedido, { produtoId, quantidade }) {
    const produto = this.#buscarProduto(produtoId);
    if (!produto) return falha('validacao', `Produto ${produtoId} não encontrado.`);

    const item = {
      produtoId,
      quantidade,
      nome: produto.nome,
      categoria: produto.categoria,
      vendedorId: produto.vendedorId,
      precoUnitario: produto.preco,
    };
    const adicao = pedido.adicionarItem(item);
    if (!adicao.ok) return adicao;

    this.#pedidos.itens.adicionar(pedido.id, item);
    this.#pedidos.tocar(pedido.id);
    return adicao;
  }

  #incluirCupom(pedido, codigo) {
    const registro = this.#cupons.buscarPorCodigo(codigo);
    if (!registro) return falha('validacao', `Cupom ${codigo} não encontrado.`);

    // A classe Pedido confere vencimento, valor mínimo, limite de 2, repetido e cumulativo.
    const aplicacao = pedido.aplicarCupom(registro.modelo);
    if (!aplicacao.ok) return { motivo: 'validacao', ...aplicacao };

    this.#pedidos.cupons.vincular(pedido.id, registro.id, registro.modelo.codigo);
    this.#pedidos.tocar(pedido.id);
    return aplicacao;
  }

  /**
   * Confirmação: a classe Pedido calcula tudo e dá baixa no estoque (tudo ou nada).
   * Depois gravamos a "foto" dos valores, os descontos e os repasses.
   * Se o banco falhar depois da baixa, devolvemos o estoque antes de propagar o erro.
   */
  #confirmar(pedido) {
    const confirmacao = pedido.confirmar();
    if (!confirmacao.ok) return confirmacao;

    const { dados } = confirmacao;
    try {
      this.#pedidos.confirmar(pedido.id, dados);
      this.#pedidos.cupons.registrarDescontos(pedido.id, dados.descontos);
      this.#pedidos.repasses.salvar(pedido.id, dados.repasses);
    } catch (erro) {
      this.#estoque.devolver(paraEstoque(dados.itens));
      throw erro;
    }
    return confirmacao;
  }
}
