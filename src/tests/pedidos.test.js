// Testes da entrega "Pedidos e regras de negócio".
// Cobrem: banco (migrations e relacionamentos), rotas HTTP, propriedade,
// pedido de R$ 193,00, falta de estoque (tudo ou nada) e devolução no cancelamento.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarServidor } from '../index.js';
import { abrirBanco } from '../database/conexao.js';
import { desfazerUltima, migrar } from '../database/migrador.js';
import { Marketplace } from '../services/Marketplace.js';

// Seed: cliente 1 = Ana (nordeste), cliente 2 = Bruno (sudeste)
// Produto 1 = Mouse R$ 120 (estoque 10) | 2 = Teclado R$ 250 (estoque 1) | 4 = Livro JS R$ 80 (estoque 12)
const ANA = 1;
const BRUNO = 2;

async function subirApi() {
  const marketplace = new Marketplace({ carregarDadosIniciais: true });
  const servidor = criarServidor(marketplace);
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${servidor.address().port}/api`;

  const chamar = async (metodo, rota, { cliente, corpo } = {}) => {
    const headers = { 'content-type': 'application/json' };
    if (cliente !== undefined) headers['x-cliente-id'] = String(cliente);
    const resposta = await fetch(`${base}${rota}`, {
      method: metodo,
      headers,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    return { status: resposta.status, corpo: await resposta.json() };
  };

  const estoqueDe = (produtoId) => marketplace.buscarProduto(produtoId).dados.estoque;
  const fechar = () => new Promise((resolve) => servidor.close(() => { marketplace.fechar(); resolve(); }));
  return { chamar, estoqueDe, fechar, marketplace };
}

describe('Banco: migrations e relacionamentos', () => {
  test('cria as tabelas e não repete migrations já aplicadas', () => {
    const banco = abrirBanco(':memory:');
    const aplicadas = migrar(banco);
    assert.deepEqual(aplicadas, [
      '001_criar_cupons',
      '002_criar_pedidos',
      '003_criar_itens_pedido',
      '004_criar_pedido_cupons',
      '005_criar_repasses_pedido',
    ]);
    assert.deepEqual(migrar(banco), [], 'rodar de novo não aplica nada');

    const tabelas = banco.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all().map(({ name }) => name);
    for (const tabela of ['cupons', 'pedidos', 'itens_pedido', 'pedido_cupons', 'repasses_pedido']) {
      assert.ok(tabelas.includes(tabela), `tabela ${tabela}`);
    }
    banco.close();
  });

  test('rollback desfaz a última migration', () => {
    const banco = abrirBanco(':memory:');
    migrar(banco);
    assert.equal(desfazerUltima(banco), '005_criar_repasses_pedido');
    const existe = banco.prepare("SELECT 1 FROM sqlite_master WHERE name = 'repasses_pedido'").get();
    assert.equal(existe, undefined);
    banco.close();
  });

  test('chaves estrangeiras: item não pode apontar para pedido inexistente', () => {
    const banco = abrirBanco(':memory:');
    migrar(banco);
    assert.throws(() => banco.prepare(`
      INSERT INTO itens_pedido (pedido_id, produto_id, vendedor_id, nome_produto, categoria, quantidade, preco_unitario)
      VALUES (999, 1, 1, 'X', 'casa', 1, 10)
    `).run(), /FOREIGN KEY/);
    banco.close();
  });

  test('cupom usado em pedido não pode ser excluído', () => {
    const marketplace = new Marketplace({ carregarDadosIniciais: true });
    marketplace.criarPedido({ clienteId: ANA, itens: [{ produtoId: 1, quantidade: 1 }], cupons: ['BEMVINDO10'] });
    const bemvindo = marketplace.listarCupons('BEMVINDO10').dados[0];
    const exclusao = marketplace.excluirCupom(bemvindo.id);
    assert.equal(exclusao.ok, false);
    assert.match(exclusao.erros[0], /já foi usado/);
  });

  test('pedidos continuam salvos depois de fechar e reabrir o banco em arquivo', () => {
    const pasta = mkdtempSync(join(tmpdir(), 'mercadoagil-'));
    const arquivo = join(pasta, 'teste.sqlite');
    try {
      const primeiro = new Marketplace({ carregarDadosIniciais: true, banco: abrirBanco(arquivo) });
      const criado = primeiro.criarPedido({ clienteId: ANA, itens: [{ produtoId: 4, quantidade: 2 }] });
      assert.equal(criado.ok, true);
      primeiro.fechar();

      const segundo = new Marketplace({ carregarDadosIniciais: true, banco: abrirBanco(arquivo) });
      const consulta = segundo.resumoPedido(criado.dados.id);
      assert.equal(consulta.ok, true);
      assert.equal(consulta.dados.total, criado.dados.total);
      assert.equal(segundo.listarCupons().dados.length, 4, 'seed de cupons não duplica');
      segundo.fechar();
    } finally {
      rmSync(pasta, { recursive: true, force: true });
    }
  });
});

describe('Preço da compra', () => {
  test('o item guarda o preço do momento da compra, mesmo que o produto mude depois', () => {
    const marketplace = new Marketplace({ carregarDadosIniciais: true });
    const pedido = marketplace.criarPedido({ clienteId: ANA, itens: [{ produtoId: 1, quantidade: 1 }] });
    marketplace.atualizarProduto(1, { preco: 999 });

    const consulta = marketplace.resumoPedido(pedido.dados.id);
    assert.equal(consulta.dados.itens[0].precoUnitario, 120);
    assert.equal(consulta.dados.subtotal, 120);
  });
});

describe('API de pedidos', () => {
  let api;
  before(async () => { api = await subirApi(); });
  after(async () => { await api.fechar(); });

  test('exige o cabeçalho X-Cliente-Id (401)', async () => {
    const semCabecalho = await api.chamar('GET', '/pedidos');
    assert.equal(semCabecalho.status, 401);
    const inexistente = await api.chamar('GET', '/pedidos', { cliente: 999 });
    assert.equal(inexistente.status, 401);
  });

  test('valida os dados do pedido (400)', async () => {
    const semItens = await api.chamar('POST', '/pedidos', { cliente: ANA, corpo: { itens: [] } });
    assert.equal(semItens.status, 400);
    assert.match(semItens.corpo.erros.join(' '), /pelo menos um item/);

    const quantidadeInvalida = await api.chamar('POST', '/pedidos', {
      cliente: ANA,
      corpo: { itens: [{ produtoId: 1, quantidade: 0 }] },
    });
    assert.equal(quantidadeInvalida.status, 400);
    assert.match(quantidadeInvalida.corpo.erros.join(' '), /quantidade/i);

    const produtoInexistente = await api.chamar('POST', '/pedidos', {
      cliente: ANA,
      corpo: { itens: [{ produtoId: 999, quantidade: 1 }] },
    });
    assert.equal(produtoInexistente.status, 400);
  });

  test('cria pedido aberto, lista, consulta e aplica cupom', async () => {
    const criado = await api.chamar('POST', '/pedidos', {
      cliente: ANA,
      corpo: { itens: [{ produtoId: 1, quantidade: 1 }, { produtoId: 4, quantidade: 1 }] },
    });
    assert.equal(criado.status, 201);
    assert.equal(criado.corpo.dados.status, 'aberto');
    assert.equal(criado.corpo.dados.subtotal, 200);
    const { id } = criado.corpo.dados;

    const lista = await api.chamar('GET', '/pedidos', { cliente: ANA });
    assert.equal(lista.status, 200);
    assert.ok(lista.corpo.dados.some((pedido) => pedido.id === id));

    const consulta = await api.chamar('GET', `/pedidos/${id}`, { cliente: ANA });
    assert.equal(consulta.status, 200);
    assert.equal(consulta.corpo.dados.id, id);

    const cupom = await api.chamar('POST', `/pedidos/${id}/cupons`, { cliente: ANA, corpo: { codigo: 'bemvindo10' } });
    assert.equal(cupom.status, 200);
    assert.deepEqual(cupom.corpo.dados.cupons, ['BEMVINDO10']);
    assert.equal(cupom.corpo.dados.descontoTotal, 20);
  });

  test('propriedade: um cliente não vê nem altera pedido de outro (403)', async () => {
    const daAna = await api.chamar('POST', '/pedidos', {
      cliente: ANA,
      corpo: { itens: [{ produtoId: 4, quantidade: 1 }] },
    });
    const { id } = daAna.corpo.dados;

    assert.equal((await api.chamar('GET', `/pedidos/${id}`, { cliente: BRUNO })).status, 403);
    assert.equal((await api.chamar('POST', `/pedidos/${id}/confirmar`, { cliente: BRUNO })).status, 403);
    assert.equal((await api.chamar('POST', `/pedidos/${id}/cupons`, { cliente: BRUNO, corpo: { codigo: 'PDA15' } })).status, 403);

    const listaBruno = await api.chamar('GET', '/pedidos', { cliente: BRUNO });
    assert.equal(listaBruno.corpo.dados.some((pedido) => pedido.id === id), false);

    const emNomeDeOutro = await api.chamar('POST', '/pedidos', {
      cliente: BRUNO,
      corpo: { clienteId: ANA, itens: [{ produtoId: 4, quantidade: 1 }] },
    });
    assert.equal(emNomeDeOutro.status, 403);
  });

  test('pedido de R$ 193,00: Mouse + Livro JS, BEMVINDO10 + PDA15, cliente do Nordeste', async () => {
    const mouseAntes = api.estoqueDe(1);
    const livroAntes = api.estoqueDe(4);

    const criado = await api.chamar('POST', '/pedidos', {
      cliente: ANA,
      corpo: {
        itens: [{ produtoId: 1, quantidade: 1 }, { produtoId: 4, quantidade: 1 }],
        cupons: ['BEMVINDO10', 'PDA15'],
      },
    });
    assert.equal(criado.status, 201);
    const confirmado = await api.chamar('POST', `/pedidos/${criado.corpo.dados.id}/confirmar`, { cliente: ANA });
    assert.equal(confirmado.status, 200);

    const pedido = confirmado.corpo.dados;
    assert.equal(pedido.status, 'confirmado');
    assert.equal(pedido.subtotal, 200);
    assert.equal(pedido.descontoTotal, 35);
    assert.equal(pedido.frete, 28);
    assert.equal(pedido.total, 193);
    assert.equal(pedido.tributosAproximados, 14.4);
    assert.equal(pedido.comissaoTotal, 21.6);
    assert.deepEqual(pedido.descontos, [
      { codigo: 'BEMVINDO10', tipo: 'percentual', valor: 20 },
      { codigo: 'PDA15', tipo: 'fixo', valor: 15 },
    ]);
    assert.deepEqual(pedido.repasses, [
      { vendedorId: 1, valorBruto: 120, comissao: 9.6, valorRepasse: 110.4 },
      { vendedorId: 2, valorBruto: 80, comissao: 12, valorRepasse: 68 },
    ]);
    assert.ok(pedido.confirmadoEm);

    assert.equal(api.estoqueDe(1), mouseAntes - 1);
    assert.equal(api.estoqueDe(4), livroAntes - 1);

    // a consulta posterior lê a "foto" gravada no banco
    const consulta = await api.chamar('GET', `/pedidos/${pedido.id}`, { cliente: ANA });
    assert.equal(consulta.corpo.dados.total, 193);
    assert.deepEqual(consulta.corpo.dados.repasses, pedido.repasses);
  });

  test('falta de estoque: nada é confirmado e nenhum item sai do estoque (409)', async () => {
    const mouseAntes = api.estoqueDe(1);
    const tecladoAntes = api.estoqueDe(2); // só 1 unidade

    const criado = await api.chamar('POST', '/pedidos', {
      cliente: ANA,
      corpo: { itens: [{ produtoId: 1, quantidade: 1 }, { produtoId: 2, quantidade: 2 }] },
    });
    const { id } = criado.corpo.dados;

    const confirmacao = await api.chamar('POST', `/pedidos/${id}/confirmar`, { cliente: ANA });
    assert.equal(confirmacao.status, 409);
    assert.match(confirmacao.corpo.erros.join(' '), /Estoque insuficiente: Teclado Mecanico \(pedido 2, disponível 1\)/);

    assert.equal(api.estoqueDe(1), mouseAntes, 'o Mouse, que tinha estoque, também não sai');
    assert.equal(api.estoqueDe(2), tecladoAntes);
    const consulta = await api.chamar('GET', `/pedidos/${id}`, { cliente: ANA });
    assert.equal(consulta.corpo.dados.status, 'aberto');
  });

  test('criar com "confirmar": true e sem estoque não grava o pedido', async () => {
    const antes = (await api.chamar('GET', '/pedidos', { cliente: BRUNO })).corpo.dados.length;
    const resposta = await api.chamar('POST', '/pedidos', {
      cliente: BRUNO,
      corpo: { itens: [{ produtoId: 2, quantidade: 5 }], confirmar: true },
    });
    assert.equal(resposta.status, 409);
    const depois = (await api.chamar('GET', '/pedidos', { cliente: BRUNO })).corpo.dados.length;
    assert.equal(depois, antes);
  });

  test('devolução: cancelar pedido confirmado devolve o estoque', async () => {
    const livroAntes = api.estoqueDe(4);
    const criado = await api.chamar('POST', '/pedidos', {
      cliente: BRUNO,
      corpo: { itens: [{ produtoId: 4, quantidade: 3 }], confirmar: true },
    });
    assert.equal(criado.status, 201);
    assert.equal(criado.corpo.dados.status, 'confirmado');
    assert.equal(api.estoqueDe(4), livroAntes - 3);

    const cancelado = await api.chamar('POST', `/pedidos/${criado.corpo.dados.id}/cancelar`, { cliente: BRUNO });
    assert.equal(cancelado.status, 200);
    assert.equal(cancelado.corpo.dados.status, 'cancelado');
    assert.equal(cancelado.corpo.dados.estoqueDevolvido, true);
    assert.ok(cancelado.corpo.dados.canceladoEm);
    assert.equal(api.estoqueDe(4), livroAntes);
  });

  test('cancelar pedido aberto não mexe no estoque', async () => {
    const livroAntes = api.estoqueDe(4);
    const criado = await api.chamar('POST', '/pedidos', {
      cliente: BRUNO,
      corpo: { itens: [{ produtoId: 4, quantidade: 1 }] },
    });
    const cancelado = await api.chamar('POST', `/pedidos/${criado.corpo.dados.id}/cancelar`, { cliente: BRUNO });
    assert.equal(cancelado.corpo.dados.estoqueDevolvido, false);
    assert.equal(api.estoqueDe(4), livroAntes);
  });

  test('regras de status: transições inválidas respondem 409', async () => {
    const criado = await api.chamar('POST', '/pedidos', {
      cliente: BRUNO,
      corpo: { itens: [{ produtoId: 6, quantidade: 1 }], confirmar: true },
    });
    const { id } = criado.corpo.dados;

    assert.equal((await api.chamar('POST', `/pedidos/${id}/confirmar`, { cliente: BRUNO })).status, 409, 'confirmar duas vezes');
    assert.equal((await api.chamar('POST', `/pedidos/${id}/cupons`, { cliente: BRUNO, corpo: { codigo: 'PDA15' } })).status, 409, 'cupom em pedido confirmado');
    assert.equal((await api.chamar('POST', `/pedidos/${id}/cancelar`, { cliente: BRUNO })).status, 200);
    assert.equal((await api.chamar('POST', `/pedidos/${id}/cancelar`, { cliente: BRUNO })).status, 409, 'cancelar duas vezes');
    assert.equal((await api.chamar('POST', `/pedidos/${id}/confirmar`, { cliente: BRUNO })).status, 409, 'confirmar cancelado');
  });

  test('filtra a listagem por status', async () => {
    const confirmados = await api.chamar('GET', '/pedidos?status=confirmado', { cliente: ANA });
    assert.equal(confirmados.status, 200);
    assert.ok(confirmados.corpo.dados.every((pedido) => pedido.status === 'confirmado'));

    const invalido = await api.chamar('GET', '/pedidos?status=pago', { cliente: ANA });
    assert.equal(invalido.status, 400);
  });

  test('pedido inexistente responde 404 e rota desconhecida também', async () => {
    assert.equal((await api.chamar('GET', '/pedidos/9999', { cliente: ANA })).status, 404);
    assert.equal((await api.chamar('POST', '/pedidos/1/pagar', { cliente: ANA })).status, 404);
  });
});
