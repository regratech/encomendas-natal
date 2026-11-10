import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { RECEITAS } from '@/dados/semente';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { calcularReceita } from '@/dominio/custos';
import { arredondar, formatarReais } from '@/dominio/dinheiro';
import { entrarComoCliente } from '../../testes/cliente';
import { renderizarApp } from '../../testes/renderizar';

const TORTA = 'torta-de-limao-e-merengue';
const PRODUTO = 'torta-de-limao-com-merengue-tostado-20cm';

async function entrarNoAdm(u: ReturnType<typeof userEvent.setup>) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

async function abrirTorta() {
  const u = userEvent.setup();
  const repos = criarRepositoriosLocais(localStorage);
  renderizarApp(`/adm/receitas/${TORTA}`, { repositorios: repos });
  await entrarNoAdm(u);
  await screen.findByRole('heading', { name: 'Torta de limão com merengue tostado', level: 1 });
  return { u, repos };
}

describe('ADM: receitas', () => {
  it('a busca por ingrediente acha a receita, sem se importar com acento ou caixa', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/receitas');
    await entrarNoAdm(u);
    await screen.findByRole('link', { name: /Torta de frango/ });
    await u.type(screen.getByRole('searchbox', { name: 'Buscar receita' }), 'DAMASCO');
    expect(screen.getByRole('link', { name: /Couscous marroquino com frutas secas/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Torta de frango/ })).toBeNull();
    await u.clear(screen.getByRole('searchbox', { name: 'Buscar receita' }));
    await u.type(screen.getByRole('searchbox', { name: 'Buscar receita' }), 'zzzz');
    expect(screen.getByText('Nenhuma receita encontrada.')).toBeInTheDocument();
  });

  it('os atalhos de categoria filtram a lista', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/receitas');
    await entrarNoAdm(u);
    await screen.findByRole('link', { name: /Torta de frango/ });
    await u.click(screen.getByRole('button', { name: 'Saladas' }));
    expect(screen.getByRole('link', { name: /Couscous marroquino com frutas secas/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Torta de frango/ })).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Todas' }));
    expect(screen.getByRole('link', { name: /Torta de frango/ })).toBeInTheDocument();
  });

  it('abrir a receita e escolher 2× dobra a primeira quantidade', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/receitas');
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('link', { name: /Couscous marroquino com frutas secas/ }));
    await screen.findByRole('heading', { name: 'Couscous marroquino com frutas secas', level: 1 });
    const primeira = () => within(screen.getAllByRole('table')[0]).getAllByRole('row')[1];
    expect(within(primeira()).getAllByText('600')).toHaveLength(2);
    expect(screen.getAllByText(/Refrigerado 3 dias/).length).toBeGreaterThan(0);
    await u.click(screen.getByRole('button', { name: '2×' }));
    expect(within(primeira()).getAllByText('1.200')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeInTheDocument();
  });

  it('a lista mostra o custo total calculado da receita', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/receitas');
    await entrarNoAdm(u);
    const link = await screen.findByRole('link', { name: /Torta de limão com merengue tostado/ });
    expect(within(link).getByText('R$ 31,38')).toBeInTheDocument();
    expect(within(link).getByText('4 preparos')).toBeInTheDocument();
  });

  it('o passo a passo é escrito no ADM, um passo de cada vez, com o número da posição', async () => {
    const { u, repos } = await abrirTorta();
    const principal = screen.getByRole('region', { name: 'Torta de limão com merengue tostado' });
    expect(within(principal).getByText('Passo a passo ainda não cadastrado.')).toBeInTheDocument();
    await u.click(within(principal).getByRole('button', { name: 'Adicionar passo' }));
    await u.type(within(principal).getByRole('textbox', { name: 'Passo 1' }), 'Assar a base');
    await u.click(within(principal).getByRole('button', { name: 'Salvar' }));
    const lista = await within(principal).findByRole('list', { name: 'Passo a passo' });
    expect(within(lista).getByText('Assar a base')).toBeInTheDocument();
    await u.click(within(principal).getByRole('button', { name: 'Adicionar passo' }));
    await u.type(within(principal).getByRole('textbox', { name: 'Passo 2' }), '2. Rechear');
    await u.click(within(principal).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(within(principal).queryByRole('textbox', { name: 'Passo 2' })).toBeNull());
    expect(within(lista).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1Assar a base', '2Rechear']);
    expect(within(principal).queryByText('Passo a passo ainda não cadastrado.')).toBeNull();
    const guardada = (await repos.receitas.listar()).find((r) => r.id === TORTA)!;
    expect(guardada.blocos[0].passos).toEqual(['Assar a base', 'Rechear']); // o número digitado sai
    expect(guardada.blocos[1].passos).toEqual([]);
  });

  it('receita da planilha com número no texto: Editar abre só aquele passo e Salvar muda só ele; os outros passos, os ingredientes e os outros preparos ficam como estavam', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const original = (await repos.receitas.listar()).find((r) => r.id === TORTA)!;
    await repos.receitas.salvar({ ...original, blocos: original.blocos.map((b, i) => (i === 0 ? { ...b, passos: ['1. Assar a base', '', '2) Rechear', '3 - Cobrir'] } : b)) });
    const antes = (await repos.receitas.listar()).find((r) => r.id === TORTA)!;
    renderizarApp(`/adm/receitas/${TORTA}`, { repositorios: repos });
    await entrarNoAdm(u);
    const principal = await screen.findByRole('region', { name: 'Torta de limão com merengue tostado' });
    const lista = within(principal).getByRole('list', { name: 'Passo a passo' });
    // o número é o da posição (o vazio não conta) e o digitado não aparece duas vezes
    expect(within(lista).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1Assar a base', '2Rechear', '3Cobrir']);

    await u.click(within(principal).getByRole('button', { name: 'Editar passo 2' }));
    expect(within(principal).getAllByRole('textbox', { name: /^Passo \d+$/ })).toHaveLength(1);
    const campo = within(principal).getByRole('textbox', { name: 'Passo 2' });
    expect(campo).toHaveValue('Rechear');
    expect(within(lista).getByText('Assar a base')).toBeInTheDocument();
    expect(within(lista).getByText('Cobrir')).toBeInTheDocument();
    await u.clear(campo);
    await u.type(campo, '2) Rechear com creme');
    await u.click(within(principal).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(within(principal).queryByRole('textbox', { name: 'Passo 2' })).toBeNull());
    expect(within(lista).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1Assar a base', '2Rechear com creme', '3Cobrir']);
    const depois = (await repos.receitas.listar()).find((r) => r.id === TORTA)!;
    expect(depois.blocos[0].passos).toEqual(['1. Assar a base', '', 'Rechear com creme', '3 - Cobrir']);
    expect({ ...depois, blocos: depois.blocos.map((b) => ({ ...b, passos: [] })) }).toEqual({ ...antes, blocos: antes.blocos.map((b) => ({ ...b, passos: [] })) });
    expect(depois.blocos.slice(1)).toEqual(antes.blocos.slice(1));

    // Cancelar não grava nada
    await u.click(within(principal).getByRole('button', { name: 'Editar passo 1' }));
    await u.type(within(principal).getByRole('textbox', { name: 'Passo 1' }), ' mudado');
    await u.click(within(principal).getByRole('button', { name: 'Cancelar' }));
    expect(within(lista).getByText('Assar a base')).toBeInTheDocument();
    expect((await repos.receitas.listar()).find((r) => r.id === TORTA)!.blocos[0].passos).toEqual(depois.blocos[0].passos);
  });

  it('receita da planilha: subir, descer e remover mexem só naquele passo e os números se refazem', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const original = (await repos.receitas.listar()).find((r) => r.id === TORTA)!;
    await repos.receitas.salvar({ ...original, blocos: original.blocos.map((b, i) => (i === 0 ? { ...b, passos: ['1. Assar a base', '2) Rechear', '3 - Cobrir'] } : b)) });
    renderizarApp(`/adm/receitas/${TORTA}`, { repositorios: repos });
    await entrarNoAdm(u);
    const principal = await screen.findByRole('region', { name: 'Torta de limão com merengue tostado' });
    const textos = () => within(within(principal).getByRole('list', { name: 'Passo a passo' })).getAllByRole('listitem').map((li) => li.textContent);
    const guardados = async () => (await repos.receitas.listar()).find((r) => r.id === TORTA)!.blocos[0].passos;
    expect(within(principal).getByRole('button', { name: 'Subir passo 1' })).toBeDisabled();
    expect(within(principal).getByRole('button', { name: 'Descer passo 3' })).toBeDisabled();

    await u.click(within(principal).getByRole('button', { name: 'Subir passo 3' }));
    await waitFor(() => expect(textos()).toEqual(['1Assar a base', '2Cobrir', '3Rechear']));
    expect(await guardados()).toEqual(['1. Assar a base', '3 - Cobrir', '2) Rechear']);
    await u.click(within(principal).getByRole('button', { name: 'Descer passo 1' }));
    await waitFor(() => expect(textos()).toEqual(['1Cobrir', '2Assar a base', '3Rechear']));

    await u.click(within(principal).getByRole('button', { name: 'Remover passo 2' }));
    expect(within(principal).getByText('Remover este passo?')).toBeInTheDocument();
    expect(await guardados()).toHaveLength(3); // só pergunta
    await u.click(within(principal).getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(textos()).toEqual(['1Cobrir', '2Rechear']));
    expect(await guardados()).toEqual(['3 - Cobrir', '2) Rechear']);
  });

  it('mudar o Preço/kg grava na tabela de preços e refaz o custo do topo', async () => {
    const { u, repos } = await abrirTorta();
    const topo = screen.getByRole('region', { name: 'Números da receita' });
    expect(within(topo).getByText('R$ 31,38')).toBeInTheDocument();
    const campo = screen.getByRole('textbox', { name: 'Preço/kg de Manteiga sem sal' });
    await u.clear(campo);
    await u.type(campo, '60');
    await u.tab();
    await waitFor(async () => expect((await repos.precos.obter())['manteiga sem sal']).toBe(60));
    expect(await within(topo).findByText('R$ 32,38')).toBeInTheDocument();
    expect(screen.getByText('Salvo')).toBeInTheDocument();
    // o aviso some sozinho depois de 2 s
    await waitFor(() => expect(screen.queryByText('Salvo')).not.toBeInTheDocument(), { timeout: 3000 });
  });

  it('mudar o Custo de uma linha grava o preço/kg que dá esse custo', async () => {
    const { u, repos } = await abrirTorta();
    const campo = screen.getByRole('textbox', { name: 'Custo de Farinha de trigo' });
    await u.clear(campo);
    await u.type(campo, '1,96'); // 200 g por R$ 1,96 = R$ 9,80/kg
    await u.tab();
    await waitFor(async () => expect((await repos.precos.obter())['farinha de trigo']).toBeCloseTo(9.8, 6));
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Preço/kg de Farinha de trigo' })).toHaveValue('9,80'));
  });

  it('digitar de novo o mesmo valor do Preço/kg não grava preço nenhum', async () => {
    const { u, repos } = await abrirTorta();
    const campo = screen.getByRole('textbox', { name: 'Preço/kg de Farinha de trigo' });
    const mostrado = (campo as HTMLInputElement).value; // ex.: "5,00"
    await u.clear(campo);
    await u.type(campo, String(parseFloat(mostrado.replace(',', '.')))); // ex.: "5"
    await u.tab();
    await new Promise((r) => setTimeout(r, 50));
    expect(await repos.precos.obter()).toEqual({});
    expect(screen.queryByText('Salvo')).toBeNull();
  });

  it('a linha ligada a outro preparo diz de onde vem e não tem campo', async () => {
    await abrirTorta();
    const linha = screen.getByText('Do preparo Base doce assada 25cm').closest('tr')!;
    expect(within(linha).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(linha).getByText('R$ 18,58')).toBeInTheDocument();
  });

  it('½×, 2× e 3× multiplicam quantidades, custos e totais de cada preparo (arredondados a centavos); o preço/kg não muda', async () => {
    const { u } = await abrirTorta();
    const preparos = calcularReceita(RECEITAS.find((r) => r.id === TORTA)!, {});
    const qtd = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(n);
    const reais = (n: number) => formatarReais(arredondar(n)).replace(/\s/g, ' ');
    const limpo = (el: Element) => el.textContent!.replace(/\s/g, ' ').trim();
    const ddDe = (secao: HTMLElement, rotulo: string) => limpo(within(secao).getByText(rotulo).nextElementSibling!);

    for (const [rotulo, k] of [['½×', 0.5], ['2×', 2], ['3×', 3]] as const) {
      await u.click(screen.getByRole('button', { name: rotulo }));
      expect(screen.getByRole('button', { name: rotulo })).toHaveAttribute('aria-pressed', 'true');
      const topo = screen.getByRole('region', { name: 'Números da receita' });
      expect(ddDe(topo, 'Rendimento')).toBe(`${qtd(preparos[0].peso * k)} g`);
      expect(ddDe(topo, 'Custo total')).toBe(reais(preparos[0].total * k));
      expect(ddDe(topo, 'Custo por kg')).toBe(reais(preparos[0].custoPorKg));

      const tabelas = screen.getAllByRole('table');
      expect(tabelas).toHaveLength(preparos.length);
      preparos.forEach((preparo, i) => {
        const linhas = within(tabelas[i]).getAllByRole('row').slice(1);
        expect(linhas).toHaveLength(preparo.linhas.length);
        preparo.linhas.forEach((l, j) => {
          const c = [...linhas[j].querySelectorAll('td')].map(limpo);
          expect(c[1]).toBe(l.qtdLiquida === null ? '' : qtd(l.qtdLiquida * k));
          expect(c[4]).toBe(qtd(l.qtdBruta * k));
          expect(c[5]).toBe(reais(l.precoKg));
          expect(c[6]).toBe(reais(l.custo * k));
        });
        const secao = tabelas[i].closest('section')!;
        expect(ddDe(secao, 'Total do preparo')).toBe(reais(preparo.total * k));
        expect(ddDe(secao, 'Custo por kg')).toBe(reais(preparo.custoPorKg));
      });
    }
  });

  it('fora da escala 1× nada é editável', async () => {
    const { u } = await abrirTorta();
    expect(screen.getAllByRole('textbox').length).toBeGreaterThan(0);
    await u.click(screen.getByRole('button', { name: '2×' }));
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Adicionar passo' })).toBeNull();
    expect(screen.getByText('Para editar, volte à escala 1×.')).toBeInTheDocument();
    const topo = screen.getByRole('region', { name: 'Números da receita' });
    expect(within(topo).getByText('R$ 62,76')).toBeInTheDocument();
  });

  it('o preço mudado na receita chega na loja do cliente na hora e o custo passa de "da planilha" para "da receita"', async () => {
    const repositorios = criarRepositoriosLocais(localStorage);
    // Cache que nunca vence sozinho: só a invalidação faz a loja buscar de novo.
    const consultas = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    await entrarComoCliente(repositorios); // a loja só abre com a conta do cliente (26/10/2026)
    const loja = renderizarApp('/', { repositorios, consultas });
    const cartao = (await screen.findByText('Torta de Limão com Merengue Tostado - 20cm')).closest('article')!;
    expect(within(cartao).getByText('R$ 101,50', { exact: false })).toBeInTheDocument(); // planilha
    loja.unmount();

    const u = userEvent.setup();
    const produto = renderizarApp(`/adm/produtos/${PRODUTO}`, { repositorios, consultas });
    await entrarNoAdm(u);
    const custoAntes = await screen.findByRole('rowheader', { name: 'Custo da planilha' });
    expect(custoAntes.closest('tr')!.querySelector('td')!.textContent!.replace(/ /g, ' ')).toBe('R$ 18,30');
    produto.unmount();

    const adm = renderizarApp(`/adm/receitas/${TORTA}`, { repositorios, consultas });
    const campo = await screen.findByRole('textbox', { name: 'Preço/kg de Manteiga sem sal' });
    await u.clear(campo);
    await u.type(campo, '60');
    await u.tab();
    await screen.findByText('Salvo');
    adm.unmount();

    renderizarApp('/', { repositorios, consultas });
    const novo = (await screen.findByText('Torta de Limão com Merengue Tostado - 20cm')).closest('article')!;
    await waitFor(() => expect(within(novo).getByText('R$ 104,44', { exact: false })).toBeInTheDocument()); // 32,381 ÷ 1800 g × 1050 g ÷ 0,2 + 10
    renderizarApp(`/adm/produtos/${PRODUTO}`, { repositorios, consultas });
    const custoDepois = await screen.findByRole('rowheader', { name: 'Custo da receita' });
    expect(custoDepois.closest('tr')!.querySelector('td')!.textContent!.replace(/ /g, ' ')).toBe('R$ 18,89');
    expect(screen.queryByText('da planilha')).toBeNull();
  });
});
