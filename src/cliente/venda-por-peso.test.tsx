import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, ErroForaDeVenda, type Conta, type Repositorios } from '@/dados/repositorios';
import type { ItemDoPedido } from '@/dominio/pedidos';
import { cabeNoCelular } from '../../testes/celular';
import { anexarComprovanteNoFinalizar, COMPROVANTE_DE_TESTE } from '../../testes/comprovante';
import { renderizarApp } from '../../testes/renderizar';
import { AVISO_DE_FORA_DE_VENDA } from './repetir-encomenda';
import { AVISO_DE_ESGOTADOS } from './sacola';

// A Torta Mousse de Alho Poró da base vira "Por peso": 1 kg e 2 kg, R$ 288,00 o kg (preço digitado).
const TORTA = 'torta-mousse-de-alho-poro';
const NOME = 'Torta Mousse de Alho Poró';
const BEEF = 'beef-wellington'; // continua por unidade

async function preparar(opcoes: { conta?: boolean; cartoes?: boolean } = {}) {
  const repos = criarRepositoriosLocais(localStorage);
  const torta = (await repos.produtos.listar()).find((p) => p.id === TORTA)!;
  await repos.produtos.salvar({ ...torta, vendaPorPeso: { pesos: [1000, 2000] }, modoDePreco: 'informado', precoInformado: 288 });
  await repos.configuracao.salvar({
    chavePix: 'pix@buffet.com',
    whatsapp: '11912345678',
    ...(opcoes.cartoes && { modoDaVitrine: { computador: 'cartoes', celular: 'cartoes' } }),
  });
  let conta: Conta | undefined;
  if (opcoes.conta) {
    conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    localStorage.setItem('encomendas:sessao-cliente', conta.id);
  }
  return { repos, conta };
}

const sacola = () => JSON.parse(localStorage.getItem('encomendas:sacola') ?? '[]');
const guardarSacola = (linhas: unknown[]) => localStorage.setItem('encomendas:sacola', JSON.stringify(linhas));

const itemPorPeso = (quantidade: number, pesoEscolhido: 1000 | 1500 | 2000): ItemDoPedido => ({
  produtoId: TORTA,
  nome: NOME,
  modo: 'unidades',
  quantidade,
  pesoEscolhido,
  precoAplicado: (288 * pesoEscolhido) / 1000,
  valor: (288 * pesoEscolhido * quantidade) / 1000,
});

async function criarPedido(repos: Repositorios, conta: Conta, itens: ItemDoPedido[]) {
  return repos.pedidos.criar({
    contaId: conta.id,
    itens,
    subtotal: 1,
    total: 1,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento: 'Confirmado',
    situacaoDaEntrega: 'Entregue',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
  });
}

/** Abre a janela do produto pelo "Adicionar" da linha (no produto por peso, ele abre a escolha do peso). */
async function abrirEscolhaDoPeso(u: ReturnType<typeof userEvent.setup>) {
  const linha = (await screen.findByText(NOME)).closest('article')!;
  await u.click(within(linha).getByRole('button', { name: `Adicionar ${NOME}` }));
  return screen.findByRole('dialog');
}

describe('vitrine: produto por peso', () => {
  it('a linha mostra "R$ 288,00 / kg" e "Pedido mínimo de 1 kg"; o produto por unidade mostra "/ un."', async () => {
    const { repos } = await preparar();
    renderizarApp('/', { repositorios: repos });
    const linha = (await screen.findByText(NOME)).closest('article')!;
    expect(within(linha).getByText('/ kg')).toBeInTheDocument();
    expect(within(linha).getByText('R$ 288,00', { exact: false })).toBeInTheDocument();
    expect(within(linha).getByText('Pedido mínimo de 1 kg')).toBeInTheDocument();
    expect(within(linha).queryByText('/ un.')).toBeNull();
    const beef = screen.getByText('Beef Wellington').closest('article')!;
    expect(within(beef).getByText('/ un.')).toBeInTheDocument();
    expect(within(beef).queryByText(/Pedido mínimo/)).toBeNull();
    // o bloco novo (preço e pedido mínimo, com o botão ao lado) não alarga a linha no celular
    cabeNoCelular(within(linha).getByText('Pedido mínimo de 1 kg').closest('div')!.parentElement!);
  });

  it('no modo cartões, o mesmo preço por kg e o pedido mínimo', async () => {
    const { repos } = await preparar({ cartoes: true });
    renderizarApp('/', { repositorios: repos });
    const cartao = (await screen.findByText(NOME)).closest('article')!;
    expect(within(cartao).getByText('/ kg')).toBeInTheDocument();
    expect(within(cartao).getByText('Pedido mínimo de 1 kg')).toBeInTheDocument();
    cabeNoCelular(cartao);
  });

  it('o "Adicionar" da linha não põe nada sem o peso: abre a janela com a escolha do peso', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/', { repositorios: repos });
    const janela = await abrirEscolhaDoPeso(u);
    expect(sacola()).toEqual([]);
    const pesos = within(janela).getByRole('radiogroup', { name: 'Escolha o peso' });
    const opcoes = within(pesos).getAllByRole('radio');
    expect(opcoes).toHaveLength(2);
    expect(opcoes[0]).toHaveTextContent(/^1 kg\s*R\$\s288,00$/);
    expect(opcoes[1]).toHaveTextContent(/^2 kg\s*R\$\s576,00$/);
    // o menor peso já vem marcado: nunca se adiciona sem peso
    expect(within(pesos).getByRole('radio', { name: /^1 kg/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(janela).getByText('Pedido mínimo de 1 kg')).toBeInTheDocument();
    cabeNoCelular(janela);
  });

  it('escolher 2 kg e 2 porções põe na sacola "2 × 2 kg" com o valor certo; o mesmo peso soma na mesma linha e outro peso é outra linha', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/', { repositorios: repos });
    let janela = await abrirEscolhaDoPeso(u);
    await u.click(within(janela).getByRole('radio', { name: /^2 kg/ }));
    await u.click(within(janela).getByRole('button', { name: `Aumentar ${NOME}` }));
    await u.click(within(janela).getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(sacola()).toEqual([{ produtoId: TORTA, modo: 'unidades', quantidade: 2, pesoEscolhido: 2000 }]));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    janela = await abrirEscolhaDoPeso(u);
    await u.click(within(janela).getByRole('radio', { name: /^2 kg/ }));
    await u.click(within(janela).getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(sacola()).toEqual([{ produtoId: TORTA, modo: 'unidades', quantidade: 3, pesoEscolhido: 2000 }]));

    janela = await abrirEscolhaDoPeso(u);
    await u.click(within(janela).getByRole('button', { name: 'Adicionar' })); // 1 kg, o já marcado
    await waitFor(() =>
      expect(sacola()).toEqual([
        { produtoId: TORTA, modo: 'unidades', quantidade: 3, pesoEscolhido: 2000 },
        { produtoId: TORTA, modo: 'unidades', quantidade: 1, pesoEscolhido: 1000 },
      ]),
    );
  });

  it('a página da sacola mostra cada peso na sua linha, com o valor e o − n + daquele peso', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    guardarSacola([
      { produtoId: TORTA, modo: 'unidades', quantidade: 2, pesoEscolhido: 2000 },
      { produtoId: TORTA, modo: 'unidades', quantidade: 1, pesoEscolhido: 1000 },
    ]);
    renderizarApp('/sacola', { repositorios: repos });
    expect(await screen.findByText('2 × 2 kg')).toBeInTheDocument();
    expect(screen.getByText('1 × 1 kg')).toBeInTheDocument();
    expect(screen.getByText('Subtotal').nextSibling).toHaveTextContent(/R\$\s1\.440,00/);
    await u.click(screen.getByRole('button', { name: `Diminuir ${NOME} 1 kg` }));
    await waitFor(() => expect(sacola()).toEqual([{ produtoId: TORTA, modo: 'unidades', quantidade: 2, pesoEscolhido: 2000 }]));
    await u.click(screen.getByRole('button', { name: `Aumentar ${NOME} 2 kg` }));
    await waitFor(() => expect(sacola()).toEqual([{ produtoId: TORTA, modo: 'unidades', quantidade: 3, pesoEscolhido: 2000 }]));
  });

  it('a sacola guardada com um peso que o produto não oferece mais (ou sem peso) tira o item e mostra o aviso de hoje; a sacola antiga por unidade continua', async () => {
    const { repos } = await preparar();
    guardarSacola([
      { produtoId: TORTA, modo: 'unidades', quantidade: 1, pesoEscolhido: 1500 },
      { produtoId: TORTA, modo: 'unidades', quantidade: 1 },
      { produtoId: TORTA, modo: 'unidades', quantidade: 2, pesoEscolhido: 2000 },
      { produtoId: BEEF, modo: 'unidades', quantidade: 1 },
      { produtoId: BEEF, modo: 'unidades', quantidade: 1, pesoEscolhido: 1000 },
    ]);
    renderizarApp('/sacola', { repositorios: repos });
    expect(await screen.findByText(AVISO_DE_ESGOTADOS)).toBeInTheDocument();
    await waitFor(() =>
      expect(sacola()).toEqual([
        { produtoId: TORTA, modo: 'unidades', quantidade: 2, pesoEscolhido: 2000 },
        { produtoId: BEEF, modo: 'unidades', quantidade: 1 },
      ]),
    );
    expect(screen.getByText('2 × 2 kg')).toBeInTheDocument();
    expect(screen.getByText('1 unidade')).toBeInTheDocument();
  });

  it('um peso que nunca existiu, guardado à mão, nem entra na sacola', async () => {
    const { repos } = await preparar();
    guardarSacola([
      { produtoId: TORTA, modo: 'unidades', quantidade: 1, pesoEscolhido: 700 },
      { produtoId: TORTA, modo: 'unidades', quantidade: 1, pesoEscolhido: '1000' },
      { produtoId: TORTA, modo: 'unidades', quantidade: 1, pesoEscolhido: 1000 },
    ]);
    renderizarApp('/sacola', { repositorios: repos });
    expect(await screen.findByText('1 × 1 kg')).toBeInTheDocument();
    expect(sacola()).toEqual([{ produtoId: TORTA, modo: 'unidades', quantidade: 1, pesoEscolhido: 1000 }]);
  });

  it('o pedido enviado leva o peso escolhido e a confirmação mostra "2 × 2 kg"', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar({ conta: true });
    guardarSacola([{ produtoId: TORTA, modo: 'unidades', quantidade: 2, pesoEscolhido: 2000 }]);
    renderizarApp('/finalizar', { repositorios: repos });
    expect(await screen.findAllByText('2 × 2 kg')).not.toHaveLength(0); // no Resumo do Finalizar
    await u.type(await screen.findByLabelText('WhatsApp'), '11987654321');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await u.type(await screen.findByLabelText('CEP'), '01234567');
    await u.type(screen.getByLabelText('Endereço'), 'Rua das Flores');
    await u.type(screen.getByLabelText('Número'), '120');
    await u.type(screen.getByLabelText('Bairro'), 'Centro');
    await u.type(screen.getByLabelText('Cidade'), 'São Paulo');
    await u.selectOptions(screen.getByLabelText('Estado'), 'SP');
    await u.selectOptions(screen.getByLabelText('Horário para receber o pedido'), 'Manhã');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await anexarComprovanteNoFinalizar(u, 'pix.png');
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));

    expect(await screen.findByRole('heading', { name: 'Encomenda recebida' })).toBeInTheDocument();
    const resumo = screen.getByRole('region', { name: 'Sua encomenda' });
    expect(within(resumo).getByText('2 × 2 kg')).toBeInTheDocument();
    const [pedido] = await repos.pedidos.listar();
    expect(pedido.itens).toEqual([expect.objectContaining({ produtoId: TORTA, modo: 'unidades', quantidade: 2, pesoEscolhido: 2000, precoAplicado: 576, valor: 1152 })]);
    expect(pedido.total).toBe(1152);
  }, 30_000);

  // revisão final (27/11/2026): o peso sai do produto entre a lista e o Finalizar; o servidor recusa (409, produto
  // indisponível) e a sacola tira só a linha daquele peso, com o aviso de hoje
  it('o peso que saiu do produto antes de confirmar: o servidor recusa e a sacola tira a linha com o aviso de hoje', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar({ conta: true });
    guardarSacola([
      { produtoId: TORTA, modo: 'unidades', quantidade: 2, pesoEscolhido: 2000 },
      { produtoId: TORTA, modo: 'unidades', quantidade: 1, pesoEscolhido: 1000 },
    ]);
    // como o servidor: o peso que o produto de agora não oferece é recusado como produto indisponível
    const criar = repos.pedidos.criar;
    repos.pedidos.criar = async (novo) => {
      const torta = (await repos.produtos.listar()).find((p) => p.id === TORTA)!;
      if (novo.itens.some((i) => i.pesoEscolhido !== undefined && !torta.vendaPorPeso!.pesos.includes(i.pesoEscolhido))) throw new ErroForaDeVenda();
      return criar(novo);
    };
    renderizarApp('/finalizar', { repositorios: repos });
    expect(await screen.findAllByText('2 × 2 kg')).not.toHaveLength(0);
    await u.type(await screen.findByLabelText('WhatsApp'), '11987654321');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await u.type(await screen.findByLabelText('CEP'), '01234567');
    await u.type(screen.getByLabelText('Endereço'), 'Rua das Flores');
    await u.type(screen.getByLabelText('Número'), '120');
    await u.type(screen.getByLabelText('Bairro'), 'Centro');
    await u.type(screen.getByLabelText('Cidade'), 'São Paulo');
    await u.selectOptions(screen.getByLabelText('Estado'), 'SP');
    await u.selectOptions(screen.getByLabelText('Horário para receber o pedido'), 'Manhã');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await anexarComprovanteNoFinalizar(u, 'pix.png');
    // o ADM tira o 2 kg enquanto o cliente pagava
    const torta = (await repos.produtos.listar()).find((p) => p.id === TORTA)!;
    await repos.produtos.salvar({ ...torta, vendaPorPeso: { pesos: [1000] } });
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));

    expect(await screen.findByText(AVISO_DE_ESGOTADOS)).toBeInTheDocument();
    await waitFor(() => expect(sacola()).toEqual([{ produtoId: TORTA, modo: 'unidades', quantidade: 1, pesoEscolhido: 1000 }]));
    expect(await repos.pedidos.listar()).toEqual([]);
    expect(screen.queryByText('2 × 2 kg')).toBeNull();
  }, 30_000);

  it('a confirmação e o pedido em Meus pedidos mostram cada peso na sua linha', async () => {
    const { repos, conta } = await preparar({ conta: true });
    const pedido = await criarPedido(repos, conta!, [itemPorPeso(2, 2000), itemPorPeso(1, 1000)]);
    const { unmount } = renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });
    let resumo = await screen.findByRole('region', { name: 'Sua encomenda' });
    expect(within(resumo).getByText('2 × 2 kg')).toBeInTheDocument();
    expect(within(resumo).getByText('1 × 1 kg')).toBeInTheDocument();
    unmount();
    renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    resumo = await screen.findByRole('region', { name: 'Sua encomenda' });
    expect(within(resumo).getByText('2 × 2 kg')).toBeInTheDocument();
    expect(within(resumo).getByText('1 × 1 kg')).toBeInTheDocument();
  });

  it('"Repetir encomenda" refaz as linhas com os pesos; um peso que o produto não oferece mais fica de fora, com o aviso de hoje', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar({ conta: true });
    const pedido = await criarPedido(repos, conta!, [itemPorPeso(2, 2000), itemPorPeso(1, 1000), itemPorPeso(1, 2000), itemPorPeso(3, 1500)]);
    guardarSacola([{ produtoId: TORTA, modo: 'unidades', quantidade: 1, pesoEscolhido: 1000 }]);
    renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Repetir encomenda' }, { timeout: 3000 }));
    await screen.findByRole('heading', { name: 'Sua sacola' });
    expect(screen.getByText(AVISO_DE_FORA_DE_VENDA)).toBeInTheDocument();
    expect(sacola()).toEqual([
      { produtoId: TORTA, modo: 'unidades', quantidade: 2, pesoEscolhido: 1000 },
      { produtoId: TORTA, modo: 'unidades', quantidade: 3, pesoEscolhido: 2000 },
    ]);
    expect(screen.getByText('3 × 2 kg')).toBeInTheDocument();
    expect(screen.getByText('2 × 1 kg')).toBeInTheDocument();
  });
});
