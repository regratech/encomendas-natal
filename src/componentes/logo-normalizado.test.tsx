import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ImagemDoLogoDoBuffet } from './logo';

afterEach(cleanup);

/** Simula o arquivo carregado com estas medidas. */
function carregar(img: HTMLImageElement, largura: number, altura: number) {
  Object.defineProperty(img, 'naturalWidth', { configurable: true, value: largura });
  Object.defineProperty(img, 'naturalHeight', { configurable: true, value: altura });
  fireEvent.load(img);
}

describe('o logo do buffet em tamanho equilibrado (10/11/2026)', () => {
  it('antes de carregar, a altura pedida; carregado, as medidas pela área, sem esticar (object-contain)', () => {
    const { container } = render(<ImagemDoLogoDoBuffet src="/logo.png" altura={24} />);
    const img = container.querySelector('img')!;
    expect(img.style.height).toBe('24px');
    expect(img).toHaveClass('object-contain');
    carregar(img, 500, 500);
    expect(img).toHaveAttribute('data-medidas-do-logo', '32x32');
    // em proporção à altura da vez (o topo troca a altura no computador), vencendo a altura fixa de fora
    expect(img.style.getPropertyValue('height')).toBe('calc(var(--altura-do-logo, 24px) * 1.3500)');
    expect(img.style.getPropertyPriority('height')).toBe('important');
  });

  it('um logo largo fica mais baixo e um alto fica mais alto que a altura pedida', () => {
    const { container } = render(
      <>
        <ImagemDoLogoDoBuffet src="/largo.png" altura={24} />
        <ImagemDoLogoDoBuffet src="/alto.png" altura={24} />
      </>,
    );
    const [largo, alto] = container.querySelectorAll('img');
    carregar(largo, 1600, 200);
    carregar(alto, 200, 400);
    const altura = (img: Element) => Number(img.getAttribute('data-medidas-do-logo')!.split('x')[1]);
    expect(altura(largo)).toBeLessThan(24);
    expect(altura(alto)).toBeGreaterThan(24);
  });
});
