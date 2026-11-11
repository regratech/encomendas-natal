import { act, render, screen } from '@testing-library/react';
import { Suspense } from 'react';
import { describe, expect, it } from 'vitest';
import { MENSAGEM_DO_PEDACO, pedacoDoCodigo } from './pedaco-do-codigo';

const Tela = ({ texto }: { texto: string }) => <p>{texto}</p>;

describe('pedaço do código carregado só quando a tela aparece', () => {
  it('enquanto baixa, mostra a espera; depois, a tela', async () => {
    let chegar!: (m: { Tela: typeof Tela }) => void;
    const pedaco = pedacoDoCodigo(() => new Promise<{ Tela: typeof Tela }>((r) => (chegar = r)));
    const Componente = pedaco.componente((m) => m.Tela);
    render(
      <Suspense fallback={<p>Carregando…</p>}>
        <Componente texto="Pronta" />
      </Suspense>,
    );
    expect(screen.getByText('Carregando…')).toBeInTheDocument();
    await act(async () => chegar({ Tela }));
    expect(await screen.findByText('Pronta')).toBeInTheDocument();
  });

  it('já baixado, aparece na hora (sem passar pela espera)', async () => {
    let vezes = 0;
    const pedaco = pedacoDoCodigo(async () => (vezes++, { Tela }));
    await pedaco.carregar();
    await pedaco.carregar();
    const Componente = pedaco.componente((m) => m.Tela);
    render(
      <Suspense fallback={<p>Carregando…</p>}>
        <Componente texto="Na hora" />
      </Suspense>,
    );
    expect(screen.getByText('Na hora')).toBeInTheDocument();
    expect(vezes).toBe(1);
  });

  it('sem conseguir baixar, avisa com "Tentar novamente" (e a próxima tentativa baixa de novo)', async () => {
    let vezes = 0;
    const pedaco = pedacoDoCodigo(async () => {
      vezes++;
      throw new Error('sem rede');
    });
    const Componente = pedaco.componente(() => Tela);
    render(
      <Suspense fallback={<p>Carregando…</p>}>
        <Componente texto="Nunca" />
      </Suspense>,
    );
    expect(await screen.findByText(MENSAGEM_DO_PEDACO)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument();
    await expect(pedaco.carregar()).rejects.toThrow('sem rede');
    expect(vezes).toBe(2);
  });
});
