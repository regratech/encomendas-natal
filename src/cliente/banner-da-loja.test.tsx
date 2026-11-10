import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { MidiaNaTela } from '@/dominio/banner-da-vitrine';
import { BannerDaLoja } from './banner-da-loja';

// o jsdom não toca vídeo: tocar e parar não fazem nada
beforeAll(() => {
  Object.defineProperty(HTMLMediaElement.prototype, 'play', { configurable: true, value: () => Promise.resolve() });
  Object.defineProperty(HTMLMediaElement.prototype, 'pause', { configurable: true, value: () => undefined });
});

const foto = (id: string): MidiaNaTela => ({ id, src: `/api/midia/${id}`, video: false });
const video = (id: string): MidiaNaTela => ({ id, src: `/api/midia/${id}`, video: true });
const ativa = (container: HTMLElement) => container.querySelector('[data-midia-do-banner][data-ativa]')?.getAttribute('data-midia-do-banner');

function semMovimentoReduzido(reduzido: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduzido && q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('o banner da vitrine (10/11/2026)', () => {
  it('estático com vídeo: sem som, na linha, em volta; preenche o espaço sem distorcer; sem setas', () => {
    const { container } = render(<BannerDaLoja modo="estatico" passagem="automatica" midias={[video('v')]} />);
    const v = container.querySelector('video')!;
    expect(v.muted).toBe(true);
    expect(v).toHaveAttribute('playsinline');
    expect(v.loop).toBe(true);
    expect(v).toHaveClass('object-cover', 'object-center');
    expect(screen.queryByRole('button', { name: 'Anterior' })).toBeNull();
  });

  it('carrossel automático: a foto fica 6 segundos; o vídeo toca uma vez e passa quando termina', () => {
    vi.useFakeTimers();
    const { container } = render(<BannerDaLoja modo="carrossel" passagem="automatica" midias={[foto('a'), video('b'), foto('c')]} />);
    expect(ativa(container)).toBe('a');
    act(() => vi.advanceTimersByTime(5900));
    expect(ativa(container)).toBe('a');
    act(() => vi.advanceTimersByTime(200));
    expect(ativa(container)).toBe('b');
    const v = container.querySelector('[data-midia-do-banner="b"]') as HTMLVideoElement;
    expect(v.loop).toBe(false);
    // o vídeo não passa pelo tempo da foto, só quando termina
    act(() => vi.advanceTimersByTime(20000));
    expect(ativa(container)).toBe('b');
    fireEvent.ended(v);
    expect(ativa(container)).toBe('c');
    act(() => vi.advanceTimersByTime(6000));
    expect(ativa(container)).toBe('a');
  });

  it('carrossel manual: as setas passam (dos dois lados, dando a volta) e o dedo arrastando também; o vídeo fica em volta', () => {
    const { container } = render(<BannerDaLoja modo="carrossel" passagem="manual" midias={[foto('a'), video('b'), foto('c')]} />);
    expect(ativa(container)).toBe('a');
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    expect(ativa(container)).toBe('b');
    expect((container.querySelector('video') as HTMLVideoElement).loop).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));
    fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));
    expect(ativa(container)).toBe('c');
    const faixa = container.querySelector('[data-banner]')!;
    fireEvent.touchStart(faixa, { touches: [{ clientX: 200, clientY: 10 }] });
    fireEvent.touchEnd(faixa, { changedTouches: [{ clientX: 100, clientY: 12 }] });
    expect(ativa(container)).toBe('a');
  });

  it('com o movimento reduzido no aparelho: o automático não passa sozinho, vira manual, sem a transição', () => {
    semMovimentoReduzido(true);
    vi.useFakeTimers();
    const { container } = render(<BannerDaLoja modo="carrossel" passagem="automatica" midias={[foto('a'), foto('b')]} />);
    act(() => vi.advanceTimersByTime(20000));
    expect(ativa(container)).toBe('a');
    expect(screen.getByRole('button', { name: 'Próxima' })).toBeInTheDocument();
    expect(container.querySelector('[data-midia-do-banner="a"]')).toHaveClass('motion-reduce:transition-none');
  });

  it('carrossel com uma mídia só fica como o estático', () => {
    render(<BannerDaLoja modo="carrossel" passagem="manual" midias={[foto('a')]} />);
    expect(screen.queryByRole('button', { name: 'Próxima' })).toBeNull();
  });
});
