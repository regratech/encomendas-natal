import { UtensilsCrossed } from 'lucide-react';
import { Button } from '@/componentes/ui/button';
import { CampoQuantidade } from '@/componentes/ui/campo-quantidade';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { arredondar, formatarReais } from '@/dominio/dinheiro';
import { valorUnitario } from '@/dominio/precificacao';
import { estaAVenda, videosDoProduto, type Embalagem, type Produto } from '@/dominio/produtos';
import { cn } from '@/lib/utils';
import { CarrosselDoProduto } from './carrossel-do-produto';
import { useSacola } from './sacola';

/** O espaço neutro do produto sem foto: o mesmo desenho da lista da loja, no tamanho da área do carrossel. */
function EspacoSemFoto({ nome }: { nome: string }) {
  return (
    <div
      role="img"
      aria-label={`Sem Foto de ${nome}`}
      data-foto-do-produto="sem-foto"
      className="grid aspect-[4/3] w-full place-items-center rounded-t-xl bg-gradient-to-br from-muted to-accent/40 text-fraca/60"
    >
      <UtensilsCrossed className="h-10 w-10" strokeWidth={1.5} aria-hidden />
    </div>
  );
}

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
 * Os detalhes de um produto na loja: o carrossel das fotos e dos vídeos (a foto de capa primeiro), o nome, o preço, o
 * peso ou a quantidade, "Serve X Pessoas" e a descrição inteira. A área da imagem fica sempre no alto: sem foto nem
 * vídeo, o mesmo espaço neutro da lista (16/10/2026). Sem descrição, a janela mostra só o que existe. Um vídeo só
 * carrega quando a parte dele aparece no carrossel e nunca toca sozinho.
 */
export function DetalheDoProduto({ produto, embalagem, aoFechar }: { produto: Produto; embalagem?: Embalagem; aoFechar(): void }) {
  const fotos = produto.fotos ?? [];
  const videos = videosDoProduto(produto);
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
        {fotos.length + videos.length > 0 ? (
          <CarrosselDoProduto fotos={fotos} videos={videos} nome={produto.nome} />
        ) : (
          <EspacoSemFoto nome={produto.nome} />
        )}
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
