import { ChevronLeft, ChevronRight, Play } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type TouchEvent } from 'react';
import type { Midia, VideoDaVitrine } from '@/dominio/produtos';
import { enderecoDaMidia } from '@/lib/midia';
import { cn } from '@/lib/utils';
import { VideoDoArquivo, VideoPorLink } from './video-do-produto';

/** Quanto o dedo precisa andar (em px) para passar de parte. */
const DESLIZE = 40;

type Parte = { tipo: 'foto'; midia: Midia; numero: number; chave: string } | { tipo: 'video'; video: VideoDaVitrine; chave: string };

/**
 * O carrossel dos detalhes do produto na loja: as fotos primeiro (a primeira é a capa) e depois o vídeo (até 4 fotos
 * e 1 vídeo, 26/10/2026). No celular passa com o dedo; no computador, com as setas, os pontinhos embaixo ou as setas do
 * teclado. Cada parte ocupa a mesma área (a janela não pula quando a imagem chega). As fotos vizinhas carregam antes de
 * aparecer; o vídeo só entra na página quando a parte dele está à vista (sai ao passar, o que também o para) e nada
 * dele carrega antes do play: o arquivo com `preload="none"` e a primeira foto de capa; o link, só a capa até tocar.
 */
export function CarrosselDoProduto({ fotos, video, nome }: { fotos: readonly Midia[]; video?: VideoDaVitrine; nome: string }) {
  const partes: Parte[] = [
    ...fotos.map((midia, i): Parte => ({ tipo: 'foto', midia, numero: i + 1, chave: midia.id })),
    ...(video ? [{ tipo: 'video', video, chave: video.tipo === 'link' ? `${video.video.provedor}-${video.video.id}` : video.midia.id } as Parte] : []),
  ];
  const [indice, setIndice] = useState(0);
  const inicio = useRef<{ x: number; y: number } | null>(null);
  const atual = Math.min(indice, partes.length - 1);
  const varias = partes.length > 1;

  const ir = (n: number) => setIndice(Math.max(0, Math.min(partes.length - 1, n)));
  function aoTocar(e: TouchEvent) {
    const t = e.touches[0];
    inicio.current = t ? { x: t.clientX, y: t.clientY } : null;
  }
  function aoSoltar(e: TouchEvent) {
    const t = e.changedTouches[0];
    const de = inicio.current;
    inicio.current = null;
    if (!t || !de) return;
    const dx = t.clientX - de.x;
    // só o gesto mais de lado que de cima a baixo (rolar a janela não troca a foto)
    if (Math.abs(dx) < DESLIZE || Math.abs(dx) < Math.abs(t.clientY - de.y)) return;
    ir(atual + (dx < 0 ? 1 : -1));
  }
  function aoTeclar(e: KeyboardEvent) {
    if (e.key === 'ArrowRight') ir(atual + 1);
    else if (e.key === 'ArrowLeft') ir(atual - 1);
    else return;
    e.preventDefault();
  }
  const rotulo = (p: Parte) => (p.tipo === 'foto' ? `Foto ${p.numero} de ${fotos.length}` : 'Vídeo');

  return (
    <section
      aria-roledescription="carrossel"
      aria-label={`Fotos e vídeos de ${nome}`}
      onTouchStart={aoTocar}
      onTouchEnd={aoSoltar}
      onKeyDown={aoTeclar}
      className="group/carrossel relative select-none"
    >
      <div className="aspect-[4/3] w-full overflow-hidden rounded-t-xl bg-muted">
        <div className="flex h-full transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `translateX(-${atual * 100}%)` }}>
          {partes.map((p, n) => {
            const visivel = n === atual;
            return (
              <div
                key={p.chave}
                role="group"
                aria-roledescription="parte"
                aria-label={`${n + 1} de ${partes.length}`}
                aria-hidden={visivel ? undefined : true}
                className="relative h-full w-full shrink-0"
              >
                {p.tipo === 'foto' ? (
                  // a foto à vista e as vizinhas (para passar sem esperar); as outras só quando chegar perto
                  Math.abs(n - atual) <= 1 && (
                    <img
                      src={enderecoDaMidia(p.midia)}
                      alt={`Foto ${p.numero} de ${nome}`}
                      width={800}
                      height={600}
                      loading={n === 0 ? 'eager' : 'lazy'}
                      decoding="async"
                      draggable={false}
                      className="h-full w-full object-cover"
                    />
                  )
                ) : visivel ? (
                  p.video.tipo === 'link' ? (
                    <VideoPorLink video={p.video.video} nome={nome} />
                  ) : (
                    <VideoDoArquivo midia={p.video.midia} nome={nome} capa={fotos[0] && enderecoDaMidia(fotos[0])} />
                  )
                ) : (
                  <span className="grid h-full w-full place-items-center bg-foreground/90 text-background">
                    <span className="grid h-12 w-12 place-items-center rounded-full bg-background/15 ring-1 ring-background/40">
                      <Play className="h-5 w-5 translate-x-px" aria-hidden />
                    </span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {varias && (
        <>
          {/* as setas: no computador (no celular, o dedo) */}
          <button
            type="button"
            aria-label="Anterior"
            disabled={atual === 0}
            onClick={() => ir(atual - 1)}
            className="absolute left-3 top-[37.5%] hidden h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-border/70 bg-card/90 text-foreground shadow-sm backdrop-blur transition-opacity hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-0 sm:grid"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Próxima"
            disabled={atual === partes.length - 1}
            onClick={() => ir(atual + 1)}
            className="absolute right-3 top-[37.5%] hidden h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-border/70 bg-card/90 text-foreground shadow-sm backdrop-blur transition-opacity hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-0 sm:grid"
          >
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
          {/* os pontinhos: um por foto ou vídeo; o do vídeo é um triângulo pequeno */}
          <div className="flex items-center justify-center gap-1.5 px-5 pt-3">
            {partes.map((p, n) => (
              <button
                key={p.chave}
                type="button"
                aria-label={`Ver ${rotulo(p)}`}
                aria-current={n === atual ? 'true' : undefined}
                onClick={() => ir(n)}
                className="grid h-6 min-w-6 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {p.tipo === 'foto' ? (
                  <span className={cn('block h-1.5 rounded-full transition-all', n === atual ? 'w-5 bg-primary' : 'w-1.5 bg-border hover:bg-fraca')} />
                ) : (
                  <Play className={cn('h-3 w-3 transition-colors', n === atual ? 'fill-primary text-primary' : 'fill-border text-border hover:fill-fraca hover:text-fraca')} aria-hidden />
                )}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
