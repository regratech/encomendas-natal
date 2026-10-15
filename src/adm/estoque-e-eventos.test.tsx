import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { origemDoEvento } from '@/dominio/compras';
import { abrirNoAdm } from '../../testes/estoque';
import { renderizarApp } from '../../testes/renderizar';
import { AVISO_DOS_PRECOS } from './insumos';

const avisoNaTela = () => screen.queryByRole('complementary', { name: 'Aviso dos Preços' });

describe('o aviso dos preços logo depois de entrar (pedido de 16/10/2026)', () => {
  it('aparece pequeno depois de entrar, sai no OK, não volta ao recarregar e volta na próxima entrada', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const { u, unmount } = await abrirNoAdm('/adm/pedidos', repos);
    const aviso = await screen.findByRole('complementary', { name: 'Aviso dos Preços' });
    expect(aviso).toHaveTextContent(AVISO_DOS_PRECOS);
    // não bloqueia: a página continua usável atrás dele
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    await u.click(within(aviso).getByRole('button', { name: 'OK' }));
    expect(avisoNaTela()).toBeNull();

    // recarregar a página (a sessão continua): o aviso não volta
    unmount();
    renderizarApp('/adm/pedidos', { repositorios: repos });
    expect(await screen.findByRole('button', { name: 'Sair' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
    expect(avisoNaTela()).toBeNull();

    // sair e entrar de novo: aparece outra vez
    await u.click(screen.getByRole('button', { name: 'Sair' }));
    await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
    await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('complementary', { name: 'Aviso dos Preços' })).toBeInTheDocument();
  });

  it('entrando direto na página Insumos, o aviso de lá já basta: o cartão do canto não aparece', async () => {
    await abrirNoAdm('/adm/insumos', criarRepositoriosLocais(localStorage));
    expect(await screen.findByRole('note', { name: 'Aviso dos Preços' })).toBeInTheDocument();
    expect(avisoNaTela()).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });
});

describe('Planejar Evento (pedido de 16/10/2026)', () => {
  it('convidados e produtos → unidades pelo consumo por pessoa, insumos somados, o que comprar; gera a lista com a origem do evento e guarda o plano', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const { u, unmount } = await abrirNoAdm('/adm/producao/evento', repos);
    expect(await screen.findByRole('heading', { name: 'Planejar Evento', level: 1 })).toBeInTheDocument();
    // Planejar Evento é um item do grupo Produção no menu (o menu é que navega; não há abas dentro da página)
    expect(within(screen.getAllByRole('navigation', { name: 'Áreas da Administração' })[0]).getByRole('link', { name: 'Planejar Evento' })).toHaveAttribute('aria-current', 'page');
    await u.type(screen.getByLabelText('Nome do Evento'), 'Ceia Zeta');
    await u.type(screen.getByLabelText('Convidados'), '30');
    await u.selectOptions(screen.getByLabelText('Escolher Produto'), 'Torta de Limão com Merengue Tostado - 20cm');
    await u.click(screen.getByRole('button', { name: 'Adicionar' }));

    const produto = within(screen.getByRole('listitem', { name: 'Torta de Limão com Merengue Tostado - 20cm' }));
    // 30 × 70 g (planilha de produtos) ÷ 1.050 g = 2 tortas
    expect(produto.getByText(/70 g por Pessoa/)).toHaveTextContent('70 g por Pessoa · Planilha de Produtos (Peso Unitário por Pessoa)');
    expect(produto.getByText(/Conta:/)).toHaveTextContent('Conta: 2 → 2 Unidades');
    // mais um convidado: 2,07 tortas → 3 (para cima só no fim)
    await u.clear(screen.getByLabelText('Convidados'));
    await u.type(screen.getByLabelText('Convidados'), '31');
    expect(produto.getByText(/Conta:/)).toHaveTextContent('Conta: 2,07 → 3 Unidades');

    const compras = within(screen.getByRole('list', { name: 'O que Comprar' }));
    const acucar = compras.getAllByRole('listitem', { name: 'Açúcar refinado' });
    expect(acucar).toHaveLength(1); // o da base e o do merengue, somados
    expect(within(acucar[0]).getByLabelText('Comprar: Açúcar refinado')).toHaveAttribute('placeholder');

    await u.click(screen.getByRole('button', { name: 'Gerar Lista de Compras' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Lista de Compras Gerada: os Itens Entraram com a Origem "Evento: Ceia Zeta".');
    const [plano] = await repos.planosDeEvento.listar();
    expect(plano).toMatchObject({ nome: 'Ceia Zeta', convidados: 31 });
    const lista = await repos.compras.listar();
    expect(lista.length).toBeGreaterThan(5);
    expect(lista.every((i) => i.partes.every((p) => p.origem === origemDoEvento(plano.id)))).toBe(true);
    // gerar de novo não duplica nada
    await u.click(screen.getByRole('button', { name: 'Gerar Lista de Compras' }));
    await waitFor(async () => expect((await repos.planosDeEvento.listar())[0].listaGeradaEm).not.toBe(plano.listaGeradaEm));
    expect(await repos.compras.listar()).toEqual(lista);
    // planejar não mexe no estoque
    expect(await repos.estoque.movimentacoes()).toEqual([]);

    // a Lista de Compras mostra a origem "Evento" com o nome do evento
    unmount();
    renderizarApp('/adm/compras', { repositorios: repos });
    const tabela = await screen.findByRole('table', { name: 'Lista de Compras' });
    expect(within(tabela).getByRole('row', { name: /Açúcar refinado/ })).toHaveTextContent('EventoCeia Zeta');
  });

  it('produto sem consumo por pessoa pede o dado; o consumo informado no plano vale e pode ficar no produto', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const novo = await repos.produtos.criar({ nome: 'Pão Zeta', categoria: 'Acompanhamentos', disponibilidade: 'oculto', embalagemId: 'embalagem-da-planilha', modoDePreco: 'informado', precoInformado: 10 });
    const { u } = await abrirNoAdm('/adm/producao/evento', repos);
    await screen.findByRole('heading', { name: 'Planejar Evento', level: 1 });
    await u.type(screen.getByLabelText('Nome do Evento'), 'Almoço Zeta');
    await u.type(screen.getByLabelText('Convidados'), '20');
    await u.selectOptions(screen.getByLabelText('Escolher Produto'), 'Pão Zeta');
    await u.click(screen.getByRole('button', { name: 'Adicionar' }));
    const linha = within(screen.getByRole('listitem', { name: 'Pão Zeta' }));
    expect(linha.getByText(/Sem Consumo por Pessoa: Informe/)).toBeInTheDocument();
    await u.type(linha.getByLabelText('Consumo: Pão Zeta'), '6');
    await u.selectOptions(linha.getByLabelText('Medida do Consumo: Pão Zeta'), 'Pessoas por Unidade');
    expect(linha.getByText(/Conta:/)).toHaveTextContent('Conta: 3,33 → 4 Unidades');
    await u.click(linha.getByRole('button', { name: 'Usar Este Consumo Sempre Neste Produto' }));
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === novo.id)?.consumoPorPessoa).toEqual({ tipo: 'pessoas-por-unidade', pessoas: 6 }));
    await u.click(screen.getByRole('button', { name: 'Salvar Plano' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Plano Salvo.');
    expect(screen.getByLabelText('Planos Salvos')).toHaveDisplayValue('Almoço Zeta');
  });
});
