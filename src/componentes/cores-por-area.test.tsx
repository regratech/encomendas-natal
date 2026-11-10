import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { aplicarConjunto, ID_DO_ESTILO_DA_IDENTIDADE } from '@/componentes/identidade-visual';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { usarAreaDoTema } from '@/lib/tema';
import { renderizarApp } from '../../testes/renderizar';

/**
 * A identidade visual da vitrine e a do sistema (pedido da dona de 10/11/2026): as páginas dos clientes usam o conjunto
 * da vitrine; o ADM, a cozinha e o entregador, o conjunto do sistema. Uma não mexe na outra.
 */
const estilo = () => document.getElementById(ID_DO_ESTILO_DA_IDENTIDADE);
afterEach(() => {
  cleanup();
  estilo()?.remove();
  usarAreaDoTema('cliente');
});

describe('as cores de cada parte', () => {
  it('aplicarConjunto pinta pela área: a vitrine com o conjunto da vitrine; o resto com o do sistema', () => {
    const identidade = { conjunto: 'vinho', conjuntoDoSistema: 'roxo' };
    aplicarConjunto(identidade, 'cliente');
    expect(estilo()?.dataset.conjunto).toBe('vinho');
    for (const area of ['adm', 'cozinha', 'entregador'] as const) {
      aplicarConjunto(identidade, area);
      expect(estilo()?.dataset.conjunto).toBe('roxo');
    }
    // os buffets de antes, sem conjunto do sistema: o mesmo da vitrine
    aplicarConjunto({ conjunto: 'vinho' }, 'adm');
    expect(estilo()?.dataset.conjunto).toBe('vinho');
  });

  it('no app: a vitrine abre com o conjunto da vitrine e o ADM com o do sistema', async () => {
    const repositorios = criarRepositoriosLocais(localStorage);
    await repositorios.identidade.salvar({ conjunto: 'vinho', conjuntoDoSistema: 'azul-petroleo' });
    renderizarApp('/', { repositorios });
    await waitFor(() => expect(estilo()?.dataset.conjunto).toBe('vinho'));
    cleanup();
    renderizarApp('/adm/pedidos', { repositorios });
    await waitFor(() => expect(estilo()?.dataset.conjunto).toBe('azul-petroleo'));
  });
});
