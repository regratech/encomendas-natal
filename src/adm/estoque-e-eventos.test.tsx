import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { origemDoPax } from '@/dominio/compras';
import { abrirNoAdm } from '../../testes/estoque';
import { renderizarApp } from '../../testes/renderizar';

const TORTA = 'Torta de Limão com Merengue Tostado - 20cm';
const linhaDoProduto = (nome: string) => screen.getByRole('button', { name: new RegExp(nome.replace(/[()]/g, '.')) }).closest('li') as HTMLElement;

describe('o PAX da lista de Produtos planeja o evento (16/10/2026, no lugar de Planejar Evento)', () => {
  it('PAX → consumo por pessoa e quantidade em cada produto; os marcados dão os ingredientes, somados; gera a lista "PAX: N Pessoas" sem duplicar e sem mexer no estoque', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const { u, unmount } = await abrirNoAdm('/adm/produtos', repos);
    await screen.findByRole('heading', { name: 'Produtos', level: 1 });
    // Planejar Evento saiu do menu
    expect(within(screen.getAllByRole('navigation', { name: 'Áreas da Administração' })[0]).queryByRole('link', { name: 'Planejar Evento' })).toBeNull();
    // sem PAX, nada do planejamento nas linhas
    expect(screen.queryByLabelText(`Incluir no Plano: ${TORTA}`)).toBeNull();
    await u.type(screen.getByLabelText('PAX (Pessoas)'), '30');

    const linha = within(linhaDoProduto(TORTA));
    // 70 g por pessoa (planilha de produtos) × 30 ÷ 1.050 g = 2 tortas
    expect(linha.getByLabelText(`Consumo por Pessoa: ${TORTA}`)).toHaveValue('70');
    expect(linha.getByLabelText(`Medida do Consumo: ${TORTA}`)).toHaveValue('g');
    expect(linha.getByLabelText(`Quantidade para 30 Pessoas: ${TORTA}`)).toHaveAttribute('placeholder', '2');
    expect(linha.getByText(/Conta:/)).toHaveTextContent('Conta: 2 → 2 Unidades');
    // 31 pessoas: 2,07 → 3 (para cima só no fim)
    await u.clear(screen.getByLabelText('PAX (Pessoas)'));
    await u.type(screen.getByLabelText('PAX (Pessoas)'), '31');
    expect(within(linhaDoProduto(TORTA)).getByText(/Conta:/)).toHaveTextContent('Conta: 2,07 → 3 Unidades');

    expect(screen.getByRole('button', { name: 'Ingredientes para 31 Pessoas' })).toBeDisabled();
    await u.click(within(linhaDoProduto(TORTA)).getByRole('checkbox', { name: `Incluir no Plano: ${TORTA}` }));
    await u.click(screen.getByRole('button', { name: 'Ingredientes para 31 Pessoas' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Ingredientes para 31 Pessoas' }));
    expect(janela.getByRole('list', { name: 'Produtos do Plano' })).toHaveTextContent(`${TORTA}3 Unidades`);
    const insumos = within(janela.getByRole('region', { name: 'Insumos' }));
    expect(insumos.getAllByRole('row', { name: 'Açúcar refinado' })).toHaveLength(1); // o da base e o do merengue, somados
    expect(insumos.getByLabelText('Comprar: Açúcar refinado')).toHaveAttribute('placeholder');

    await u.click(janela.getByRole('button', { name: 'Gerar Lista de Compras' }));
    expect(await janela.findByRole('status')).toHaveTextContent('Lista de Compras Gerada: os Itens Entraram com a Origem "PAX: 31 Pessoas".');
    const lista = await repos.compras.listar();
    expect(lista.length).toBeGreaterThan(5);
    expect(lista.every((i) => i.partes.every((p) => p.origem === origemDoPax(31)))).toBe(true);
    // gerar de novo não duplica
    await u.click(janela.getByRole('button', { name: 'Gerar Lista de Compras' }));
    await waitFor(async () => expect(await repos.compras.listar()).toEqual(lista));
    // planejar não mexe no estoque
    expect(await repos.estoque.movimentacoes()).toEqual([]);

    // a Lista de Compras mostra a origem "PAX" com as pessoas
    unmount();
    renderizarApp('/adm/compras', { repositorios: repos });
    const tabela = await screen.findByRole('table', { name: 'Lista de Compras' });
    expect(within(tabela).getByRole('row', { name: /Açúcar refinado/ })).toHaveTextContent('PAX31 Pessoas');
  });

  it('produto sem consumo por pessoa pede o dado; o consumo digitado na linha fica guardado no produto', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const novo = await repos.produtos.criar({ nome: 'Pão Zeta', categoria: 'Acompanhamentos', disponibilidade: 'oculto', embalagemId: 'embalagem-da-planilha', modoDePreco: 'informado', precoInformado: 10 });
    const { u } = await abrirNoAdm('/adm/produtos', repos);
    await screen.findByRole('heading', { name: 'Produtos', level: 1 });
    await u.type(screen.getByLabelText('PAX (Pessoas)'), '20');
    const linha = within(linhaDoProduto('Pão Zeta'));
    expect(linha.getByText(/Sem Consumo por Pessoa: Informe/)).toBeInTheDocument();
    await u.selectOptions(linha.getByLabelText('Medida do Consumo: Pão Zeta'), 'Pessoas por Unidade');
    await u.type(linha.getByLabelText('Consumo por Pessoa: Pão Zeta'), '6');
    await u.tab();
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === novo.id)?.consumoPorPessoa).toEqual({ tipo: 'pessoas-por-unidade', pessoas: 6 }));
    expect(await within(linhaDoProduto('Pão Zeta')).findByText(/Conta:/)).toHaveTextContent('Conta: 3,33 → 4 Unidades');
    // a quantidade pode ser editada
    await u.type(within(linhaDoProduto('Pão Zeta')).getByLabelText('Quantidade para 20 Pessoas: Pão Zeta'), '5');
    expect(within(linhaDoProduto('Pão Zeta')).getByText(/Conta:/)).toHaveTextContent('(Editado)');
  });
});
