/**
 * Modo Claro e Modo Escuro (pedido da dona de 16/10/2026). O PADRÃO é o claro para todo mundo, na primeira visita,
 * mesmo com o aparelho no modo escuro; cada pessoa troca no botão do sol/lua do topo e a escolha fica guardada NESTE
 * aparelho. O tema é a classe `dark` no `<html>`: dela dependem as cores de `index.css`, as do conjunto de cores em uso
 * (`cssDoConjunto`), os `dark:` do Tailwind (`darkMode: 'class'`) e o logo de cada fundo.
 *
 * Para a tela não piscar clara antes de ficar escura, o `index.html` tem um script curto que faz o mesmo que
 * `aplicarTemaGuardado` antes de tudo (um teste confere que os dois concordam).
 */
export type Tema = 'claro' | 'escuro';

/** Fora do prefixo `encomendas:` de propósito: é preferência do aparelho, não dado do sistema. */
export const CHAVE_DO_TEMA = 'tema:escolhido';
export const CLASSE_DO_ESCURO = 'dark';

/** O tema guardado neste aparelho; sem nada guardado (ou sem armazenamento), o claro. Nunca olha o tema do sistema. */
export function temaGuardado(): Tema {
  try {
    return localStorage.getItem(CHAVE_DO_TEMA) === 'escuro' ? 'escuro' : 'claro';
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

/** Antes da primeira tela (`main.tsx`): o tema guardado neste aparelho, ou o claro. */
export function aplicarTemaGuardado() {
  aplicarTema(temaGuardado());
}

/** Troca o tema e guarda a escolha neste aparelho (sem armazenamento, só não lembra na próxima abertura). */
export function escolherTema(tema: Tema) {
  aplicarTema(tema);
  try {
    localStorage.setItem(CHAVE_DO_TEMA, tema);
  } catch {
    // sem armazenamento
  }
}

/** Para os botões e os logos acompanharem a troca (todos os botões da tela mudam juntos). */
export function ouvirTema(avisar: () => void): () => void {
  ouvintes.add(avisar);
  return () => ouvintes.delete(avisar);
}
