import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

/** Abre uma tela do ADM com o administrador dentro. */
async function abrirNoAdm(endereco: string) {
  const repos = criarRepositoriosLocais(localStorage);
  const u = userEvent.setup();
  renderizarApp(endereco, { repositorios: repos });
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  return { u, repos };
}

/** Configurações › Cupons de desconto, com o administrador dentro. */
async function abrirCupons() {
  const aberto = await abrirNoAdm('/adm/configuracoes?aba=cupons-de-desconto');
  await screen.findByRole('button', { name: 'Novo cupom' });
  return aberto;
}

/** Um pedido feito com o cupom NATAL10 (10% de R$ 164,40). */
async function pedidoComCupom() {
  const repos = criarRepositoriosLocais(localStorage);
  await repos.cupons.salvar({ id: 'c1', codigo: 'NATAL10', tipo: 'porcentagem', desconto: 10, ativo: true, usos: 0 });
  return repos.pedidos.criar({
    contaId: 'c',
    itens: [{ produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
    subtotal: 164.4,
    total: 164.4,
    formaDePagamento: 'a-combinar',
    situacaoDoPagamento: 'Aguardando pagamento',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    entrega: { tipo: 'retirada' },
    cupom: { codigo: 'natal10', desconto: 0 },
  });
}

const semEspacoDuro = (t: string) => t.replace(/\s/g, ' ');

describe('o desconto no pedido do ADM e na comanda', () => {
  it('a página do pedido mostra "Desconto (código)" entre o subtotal e o frete, e o total já com ele', async () => {
    const pedido = await pedidoComCupom();
    await abrirNoAdm(`/adm/pedidos/${pedido.id}`);
    const linha = (await screen.findByText('Desconto (NATAL10)')).parentElement!;
    expect(semEspacoDuro(linha.textContent ?? '')).toBe('Desconto (NATAL10)-R$ 16,44');
    expect(semEspacoDuro(linha.previousElementSibling?.textContent ?? '')).toBe('SubtotalR$ 164,40');
    expect(screen.getByText('R$ 147,96', { normalizer: semEspacoDuro })).toBeInTheDocument();
  });

  it('a comanda mostra a linha do desconto', async () => {
    const pedido = await pedidoComCupom();
    await abrirNoAdm(`/adm/pedidos/${pedido.id}/comanda`);
    expect(await screen.findByText('Desconto (NATAL10): -R$ 16,44', { normalizer: semEspacoDuro })).toBeInTheDocument();
  });
});

describe('Configurações › Cupons de desconto (04/11/2026)', () => {
  it('"Novo cupom" grava o cupom; a lista mostra o desconto, as regras e os usos', async () => {
    const { u, repos } = await abrirCupons();
    await u.click(screen.getByRole('button', { name: 'Novo cupom' }));
    const janela = await screen.findByRole('dialog', { name: 'Novo cupom' });
    // o Salvar só liga com o código preenchido
    expect(within(janela).getByRole('button', { name: 'Salvar' })).toBeDisabled();
    await u.type(within(janela).getByLabelText('Código'), 'natal 10');
    // a porcentagem fica em no máximo 100
    await u.type(within(janela).getByLabelText('Desconto'), '150');
    expect(within(janela).getByLabelText('Desconto')).toHaveValue('100');
    await u.clear(within(janela).getByLabelText('Desconto'));
    await u.type(within(janela).getByLabelText('Desconto'), '10');
    await u.type(within(janela).getByLabelText('Válido até'), '2026-12-24');
    await u.type(within(janela).getByLabelText('Pedido mínimo'), '150,50');
    await u.type(within(janela).getByLabelText('Limite de usos'), '1,5');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(within(janela).getByText('Use um número inteiro maior que zero.')).toBeInTheDocument();
    await u.clear(within(janela).getByLabelText('Limite de usos'));
    await u.type(within(janela).getByLabelText('Limite de usos'), '50');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    expect(await repos.cupons.listar()).toEqual([
      { id: expect.any(String), codigo: 'NATAL10', tipo: 'porcentagem', desconto: 10, validoAte: '2026-12-24', pedidoMinimo: 150.5, limiteDeUsos: 50, ativo: true, usos: 0 },
    ]);
    const tabela = await screen.findByRole('table', { name: 'Cupons de desconto' });
    expect(within(tabela).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Código', 'Desconto', 'Válido até', 'Pedido mínimo', 'Limite de usos', 'Usos', 'Ativo', 'Editar']);
    const [, linha] = within(tabela).getAllByRole('row');
    expect(within(linha).getAllByRole('cell').map((c) => c.textContent?.replace(/\s/g, ' '))).toEqual(['NATAL10', '10%', '24/12/2026', 'R$ 150,50', '50', '0', '', '']);
  });

  it('editar troca as regras sem mexer nos usos; a caixa "Ativo" liga e desliga na própria lista', async () => {
    const repos0 = criarRepositoriosLocais(localStorage);
    await repos0.cupons.salvar({ id: 'c1', codigo: 'FIXO20', tipo: 'valor', desconto: 20, ativo: true, usos: 0 });
    // dois pedidos já usaram (a contagem é do servidor)
    localStorage.setItem('encomendas:cupons', JSON.stringify([{ id: 'c1', codigo: 'FIXO20', tipo: 'valor', desconto: 20, ativo: true, usos: 2 }]));
    const { u, repos } = await abrirCupons();
    const tabela = await screen.findByRole('table', { name: 'Cupons de desconto' });
    expect(within(tabela).getByText('R$ 20,00', { normalizer: (t) => t.replace(/\s/g, ' ') })).toBeInTheDocument();

    await u.click(within(tabela).getByRole('button', { name: 'Editar FIXO20' }));
    const janela = await screen.findByRole('dialog', { name: 'FIXO20' });
    expect(within(janela).getByLabelText('Tipo de desconto')).toHaveValue('valor');
    await u.clear(within(janela).getByLabelText('Desconto'));
    await u.type(within(janela).getByLabelText('Desconto'), '25');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await repos.cupons.listar()).toEqual([{ id: 'c1', codigo: 'FIXO20', tipo: 'valor', desconto: 25, ativo: true, usos: 2 }]);

    await u.click(within(tabela).getByRole('checkbox', { name: 'Ativo: FIXO20' }));
    await waitFor(async () => expect((await repos.cupons.listar())[0].ativo).toBe(false));
    expect((await repos.cupons.listar())[0].usos).toBe(2);
  });

  /** Abre a edição de um cupom de valor fixo já guardado, com estas regras. */
  async function editarFixo(regras: { desconto: number; pedidoMinimo?: number }) {
    await criarRepositoriosLocais(localStorage).cupons.salvar({ id: 'c1', codigo: 'FIXO', tipo: 'valor', ativo: true, usos: 0, ...regras });
    const { u, repos } = await abrirCupons();
    await u.click(await screen.findByRole('button', { name: 'Editar FIXO' }));
    const janela = within(await screen.findByRole('dialog', { name: 'FIXO' }));
    const salvar = async () => {
      await u.click(janela.getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      return (await repos.cupons.listar())[0];
    };
    return { u, janela, salvar };
  }

  it('editar e salvar sem mexer nos valores de mil ou mais não muda o cupom ("1.000" era lido como 1)', async () => {
    const { salvar } = await editarFixo({ desconto: 1000, pedidoMinimo: 1000 });
    expect(await salvar()).toMatchObject({ desconto: 1000, pedidoMinimo: 1000 });
  });

  it('os milhares digitados com ponto valem: desconto, pedido mínimo e limite de usos', async () => {
    const { u, janela, salvar } = await editarFixo({ desconto: 20 });
    await u.clear(janela.getByLabelText('Desconto'));
    await u.type(janela.getByLabelText('Desconto'), '1.000');
    await u.type(janela.getByLabelText('Pedido mínimo'), '2.500,50');
    await u.type(janela.getByLabelText('Limite de usos'), '1.000');
    expect(await salvar()).toMatchObject({ desconto: 1000, pedidoMinimo: 2500.5, limiteDeUsos: 1000 });
  });

  it('um código que já é de outro cupom (sem diferença de maiúsculas nem espaços) avisa e não grava', async () => {
    await criarRepositoriosLocais(localStorage).cupons.salvar({ id: 'c1', codigo: 'NATAL10', tipo: 'porcentagem', desconto: 10, ativo: true, usos: 0 });
    const { u, repos } = await abrirCupons();
    await screen.findByRole('table', { name: 'Cupons de desconto' });
    await u.click(screen.getByRole('button', { name: 'Novo cupom' }));
    const janela = await screen.findByRole('dialog', { name: 'Novo cupom' });
    await u.type(within(janela).getByLabelText('Código'), 'natal 10');
    await u.type(within(janela).getByLabelText('Desconto'), '5');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Já existe um cupom com esse código.')).toBeInTheDocument();
    expect(within(janela).queryByText('Não foi possível salvar.')).toBeNull();
    expect((await repos.cupons.listar()).map((c) => c.id)).toEqual(['c1']);
  });
});
