/**
 * O título e o ícone da aba do navegador (pedido da dona de 10/11/2026): em cada buffet, o nome dele e o logo dele (sem
 * logo, a primeira letra na cor do buffet); trocam sozinhos quando a configuração ou a identidade são relidas. O Regra 3
 * fica como sempre; a raiz sem buffet, "Festa salva".
 */
import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { acessoLocal, type Acesso, type EstadoDaSessao } from '@/autenticacao/acesso';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

function naAba(caminho: string) {
  window.history.replaceState(null, '', caminho);
}
afterEach(() => {
  window.history.replaceState(null, '', '/');
  document.head.querySelector('link[data-icone-do-buffet]')?.remove();
  document.title = 'Regra 3';
});

const comAdmEntrado = () => localStorage.setItem('encomendas:sessao-adm', '1');
const icone = () => document.head.querySelector<HTMLLinkElement>('link[rel="icon"][data-icone-do-buffet]');
const LOGO = `data:image/png;base64,${'A'.repeat(40)}`;

async function comNome(nome: string): Promise<Repositorios> {
  const repos = criarRepositoriosLocais(localStorage);
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11999990000', nomeOficial: nome });
  return repos;
}
const novasConsultas = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

describe('a aba do navegador', () => {
  it('no ADM de outro buffet sem logo: o nome do buffet e a primeira letra; trocar o nome troca a aba sem recarregar', async () => {
    comAdmEntrado();
    naAba('/fulano/adm/pedidos');
    const repos = await comNome('Casa da Bia');
    const consultas = novasConsultas();
    renderizarApp('/adm/pedidos', { repositorios: repos, consultas });
    await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
    await waitFor(() => expect(document.title).toBe('Casa da Bia'));
    const href = icone()!.getAttribute('href')!;
    expect(href.startsWith('data:image/svg+xml,')).toBe(true);
    expect(decodeURIComponent(href)).toContain('>C</text>');

    await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11999990000', nomeOficial: 'Ateliê Doce' });
    await consultas.invalidateQueries({ queryKey: ['configuracao'] });
    await waitFor(() => expect(document.title).toBe('Ateliê Doce'));
    expect(decodeURIComponent(icone()!.getAttribute('href')!)).toContain('>A</text>');
  });

  it('na vitrine de outro buffet com logo: o logo de fundo claro vira o ícone; o logo novo troca o ícone', async () => {
    naAba('/buffet-da-bia/');
    const repos = await comNome('Casa da Bia');
    await repos.identidade.salvar({ conjunto: 'ocre', logo: LOGO });
    const consultas = novasConsultas();
    renderizarApp('/', { repositorios: repos, consultas });
    await waitFor(() => expect(document.title).toBe('Casa da Bia'));
    await waitFor(() => expect(icone()?.getAttribute('href')).toMatch(/logo-do-buffet\?v=/));
    const antes = icone()!.getAttribute('href');

    await repos.identidade.salvar({ conjunto: 'ocre', logo: `data:image/png;base64,${'B'.repeat(40)}` });
    await consultas.invalidateQueries({ queryKey: ['identidade-visual'] });
    await waitFor(() => expect(icone()!.getAttribute('href')).not.toBe(antes));
    expect(icone()!.getAttribute('href')).toMatch(/logo-do-buffet\?v=/);
  });

  it('só com o logo de fundo escuro: ele vira o ícone', async () => {
    naAba('/buffet-da-bia/');
    const repos = await comNome('Casa da Bia');
    await repos.identidade.salvar({ conjunto: 'ocre', logoEscuro: LOGO });
    renderizarApp('/', { repositorios: repos });
    await waitFor(() => expect(icone()?.getAttribute('href')).toMatch(/logo-escuro-do-buffet\?v=/));
  });

  it('no Regra 3: "Regra 3" e nenhum ícone posto pelo app (como sempre)', async () => {
    comAdmEntrado();
    const repos = await comNome('Outro nome');
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
    expect(document.title).toBe('Regra 3');
    expect(icone()).toBeNull();
  });

  it('na raiz sem buffet (o entrar geral): "Festa salva", sem ícone', async () => {
    const repositorios = criarRepositoriosLocais(localStorage);
    const estado: EstadoDaSessao = { adm: false, equipe: null, cliente: null, raiz: true };
    const acesso: Acesso = { ...acessoLocal(repositorios), imediato: () => ({ adm: false, esperarEquipe: false, raiz: true }), estado: async () => estado };
    renderizarApp('/', { acesso, repositorios });
    await screen.findByText('Acesso dos administradores dos buffets.');
    await waitFor(() => expect(document.title).toBe('Festa salva'));
    expect(icone()).toBeNull();
  });
});
