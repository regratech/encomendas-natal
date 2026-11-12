/**
 * A entrada suave (12/11/2026): os produtos que já estão na tela ao abrir a página aparecem sem esperar a rolagem,
 * mesmo quando o observador não avisa; os de baixo continuam esperando o observador.
 */
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let aviso: IntersectionObserverCallback = () => undefined;
class ObservadorMudo {
  constructor(f: IntersectionObserverCallback) {
    aviso = f;
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

async function produto(topo: number) {
  // o módulo guarda um observador só para a página: cada teste começa com um novo
  vi.resetModules();
  const { useEntradaSuave } = await import('./entrada-suave');
  function Produto() {
    const s = useEntradaSuave<HTMLDivElement>(0);
    return <div ref={s.ref} data-testid="produto" data-surgir={s['data-surgir']} className={s.className} />;
  }
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: topo, bottom: topo + 100, left: 0, right: 100, width: 100, height: 100, x: 0, y: topo, toJSON: () => ({}) });
  render(<Produto />);
  return screen.getByTestId('produto');
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IntersectionObserver', ObservadorMudo);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('entrada suave', () => {
  it('o produto que já está na tela aparece sozinho, sem o observador avisar e sem rolar', async () => {
    const el = await produto(200);
    await act(async () => {
      vi.advanceTimersByTime(50);
    });
    expect(el).toHaveAttribute('data-surgir', 'visto');
    // o começo da animação só vale com motion-safe: quem pede menos movimento nunca fica com o produto apagado
    expect(el.className).not.toMatch(/(^|\s)opacity-0/);
  });

  it('o produto abaixo da tela espera; a garantia não o mostra antes da hora e o observador mostra ao rolar', async () => {
    const el = await produto(5000);
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(el).toHaveAttribute('data-surgir', 'esperando');
    expect(el).toHaveClass('motion-safe:opacity-0');
    await act(async () => aviso([{ target: el, isIntersecting: true } as unknown as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(el).toHaveAttribute('data-surgir', 'visto');
  });
});
