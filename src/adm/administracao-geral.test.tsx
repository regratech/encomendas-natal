/**
 * A Administração geral nas telas (pedido da dona de 11/11/2026): só a administradora da plataforma (o servidor diz,
 * `outrosBuffets`); o menu no alto; o Início com as lojas (sem o Regra 3), os avisos, as novidades, os modelos e a Loja
 * de Testes; dentro da Loja de Testes, o selo, a moldura e o cartão com a volta.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM, criarAcessoLocal } from '@/autenticacao/acesso-local';
import type { EstadoDaSessao } from '@/autenticacao/acesso';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { registrarBibliotecaLocal, soDaBiblioteca } from '@/dados/biblioteca';
import { memoria } from '../../testes/memoria';
import { inicioDaTela } from '@/dominio/destinos';
import { relogio } from '@/lib/relogio';
import { renderizarApp } from '../../testes/renderizar';

function montar(rota: string, plataforma: Partial<EstadoDaSessao>) {
  const repositorios = criarRepositoriosLocais(localStorage);
  const local = criarAcessoLocal(repositorios);
  const acesso = { ...local, estado: async (caminho?: string) => ({ ...(await local.estado(caminho)), ...plataforma }) };
  return renderizarApp(rota, { repositorios, acesso });
}
async function entrar(u: ReturnType<typeof userEvent.setup>) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'Content-Type': 'application/json' } });
function servidor({ semAvisos = false } = {}) {
  return vi.fn(async (endereco: string) => {
    const caminho = endereco.split('?')[0];
    if (caminho === '/api/plataforma/buffets')
      return json({
        buffets: [
          { id: 'r3', nome: 'Regra 3', situacao: 'ativo', subdominios: ['regra3'], protegido: true },
          { id: 'b1', nome: 'Buffet Bela', situacao: 'ativo', subdominios: ['bela'] },
          { id: 'b2', nome: 'Casa Doce', situacao: 'suspenso', subdominios: ['casa-doce'] },
          { id: 'b3', nome: 'Festa Boa', situacao: 'em exclusao', subdominios: ['festa-boa'] },
        ],
        dominio: null,
      });
    if (caminho === '/api/plataforma/avisos')
      return json({ avisos: semAvisos ? [] : [{ id: 'a1', tipo: 'aviso', titulo: 'Fotos novas', texto: 'Texto', em: '2026-11-11T13:00:00.000Z', paraTodos: true }] });
    if (caminho === '/api/plataforma/novidades')
      return json({
        entradas: [{ id: 'e1', tipo: 'produto-novo', item: 'produto', itemId: 'p1', nome: 'Torta', dia: '2026-11-11', em: '2026-11-11T12:00:00.000Z' }],
        // a contagem do Início (11/11/2026): só as do sistema dos últimos 30 dias, ainda não compartilhadas (s2)
        sistema: [
          { id: 's1', data: '2026-11-09', titulo: 'Novidade', texto: 'Texto', compartilhado: { em: '2026-11-09T12:00:00.000Z', buffets: 2, avisoId: 'x' } },
          { id: 's2', data: '2026-11-10', titulo: 'Outra novidade', texto: 'Texto' },
          { id: 's0', data: '2026-09-01', titulo: 'Antiga', texto: 'Texto' },
        ],
      });
    // a lista da gestão (12/11/2026): da biblioteca dos modelos
    if (caminho === '/api/nossos-modelos' || caminho === '/api/plataforma/biblioteca/modelos')
      return json({
        regra3: true,
        produtos: [{ id: 'p1', nome: 'Torta', categoria: 'Tortas', natal: true, noBuffet: false }, { id: 'p2', nome: 'Bolo', categoria: 'Bolos', natal: false, noBuffet: false }],
        receitas: [{ id: 'r1', titulo: 'Creme', categoria: 'Bases', noBuffet: false, oferecida: true }, { id: 'r2', titulo: 'Massa', categoria: 'Bases', noBuffet: false, oferecida: false }],
        eventos: [{ id: 'natal', nome: 'Natal', produtos: ['p1'] }],
      });
    if (caminho === '/api/caixa-de-entrada') return json({ festaSalva: [], meuBuffet: [], naoLidas: 0, regra3: true });
    return json({ erro: 'Endereço não encontrado' }, 404);
  });
}

describe('Administração geral nas telas', () => {
  beforeEach(() => vi.stubGlobal('fetch', servidor()));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('o Início: o rótulo no topo, o menu no alto e os cartões com o que já existe (o Regra 3 não conta como loja)', async () => {
    vi.spyOn(relogio, 'agora').mockReturnValue(new Date('2026-11-11T12:00:00.000Z'));
    const u = userEvent.setup();
    montar('/adm/geral', { outrosBuffets: true });
    await entrar(u);
    expect(await screen.findByRole('heading', { name: 'Administração geral', level: 1 })).toBeInTheDocument();
    const menu = within(screen.getByRole('navigation', { name: 'Administração geral' }));
    // as Novidades ficam dentro de Avisos (13/11/2026); o menu fica no topo, na mesma linha do logo
    expect(menu.getAllByRole('link').map((l) => l.textContent)).toEqual(['Início', 'Lojas', 'Avisos', 'Modelos', 'Loja Regra 3']);
    expect(within(screen.getByRole('banner')).getByRole('navigation', { name: 'Administração geral' })).toBeInTheDocument();
    expect(menu.getByRole('link', { name: 'Início' })).toHaveAttribute('aria-current', 'page');
    // sem o menu da loja (o da esquerda)
    expect(screen.queryByRole('navigation', { name: 'Áreas da administração' })).toBeNull();
    const lojas = within(screen.getByRole('region', { name: 'Lojas' }));
    await waitFor(() => expect(lojas.getByText('Ativas').previousSibling).toHaveTextContent('1'));
    expect(lojas.getByText('Suspensas').previousSibling).toHaveTextContent('1');
    expect(lojas.getByText('Em exclusão').previousSibling).toHaveTextContent('1');
    expect(lojas.getByRole('link', { name: 'Nova loja' })).toHaveAttribute('href', '/adm/geral/lojas?nova=1');
    expect(within(screen.getByRole('region', { name: 'Últimos avisos enviados' })).getByText('Fotos novas')).toBeInTheDocument();
    const novidades = within(screen.getByRole('region', { name: 'Novidades para compartilhar' }));
    expect(await novidades.findByText('ainda não compartilhada')).toBeInTheDocument();
    expect(novidades.getByRole('link', { name: 'Novidades para compartilhar' })).toHaveAttribute('href', '/adm/geral/avisos?aba=novidades');
    const modelos = within(screen.getByRole('region', { name: 'Modelos' }));
    await waitFor(() => expect(modelos.getByText('produtos').previousSibling).toHaveTextContent('2'));
    expect(modelos.getByText('receita oferecida').previousSibling).toHaveTextContent('1');
    expect(modelos.getByText('evento').previousSibling).toHaveTextContent('1');
    // a loja Regra 3 fica só no menu do alto (12/11/2026): sem o cartão no Início
    expect(screen.queryByRole('region', { name: 'Loja Regra 3' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Abrir a loja de testes' })).toBeNull();
    expect(menu.getByRole('link', { name: 'Loja Regra 3' })).toHaveAttribute('href', '/adm/pedidos');
  });

  it('Avisos (13/11/2026): uma aba só com as duas partes, Avisos e Novidades; o endereço antigo das Novidades leva à parte dela', async () => {
    vi.spyOn(relogio, 'agora').mockReturnValue(new Date('2026-11-11T12:00:00.000Z'));
    const u = userEvent.setup();
    montar('/adm/geral/novidades', { outrosBuffets: true });
    await entrar(u);
    expect(await screen.findByRole('heading', { name: 'Avisos', level: 1 })).toBeInTheDocument();
    const menu = within(screen.getByRole('navigation', { name: 'Administração geral' }));
    expect(menu.getByRole('link', { name: 'Avisos' })).toHaveAttribute('aria-current', 'page');
    const partes = within(screen.getByRole('tablist', { name: 'Avisos' }));
    expect(partes.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Avisos', 'Novidades']);
    expect(partes.getByRole('tab', { name: 'Novidades' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('list', { name: 'Novidades Festa salva' })).toBeInTheDocument();
    await u.click(partes.getByRole('tab', { name: 'Avisos' }));
    expect(await screen.findByRole('heading', { name: 'Novo aviso' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Avisos enviados' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Novidades Festa salva' })).toBeNull();
  });

  it('sem avisos e tudo compartilhado: os textos de vazio', async () => {
    vi.stubGlobal('fetch', servidor({ semAvisos: true }));
    const u = userEvent.setup();
    montar('/adm/geral', { outrosBuffets: true });
    await entrar(u);
    expect(await screen.findByText('Nenhum aviso enviado.')).toBeInTheDocument();
  });

  it('Modelos festa salva (12/11/2026): a lista das cinco partes, cada uma abre a página dela; nada leva para dentro da loja Regra 3', async () => {
    registrarBibliotecaLocal(() => ({ repositorios: soDaBiblioteca(criarRepositoriosLocais(memoria())), excluir: async () => undefined }));
    const u = userEvent.setup();
    montar('/adm/geral/modelos', { outrosBuffets: true });
    await entrar(u);
    await screen.findByRole('heading', { name: 'Modelos festa salva', level: 1 });
    const lista = within(screen.getByRole('list', { name: 'Modelos festa salva' }));
    const linhas = lista.getAllByRole('link');
    expect(linhas.map((l) => l.getAttribute('href'))).toEqual(['insumos', 'produtos', 'receitas', 'embalagens', 'eventos'].map((t) => `/adm/geral/modelos/${t}`));
    expect(linhas.map((l) => l.querySelector('.font-semibold')?.textContent)).toEqual(['Insumos', 'Produtos', 'Receitas', 'Embalagens', 'Eventos']);
    await waitFor(() => expect(lista.getByText('1 evento')).toBeInTheDocument());
    expect(screen.queryByRole('link', { name: 'Novo produto' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Nova receita' })).toBeNull();
  });

  it('o ADM do Regra 3 que não é da plataforma vai para o ADM da loja', async () => {
    const u = userEvent.setup();
    montar('/adm/geral', {});
    await entrar(u);
    expect(await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 })).toBeInTheDocument();
    expect(screen.queryByText('Administração geral')).toBeNull();
  });

  it('na Loja de Testes: no topo o selo, o nome e "Voltar à administração geral"; a moldura; no celular, a pílula', async () => {
    const u = userEvent.setup();
    montar('/adm/pedidos', { outrosBuffets: true });
    await entrar(u);
    await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
    const topo = within(screen.getByRole('banner'));
    const onde = topo.getByRole('status');
    expect(onde).toHaveTextContent('Administração geral');
    expect(onde).toHaveTextContent('Loja Regra 3');
    expect(onde).not.toHaveTextContent('Loja de Testes');
    // o fundo amarelo bem claro só na loja Regra 3 (12/11/2026), para não confundir com as outras lojas
    expect(onde).toHaveClass('bg-geral-regra3');
    expect(topo.getByRole('link', { name: 'Voltar à administração geral' })).toHaveAttribute('href', '/adm/geral');
    // por último no topo, depois de todos os ícones (13/11/2026)
    const acoes = document.querySelector('[data-acoes-do-topo]')!;
    expect(acoes.lastElementChild).toHaveTextContent('Voltar à administração geral');
    expect(within(acoes as HTMLElement).getByRole('button', { name: 'Sair' }).compareDocumentPosition(topo.getByRole('link', { name: 'Voltar à administração geral' }))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(document.querySelector('[data-moldura-da-plataforma]')).not.toBeNull();
    // o cartão flutuante saiu (cobria o menu): no celular, só a pílula, fora do menu
    expect(screen.queryByText('Administrando como Festa salva')).toBeNull();
    const regiao = screen.getByRole('region', { name: 'Loja Regra 3' });
    expect(regiao).toHaveClass('bg-geral-regra3');
    const pilula = within(regiao);
    expect(pilula.getByRole('link', { name: 'Voltar à administração geral' })).toHaveTextContent('Voltar');
    // nada embaixo do topo: as barras que acompanham a rolagem ficam logo abaixo dele
    expect(document.documentElement.style.getPropertyValue('--altura-do-aviso')).toBe('');
  });

  it('esta aba dentro de outra loja: abrir a Administração geral sai da loja primeiro e mostra o painel (nunca o ADM da loja)', async () => {
    const pedidos: string[] = [];
    const base = servidor();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (endereco: string) => {
        pedidos.push(endereco);
        if (endereco === '/api/plataforma/sair') return json({ saiu: true, voltar: '/regra3/adm/geral/lojas' });
        return base(endereco);
      }),
    );
    const recarregar = vi.fn();
    vi.stubGlobal('location', { ...window.location, pathname: '/adm/geral', reload: recarregar, assign: vi.fn() });
    const u = userEvent.setup();
    montar('/adm/geral', { dentroDoBuffet: { id: 'b1', nome: 'Buffet Bela' } });
    await entrar(u);
    await waitFor(() => expect(pedidos).toContain('/api/plataforma/sair'));
    // a página de novo, já fora da loja (o servidor volta a dizer que é a administradora da plataforma)
    await waitFor(() => expect(recarregar).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { name: 'Todos os pedidos', level: 1 })).toBeNull();
  });

  it('o logo dentro da Administração geral leva ao Início dela', () => {
    expect(inicioDaTela('/adm/geral/lojas')).toBe('/adm/geral');
    expect(inicioDaTela('/regra3/adm/geral')).toBe('/adm/geral');
    expect(inicioDaTela('/adm/produtos')).toBe('/adm/pedidos');
  });
});
