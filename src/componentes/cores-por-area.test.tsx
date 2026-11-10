import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { aplicarConjunto, ID_DO_ESTILO_DA_IDENTIDADE } from '@/componentes/identidade-visual';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { usarAreaDoTema } from '@/lib/tema';
import { renderizarApp } from '../../testes/renderizar';

/**
 * Uma identidade visual só (pedido da dona de 10/11/2026: "NÃO separar a identidade visual da vitrine da identidade
 * visual do sistema"): o mesmo conjunto pinta as páginas dos clientes, o ADM, a cozinha e o entregador. O conjunto do
 * sistema que algum buffet gravou enquanto as partes estavam separadas é ignorado.
 */
const estilo = () => document.getElementById(ID_DO_ESTILO_DA_IDENTIDADE);
afterEach(() => {
  cleanup();
  estilo()?.remove();
  usarAreaDoTema('cliente');
});

describe('as cores são as mesmas em todas as partes', () => {
  it('aplicarConjunto pinta todas as áreas com o mesmo conjunto, mesmo com um conjunto do sistema guardado', () => {
    const identidade = { conjunto: 'vinho', conjuntoDoSistema: 'roxo' };
    for (const area of ['cliente', 'adm', 'cozinha', 'entregador'] as const) {
      usarAreaDoTema(area);
      aplicarConjunto(identidade);
      expect(estilo()?.dataset.conjunto).toBe('vinho');
    }
  });

  it('no app: a vitrine e o ADM abrem com o mesmo conjunto', async () => {
    localStorage.setItem('encomendas:identidade-visual', JSON.stringify({ conjunto: 'vinho', conjuntoDoSistema: 'azul-petroleo' }));
    const repositorios = criarRepositoriosLocais(localStorage);
    renderizarApp('/', { repositorios });
    await waitFor(() => expect(estilo()?.dataset.conjunto).toBe('vinho'));
    cleanup();
    renderizarApp('/adm/pedidos', { repositorios });
    await waitFor(() => expect(estilo()?.dataset.conjunto).toBe('vinho'));
  });
});
