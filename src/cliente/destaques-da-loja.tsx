import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Embalagem, Produto } from '@/dominio/produtos';
import { cn } from '@/lib/utils';
import { CartaoDoProduto } from './linha-do-produto';

/**
 * A faixa "Destaques" (pedido da dona de 11/11/2026), logo abaixo do banner: os produtos marcados com "Destaque na
 * vitrine" no cadastro, numa fileira que rola de lado (no celular, com o dedo; os cartões param alinhados). No
 * computador, as setas dos lados passam a fileira, e cada seta só aparece quando há o que ver daquele lado. Sem produto
 * marcado, a faixa não vem (quem chama decide). Os cartões são os mesmos da grade, com "Adicionar".
 */
export function DestaquesDaLoja({ produtos, embalagens }: { produtos: Produto[]; embalagens: Embalagem[] }) {
  const fileira = useRef<HTMLUListElement>(null);
  const [lados, setLados] = useState({ antes: false, depois: false });

  useEffect(() => {
    const el = fileira.current;
    if (!el) return;
    const medir = () => setLados({ antes: el.scrollLeft > 4, depois: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
    medir();
    el.addEventListener('scroll', medir, { passive: true });
    const vigia = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(medir);
    vigia?.observe(el);
    return () => {
      el.removeEventListener('scroll', medir);
      vigia?.disconnect();
    };
  }, [produtos.length]);

  function passar(direcao: 1 | -1) {
    const el = fileira.current;
    if (!el || typeof el.scrollBy !== 'function') return;
    const reduzir = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: direcao * el.clientWidth * 0.85, behavior: reduzir ? 'auto' : 'smooth' });
  }

  const seta =
    'absolute top-[38%] z-10 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-border bg-card/95 text-foreground shadow-elevado backdrop-blur transition-opacity hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:grid';

  return (
    <section aria-labelledby="titulo-dos-destaques" className="mx-auto mt-6 max-w-3xl sm:mt-8 lg:max-w-none">
      <h2 id="titulo-dos-destaques" className="font-titulo text-[19px] font-semibold sm:text-[21px]">
        Destaques
      </h2>
      <div className="relative mt-3">
        <ul
          ref={fileira}
          className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-3 pt-1 [scrollbar-width:none] sm:-mx-6 sm:scroll-px-6 sm:gap-4 sm:px-6 [&::-webkit-scrollbar]:hidden"
        >
          {produtos.map((p) => (
            <li key={p.id} className="w-[46%] min-w-[10.5rem] max-w-[15rem] shrink-0 snap-start sm:w-56 lg:w-60">
              <CartaoDoProduto produto={p} embalagem={embalagens.find((e) => e.id === p.embalagemId)} />
            </li>
          ))}
        </ul>
        <button type="button" aria-label="Anterior" aria-hidden={!lados.antes || undefined} tabIndex={lados.antes ? 0 : -1} onClick={() => passar(-1)} className={cn(seta, '-left-3', !lados.antes && 'pointer-events-none opacity-0')}>
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </button>
        <button type="button" aria-label="Próxima" aria-hidden={!lados.depois || undefined} tabIndex={lados.depois ? 0 : -1} onClick={() => passar(1)} className={cn(seta, '-right-3', !lados.depois && 'pointer-events-none opacity-0')}>
          <ChevronRight className="h-5 w-5" aria-hidden />
        </button>
      </div>
    </section>
  );
}
