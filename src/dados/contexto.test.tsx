import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProvedorDeDados } from './contexto';
import { CHAVE_DA_MIGRACAO } from './migracao';

const resposta = (corpo: unknown) => Promise.resolve(new Response(JSON.stringify(corpo), { status: 200, headers: { 'Content-Type': 'application/json' } }));

function abrir(caminho: string) {
  window.history.pushState({}, '', caminho);
  const consultas = new QueryClient();
  return render(
    <QueryClientProvider client={consultas}>
      <ProvedorDeDados>
        <p>tela aberta</p>
      </ProvedorDeDados>
    </QueryClientProvider>,
  );
}

describe('dados antigos do navegador (migração)', () => {
  let pedidos: string[];
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('encomendas:pedidos', '[]');
    pedidos = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((endereco: string) => {
        pedidos.push(String(endereco));
        return resposta(String(endereco).endsWith('/migrar') ? { importadas: ['encomendas:pedidos'] } : { versao: 1 });
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.pushState({}, '', '/');
    localStorage.clear();
  });

  it('na raiz (Regra 3): envia os dados antigos para /api/migrar e marca como enviados', async () => {
    abrir('/');
    await screen.findByText('tela aberta');
    expect(pedidos).toContain('/api/migrar');
    await waitFor(() => expect(localStorage.getItem(CHAVE_DA_MIGRACAO)).not.toBeNull());
  });

  it('dentro de uma loja (/fulano): nada a migrar, não envia nem marca', async () => {
    abrir('/fulano');
    await screen.findByText('tela aberta');
    expect(pedidos.some((p) => p.endsWith('/migrar'))).toBe(false);
    expect(localStorage.getItem(CHAVE_DA_MIGRACAO)).toBeNull();
  });
});
