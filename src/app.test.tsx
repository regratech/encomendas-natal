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
});
