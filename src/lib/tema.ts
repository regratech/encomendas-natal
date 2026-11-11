/**
 * Modo Claro e Modo Escuro (pedido da dona de 16/10/2026). O PADRÃO é o claro para todo mundo, na primeira visita,
 * mesmo com o aparelho no modo escuro; cada pessoa troca no botão do sol/lua do topo e a escolha fica guardada NESTE
 * aparelho. O tema é a classe `dark` no `<html>`: dela dependem as cores de `index.css`, as do conjunto de cores em uso
 * (`cssDoConjunto`), os `dark:` do Tailwind (`darkMode: 'class'`) e o logo de cada fundo.
 *
 * Cada interface tem o próprio tema (correção da dona de 16/10/2026): o ADM, o entregador, a cozinha e a loja do cliente
 * (com as páginas de entrar e de criar conta) guardam a escolha em chaves separadas (`tema:adm`, `tema:entregador`,
 * `tema:cozinha`, `tema:cliente`). Assim, numa aba o ADM no claro e, em outra, o entregador no escuro. A área é a do
 * caminho da tela (`areaDoCaminho`), nunca a das sessões abertas. A escolha antiga, de uma chave só (`tema:escolhido`),
 * vira a escolha inicial de todas as áreas, uma vez (`migrarTemaAntigo`).
 *
 * Cada loja tem o próprio tema (pedido da dona de 11/11/2026): o escuro ligado na vitrine (ou no ADM) de uma loja não
 * liga o de outra. Dentro de uma loja (`/<nome>/...`) a chave leva `@<nome>` no fim (`tema:cliente@fulano`, como a
 * sacola, `chaveDaLoja`); fora de uma loja, a chave de sempre. A chave de antes, sem a loja, vale uma vez só: a primeira
 * loja aberta depois da mudança, sem escolha própria, fica com ela (`migrarTemaParaALoja`), e a marca `tema:por-loja`
 * faz as outras começarem no claro.
 *
 * Para a tela não piscar clara antes de ficar escura, o `index.html` tem um script curto que faz o mesmo que
 * `aplicarTemaGuardado` antes de tudo, pela área do endereço (um teste confere que os dois concordam).
 */
import { areaDoCaminho, type AreaDaTela } from '@/dominio/destinos';
import { nomeDaLojaNoCaminho } from '@/dominio/endereco-da-loja';

export type Tema = 'claro' | 'escuro';

/** A chave de antes, de um tema só para todas as telas; só é lida para levar a escolha às chaves de cada área. */
export const CHAVE_ANTIGA_DO_TEMA = 'tema:escolhido';
export const AREAS_DO_TEMA: readonly AreaDaTela[] = ['adm', 'entregador', 'cozinha', 'cliente'];
/** Fora do prefixo `encomendas:` de propósito: é preferência do aparelho, não dado do sistema. */
export const chaveDoTema = (area: AreaDaTela, caminho: string = caminhoDaAba()) => {
  const loja = nomeDaLojaNoCaminho(caminho);
  return loja ? `tema:${area}@${loja}` : `tema:${area}`;
};
/** Marca de que a escolha sem a loja já foi levada para uma loja (11/11/2026): daí em diante, cada loja com a sua. */
export const MARCA_DO_TEMA_POR_LOJA = 'tema:por-loja';
function caminhoDaAba(): string {
  return globalThis.location?.pathname ?? '/';
}
export const CLASSE_DO_ESCURO = 'dark';

/** A área da tela aberta nesta aba (o roteador avisa a cada troca de página, `usarAreaDoTema`). */
let areaAtual: AreaDaTela = typeof location === 'undefined' ? 'cliente' : areaDoCaminho(location.pathname);
export const areaDoTema = (): AreaDaTela => areaAtual;

/**
 * A escolha de antes (uma chave para todas as telas) vira a escolha inicial de cada área que ainda não tem a dela; a
 * chave antiga sai, para isso acontecer uma vez só.
 */
export function migrarTemaAntigo() {
  try {
    const antigo = localStorage.getItem(CHAVE_ANTIGA_DO_TEMA);
    if (antigo === null) return;
    for (const area of AREAS_DO_TEMA) if (localStorage.getItem(chaveDoTema(area)) === null) localStorage.setItem(chaveDoTema(area), antigo === 'escuro' ? 'escuro' : 'claro');
    localStorage.removeItem(CHAVE_ANTIGA_DO_TEMA);
  } catch {
    // sem armazenamento
  }
}

/**
 * Dentro de uma loja sem escolha própria: a escolha sem a loja (a de antes de 11/11/2026) vira a desta loja, uma vez só
 * neste aparelho (a marca impede que passe para as outras lojas).
 */
export function migrarTemaParaALoja(area: AreaDaTela, caminho: string = caminhoDaAba()) {
  try {
    if (!nomeDaLojaNoCaminho(caminho) || localStorage.getItem(MARCA_DO_TEMA_POR_LOJA) !== null) return;
    const chave = chaveDoTema(area, caminho);
    const antigo = localStorage.getItem(`tema:${area}`);
    if (localStorage.getItem(chave) === null && antigo !== null) localStorage.setItem(chave, antigo === 'escuro' ? 'escuro' : 'claro');
    localStorage.setItem(MARCA_DO_TEMA_POR_LOJA, '1');
  } catch {
    // sem armazenamento
  }
}

/** O tema guardado neste aparelho para a área desta loja; sem nada guardado (ou sem armazenamento), o claro. Nunca olha o tema do sistema. */
export function temaGuardado(area: AreaDaTela = areaAtual, caminho: string = caminhoDaAba()): Tema {
  migrarTemaAntigo();
  migrarTemaParaALoja(area, caminho);
  try {
    return localStorage.getItem(chaveDoTema(area, caminho)) === 'escuro' ? 'escuro' : 'claro';
  } catch {
    return 'claro';
  }
}

/** O tema que está na tela agora (pela classe do `<html>`). */
export const temaAtual = (): Tema => (document.documentElement.classList.contains(CLASSE_DO_ESCURO) ? 'escuro' : 'claro');

const ouvintes = new Set<() => void>();

/** Põe o tema na tela (sem guardar). */
export function aplicarTema(tema: Tema) {
  const raiz = document.documentElement;
  raiz.classList.toggle(CLASSE_DO_ESCURO, tema === 'escuro');
  raiz.style.colorScheme = tema === 'escuro' ? 'dark' : 'light';
  ouvintes.forEach((avisar) => avisar());
}

/** Antes da primeira tela (`main.tsx`): o tema guardado para a área do endereço (`caminho`), ou o claro. */
export function aplicarTemaGuardado(caminho?: string) {
  if (caminho !== undefined) areaAtual = areaDoCaminho(caminho);
  aplicarTema(temaGuardado(areaAtual, caminho));
}

/** A aba abriu uma tela de outra área (o ADM que abre `/cozinha`, por exemplo): vale o tema daquela área. */
export function usarAreaDoTema(area: AreaDaTela) {
  areaAtual = area;
  const tema = temaGuardado(area);
  if (tema !== temaAtual()) aplicarTema(tema);
}

/** Troca o tema da área desta tela e guarda a escolha neste aparelho (sem armazenamento, só não lembra na próxima abertura). */
export function escolherTema(tema: Tema) {
  aplicarTema(tema);
  try {
    localStorage.setItem(chaveDoTema(areaAtual), tema);
  } catch {
    // sem armazenamento
  }
}

/**
 * Outra aba trocou o tema: só vale quando é a chave da área desta tela (duas abas do ADM andam juntas; o entregador
 * de outra aba não muda o ADM desta).
 */
export function ouvirTemaDeOutrasAbas(): () => void {
  const aoMudar = (e: StorageEvent) => {
    if (e.key !== chaveDoTema(areaAtual)) return;
    const tema: Tema = e.newValue === 'escuro' ? 'escuro' : 'claro';
    if (tema !== temaAtual()) aplicarTema(tema);
  };
  window.addEventListener('storage', aoMudar);
  return () => window.removeEventListener('storage', aoMudar);
}

/** Para os botões e os logos acompanharem a troca (todos os botões da tela mudam juntos). */
export function ouvirTema(avisar: () => void): () => void {
  ouvintes.add(avisar);
  return () => ouvintes.delete(avisar);
}
