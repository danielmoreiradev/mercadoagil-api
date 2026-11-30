// Lista oficial das migrations, NA ORDEM em que devem rodar.
// Para criar uma nova: crie o arquivo 006_... e acrescente aqui no final.
// Nunca altere uma migration que já rodou em algum banco: crie outra.
import criarCupons from './001_criar_cupons.js';
import criarPedidos from './002_criar_pedidos.js';
import criarItensPedido from './003_criar_itens_pedido.js';
import criarPedidoCupons from './004_criar_pedido_cupons.js';
import criarRepassesPedido from './005_criar_repasses_pedido.js';

export const migrations = [
  criarCupons,
  criarPedidos,
  criarItensPedido,
  criarPedidoCupons,
  criarRepassesPedido,
];
