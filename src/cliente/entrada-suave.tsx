import { useEffect, useRef, useState, type CSSProperties } from 'react';

/**
 * A entrada suave dos produtos na vitrine (pedido da dona de 11/11/2026): cada produto sobe um pouco e aparece quando
 * entra na tela, uma vez só, um pouco depois do anterior (`indice`, até 6 de cada vez). Um observador só para a página
 * inteira. Sem `IntersectionObserver` (navegador antigo, testes), tudo já aparece. Quem pede menos movimento no aparelho
 * não vê movimento nenhum: as classes de começo só valem com `motion-safe` (o produto fica sempre à vista).
 *
 * Só opacidade e deslocamento (`transform`): nada muda de tamanho nem empurra a página.
 */
const avisar = new WeakMap<Element, () => void>();
let observador: IntersectionObserver | null = null;

function observar(el: Element, aoAparecer: () => void): () => void {
  if (!observador) {
    observador = new IntersectionObserver(
      (entradas) => {
        for (const e of entradas) {
          if (!e.isIntersecting) continue;
          avisar.get(e.target)?.();
          avisar.delete(e.target);
          observador?.unobserve(e.target);
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.05 },
    );
  }
  avisar.set(el, aoAparecer);
  observador.observe(el);
  return () => {
    avisar.delete(el);
    observador?.unobserve(el);
  };
}

/** O `ref`, os atributos e as classes da entrada suave para um produto da vitrine. */
export function useEntradaSuave<T extends HTMLElement>(indice = 0) {
  const ref = useRef<T>(null);
  const [visto, setVisto] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (visto || !ref.current) return;
    return observar(ref.current, () => setVisto(true));
  }, [visto]);
  const estilo: CSSProperties | undefined = visto ? { transitionDelay: `${(indice % 6) * 60}ms` } : undefined;
  return {
    ref,
    'data-surgir': visto ? 'visto' : 'esperando',
    style: estilo,
    className: visto
      ? 'motion-safe:transition-[opacity,transform] motion-safe:duration-500 motion-safe:ease-out'
      : 'motion-safe:translate-y-3 motion-safe:opacity-0',
  } as const;
}
