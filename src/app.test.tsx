import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { entrarComoCliente } from '../testes/cliente';
import { renderizarApp } from '../testes/renderizar';

describe('rotas', () => {
  it('a loja mostra só a logo no topo (sem "Encomendas de Natal" nem o selo Administração) e um título oculto "Produtos"', async () => {
    await entrarComoCliente(); // com a conta, como quem já entrou (a vitrine também abre sem login desde 03/11/2026)
    renderizarApp('/');
    const titulo = await screen.findByRole('heading', { name: 'Produtos', level: 1 });
    expect(titulo).toHaveClass('sr-only');
    expect(screen.queryByText(/Encomendas de Natal/)).not.toBeInTheDocument();
    expect(screen.queryByText('Administração')).not.toBeInTheDocument();
  });
  it('03/11/2026: a vitrine abre sem login; a conta só é pedida ao finalizar (e a página de entrar volta para lá)', async () => {
    const { unmount } = renderizarApp('/');
    await screen.findByText('Beef Wellington');
    expect(screen.queryByRole('heading', { name: 'Entrar' })).not.toBeInTheDocument();
    unmount();
    renderizarApp('/finalizar');
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Criar conta' })[0]).toHaveAttribute('href', '/criar-conta?voltar=%2Ffinalizar');
  });
  it('o ADM mostra só a logo no topo: sem o selo "Administração" e sem "Encomendas de Natal"', () => {
    renderizarApp('/adm');
    expect(screen.getByAltText('Regra 3')).toBeInTheDocument();
    expect(screen.queryByText('Administração')).not.toBeInTheDocument();
    expect(screen.queryByText(/Encomendas de Natal/)).not.toBeInTheDocument();
  });
  it('o título da aba do navegador é "Regra 3"', () => {
    const html = readFileSync('index.html', 'utf8'); // os testes rodam na raiz do projeto
    expect(html).toMatch(/<title>Regra 3<\/title>/);
  });
  it('a logo leva ao início de quem está usando: sem ninguém dentro, a loja; com o administrador, "/adm/pedidos"', async () => {
    const { unmount } = renderizarApp('/meus-pedidos');
    expect(screen.getByAltText('Regra 3').closest('a')).toHaveAttribute('href', '/');
    unmount();
    localStorage.setItem('encomendas:sessao-adm', '1');
    renderizarApp('/adm/produtos');
    await waitFor(() => expect(screen.getAllByAltText('Regra 3')[0].closest('a')).toHaveAttribute('href', '/adm/pedidos'));
  });
  it('só a página Entregas corta o excesso lateral; as outras páginas do ADM não', () => {
    const { container, unmount } = renderizarApp('/adm/pedidos');
    expect(container.querySelector('.overflow-x-clip')).toBeNull();
    unmount();
    const entregas = renderizarApp('/adm/entregas');
    expect(entregas.container.querySelector('.overflow-x-clip')).not.toBeNull();
  });
  it('a logo da Regra 3 está no topo da loja e do ADM, com a versão clara para o modo escuro', async () => {
    await entrarComoCliente();
    const { unmount } = renderizarApp('/');
    const logo = await screen.findByAltText('Regra 3');
    expect(logo).toHaveAttribute('src', '/logo-regra3-escuro.png');
    // o Modo Escuro (pelo botão do sol/lua, não pelo tema do aparelho) troca para a versão clara
    await userEvent.setup().click(screen.getByRole('button', { name: 'Mudar para o modo escuro' }));
    expect(screen.getByAltText('Regra 3')).toHaveAttribute('src', '/logo-regra3-claro.png');
    expect(screen.queryByText('R3')).not.toBeInTheDocument();
    unmount();
    renderizarApp('/adm');
    expect(screen.getAllByAltText('Regra 3').length).toBeGreaterThanOrEqual(1);
  });
});
