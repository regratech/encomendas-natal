import { expect } from 'vitest';

const descrever = (el: Element) => `${el.tagName.toLowerCase()}.${(el.getAttribute('class') ?? '').slice(0, 80)}`;
const classes = (el: Element) => el.getAttribute('class') ?? '';

/**
 * No celular (360 px) nada alarga a página. O jsdom não mede o leiaute, então a conferência é pelas classes, como em
 * "Todos os Pedidos no celular": nenhum contorno de `el` rola para o lado nem tem largura mínima fixa; dentro dele,
 * nada tem largura mínima ou largura fixa grande sem prefixo de tela maior (`md:min-w-[40rem]` vale só no computador);
 * e cada tabela ou tem o leiaute de celular (`block`, uma linha por cartão), ou fica escondida no celular (`sr-only`),
 * ou fica numa caixa que não alarga quem a contém e rola dentro dela (`w-0 min-w-full overflow-x-auto`).
 */
export function cabeNoCelular(el: HTMLElement) {
  for (let p = el.parentElement; p; p = p.parentElement) expect(classes(p), descrever(p)).not.toMatch(/(^|\s)(overflow-x-(auto|scroll)|min-w-\[\d)/);
  for (const d of [el, ...el.querySelectorAll('*')]) expect(classes(d), descrever(d)).not.toMatch(/(^|\s)(min-w-\[\d+(px|rem)\]|w-\[\d{3,}px\]|w-\[\d{2,}rem\])/);
  for (const t of el.querySelectorAll('table')) {
    const noCelular = /(^|\s)block(\s|$)/.test(classes(t)) || /(^|\s)sr-only(\s|$)/.test(classes(t));
    const caixa = t.parentElement ? classes(t.parentElement) : '';
    const naCaixa = /(^|\s)w-0(\s|$)/.test(caixa) && /(^|\s)min-w-full(\s|$)/.test(caixa) && /(^|\s)overflow-x-auto(\s|$)/.test(caixa);
    expect(noCelular || naCaixa, `tabela que alarga a página no celular: ${t.getAttribute('aria-label') ?? descrever(t)}`).toBe(true);
  }
}
