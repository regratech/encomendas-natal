import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { acessoLocal, type Acesso, type EstadoDaSessao } from '@/autenticacao/acesso';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

/**
 * Entrar geral (revisão final de 04/11/2026): na raiz do endereço principal sem administrador não há buffet, então a
 * identidade visual não é pedida (antes, cada abertura da página de entrar fazia um pedido recusado ao servidor).
 */
function naRaiz(adm: boolean): { acesso: Acesso; repositorios: Repositorios; obter: ReturnType<typeof vi.fn> } {
  const repositorios = criarRepositoriosLocais(localStorage);
  const obter = vi.fn(() => repositorios.identidade.obter());
  const comEspiao = { ...repositorios, identidade: { ...repositorios.identidade, obter } } as Repositorios;
  const estado: EstadoDaSessao = { adm, equipe: null, cliente: null, raiz: true };
  const acesso: Acesso = { ...acessoLocal(comEspiao), imediato: () => ({ adm, esperarEquipe: false, raiz: true }), estado: async () => estado };
  return { acesso, repositorios: comEspiao, obter };
}

describe('a identidade visual na raiz', () => {
  it('sem administrador: não pede a identidade', async () => {
    const { acesso, repositorios, obter } = naRaiz(false);
    renderizarApp('/', { acesso, repositorios });
    expect(await screen.findByText('Acesso dos administradores dos buffets.')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 50));
    expect(obter).not.toHaveBeenCalled();
  });

  it('com o administrador dentro: pede', async () => {
    const { acesso, repositorios, obter } = naRaiz(true);
    renderizarApp('/adm/configuracoes', { acesso, repositorios });
    await waitFor(() => expect(obter).toHaveBeenCalled());
  });
});
