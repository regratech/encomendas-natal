import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type TouchEvent } from 'react';
import { TEMPO_DA_FOTO_NO_CARROSSEL, type MidiaNaTela, type ModoDoBanner, type PassagemDoBanner } from '@/dominio/banner-da-vitrine';
import { cn } from '@/lib/utils';

const MOVIMENTO_REDUZIDO = '(prefers-reduced-motion: reduce)';

/** O aparelho pede menos movimento? Acompanha a troca; sem `matchMedia` (testes), não. */
function useMovimentoReduzido(): boolean {
  return useSyncExternalStore(
    (avisar) => {
      if (typeof window.matchMedia !== 'function') return () => {};
      const consulta = window.matchMedia(MOVIMENTO_REDUZIDO);
      consulta.addEventListener?.('change', avisar);
      return () => consulta.removeEventListener?.('change', avisar);
    },
    () => typeof window.matchMedia === 'function' && window.matchMedia(MOVIMENTO_REDUZIDO).matches,
    () => false,
  );
}

/** Quanto o dedo precisa andar de lado para passar a mídia. */
const ARRASTE_MINIMO = 40;

/**
 * O banner da vitrine (pedido da dona de 10/11/2026), no mesmo espaço da foto de capa de antes (`className` traz a
 * altura): cada mídia ocupa o espaço inteiro, cortada no centro (`object-cover`), sem distorcer, e a troca é um esmaecer
 * suave. Os vídeos tocam sempre sem som e na linha. Estático: uma mídia (o vídeo em volta). Carrossel automático: a
 * foto fica 6 segundos, o vídeo toca uma vez e passa ao terminar. Carrossel manual: as setas dos lados e o dedo
 * arrastando; o vídeo em volta. Com o movimento reduzido no aparelho, nada passa sozinho (fica como o manual) e a troca
 * é direta, sem esmaecer.
 */
export function BannerDaLoja({ modo, passagem, midias, className }: { modo: ModoDoBanner; passagem: PassagemDoBanner; midias: MidiaNaTela[]; className?: string }) {
  const reduzido = useMovimentoReduzido();
  const lista = modo === 'estatico' ? midias.slice(0, 1) : midias;
  const varias = lista.length > 1;
  const automatica = varias && passagem === 'automatica' && !reduzido;
  const [atual, setAtual] = useState(0);
  const indice = atual < lista.length ? atual : 0;
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const toque = useRef<{ x: number; y: number } | null>(null);

  const passar = useCallback((passo: number) => setAtual((i) => (lista.length ? (((i + passo) % lista.length) + lista.length) % lista.length : 0)), [lista.length]);

  // a foto do automático fica 6 segundos; o vídeo passa quando termina (onEnded)
  const ativa = lista[indice];
  useEffect(() => {
    if (!automatica || !ativa || ativa.video) return;
    const relogio = setTimeout(() => passar(1), TEMPO_DA_FOTO_NO_CARROSSEL);
    return () => clearTimeout(relogio);
  }, [automatica, ativa, indice, passar]);

  // só o vídeo da vez toca, do começo; os outros param
  useEffect(() => {
    videos.current.forEach((v, i) => {
      if (!v) return;
      if (i !== indice) return v.pause?.();
      if (varias) v.currentTime = 0;
      try {
        void v.play?.()?.catch?.(() => undefined);
      } catch {
        // o navegador pode recusar tocar sozinho: o vídeo fica parado no primeiro quadro
      }
    });
  }, [indice, varias]);

  function aoTocar(e: TouchEvent) {
    const t = e.touches[0];
    toque.current = t ? { x: t.clientX, y: t.clientY } : null;
  }
  function aoSoltar(e: TouchEvent) {
    const inicio = toque.current;
    const t = e.changedTouches[0];
    toque.current = null;
    if (!varias || !inicio || !t) return;
    const dx = t.clientX - inicio.x;
    if (Math.abs(dx) >= ARRASTE_MINIMO && Math.abs(dx) > Math.abs(t.clientY - inicio.y)) passar(dx < 0 ? 1 : -1);
  }

  const seta = 'absolute top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-card/85 text-foreground shadow-elevado backdrop-blur-sm transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  return (
    <div data-banner={modo} className={cn('relative overflow-hidden bg-muted', className)} onTouchStart={aoTocar} onTouchEnd={aoSoltar}>
      {lista.map((m, i) => {
        const daVez = i === indice;
        const classes = cn(
          'absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700 ease-out motion-reduce:transition-none',
          daVez ? 'opacity-100' : 'pointer-events-none opacity-0',
        );
        const comum = { 'data-midia-do-banner': m.id, 'data-ativa': daVez || undefined, 'aria-hidden': !daVez || undefined, className: classes };
        return m.video ? (
          <video
            key={m.id}
            {...comum}
            ref={(v) => {
              videos.current[i] = v;
            }}
            src={m.src}
            muted
            playsInline
            autoPlay={daVez}
            // o automático passa ao terminar; o estático e o manual ficam em volta
            loop={!automatica}
            preload={daVez ? 'auto' : 'metadata'}
            onEnded={automatica && daVez ? () => passar(1) : undefined}
          />
        ) : (
          <img key={m.id} {...comum} src={m.src} alt="" loading={i === 0 ? 'eager' : 'lazy'} />
        );
      })}
      {varias && !automatica && (
        <>
          <button type="button" aria-label="Anterior" onClick={() => passar(-1)} className={cn(seta, 'left-3')}>
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <button type="button" aria-label="Próxima" onClick={() => passar(1)} className={cn(seta, 'right-3')}>
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
        </>
      )}
      {varias && (
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
          {lista.map((m, i) => (
            <span key={m.id} className={cn('h-1.5 rounded-full bg-white/90 shadow-sm transition-all duration-300 motion-reduce:transition-none', i === indice ? 'w-5' : 'w-1.5 opacity-60')} />
          ))}
        </div>
      )}
    </div>
  );
}
