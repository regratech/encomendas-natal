import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

// 03/11/2026: a vitrine é pública; a sacola de quem não entrou também conhece o catálogo
describe('a sacola de quem não entrou', () => {
  it('tira da sacola guardada o produto esgotado', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const beef = (await repos.produtos.listar()).find((p) => p.id === 'beef-wellington')!;
    await repos.produtos.salvar({ ...beef, ativo: false });
    localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: 'beef-wellington', modo: 'unidades', quantidade: 2 }]));
    renderizarApp('/acompanhar/nao-existe', { repositorios: repos }); // sem a loja montada: só a sacola pede o catálogo
    await waitFor(() => expect(JSON.parse(localStorage.getItem('encomendas:sacola') ?? '[]')).toEqual([]));
  });
});
