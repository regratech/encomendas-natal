import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { acessoLocal, type Acesso, type EstadoDaSessao } from '@/autenticacao/acesso';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { entrarComoCliente } from '../../testes/cliente';
import { renderizarApp } from '../../testes/renderizar';

/**
 * Sair do ADM (pedido da dona de 06/11/2026): "quando qualquer adm clica para sair da página de adm precisa voltar para
 * a página de login adm", a de entrar geral na raiz do site (fora da barra da loja). Abrir o ADM sem ter entrado também
 * leva para lá. A cliente que entrou continua indo para a loja dela.
 */

const assign = vi.fn();
const ORIGEM = window.location.origin;

/** O navegador num endereço (o roteador do teste fica sem a barra da loja, como no app). */
const abrirNoNavegador = (pathname: string) => vi.stubGlobal('location', { ...window.location, origin: ORIGEM, assign, pathname });

/** Um acesso na raiz do endereço principal, sem ninguém dentro. */
function acessoDaRaiz(): Acesso {
  const estado: EstadoDaSessao = { adm: false, equipe: null, cliente: null, raiz: true };
  return { ...acessoLocal(criarRepositoriosLocais(localStorage)), imediato: () => ({ adm: false, esperarEquipe: false, raiz: true }), estado: async () => estado };
}

beforeEach(() => assign.mockReset());
afterEach(() => vi.unstubAllGlobals());

describe('Sair do ADM leva à página de entrar geral, na raiz', () => {
  for (const endereco of ['/adm/pedidos', '/regra3/adm/pedidos', '/fulano/adm/pedidos']) {
    it(`em ${endereco}`, async () => {
      localStorage.setItem('encomendas:sessao-adm', '1');
      abrirNoNavegador(endereco);
      const u = userEvent.setup();
      renderizarApp('/adm/pedidos');
      await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
      await u.click(screen.getByRole('button', { name: 'Sair' }));
      await waitFor(() => expect(assign).toHaveBeenCalledWith(`${ORIGEM}/`));
      expect(assign).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem('encomendas:sessao-adm')).toBeNull();
      // nunca a página de entrar do cliente da loja
      expect(screen.queryByRole('heading', { name: 'Entrar' })).toBeNull();
    });
  }

  it('com mudanças não salvas, pergunta antes (o mesmo aviso de sempre)', async () => {
    localStorage.setItem('encomendas:sessao-adm', '1');
    abrirNoNavegador('/regra3/adm/produtos/torta-mousse-de-alho-poro');
    const u = userEvent.setup();
    renderizarApp('/adm/produtos/torta-mousse-de-alho-poro');
    const campo = await screen.findByLabelText('% de venda');
    await u.clear(campo);
    await u.type(campo, '75');
    await u.click(screen.getByRole('button', { name: 'Sair' }));
    const aviso = await screen.findByRole('alertdialog', { name: 'Deseja sair sem salvar?' });
    expect(assign).not.toHaveBeenCalled();
    await u.click(within(aviso).getByRole('button', { name: 'Sair sem salvar' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith(`${ORIGEM}/`));
  });
});

describe('o ADM sem ter entrado leva à página de entrar geral, na raiz', () => {
  it('em /fulano/adm e /regra3/adm: a raiz, sem voltar', async () => {
    for (const nome of ['fulano', 'regra3']) {
      abrirNoNavegador(`/${nome}/adm/pedidos`);
      const tela = renderizarApp('/adm/pedidos');
      await waitFor(() => expect(assign).toHaveBeenCalledWith(`${ORIGEM}/`));
      tela.unmount();
      assign.mockReset();
    }
  });

  it('na raiz do endereço principal: a raiz, com o voltar do ADM', async () => {
    abrirNoNavegador('/adm/produtos');
    renderizarApp('/adm/produtos', { acesso: acessoDaRaiz() });
    await waitFor(() => expect(assign).toHaveBeenCalledWith(`${ORIGEM}/?${new URLSearchParams({ voltar: '/adm/produtos' })}`));
  });

  it('a cliente que entrou continua como antes (a página de entrar da loja, que leva à loja dela)', async () => {
    await entrarComoCliente();
    abrirNoNavegador('/fulano/adm/pedidos');
    renderizarApp('/adm/pedidos');
    expect(await screen.findByRole('heading', { name: 'Entrar', level: 1 })).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });
});
