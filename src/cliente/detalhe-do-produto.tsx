import { Play } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/componentes/ui/button';
import { CampoQuantidade } from '@/componentes/ui/campo-quantidade';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { arredondar, formatarReais } from '@/dominio/dinheiro';
import { valorUnitario } from '@/dominio/precificacao';
import { estaAVenda, type Embalagem, type Midia, type Produto } from '@/dominio/produtos';
import { enderecoDaMidia } from '@/lib/midia';
import { cn } from '@/lib/utils';
import { useSacola } from './sacola';

/** "Serve 1 Pessoa" / "Serve 8 Pessoas". */
export const textoDeServe = (pessoas: number) => `Serve ${pessoas} ${pessoas === 1 ? 'Pessoa' : 'Pessoas'}`;

/** Adicionar, que vira − n + quando está na sacola; produto esgotado mostra só o aviso (não dá para pôr na sacola). */
export function ControleDaSacola({ produto, className }: { produto: Produto; className?: string }) {
  const { linhas, definir, adicionar } = useSacola();
  const linha = linhas.find((l) => l.produtoId === produto.id);
  if (!estaAVenda(produto)) {
    return (
      <span className={cn('inline-flex h-10 items-center justify-center rounded-full border border-border bg-muted px-4 text-[13px] font-semibold text-muted-foreground', className)}>
        Esgotado
      </span>
    );
  }
  // pôr ou aumentar relê o produto guardado antes (`adicionar`), para não pôr na sacola algo que acabou de esgotar
  if (linha) return <CampoQuantidade compacto rotulo={produto.nome} valor={linha.quantidade} aoMudar={(n) => (n > linha.quantidade ? void adicionar(produto.id, n) : definir(produto.id, n))} />;
  return (
    <Button variant="outline" className={cn('h-10 w-full rounded-full border-primary/60 text-primary-forte hover:border-primary hover:bg-accent', className)} onClick={() => void adicionar(produto.id, 1)}>
      Adicionar
    </Button>
  );
}

/**
 * Os detalhes de um produto na loja: as fotos (uma grande e as miniaturas), o nome, o preço, o peso ou a quantidade,
 * "Serve X Pessoas", a descrição inteira e o vídeo. Tudo é opcional: sem foto, vídeo ou descrição, a janela mostra só
 * o que existe. As fotos carregam quando aparecem; o vídeo só começa a carregar quando o cliente pede para assistir.
 */
export function DetalheDoProduto({ produto, embalagem, aoFechar }: { produto: Produto; embalagem?: Embalagem; aoFechar(): void }) {
  const fotos = produto.fotos ?? [];
  const extras = [produto.pesoOuQuantidade, produto.servePessoas ? textoDeServe(produto.servePessoas) : ''].filter(Boolean);

  return (
    <Dialog open onOpenChange={(aberta) => !aberta && aoFechar()}>
      <DialogContent
        aria-describedby={undefined}
        className={cn(
          'max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto overflow-x-hidden p-0',
          // o X de fechar sobre a foto: redondo e claro, para aparecer em qualquer imagem
          '[&>button:last-child]:right-3 [&>button:last-child]:top-3 [&>button:last-child]:z-10 [&>button:last-child]:rounded-full [&>button:last-child]:border [&>button:last-child]:border-border [&>button:last-child]:bg-card [&>button:last-child]:p-1.5 [&>button:last-child]:text-foreground [&>button:last-child]:shadow-sm',
        )}
      >
        {fotos.length > 0 && <Galeria fotos={fotos} nome={produto.nome} />}
        <div className="grid gap-4 p-5 sm:p-6">
          <DialogHeader className="gap-1 pr-8 text-left">
            <p className="sobretitulo">{produto.categoria}</p>
            <DialogTitle className="text-[22px] leading-tight">{produto.nome}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="numeros">
              <span className="font-titulo text-[22px] font-semibold text-primary-forte">{formatarReais(arredondar(valorUnitario(produto, embalagem)))}</span>{' '}
              <span className="text-[13px] text-fraca">/ Unidade</span>
            </p>
            {extras.length > 0 && <p className="text-[13px] text-muted-foreground">{extras.join(' · ')}</p>}
          </div>
          {produto.descricao && <p className="whitespace-pre-line break-words text-[14px] leading-relaxed text-muted-foreground">{produto.descricao}</p>}
          {produto.video && <VideoSobPedido video={produto.video} nome={produto.nome} />}
          <div className="flex justify-end">
            <div className="flex w-full justify-end sm:w-[9rem]">
              <ControleDaSacola produto={produto} className="w-full" />
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A galeria: a foto escolhida numa área de proporção fixa (a página não pula quando a imagem chega) e as miniaturas. */
function Galeria({ fotos, nome }: { fotos: Midia[]; nome: string }) {
  const [indice, setIndice] = useState(0);
  const atual = fotos[Math.min(indice, fotos.length - 1)];
  return (
    <div>
      <div className="aspect-[4/3] w-full overflow-hidden rounded-t-xl bg-muted">
        <img
          key={atual.id}
          src={enderecoDaMidia(atual)}
          alt={`Foto ${Math.min(indice, fotos.length - 1) + 1} de ${nome}`}
          width={800}
          height={600}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
        />
      </div>
      {fotos.length > 1 && (
        <ul aria-label="Fotos" className="flex gap-2 overflow-x-auto px-5 pt-3 [scrollbar-width:none] sm:px-6 [&::-webkit-scrollbar]:hidden">
          {fotos.map((f, i) => (
            <li key={f.id} className="shrink-0">
              <button
                type="button"
                aria-label={`Ver Foto ${i + 1} de ${fotos.length}`}
                aria-pressed={i === indice}
                onClick={() => setIndice(i)}
                className={cn(
                  'block h-14 w-14 overflow-hidden rounded-md border-2 bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  i === indice ? 'border-primary' : 'border-transparent opacity-70 hover:opacity-100',
                )}
              >
                <img src={enderecoDaMidia(f)} alt="" width={56} height={56} loading="lazy" decoding="async" className="h-full w-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * O vídeo só existe na página depois que o cliente pede: antes, é um botão (nada é baixado). Depois, o player com os
 * controles, sem tocar sozinho e sem pré-carregar (`preload="none"`): o arquivo só vem quando o cliente aperta o play.
 */
function VideoSobPedido({ video, nome }: { video: Midia; nome: string }) {
  const [pedido, setPedido] = useState(false);
  return (
    <div className="aspect-video w-full overflow-hidden rounded-lg bg-foreground/90">
      {pedido ? (
        <video controls playsInline preload="none" aria-label={`Vídeo de ${nome}`} className="h-full w-full bg-black">
          <source src={enderecoDaMidia(video)} type={video.tipo} />
        </video>
      ) : (
        <button
          type="button"
          onClick={() => setPedido(true)}
          className="flex h-full w-full flex-col items-center justify-center gap-2 text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className="grid h-12 w-12 place-items-center rounded-full bg-background/15 ring-1 ring-background/40">
            <Play className="h-5 w-5 translate-x-px" aria-hidden />
          </span>
          <span className="text-[14px] font-semibold">Assistir ao Vídeo</span>
        </button>
      )}
    </div>
  );
}
