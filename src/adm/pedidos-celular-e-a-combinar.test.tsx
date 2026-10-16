import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import type { FormaDePagamentoId } from '@/dominio/pagamentos';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';
import { renderizarApp } from '../../testes/renderizar';

async function entrarNoAdm(u: ReturnType<typeof userEvent.setup>) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

async function criarPedido(repos: Repositorios, formaDePagamento: FormaDePagamentoId, nome: string) {
  const conta = await repos.contas.criar({ nome, sobrenome: 'Souza', email: `${nome.toLowerCase()}@ex.com`, senha: 'segredo1' });
  return repos.pedidos.criar({
    contaId: conta.id,
    itens: [{ produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
    subtotal: 164.4,
    total: 164.4,
    formaDePagamento,
    // o PIX nasce com o comprovante; "A combinar" nasce aguardando pagamento
    ...(formaDePagamento === 'pix'
      ? { comprovante: COMPROVANTE_DE_TESTE, situacaoDoPagamento: 'Comprovante enviado' as const }
      : { situacaoDoPagamento: 'Aguardando pagamento' as const }),
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: `${nome} Souza`, email: `${nome.toLowerCase()}@ex.com`, whatsapp: '(11) 98765-4321' },
  });
}

describe('ADM: Todos os pedidos no celular (360 px)', () => {
  it('cada pedido é um cartão pequeno que cabe na tela: sem tabela nem rolagem lateral; número, cliente, total, data, situações e ação, nessa ordem', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 'pix', 'Ana');
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);

    const lista = await screen.findByRole('list', { name: 'Lista de pedidos' });
    // nada rola para o lado nem tem largura mínima fixa: no celular o cartão encolhe e o conteúdo desce de linha
    for (let el: HTMLElement | null = lista; el; el = el.parentElement) expect(el.className).not.toMatch(/overflow-x-(auto|scroll)|min-w-\[\d/);
    expect(screen.queryByRole('table')).toBeNull();
    const cartao = within(lista).getByRole('listitem');
    expect(cartao.className).not.toMatch(/min-w-\[\d|whitespace-nowrap/);
    for (const el of cartao.querySelectorAll('*')) expect(String(el.getAttribute('class') ?? '')).not.toMatch(/min-w-\[\d+(rem|px)\]/);

    // a ordem de leitura: número, cliente, total, situações (pagamento e entrega) e a ação
    const texto = cartao.textContent ?? '';
    const posicoes = ['#5400', 'Ana Souza', '164,40', 'Comprovante enviado', 'PIX', 'A preparar', 'Abrir'].map((parte) => texto.indexOf(parte));
    expect(posicoes.every((p) => p >= 0)).toBe(true);
    expect(posicoes).toEqual([...posicoes].sort((a, b) => a - b));

    // compacto: no celular são duas linhas (três colunas: caixa, conteúdo e a ponta), com pouco respiro; sem rótulos grandes dentro do cartão
    expect(cartao).toHaveClass('grid-cols-[auto_minmax(0,1fr)_auto]', 'px-3', 'py-2.5');
    expect(within(cartao).queryByText('Total')).toBeNull();
    expect(within(cartao).queryByText('Pagamento')).toBeNull();
    // as situações descem de linha em vez de espremer
    expect(within(cartao).getByText('Comprovante enviado').closest('div')).toHaveClass('flex-wrap', 'col-start-2');
    // a ação abre o pedido
    expect(within(cartao).getByRole('link', { name: 'Abrir pedido #5400' })).toHaveAttribute('href', expect.stringMatching(/^\/adm\/pedidos\/.+/));
  });

  it('no computador a lista tem o cabeçalho das colunas (fora da leitura de tela) e cada pedido é uma linha da mesma grade', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 'pix', 'Ana');
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    const lista = await screen.findByRole('list', { name: 'Lista de pedidos' });
    const cabecalho = lista.previousElementSibling!;
    expect(cabecalho).toHaveAttribute('aria-hidden');
    expect(cabecalho).toHaveClass('hidden', 'lg:grid');
    expect([...cabecalho.children].map((c) => c.textContent)).toEqual(['', 'Pedido', 'Cliente', 'Data · Modalidade', 'Total', 'Pagamento', 'Entrega', '']);
    const colunas = [...cabecalho.classList].find((c) => c.startsWith('lg:grid-cols-'))!;
    expect(within(lista).getByRole('listitem')).toHaveClass(colunas);
  });
});

describe('pagamento "A combinar (WhatsApp)" no ADM', () => {
  it('lista, detalhe, comanda e relatório mostram "A combinar"; o pedido PIX segue como PIX; nada fica pago', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const pix = await criarPedido(repos, 'pix', 'Ana');
    const combinar = await criarPedido(repos, 'a-combinar', 'Bia');
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);

    const linhaCombinar = await screen.findByRole('link', { name: /#5401/ });
    const cartaoCombinar = within(linhaCombinar.closest('li')!);
    expect(cartaoCombinar.getByText('A combinar (WhatsApp)')).toBeInTheDocument();
    expect(cartaoCombinar.getByText('Aguardando pagamento')).toBeInTheDocument();
    expect(within(screen.getByRole('link', { name: /#5400/ }).closest('li')!).getByText('PIX')).toBeInTheDocument();

    await u.click(linhaCombinar);
    expect(await screen.findByText('A combinar (WhatsApp)')).toBeInTheDocument();
    expect(screen.queryByText('PIX')).toBeNull();
    await u.click(screen.getByRole('link', { name: 'Imprimir comanda' }));
    const comanda = await screen.findByRole('article', { name: 'Comanda' });
    expect(within(comanda).getByText(/Aguardando pagamento · A combinar \(WhatsApp\)/)).toBeInTheDocument();
    cleanup();

    renderizarApp('/adm/relatorio', { repositorios: repos });
    const porForma = await screen.findByRole('table', { name: 'Por forma de pagamento' });
    const celulas = (nome: string) => [...within(porForma).getByText(nome).closest('tr')!.querySelectorAll('td')].map((c) => c.textContent?.replace(/\s/g, ' '));
    expect(celulas('PIX')).toEqual(['PIX', '1', 'R$ 164,40']);
    expect(celulas('A combinar (WhatsApp)')).toEqual(['A combinar (WhatsApp)', '1', 'R$ 164,40']);

    expect((await repos.pedidos.obter(combinar.id))!.situacaoDoPagamento).toBe('Aguardando pagamento');
    expect((await repos.pedidos.obter(pix.id))!.formaDePagamento).toBe('pix');
  });
});
