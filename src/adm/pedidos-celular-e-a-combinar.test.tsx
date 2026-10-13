import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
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

describe('ADM: Todos Os Pedidos no celular (360 px)', () => {
  it('cada pedido é um cartão que cabe na tela: sem tabela nem rolagem lateral; número, cliente, total, situações e ação, nessa ordem', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 'pix', 'Ana');
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);

    const lista = await screen.findByRole('list', { name: 'Lista De Pedidos' });
    // nada rola para o lado nem tem largura mínima fixa: no celular o cartão encolhe e o conteúdo desce de linha
    for (let el: HTMLElement | null = lista; el; el = el.parentElement) expect(el.className).not.toMatch(/overflow-x-(auto|scroll)|min-w-\[\d/);
    const cartao = within(lista).getByRole('listitem');
    expect(cartao.className).not.toMatch(/min-w-\[\d|whitespace-nowrap/);
    for (const el of cartao.querySelectorAll('*')) expect(String(el.getAttribute('class') ?? '')).not.toMatch(/min-w-\[\d+(rem|px)\]/);

    // a ordem de leitura: número, cliente, total, situações (pagamento e entrega) e a ação
    const texto = cartao.textContent ?? '';
    const posicoes = ['#5400', 'Ana Souza', 'Total', '164,40', 'Pagamento', 'Comprovante Enviado', 'PIX', 'Entrega', 'A Preparar', 'Abrir Pedido'].map((parte) => texto.indexOf(parte));
    expect(posicoes.every((p) => p >= 0)).toBe(true);
    expect(posicoes).toEqual([...posicoes].sort((a, b) => a - b));

    // o total fica no próprio bloco, com rótulo; o pagamento vem numa linha separada (com divisória), não colado no valor
    const blocoDoTotal = within(cartao).getByText('Total').parentElement!;
    expect(blocoDoTotal).toHaveTextContent(/^Total\s*R\$\s*164,40$/);
    const selo = within(cartao).getByText('Comprovante Enviado');
    expect(blocoDoTotal.contains(selo)).toBe(false);
    const linhaDasSituacoes = selo.closest('dl')!.parentElement!;
    expect(linhaDasSituacoes).toHaveClass('border-t', 'pt-3', 'flex-wrap');
    expect(linhaDasSituacoes.contains(blocoDoTotal)).toBe(false);
    // a forma de pagamento fica ao lado do selo, com espaço entre os dois
    expect(selo.closest('dd')).toHaveClass('gap-x-2');
    expect(within(selo.closest('dd')!).getByText('PIX')).toBeInTheDocument();
    // a ação abre o pedido
    expect(within(cartao).getByRole('link', { name: 'Abrir Pedido #5400' })).toHaveAttribute('href', expect.stringMatching(/^\/adm\/pedidos\/.+/));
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
    expect(cartaoCombinar.getByText('A Combinar (WhatsApp)')).toBeInTheDocument();
    expect(cartaoCombinar.getByText('Aguardando Pagamento')).toBeInTheDocument();
    expect(within(screen.getByRole('link', { name: /#5400/ }).closest('li')!).getByText('PIX')).toBeInTheDocument();

    await u.click(linhaCombinar);
    expect(await screen.findByText('A Combinar (WhatsApp)')).toBeInTheDocument();
    expect(screen.queryByText('PIX')).toBeNull();
    await u.click(screen.getByRole('link', { name: 'Imprimir Comanda' }));
    const comanda = await screen.findByRole('article', { name: 'Comanda' });
    expect(within(comanda).getByText(/Aguardando Pagamento · A Combinar \(WhatsApp\)/)).toBeInTheDocument();
    cleanup();

    renderizarApp('/adm/relatorio', { repositorios: repos });
    const porForma = await screen.findByRole('table', { name: 'Por Forma De Pagamento' });
    const celulas = (nome: string) => [...within(porForma).getByText(nome).closest('tr')!.querySelectorAll('td')].map((c) => c.textContent?.replace(/\s/g, ' '));
    expect(celulas('PIX')).toEqual(['PIX', '1', 'R$ 164,40']);
    expect(celulas('A Combinar (WhatsApp)')).toEqual(['A Combinar (WhatsApp)', '1', 'R$ 164,40']);

    expect((await repos.pedidos.obter(combinar.id))!.situacaoDoPagamento).toBe('Aguardando pagamento');
    expect((await repos.pedidos.obter(pix.id))!.formaDePagamento).toBe('pix');
  });
});
