// Roteiro de ponta a ponta dos pedidos (#13, #15, #20, #1 e #22).
// Roda contra a API no ar (npm start), com migrations e seeds aplicados.
// Os seeds de demonstração exigem NODE_ENV=development (já presente no .env.example).
//
// Uso:
//   node scripts/roteiro-e2e-pedidos.mjs [baseUrl] [senhaSeed]
//   baseUrl:   padrão http://localhost:3000
//   senhaSeed: padrão a variável SEED_PASSWORD (a mesma usada no npm run db:seed)
//
// Altera dados do banco (cria pedidos e confirma/cancela). Use só em banco local ou descartável.
const base = process.argv[2] ?? `http://localhost:${process.env.PORT ?? 3000}`;
const senha = process.argv[3] ?? process.env.SEED_PASSWORD;
if (!senha) {
  console.error('Informe a senha dos usuários do seed (argumento ou SEED_PASSWORD).');
  process.exit(2);
}
const resultados = [];

async function chamar(metodo, rota, { token, corpo } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const r = await fetch(base + rota, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const texto = await r.text();
  let json;
  try { json = JSON.parse(texto); } catch { json = texto; }
  return { status: r.status, corpo: json };
}

function conferir(nome, ok, detalhe = '') {
  resultados.push({ ok, nome, detalhe });
}

const estoque = async (id, token) => {
  const r = await chamar('GET', `/api/produtos/${id}`, { token });
  return r.corpo?.dados?.estoque ?? r.corpo?.estoque ?? `HTTP ${r.status} ${JSON.stringify(r.corpo).slice(0, 120)}`;
};

// 1. Saúde e Swagger
let r = await chamar('GET', '/');
conferir('GET / responde', r.status === 200, `HTTP ${r.status}`);
r = await fetch(base + '/docs/');
const html = await r.text();
conferir('Swagger em /docs', r.status === 200 && /swagger/i.test(html), `HTTP ${r.status}`);

// 2. Login dos papéis
const tokens = {};
for (const [apelido, email] of Object.entries({
  admin: 'admin@mercadoagil.com', ana: 'ana.souza@email.com', bruno: 'bruno.lima@email.com', vendedor: 'vendedor1@mercadoagil.com',
})) {
  r = await chamar('POST', '/api/auth/login', { corpo: { email, senha } });
  tokens[apelido] = r.corpo?.dados?.token ?? r.corpo?.token;
  conferir(`Login ${apelido}`, r.status === 200 && Boolean(tokens[apelido]), `HTTP ${r.status}`);
}
r = await chamar('POST', '/api/auth/login', { corpo: { email: 'ana.souza@email.com', senha: 'senha-errada-123' } });
conferir('Login com senha errada: 401', r.status === 401, `HTTP ${r.status}`);

// 3. Acesso
conferir('Pedidos sem token: 401', (await chamar('GET', '/api/pedidos')).status === 401);
conferir('Vendedor em pedidos: 403', (await chamar('GET', '/api/pedidos', { token: tokens.vendedor })).status === 403);

// 4. Pedido de exemplo (#15)
const mouseInicial = await estoque(1, tokens.ana);
const livroInicial = await estoque(4, tokens.ana);
conferir('Estoque inicial Mouse e Livro', typeof mouseInicial === 'number', `Mouse ${mouseInicial}, Livro ${livroInicial}`);

r = await chamar('POST', '/api/pedidos', { token: tokens.ana, corpo: { itens: [{ produtoId: 1, quantidade: 1 }, { produtoId: 4, quantidade: 1 }] } });
const pedidoId = r.corpo?.dados?.id;
conferir('Cria pedido aberto (201)', r.status === 201 && r.corpo.dados.status === 'aberto', `HTTP ${r.status}, id ${pedidoId}, subtotal ${r.corpo?.dados?.subtotal}`);
conferir('Resposta sem CPF', !JSON.stringify(r.corpo).includes('12345678909'));

r = await chamar('POST', '/api/pedidos', { token: tokens.ana, corpo: { clienteId: 2, itens: [{ produtoId: 1, quantidade: 1 }] } });
conferir('clienteId no corpo é recusado (400)', r.status === 400, `HTTP ${r.status}`);

for (const codigo of ['BEMVINDO10', 'PDA15']) {
  r = await chamar('POST', `/api/pedidos/${pedidoId}/cupons`, { token: tokens.ana, corpo: { codigo } });
  conferir(`Aplica ${codigo}`, r.status === 200, `HTTP ${r.status}, total previsto ${r.corpo?.dados?.total}`);
}
r = await chamar('POST', `/api/pedidos/${pedidoId}/cupons`, { token: tokens.ana, corpo: { codigo: 'FRETEZERO' } });
conferir('Terceiro cupom: 409', r.status === 409, `HTTP ${r.status}: ${r.corpo?.erros?.[0] ?? ''}`);

conferir('Outro cliente consulta o pedido: 403', (await chamar('GET', `/api/pedidos/${pedidoId}`, { token: tokens.bruno })).status === 403);
conferir('Admin consulta o pedido: 200', (await chamar('GET', `/api/pedidos/${pedidoId}`, { token: tokens.admin })).status === 200);

// 5. Confirmação (#20) e estoque (#1)
r = await chamar('POST', `/api/pedidos/${pedidoId}/confirmar`, { token: tokens.ana });
const d = r.corpo?.dados ?? {};
conferir('Confirma o pedido', r.status === 200 && d.status === 'confirmado', `HTTP ${r.status}`);
conferir('Total R$ 193,00', d.total === 193, `subtotal ${d.subtotal}, descontos ${d.descontos}, frete ${d.frete}, total ${d.total}`);
conferir('Tributos R$ 14,40 e comissão R$ 21,60', d.tributosAproximados === 14.4 && d.comissaoTotal === 21.6, `tributos ${d.tributosAproximados}, comissão ${d.comissaoTotal}`);
conferir('Repasses R$ 110,40 e R$ 68,00', JSON.stringify(d.repasses?.map((x) => x.valorRepasse)) === '[110.4,68]', JSON.stringify(d.repasses?.map((x) => x.valorRepasse)));
conferir('#1: GET /api/produtos mostra a baixa', (await estoque(1, tokens.ana)) === mouseInicial - 1 && (await estoque(4, tokens.ana)) === livroInicial - 1,
  `Mouse ${await estoque(1, tokens.ana)}, Livro ${await estoque(4, tokens.ana)}`);
conferir('Confirmar de novo: 409', (await chamar('POST', `/api/pedidos/${pedidoId}/confirmar`, { token: tokens.ana })).status === 409);

r = await chamar('GET', '/api/relatorios/faturamento', { token: tokens.admin });
conferir('Relatório de faturamento inclui o pedido', r.status === 200 && JSON.stringify(r.corpo).includes('193'), `HTTP ${r.status}: ${JSON.stringify(r.corpo?.dados ?? r.corpo).slice(0, 140)}`);

// 6. Falta de estoque
const mouseAntes = await estoque(1, tokens.ana);
r = await chamar('POST', '/api/pedidos', { token: tokens.ana, corpo: { itens: [{ produtoId: 1, quantidade: 1 }, { produtoId: 4, quantidade: 500 }] } });
const semEstoque = r.corpo?.dados?.id;
r = await chamar('POST', `/api/pedidos/${semEstoque}/confirmar`, { token: tokens.ana });
conferir('Falta de estoque: 409 com a falta listada', r.status === 409 && /Estoque insuficiente/.test(JSON.stringify(r.corpo)), `HTTP ${r.status}: ${r.corpo?.erros?.join(' | ')}`);
conferir('Falta de estoque: nada sai do estoque', (await estoque(1, tokens.ana)) === mouseAntes, `Mouse ${await estoque(1, tokens.ana)}`);

// 7. Cancelamento e devolução
r = await chamar('POST', `/api/pedidos/${pedidoId}/cancelar`, { token: tokens.ana });
conferir('Cancela e devolve o estoque', r.status === 200 && r.corpo?.dados?.estoqueDevolvido === true, `HTTP ${r.status}, estoqueDevolvido ${r.corpo?.dados?.estoqueDevolvido}`);
conferir('#1: estoque volta ao inicial', (await estoque(1, tokens.ana)) === mouseInicial && (await estoque(4, tokens.ana)) === livroInicial,
  `Mouse ${await estoque(1, tokens.ana)}, Livro ${await estoque(4, tokens.ana)}`);
conferir('Cancelar de novo: 409', (await chamar('POST', `/api/pedidos/${pedidoId}/cancelar`, { token: tokens.ana })).status === 409);

// 8. Cupons (#16) e listagens
conferir('Admin lista cupons: 200', (await chamar('GET', '/api/cupons', { token: tokens.admin })).status === 200);
conferir('Cliente gerencia cupons: 403', (await chamar('POST', '/api/cupons', { token: tokens.ana, corpo: {} })).status === 403);
r = await chamar('GET', '/api/pedidos', { token: tokens.ana });
conferir('Cliente lista só os próprios pedidos', r.status === 200 && r.corpo.dados.every((p) => p.clienteId === r.corpo.dados[0].clienteId), `${r.corpo?.dados?.length} pedidos`);

// Relatório
const falhas = resultados.filter((x) => !x.ok);
for (const { ok, nome, detalhe } of resultados) console.log(`${ok ? 'OK  ' : 'FALHA'} | ${nome}${detalhe ? ' | ' + detalhe : ''}`);
console.log(`\nTotal: ${resultados.length - falhas.length} de ${resultados.length} verificações aprovadas`);
process.exit(falhas.length ? 1 : 0);
