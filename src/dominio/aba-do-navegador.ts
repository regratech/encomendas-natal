/**
 * O título e o ícone da aba do navegador (pedido da dona de 10/11/2026): cada buffet com o nome e o logo dele, em todas
 * as páginas (vitrine, ADM, cozinha, entregador e as de entrar). O Regra 3 fica como sempre foi ("Regra 3", sem ícone
 * próprio); a raiz sem buffet (o entrar geral), "Festa salva", o nome da plataforma. Aqui só a regra, sem tela.
 */
import type { ConjuntoDeCores, Hsl } from './identidade-visual';

/** O nome da plataforma, no título da aba onde não há buffet. */
export const TITULO_DA_PLATAFORMA = 'Festa salva';
/** O título de sempre do Regra 3 (o do `index.html`). */
export const TITULO_DO_REGRA_3 = 'Regra 3';

export function tituloDaAba(t: { ehRegra3: boolean; comBuffet: boolean; nome: string }): string {
  if (t.ehRegra3) return TITULO_DO_REGRA_3;
  return (t.comBuffet && t.nome.trim()) || TITULO_DA_PLATAFORMA;
}

const corCss = (hsl: Hsl) => `hsl(${hsl.trim().split(/\s+/).join(',')})`;

/**
 * O ícone do buffet sem logo: um quadrado arredondado na cor principal do conjunto (a do tema claro) com a primeira
 * letra do nome, na cor do texto do botão principal. Sem letra no nome, só o quadrado.
 */
export function iconeComALetra(nome: string, conjunto: ConjuntoDeCores): string {
  const letra = nome.match(/[\p{L}\p{N}]/u)?.[0]?.toLocaleUpperCase('pt-BR');
  const texto = letra
    ? `<text x="32" y="45" font-family="Arial,Helvetica,sans-serif" font-size="38" font-weight="700" text-anchor="middle" fill="${corCss(conjunto.claro.sobreDestaque)}">${letra}</text>`
    : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${corCss(conjunto.claro.destaque)}"/>${texto}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
