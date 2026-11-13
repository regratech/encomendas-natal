/**
 * Administração geral › Modelos festa salva nas telas (12/11/2026): as páginas de cada parte, em modo biblioteca. Tudo o
 * que muda vai para os dados da biblioteca (aqui, uma memória à parte), nunca para os da loja Regra 3; produto publicado
 * ou rascunho, "Oferecer" nas receitas, a quantidade da compra nos insumos e o link do fornecedor nas embalagens.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM, criarAcessoLocal } from '@/autenticacao/acesso-local';
import { registrarBibliotecaLocal, soDaBiblioteca } from '@/dados/biblioteca';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/dados/semente';
import { MENSAGEM_LINK_DO_FORNECEDOR } from '@/dominio/biblioteca';
import type { Embalagem, Produto } from '@/dominio/produtos';
import type { Insumo } from '@/dominio/insumos';
import { emFrase } from '@/lib/titulo';
import { memoria } from '../../testes/memoria';
import { renderizarApp } from '../../testes/renderizar';
const MENSAGEM_EMBALAGEM_EM_USO = 'Esta embalagem é usada por um produto da biblioteca. Troque a embalagem do produto antes de excluir.'; // a do servidor (server/biblioteca.ts)

const [P1] = PRODUTOS_DA_PLANILHA;

function montar(rota: string) {
  const daBiblioteca = memoria();
  const excluidos: string[] = [];
  registrarBibliotecaLocal(() => ({ repositorios: soDaBiblioteca(criarRepositoriosLocais(daBiblioteca)), excluir: async (tipo, id) => void excluidos.push(`${tipo}:${id}`) }));
  const repositorios = criarRepositoriosLocais(localStorage);
  const local = criarAcessoLocal(repositorios);
  renderizarApp(rota, { repositorios, acesso: { ...local, estado: async (caminho?: string) => ({ ...(await local.estado(caminho)), outrosBuffets: true }) } });
  return { daBiblioteca, excluidos };
}
const lista = <T,>(arm: Storage, chave: string) => JSON.parse(arm.getItem(chave) ?? '[]') as T[];

async function entrar(u: ReturnType<typeof userEvent.setup>) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

/** As rotas da plataforma de mentira: a lista da gestão, "Oferecer" e a janela "Compartilhar". */
function servidor() {
  const pedidos: { endereco: string; corpo?: Record<string, unknown> }[] = [];
  const fetch = vi.fn(async (endereco: string, opcoes: RequestInit = {}) => {
    const corpo = opcoes.body ? JSON.parse(String(opcoes.body)) : undefined;
    pedidos.push({ endereco, corpo });
    const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'Content-Type': 'application/json' } });
    if (endereco === '/api/plataforma/biblioteca/modelos')
      return json({ regra3: true, produtos: [], receitas: RECEITAS.map((r) => ({ id: r.id, titulo: r.titulo, categoria: r.categoria, noBuffet: false, oferecida: false })), eventos: [] });
    if (endereco === '/api/nossos-modelos/receitas/oferecer') return json({ ok: true });
    if (endereco.startsWith('/api/plataforma/destinatarios')) return json({ buffets: [{ id: 'b1', nome: 'Loja Um', temCopia: false }] });
    return json({ erro: 'Endereço não encontrado' }, 404);
  });
  return { fetch, pedidos };
}

describe('Modelos festa salva: as páginas da biblioteca', () => {
  let s: ReturnType<typeof servidor>;
  beforeEach(() => {
    s = servidor();
    vi.stubGlobal('fetch', s.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('Produtos: "Publicado para as lojas" ou "Rascunho" grava só na biblioteca; "Excluir" com o aviso; "Avisar as lojas" abre a janela', async () => {
    const u = userEvent.setup();
    const { daBiblioteca, excluidos } = montar('/adm/geral/modelos/produtos');
    await entrar(u);
    expect(await screen.findByRole('link', { name: 'Voltar a Modelos festa salva' })).toHaveAttribute('href', '/adm/geral/modelos');
    const seletor = (await screen.findByLabelText(`${P1.nome}: publicado para as lojas`)) as HTMLSelectElement;
    expect(seletor.value).toBe('a-venda');
    expect(screen.queryByRole('tab')).toBeNull();
    await u.selectOptions(seletor, 'oculto');
    await waitFor(() => expect(lista<Produto>(daBiblioteca, 'encomendas:produtos').find((p) => p.id === P1.id)?.disponibilidade).toBe('oculto'));
    // a loja Regra 3 não mudou
    expect(localStorage.getItem('encomendas:produtos')).toBeNull();

    await u.click(screen.getByLabelText(`Selecionar ${P1.nome}`));
    await u.click(screen.getByRole('button', { name: 'Excluir' }));
    const aviso = within(screen.getByRole('alertdialog', { name: 'Excluir produtos' }));
    await u.click(aviso.getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(excluidos).toEqual([`produto:${P1.id}`]));

    await u.click(screen.getAllByRole('button', { name: 'Avisar as lojas' })[0]);
    const janela = within(await screen.findByRole('dialog'));
    expect((janela.getByLabelText('Título') as HTMLInputElement).value).toMatch(/^Produto atualizado no Festa salva: /);
  });

  it('Receitas: "Oferecer" em cada receita e para as escolhidas, pelas rotas da gestão', async () => {
    const u = userEvent.setup();
    montar('/adm/geral/modelos/receitas');
    await entrar(u);
    const todas = (await screen.findAllByLabelText(/oferecer às lojas/)) as HTMLInputElement[];
    expect(todas).toHaveLength(RECEITAS.length);
    await waitFor(() => expect(todas[0]).not.toBeDisabled());
    await u.click(todas[0]);
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/nossos-modelos/receitas/oferecer')?.corpo).toMatchObject({ oferecida: true }));
    expect(RECEITAS.map((r) => r.id)).toContain((s.pedidos.find((p) => p.endereco === '/api/nossos-modelos/receitas/oferecer')!.corpo!.ids as string[])[0]);
    // a nova receita abre dentro da biblioteca
    expect(screen.getByRole('link', { name: /Nova receita/ })).toHaveAttribute('href', '/adm/geral/modelos/receitas/nova');
  });

  it('Insumos: o novo insumo pede a quantidade da compra e o preço dela (5 kg por R$ 25 = R$ 5,00 o kg); sem "Não uso"', async () => {
    const u = userEvent.setup();
    const { daBiblioteca } = montar('/adm/geral/modelos/insumos');
    await entrar(u);
    await u.click(await screen.findByRole('button', { name: 'Novo insumo' }));
    const janela = within(await screen.findByRole('dialog'));
    expect(janela.queryByLabelText('Não uso')).toBeNull();
    // na biblioteca, sem o aviso dos preços das lojas (13/11/2026)
    expect(screen.queryByRole('note', { name: 'Aviso dos preços' })).toBeNull();
    await u.type(janela.getByLabelText('Descrição'), 'Farinha de teste');
    await u.selectOptions(janela.getByLabelText('Unidade'), 'kg');
    await u.clear(janela.getByLabelText('Quantidade da compra (kg)'));
    // vazia, a mensagem fala da quantidade da compra, o nome do campo (13/11/2026)
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByText('Informe a quantidade da compra.')).toBeInTheDocument();
    expect(janela.queryByText(/quantidade na embalagem/i)).toBeNull();
    await u.type(janela.getByLabelText('Quantidade da compra (kg)'), '5');
    await u.type(janela.getByLabelText('Preço da compra (R$) (opcional)'), '25');
    expect(janela.getByRole('status')).toHaveTextContent('R$ 25,00 por 5 kg = R$ 5,00 o kg');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(lista<Insumo>(daBiblioteca, 'encomendas:insumos').find((i) => i.nome === 'Farinha de teste')).toMatchObject({ unidade: 'kg', quantidadeNaEmbalagem: 5, precoPorEmbalagem: 25 }),
    );
  });

  it('Receita nova na biblioteca (13/11/2026): sem "Em estoque", "Falta", lista de compras nem "Ver preparo pronto"', async () => {
    const u = userEvent.setup();
    const { daBiblioteca } = montar('/adm/geral/modelos/receitas');
    const repos = soDaBiblioteca(criarRepositoriosLocais(daBiblioteca));
    const [insumo] = await repos.insumos.listar();
    const receita = await repos.receitas.criar({
      titulo: 'Creme de teste',
      categoria: 'Bases',
      componentes: [{ tipo: 'insumo', id: insumo.id, quantidade: 100, unidade: insumo.unidade }],
      rendimento: { quantidade: 1, unidade: 'kg' },
    });
    // um preparo pronto ligado à receita: na loja, ele traria "Ver preparo pronto" (que levaria aos da loja Regra 3)
    await repos.preparos.salvar({ nome: 'Creme pronto', unidade: 'kg', receitaId: receita.id, custoUnitario: 10 });
    await entrar(u);
    await u.click(await screen.findByRole('link', { name: /Creme de teste/ }));
    const tabela = await screen.findByRole('table', { name: 'Ingredientes' });
    const colunas = within(tabela).getAllByRole('columnheader').map((c) => c.textContent);
    expect(colunas).toEqual(['Ingrediente', 'Quantidade', 'Custo por unidade', 'Custo']);
    expect(screen.queryByText(/em falta no estoque/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Enviar para a lista de compras' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Ver preparo pronto/ })).toBeNull();
  });

  it('Embalagens: o link do fornecedor (só http e https), aberto numa aba nova; a busca', async () => {
    const u = userEvent.setup();
    const { daBiblioteca } = montar('/adm/geral/modelos/embalagens');
    await entrar(u);
    await u.click(await screen.findByRole('button', { name: '+ Cadastrar nova embalagem' }));
    const janela = within(await screen.findByRole('dialog'));
    await u.type(janela.getByLabelText('Nome'), 'Caixa kraft');
    await u.type(janela.getByLabelText('Preço de referência (R$)'), '3,50');
    await u.type(janela.getByLabelText('Link do fornecedor (opcional)'), 'javascript:alert(1)');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByText(MENSAGEM_LINK_DO_FORNECEDOR)).toBeInTheDocument();
    await u.clear(janela.getByLabelText('Link do fornecedor (opcional)'));
    await u.type(janela.getByLabelText('Link do fornecedor (opcional)'), 'https://fornecedor.exemplo.com/caixa');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(lista<Embalagem>(daBiblioteca, 'encomendas:embalagens').find((e) => e.nome === 'Caixa kraft')?.linkDoFornecedor).toBe('https://fornecedor.exemplo.com/caixa'));
    const link = await screen.findByRole('link', { name: 'Abrir o site do fornecedor' });
    expect(link).toHaveAttribute('href', 'https://fornecedor.exemplo.com/caixa');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await u.type(screen.getByLabelText('Buscar embalagem'), 'kraft');
    expect(screen.getAllByRole('button', { name: /^Editar / })).toHaveLength(1);
  });

  it('Embalagens: "Excluir" dentro da janela de editar, com o mesmo aviso; excluída, a janela fecha', async () => {
    const u = userEvent.setup();
    const { excluidos } = montar('/adm/geral/modelos/embalagens');
    await entrar(u);
    await u.click(await screen.findByRole('button', { name: 'Editar Embalagem da planilha' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Editar embalagem' }));
    await u.click(janela.getByRole('button', { name: 'Excluir' }));
    const aviso = within(janela.getByRole('alertdialog', { name: 'Excluir embalagem' }));
    expect(aviso.getByText(/Excluir da biblioteca\?/)).toBeInTheDocument();
    await u.click(aviso.getByRole('button', { name: 'Cancelar' }));
    expect(janela.queryByRole('alertdialog')).toBeNull();
    await u.click(janela.getByRole('button', { name: 'Excluir' }));
    await u.click(within(janela.getByRole('alertdialog', { name: 'Excluir embalagem' })).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(excluidos).toEqual(['embalagem:embalagem-da-planilha']));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('Embalagens: a embalagem em uso recusa o "Excluir" da janela com a mensagem do servidor, e a janela fica', async () => {
    const u = userEvent.setup();
    const daBiblioteca = memoria();
    montar('/adm/geral/modelos/embalagens');
    // registrada depois de montar (a tela pede os dados da biblioteca ao abrir a página, depois de entrar)
    registrarBibliotecaLocal(() => ({
      repositorios: soDaBiblioteca(criarRepositoriosLocais(daBiblioteca)),
      excluir: async () => {
        throw new Error(MENSAGEM_EMBALAGEM_EM_USO);
      },
    }));
    await entrar(u);
    await u.click(await screen.findByRole('button', { name: 'Editar Embalagem da planilha' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Editar embalagem' }));
    await u.click(janela.getByRole('button', { name: 'Excluir' }));
    await u.click(within(janela.getByRole('alertdialog', { name: 'Excluir embalagem' })).getByRole('button', { name: 'Excluir' }));
    expect(await janela.findByText(MENSAGEM_EMBALAGEM_EM_USO)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Editar embalagem' })).toBeInTheDocument();
  });

  it('Embalagens: marcar na janela um produto de outra embalagem (com "Hoje usa") o passa para esta, só na biblioteca', async () => {
    const u = userEvent.setup();
    const { daBiblioteca } = montar('/adm/geral/modelos/embalagens');
    await criarRepositoriosLocais(daBiblioteca).embalagens.salvar({ id: 'pote', nome: 'Pote redondo', custo: 2 });
    await entrar(u);
    await u.click(await screen.findByRole('button', { name: 'Editar Pote redondo' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Editar embalagem' }));
    const usar = within(janela.getByRole('group', { name: 'Usar nos produtos' }));
    expect(usar.getAllByText('Hoje usa: Embalagem da planilha').length).toBeGreaterThan(0);
    await u.type(usar.getByRole('searchbox', { name: 'Buscar produto' }), emFrase(P1.nome));
    expect(usar.getAllByRole('checkbox')).toHaveLength(1);
    await u.click(usar.getByRole('checkbox', { name: emFrase(P1.nome) }));
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(lista<Produto>(daBiblioteca, 'encomendas:produtos').find((p) => p.id === P1.id)?.embalagemId).toBe('pote'));
  });
});
