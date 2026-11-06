import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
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
