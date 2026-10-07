import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderizarApp } from '../testes/renderizar';

describe('rotas', () => {
  it('a loja não mostra o selo Administração', () => {
    renderizarApp('/');
    expect(screen.getByRole('heading', { name: 'Encomendas de Natal' })).toBeInTheDocument();
    expect(screen.queryByText('Administração')).not.toBeInTheDocument();
  });
  it('o ADM mostra o selo Administração', () => {
    renderizarApp('/adm');
    expect(screen.getByText('Administração')).toBeInTheDocument();
  });
  it('só a página Entregas corta o excesso lateral; as outras páginas do ADM não', () => {
    const { container, unmount } = renderizarApp('/adm/pedidos');
    expect(container.querySelector('.overflow-x-clip')).toBeNull();
    unmount();
    const entregas = renderizarApp('/adm/entregas');
    expect(entregas.container.querySelector('.overflow-x-clip')).not.toBeNull();
  });
  it('a logo da Regra 3 está no topo da loja e do ADM, com a versão clara para o modo escuro', () => {
    const { unmount } = renderizarApp('/');
    const logo = screen.getByAltText('Regra 3');
    expect(logo).toHaveAttribute('src', '/logo-regra3-escuro.png');
    expect(logo.closest('picture')?.querySelector('source')).toHaveAttribute('srcset', '/logo-regra3-claro.png');
    expect(screen.queryByText('R3')).not.toBeInTheDocument();
    unmount();
    renderizarApp('/adm');
    expect(screen.getAllByAltText('Regra 3').length).toBeGreaterThanOrEqual(1);
  });
});
