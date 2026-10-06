import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { RotasDoApp } from './app';

describe('rotas', () => {
  it('a loja não mostra o selo Administração', () => {
    render(<MemoryRouter initialEntries={['/']}><RotasDoApp /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Encomendas de Natal' })).toBeInTheDocument();
    expect(screen.queryByText('Administração')).not.toBeInTheDocument();
  });
  it('o ADM mostra o selo Administração', () => {
    render(<MemoryRouter initialEntries={['/adm']}><RotasDoApp /></MemoryRouter>);
    expect(screen.getByText('Administração')).toBeInTheDocument();
  });
});
