import { QueryClient } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import type { Cupom } from '@/dominio/cupons';
import { renderizarApp } from '../../testes/renderizar';
import { entrarComoCliente } from '../../testes/cliente';

const TORTA = 'torta-mousse-de-alho-poro'; // 1 unidade = R$ 164,40 (planilha)
const cupom = (c: Partial<Cupom> = {}): Cupom => ({ id: 'c1', codigo: 'NATAL10', tipo: 'porcentagem', desconto: 10, ativo: true, usos: 0, ...c });

/** Conta logada, configuração, um cupom e a sacola com uma torta, gravados antes de abrir o app. */
async function preparar(cupons: Cupom[] = [cupom()]) {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  localStorage.setItem('encomendas:sessao-cliente', conta.id);
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678' });
  for (const c of cupons) await repos.cupons.salvar(c);
  localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
  return repos;
}

describe('cupom de desconto (04/11/2026)', () => {
  it('na sacola: "Aplicar" mostra a linha do desconto antes da entrega e o total já com ele; "Remover cupom" volta ao total cheio', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await entrarComoCliente(repos);
    await repos.cupons.salvar(cupom({ tipo: 'valor', desconto: 20 }));
    localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
    // a sacola é uma página própria desde a vitrine nova (03/11/2026)
    renderizarApp('/sacola', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Sua sacola' });
    const painel = document.body;

    // um código que não existe: a recusa embaixo do campo, sem desconto
    await u.type(within(painel).getByLabelText('Cupom de desconto'), 'nada');
    await u.click(within(painel).getByRole('button', { name: 'Aplicar' }));
    expect(await within(painel).findByText('Cupom não encontrado.')).toBeInTheDocument();
    expect(within(painel).queryByText(/^Cupom NATAL10/)).toBeNull();

    await u.clear(within(painel).getByLabelText('Cupom de desconto'));
    await u.type(within(painel).getByLabelText('Cupom de desconto'), 'natal10{Enter}');
    // o cupom de valor fixo: "Cupom CÓDIGO", sem porcentagem, com o desconto em verde
    const linha = (await within(painel).findByText('Cupom NATAL10')).parentElement!;
    expect(linha).toHaveTextContent('-R$ 20,00');
    expect(within(linha).getByText(/R\$ 20,00/)).toHaveClass('text-success');
    // o cupom vem logo abaixo da entrega (06/11/2026)
    const rotulos = within(painel).getAllByRole('term').map((t) => t.textContent);
    expect(rotulos).toEqual(['Subtotal', 'Frete', 'Cupom NATAL10', 'Total']);
    expect(within(painel).getByText('Total').nextElementSibling).toHaveTextContent('R$ 144,40');

    await u.click(within(painel).getByRole('button', { name: 'Remover cupom' }));
    expect(within(painel).queryByText('Cupom NATAL10')).toBeNull();
    expect(within(painel).getByText('Total').nextElementSibling).toHaveTextContent('R$ 164,40');
    expect(within(painel).getByLabelText('Cupom de desconto')).toBeInTheDocument();
  });

  it('abaixo do pedido mínimo: a recusa com o valor mínimo', async () => {
    const u = userEvent.setup();
    const repos = await preparar([cupom({ pedidoMinimo: 200 })]);
    renderizarApp('/finalizar', { repositorios: repos });
    await u.type(await screen.findByLabelText('Cupom de desconto'), 'NATAL10');
    await u.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(await screen.findByText('Este cupom vale para pedidos a partir de R$ 200,00.')).toBeInTheDocument();
  });

  it('no Finalizar: o cupom aplicado segue pelos passos e o pedido nasce com o desconto (só nos produtos) e o uso contado', async () => {
    const u = userEvent.setup();
    const repos = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });
    await u.type(await screen.findByLabelText('Cupom de desconto'), 'natal10');
    await u.click(screen.getByRole('button', { name: 'Aplicar' }));
    // o cupom de porcentagem mostra a porcentagem
    expect(await screen.findByText('Cupom NATAL10 (10%)')).toBeInTheDocument();
    expect(screen.getAllByRole('term').map((t) => t.textContent).slice(-3)).toEqual(['Entrega', 'Cupom NATAL10 (10%)', 'Total']);

    await u.type(screen.getByLabelText('WhatsApp'), '11987654321');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await u.type(await screen.findByLabelText('CEP'), '01234567');
    await u.type(screen.getByLabelText('Endereço'), 'Rua das Flores');
    await u.type(screen.getByLabelText('Número'), '120');
    await u.type(screen.getByLabelText('Bairro'), 'Centro');
    await u.type(screen.getByLabelText('Cidade'), 'São Paulo');
    await u.selectOptions(screen.getByLabelText('Estado'), 'SP');
    await u.selectOptions(screen.getByLabelText('Horário para receber o pedido'), 'Manhã');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));

    // no passo Pagamento, o Resumo dentro do quadro do pagamento continua com o desconto
    await u.click(await screen.findByRole('radio', { name: /Outras formas de pagamento/ }));
    expect(screen.getByText('Cupom NATAL10 (10%)').parentElement).toHaveTextContent('-R$ 16,44');
    expect(screen.getByRole('button', { name: 'Remover cupom' })).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    expect(await screen.findByRole('heading', { name: 'Encomenda recebida!' })).toBeInTheDocument();
    // a encomenda recebida mostra a linha do cupom, logo abaixo da entrega
    expect(screen.getByText('Cupom NATAL10 (10%)').parentElement).toHaveTextContent('-R$ 16,44');
    expect(screen.getAllByRole('term').map((t) => t.textContent).slice(-3)).toEqual(['Entrega', 'Cupom NATAL10 (10%)', 'Total']);

    const [pedido] = await repos.pedidos.listar();
    expect(pedido.cupom).toEqual({ codigo: 'NATAL10', desconto: 16.44, porcentagem: 10 });
    expect(pedido.total).toBe(147.96);
    expect((await repos.cupons.listar())[0].usos).toBe(1);
  });

  it('enquanto o cupom aplicado é conferido, "Confirmar encomenda" espera (a encomenda não vai sem o desconto)', async () => {
    const u = userEvent.setup();
    const repos = await preparar();
    const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderizarApp('/finalizar', { repositorios: repos, consultas });
    await u.type(await screen.findByLabelText('Cupom de desconto'), 'natal10');
    await u.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(await screen.findByText('Cupom NATAL10 (10%)')).toBeInTheDocument();
    await u.type(screen.getByLabelText('WhatsApp'), '11987654321');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await u.type(await screen.findByLabelText('CEP'), '01234567');
    await u.type(screen.getByLabelText('Endereço'), 'Rua das Flores');
    await u.type(screen.getByLabelText('Número'), '120');
    await u.type(screen.getByLabelText('Bairro'), 'Centro');
    await u.type(screen.getByLabelText('Cidade'), 'São Paulo');
    await u.selectOptions(screen.getByLabelText('Estado'), 'SP');
    await u.selectOptions(screen.getByLabelText('Horário para receber o pedido'), 'Manhã');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await u.click(await screen.findByRole('radio', { name: /Outras formas de pagamento/ }));
    expect(screen.getByRole('button', { name: 'Confirmar encomenda' })).toBeEnabled();

    // a conferência do cupom volta a ficar sem resposta
    const conferir = repos.cupons.conferir;
    let responder!: () => void;
    const resposta = new Promise<void>((ok) => (responder = ok));
    repos.cupons.conferir = async (...args) => {
      await resposta;
      return conferir(...args);
    };
    act(() => void consultas.resetQueries({ queryKey: ['cupom'] }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Confirmar encomenda' })).toBeDisabled());
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    expect(await repos.pedidos.listar()).toEqual([]);

    // com a resposta, o desconto volta e a encomenda pode ser confirmada
    await act(async () => responder());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Confirmar encomenda' })).toBeEnabled());
    expect(screen.getByText('Cupom NATAL10 (10%)')).toBeInTheDocument();
  });
});
