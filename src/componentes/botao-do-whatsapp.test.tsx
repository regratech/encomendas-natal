/**
 * O botão do WhatsApp (26/10/2026): o mesmo em todo o sistema, com o logo oficial no verde da marca, o link do wa.me
 * em outra aba e o contraste conferido nos dois modos.
 */
import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contraste } from '@/dominio/identidade-visual';
import { BotaoDoWhatsApp, VERDE_DO_WHATSAPP } from './botao-do-whatsapp';

/** "#25D366" em "H S% L%", como as cores de `index.css`. */
function hexParaHsl(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return `${(h * 60 + 360) % 360} ${s * 100}% ${l * 100}%`;
}

const css = readFileSync('src/index.css', 'utf8'); // os testes rodam na raiz do projeto
const [blocoClaro, blocoEscuro] = css.split(':root.dark {');
const variavel = (bloco: string, nome: string) => new RegExp(`--${nome}:\\s*([^;]+);`).exec(bloco)![1].trim();

describe('botão do WhatsApp', () => {
  it('abre o wa.me em outra aba, com o logo oficial de enfeite e o nome do botão', () => {
    render(<BotaoDoWhatsApp link="https://wa.me/5511987654321" aria-label="WhatsApp de Ana" />);
    const link = screen.getByRole('link', { name: 'WhatsApp de Ana' });
    expect(link).toHaveAttribute('href', 'https://wa.me/5511987654321');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noreferrer');
    expect(link).toHaveTextContent('WhatsApp');
    const icone = link.querySelector('svg[data-icone="whatsapp"]')!;
    expect(icone).toHaveAttribute('aria-hidden', 'true');
    expect(icone).toHaveClass('text-[#25D366]');
  });

  it('contraste: o texto (tinta sobre a folha) passa de 4,5:1 nos dois modos; o logo verde passa de 3:1 no escuro; branco sobre o verde da marca não chega a 3:1 (por isso o botão não é cheio de verde)', () => {
    for (const bloco of [blocoClaro, blocoEscuro]) expect(contraste(variavel(bloco, 'tinta'), variavel(bloco, 'folha'))).toBeGreaterThanOrEqual(4.5);
    expect(contraste(hexParaHsl(VERDE_DO_WHATSAPP), variavel(blocoEscuro, 'folha'))).toBeGreaterThanOrEqual(3);
    expect(contraste('0 0% 100%', hexParaHsl(VERDE_DO_WHATSAPP))).toBeLessThan(3);
  });
});
