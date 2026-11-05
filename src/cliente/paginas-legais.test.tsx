import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { acessoLocal, type Acesso, type EstadoDaSessao } from '@/autenticacao/acesso';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

/** As páginas de privacidade e de termos (05/11/2026): públicas, na raiz, sem nenhuma chamada à API. */
function naRaizSemApi() {
  const base = criarRepositoriosLocais(localStorage);
  const falha = vi.fn(() => {
    throw new Error('a página pública não pode chamar a API');
  });
  // pegar um repositório é livre; chamar qualquer método dele falha
  const repositorios = new Proxy(base, {
    get: (alvo, nome) => {
      const repositorio = Reflect.get(alvo, nome);
      if (typeof repositorio !== 'object' || repositorio === null) return repositorio;
      return new Proxy(repositorio, { get: (r, metodo) => (typeof Reflect.get(r, metodo) === 'function' ? falha : Reflect.get(r, metodo)) });
    },
  }) as unknown as Repositorios;
  const estado: EstadoDaSessao = { adm: false, equipe: null, cliente: null, raiz: true };
  const acesso: Acesso = { ...acessoLocal(base), imediato: () => ({ adm: false, esperarEquipe: false, raiz: true }), estado: async () => estado };
  return { acesso, repositorios, falha };
}

describe('as páginas legais na raiz', () => {
  it('/privacidade mostra o título e o texto, e leva aos termos', async () => {
    const { acesso, repositorios, falha } = naRaizSemApi();
    renderizarApp('/privacidade', { acesso, repositorios });
    expect(await screen.findByRole('heading', { name: 'Política de privacidade' })).toBeInTheDocument();
    expect(screen.getByText(/Não vendemos os seus dados\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Termos de serviço' })).toHaveAttribute('href', '/termos');
    await new Promise((r) => setTimeout(r, 50));
    expect(falha).not.toHaveBeenCalled();
  });

  it('/termos mostra o título e o texto, e leva à privacidade', async () => {
    const { acesso, repositorios, falha } = naRaizSemApi();
    renderizarApp('/termos', { acesso, repositorios });
    expect(await screen.findByRole('heading', { name: 'Termos de serviço' })).toBeInTheDocument();
    expect(screen.getByText(/A encomenda é um acordo entre você e o buffet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'menu.festasalva.com.br/privacidade' })).toHaveAttribute('href', '/privacidade');
    await new Promise((r) => setTimeout(r, 50));
    expect(falha).not.toHaveBeenCalled();
  });
});
