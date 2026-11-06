import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarAcessoRemoto, criarRepositoriosRemotos } from '@/dados/remotos';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { CABECALHO_DA_ABA, CABECALHO_DA_AREA } from '@/dominio/destinos';
import { criarArmazenamento } from '../../server/armazenamento';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from '../../server/buffets';
import { criarAppDeTeste } from '../../testes/autenticacao-falsa';
import { navegador } from '../../testes/navegador';
import { renderizarApp } from '../../testes/renderizar';

/**
 * A vitrine do Regra 3 fechada (isolamento, 06/11/2026): na tela, quem não é administrador entrado e abre
 * `/regra3/…` vai para a página de entrar geral dos administradores, na raiz do site (a página inteira troca). O
 * roteador de produção usa o nome da loja como `basename`; aqui o endereço do navegador é `/regra3/…` e o roteador de
 * memória recebe só o resto.
 */

const assign = vi.fn();
const ORIGEM = window.location.origin;
/** O navegador num endereço (o `assign` falso guarda a troca da página inteira). */
const abrirEm = (pathname: string) => vi.stubGlobal('location', { ...window.location, origin: ORIGEM, assign, pathname });
beforeEach(() => assign.mockReset());
afterEach(() => vi.unstubAllGlobals());

const primeiroProduto = PRODUTOS_DA_PLANILHA[0].nome;

describe('a vitrine do Regra 3, na tela', () => {
  it.each(['/', '/sacola', '/finalizar', '/meus-pedidos', '/criar-conta', '/entrar'])(
    'sem o ADM, %s leva à página de entrar geral, na raiz',
    async (rota) => {
      abrirEm(`/regra3${rota === '/' ? '' : rota}`);
      renderizarApp(rota);
      await waitFor(() => expect(assign).toHaveBeenCalledWith(`${ORIGEM}/`));
      expect(screen.queryByText(primeiroProduto)).toBeNull();
      // nunca a página de entrar do cliente (Criar conta e Google não levam a nada no Regra 3)
      expect(screen.queryByLabelText('Senha')).toBeNull();
    },
  );

  it.each(['/recuperar-senha', '/criar-senha'])('a página %s continua abrindo', async (rota) => {
    abrirEm(`/regra3${rota}`);
    renderizarApp(rota);
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });

  it('sem o ADM, a página da senha não pede o catálogo (o servidor recusaria)', async () => {
    abrirEm('/regra3/recuperar-senha');
    const repositorios = criarRepositoriosLocais(localStorage);
    const listar = vi.spyOn(repositorios.produtos, 'listar');
    const embalagens = vi.spyOn(repositorios.embalagens, 'listar');
    renderizarApp('/recuperar-senha', { repositorios });
    expect(await screen.findByLabelText('E-mail')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 50));
    expect(listar).not.toHaveBeenCalled();
    expect(embalagens).not.toHaveBeenCalled();
  });

  it('o administrador entrado vê a vitrine', async () => {
    localStorage.setItem('encomendas:sessao-adm', '1');
    abrirEm('/regra3');
    renderizarApp('/');
    expect(await screen.findByText(primeiroProduto)).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });

  it('nos outros buffets nada muda', async () => {
    abrirEm('/fulano/');
    renderizarApp('/');
    expect(await screen.findByText(primeiroProduto)).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });

  it('fora de /regra3 (a raiz local dos testes) nada muda', async () => {
    renderizarApp('/');
    expect(await screen.findByText(primeiroProduto)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByLabelText('Senha')).toBeNull());
  });
});

/**
 * Pelo servidor de verdade (com a vitrine do Regra 3 fechada): as sessões são por aba e a aba nova da vitrine é da área
 * do cliente. "Sua vitrine › Abrir" (ou o endereço digitado numa aba nova) passa a usar o administrador aberto em outra
 * aba deste navegador, como uma aba nova do ADM; sem nenhum aberto, vai para a página de entrar geral.
 */
describe('a vitrine do Regra 3 numa aba nova, pelo servidor', () => {
  afterEach(() => sessionStorage.clear());

  function servidor() {
    const armazenamento = criarArmazenamento();
    armazenamento.setItem('encomendas:produtos', JSON.stringify(PRODUTOS_DA_PLANILHA));
    armazenamento.setItem('encomendas:descricoes-semeadas', 'true');
    const app = criarAppDeTeste(armazenamento, {
      vitrineDoRegra3SoParaAdministradores: true,
      buffets: { catalogo: criarCatalogoNaMemoria([{ id: REGRA_3, subdominio: 'regra3' }]), configuracao: configuracaoDosEnderecos({ NODE_ENV: 'production' }) },
    });
    // o endereço principal com a barra do Regra 3, como no ar
    const n = navegador({ request: (e: string, o?: RequestInit) => app.request(`http://menu.festasalva.com.br/regra3${e}`, o) });
    /** A dona entra numa aba do ADM (outra vaga deste navegador). */
    const entrarNaAbaDoAdm = async (vaga: string) => {
      const r = await n.buscar('/api/sessao/entrar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', [CABECALHO_DA_ABA]: vaga, [CABECALHO_DA_AREA]: 'adm' },
        body: JSON.stringify({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha }),
      });
      expect(r.status).toBe(200);
    };
    const pedidos: string[] = [];
    const buscar = (endereco: string, opcoes?: RequestInit) => {
      if (endereco === '/api/repositorio') pedidos.push((JSON.parse(String(opcoes?.body)) as { grupo: string }).grupo);
      return n.buscar(endereco, opcoes);
    };
    const abrirAbaNova = () => {
      abrirEm('/regra3');
      return renderizarApp('/', { repositorios: criarRepositoriosRemotos('/api', buscar), acesso: criarAcessoRemoto('/api', buscar) });
    };
    return { entrarNaAbaDoAdm, abrirAbaNova, pedidos };
  }

  it.each([1, 2])('com %i aba(s) do ADM aberta(s), a aba nova mostra a vitrine (sem ir para o ADM)', async (abas) => {
    const s = servidor();
    for (let i = 1; i <= abas; i++) await s.entrarNaAbaDoAdm(`aba-adm-${i}`);
    s.abrirAbaNova();
    expect(await screen.findByText(primeiroProduto, undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });

  it('sem administrador aberto no navegador, vai para a página de entrar geral e não pede o catálogo', async () => {
    const s = servidor();
    s.abrirAbaNova();
    await waitFor(() => expect(assign).toHaveBeenCalledWith(`${ORIGEM}/`), { timeout: 3000 });
    expect(screen.queryByText(primeiroProduto)).toBeNull();
    expect(s.pedidos.filter((g) => g !== 'identidade')).toEqual([]);
  });
});
