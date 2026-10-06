import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

const TORTA = 'torta-mousse-de-alho-poro';

async function entrarNoAdm(u: ReturnType<typeof userEvent.setup>) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

async function abrirProduto() {
  const u = userEvent.setup();
  const repos = criarRepositoriosLocais(localStorage);
  renderizarApp(`/adm/produtos/${TORTA}`, { repositorios: repos });
  await entrarNoAdm(u);
  await screen.findByRole('heading', { name: 'Torta Mousse de Alho Poró' });
  return { u, repos };
}

describe('ADM: produtos', () => {
  it('a lista mostra os produtos por categoria com o valor unitário e leva ao produto', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/produtos');
    await entrarNoAdm(u);
    const link = await screen.findByRole('link', { name: /Torta Mousse de Alho Poró/ });
    expect(within(link).getByText('R$ 395,89')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tortas' })).toBeInTheDocument();
    await u.click(link);
    expect(await screen.findByRole('heading', { name: 'Torta Mousse de Alho Poró', level: 1 })).toBeInTheDocument();
  });

  it('só % de venda, Por pax e Peso unitário são editáveis', async () => {
    await abrirProduto();
    const bloco = screen.getByRole('region', { name: 'Precificação' });
    expect(within(bloco).getAllByRole('spinbutton').map((c) => (c as HTMLInputElement).labels![0].textContent)).toEqual(['% de venda', 'Por pax', 'Peso unitário']);
    // o "Pessoas no evento" da simulação fica fora do bloco
    expect(screen.getByLabelText('Pessoas no evento')).toBeInTheDocument();
    expect(within(bloco).queryByLabelText('Pessoas no evento')).not.toBeInTheDocument();
  });

  it('mudar % de venda muda o preço que o cliente vê', async () => {
    const { u, repos } = await abrirProduto();
    const campo = screen.getByLabelText('% de venda');
    await u.clear(campo);
    await u.type(campo, '75');
    await u.tab();
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.percentualVenda).toBe(75));
    // 77,178 / 0,25 + 10 = 318,71
    expect(await screen.findByText('R$ 318,71')).toBeInTheDocument();
  });

  it('salvar no ADM não troca o custo da planilha pelo calculado', async () => {
    const { u, repos } = await abrirProduto();
    const campo = screen.getByLabelText('% de venda');
    await u.clear(campo);
    await u.type(campo, '75');
    await u.tab();
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.percentualVenda).toBe(75));
    expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.custo).toBe(30.88);
  });

  it('valor inválido mostra o erro e não grava', async () => {
    const { u, repos } = await abrirProduto();
    const pv = screen.getByLabelText('% de venda');
    await u.clear(pv);
    await u.type(pv, '100');
    await u.tab();
    expect(await screen.findByText('Use um valor de 0 a 99,9')).toBeInTheDocument();
    const pax = screen.getByLabelText('Por pax');
    await u.clear(pax);
    await u.type(pax, '0');
    await u.tab();
    const peso = screen.getByLabelText('Peso unitário');
    await u.clear(peso);
    await u.type(peso, '-5');
    await u.tab();
    expect(screen.getAllByText('Use um valor maior que zero')).toHaveLength(2);
    const gravado = (await repos.produtos.listar()).find((p) => p.id === TORTA)!;
    expect([gravado.percentualVenda, gravado.porPax, gravado.pesoUnitario]).toEqual([80, 1, 70]);
  });

  it('muda Por pax (decimal) e Peso unitário', async () => {
    const { u, repos } = await abrirProduto();
    const pax = screen.getByLabelText('Por pax');
    await u.clear(pax);
    await u.type(pax, '1.5');
    await u.tab();
    const peso = screen.getByLabelText('Peso unitário');
    await u.clear(peso);
    await u.type(peso, '80');
    await u.tab();
    await waitFor(async () => {
      const p = (await repos.produtos.listar()).find((x) => x.id === TORTA)!;
      expect([p.porPax, p.pesoUnitario]).toEqual([1.5, 80]);
    });
  });

  it('cadastrar nova embalagem pelo produto já a escolhe', async () => {
    const { u, repos } = await abrirProduto();
    await u.click(screen.getByRole('button', { name: '+ Cadastrar nova embalagem' }));
    const janela = await screen.findByRole('dialog');
    await u.type(within(janela).getByLabelText('Nome'), 'Caixa kraft');
    await u.type(within(janela).getByLabelText('Custo (R$)'), '12');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const select = screen.getByLabelText('Embalagem', { selector: 'select' });
    await waitFor(() => expect(within(select).getByRole('option', { name: /Caixa kraft/, selected: true })).toBeInTheDocument());
    const produto = (await repos.produtos.listar()).find((p) => p.id === TORTA)!;
    const nova = (await repos.embalagens.listar()).find((e) => e.nome === 'Caixa kraft')!;
    expect(nova.id).toMatch(/^caixa-kraft-[0-9a-f]{6}$/);
    expect(nova.custo).toBe(12);
    expect(produto.embalagemId).toBe(nova.id);
  });

  it('escolher outra embalagem no select grava no produto', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await repos.embalagens.salvar({ id: 'caixa', nome: 'Caixa', custo: 5, unidade: 'unidade' });
    renderizarApp(`/adm/produtos/${TORTA}`, { repositorios: repos });
    await entrarNoAdm(u);
    await u.selectOptions(await screen.findByLabelText('Embalagem', { selector: 'select' }), 'caixa');
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === TORTA)?.embalagemId).toBe('caixa'));
    expect(await screen.findByText('R$ 390,89')).toBeInTheDocument(); // 385,89 + 5
  });

  it('simulação mostra a regra a conectar e os números para 50 pessoas', async () => {
    await abrirProduto();
    expect(screen.getByText('Regra a conectar')).toBeInTheDocument();
    expect(screen.getByLabelText('Pessoas no evento')).toHaveValue(50);
    expect(screen.getByText('R$ 1.979,46')).toBeInTheDocument();
    expect(screen.getByText(/3,5 kg/)).toBeInTheDocument();
    expect(screen.getByText('R$ 395,89')).toBeInTheDocument();
    expect(screen.getByText(/serve cerca de 35 pessoas/)).toBeInTheDocument();
  });

  it('produto que não existe mostra aviso', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/produtos/nada');
    await entrarNoAdm(u);
    expect(await screen.findByText('Produto não encontrado.')).toBeInTheDocument();
  });
});
