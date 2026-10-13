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

describe('ADM: Todos os pedidos no celular', () => {
  it('a lista tem a própria rolagem lateral (a página não rola para o lado) e todas as colunas existem dentro dela', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await criarPedido(repos, 'pix', 'Ana');
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);

    const rolagem = await screen.findByRole('region', { name: 'Lista de pedidos' });
    // o contêiner da rolagem é a própria lista: rola para o lado, com barra fina, e nunca passa da largura da página
    expect(rolagem).toHaveClass('overflow-x-auto', 'max-w-full', '[scrollbar-width:thin]');
    expect(rolagem).toHaveAttribute('tabindex', '0'); // dá para rolar pelo teclado
    // dentro dele, a tabela tem largura mínima: no celular as colunas não se espremem, deslizam
    const tabela = rolagem.firstElementChild as HTMLElement;
    expect(tabela.className).toMatch(/min-w-\[\d+rem\]/);
    for (const coluna of ['Pedido', 'Cliente', 'Data', 'Total', 'Pagamento', 'Entrega']) expect(within(tabela).getByText(coluna)).toBeInTheDocument();
    const linha = within(rolagem).getByRole('link', { name: /#0001/ });
    expect(within(linha).getByText('Ana Souza')).toBeInTheDocument();
    expect(within(linha).getByText('Comprovante enviado')).toBeInTheDocument();
    expect(within(linha).getByText('A preparar')).toBeInTheDocument();
    // o número do pedido fica preso à esquerda ao deslizar
    expect(within(linha).getByText('#0001')).toHaveClass('sticky', 'left-0');
    // nenhum ancestral da lista rola para o lado: a rolagem é só dela
    for (let el = rolagem.parentElement; el; el = el.parentElement) expect(el.className).not.toMatch(/overflow-x-(auto|scroll)/);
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

    const linhaCombinar = await screen.findByRole('link', { name: /#0002/ });
    expect(within(linhaCombinar).getByText('A combinar (WhatsApp)')).toBeInTheDocument();
    expect(within(linhaCombinar).getByText('Aguardando pagamento')).toBeInTheDocument();
    expect(within(screen.getByRole('link', { name: /#0001/ })).getByText('PIX')).toBeInTheDocument();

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
