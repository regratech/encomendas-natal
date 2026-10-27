import { Play } from 'lucide-react';
import { useState } from 'react';
import type { Midia } from '@/dominio/produtos';
import { capaDoVideoExterno, enderecoDoPlayer, nomeDoProvedor, type VideoExterno } from '@/dominio/video-externo';
import { enderecoDaMidia } from '@/lib/midia';
import { cn } from '@/lib/utils';

/** O botão redondo de tocar, no meio da capa. */
function BotaoDeTocar({ claro }: { claro?: boolean }) {
  return (
    <span
      className={cn(
        'grid h-14 w-14 place-items-center rounded-full shadow-md ring-1 transition-transform group-hover/video:scale-105',
        claro ? 'bg-background/90 text-foreground ring-border' : 'bg-background/15 text-background ring-background/40',
      )}
    >
      <Play className="h-6 w-6 translate-x-px fill-current" aria-hidden />
    </span>
  );
}

/**
 * O vídeo do produto por link (YouTube ou Vimeo, 26/10/2026). Primeiro só a capa (a imagem do YouTube; no Vimeo, um
 * fundo neutro com o play): o player do provedor só entra na página depois que o cliente toca, já tocando, e pelos
 * endereços que respeitam a privacidade (youtube-nocookie.com e o Vimeo com `dnt=1`). Nada do provedor carrega antes.
 */
export function VideoPorLink({ video, nome }: { video: VideoExterno; nome: string }) {
  const [tocando, setTocando] = useState(false);
  const provedor = nomeDoProvedor(video);
  if (tocando) {
    return (
      <iframe
        src={enderecoDoPlayer(video)}
        title={`Vídeo de ${nome} (${provedor})`}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className="h-full w-full border-0 bg-black"
      />
    );
  }
  const capa = capaDoVideoExterno(video);
  return (
    <button
      type="button"
      data-capa-do-video={video.provedor}
      onClick={() => setTocando(true)}
      aria-label={`Tocar o vídeo de ${nome} (${provedor})`}
      className="group/video relative grid h-full w-full place-items-center overflow-hidden bg-foreground/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      {capa && <img src={capa} alt="" width={480} height={360} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover" />}
      <BotaoDeTocar claro={!!capa} />
      <span className="absolute bottom-2 right-3 rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white">{provedor}</span>
    </button>
  );
}

/**
 * O vídeo do produto enviado como arquivo: nada carrega antes do play (`preload="none"`), com a primeira foto do produto
 * de capa (sem foto, o fundo escuro e os controles do navegador).
 */
export function VideoDoArquivo({ midia, nome, capa }: { midia: Midia; nome: string; capa?: string }) {
  return (
    <video controls playsInline preload="none" poster={capa} aria-label={`Vídeo de ${nome}`} className="h-full w-full bg-black object-contain">
      <source src={enderecoDaMidia(midia)} type={midia.tipo} />
    </video>
  );
}
