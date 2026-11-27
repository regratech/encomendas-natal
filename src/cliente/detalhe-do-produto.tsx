import { Check, Plus, ShoppingBag, UtensilsCrossed } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/componentes/ui/button';
import { CampoQuantidade } from '@/componentes/ui/campo-quantidade';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { arredondar, formatarReais } from '@/dominio/dinheiro';
import { precoDoPeso, valorUnitario } from '@/dominio/precificacao';
import {
  estaAVenda,
  fotosDaVitrine,
  menorPeso,
  pesosDe,
  rotuloDoPeso,
  vendidoPorPeso,
  videoDaVitrine,
  type Embalagem,
  type PesoDeVenda,
  type Produto,
} from '@/dominio/produtos';
import { cn } from '@/lib/utils';
import { emFrase } from '@/lib/titulo';
import { CarrosselDoProduto } from './carrossel-do-produto';
import { useSacola } from './sacola';
import { useVitrineAberta } from './vitrine-aberta';

/** O espaço neutro do produto sem foto: o mesmo desenho da lista da loja, no tamanho da área do carrossel. */
function EspacoSemFoto({ nome }: { nome: string }) {
  return (
    <div
      role="img"
      aria-label={`Sem foto de ${nome}`}
      data-foto-do-produto="sem-foto"
      className="grid aspect-[4/3] w-full place-items-center rounded-t-xl bg-gradient-to-br from-muted to-accent/40 text-fraca/60"
    >
      <UtensilsCrossed className="h-10 w-10" strokeWidth={1.5} aria-hidden />
    </div>
  );
}

/** "1 pessoa" / "8 pessoas". */
export const textoDePessoas = (pessoas: number) => `${pessoas} ${pessoas === 1 ? 'pessoa' : 'pessoas'}`;

/**
 * O essencial para comprar, numa linha (o que a lista da loja mostra embaixo do preço): o peso ou a quantidade e
 * "serve N pessoas", só o que estiver preenchido ("1,5 kg · serve 8 pessoas"; sozinho, "Serve 8 pessoas").
 */
export function resumoDoProduto(p: Pick<Produto, 'pesoOuQuantidade' | 'servePessoas'>): string {
  const texto = [p.pesoOuQuantidade?.trim(), p.servePessoas ? `serve ${textoDePessoas(p.servePessoas)}` : ''].filter(Boolean).join(' · ');
  return texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1);
}

/**
 * O preço de uma unidade de venda, como a loja mostra: "R$ 80,00 / bandeja" (sem unidade no cadastro, "/ un.": decisão
 * da dona de 26/11/2026, como no cardápio dela). O produto vendido por peso mostra o preço do kg ("R$ 288,00 / kg") e,
 * embaixo, "Pedido mínimo de {o menor peso marcado}".
 */
export function PrecoDoProduto({ produto, embalagem, grande, className }: { produto: Produto; embalagem?: Embalagem; grande?: boolean; className?: string }) {
  const valor = cn('font-semibold text-primary-forte', grande && 'font-titulo text-[22px]');
  if (vendidoPorPeso(produto)) {
    const minimo = menorPeso(produto);
    return (
      <div className={cn(!grande && 'mt-1 text-[14px]', className)}>
        <p className="numeros">
          <span className={valor}>{formatarReais(precoDoPeso(produto, embalagem, 1000))}</span>{' '}
          <span className="text-[13px] text-muted-foreground">/ kg</span>
          {/* TEXTO NOVO: "/ kg" */}
        </p>
        {minimo && <p className="numeros text-[12px] leading-snug text-muted-foreground">{`Pedido mínimo de ${rotuloDoPeso(minimo)}` /* TEXTO NOVO */}</p>}
      </div>
    );
  }
  return (
    <p className={cn('numeros', !grande && 'mt-1 text-[14px]', className)}>
      <span className={valor}>{formatarReais(arredondar(valorUnitario(produto, embalagem)))}</span>{' '}
      <span className="text-[13px] text-muted-foreground">/ {produto.unidadeDeVenda?.trim() || 'un.' /* TEXTO NOVO: "un." no lugar de "unidade" */}</span>
    </p>
  );
}

/**
 * A escolha do peso, na janela do produto vendido por peso (26/11/2026): os pesos que o ADM marcou, cada um com o seu
 * preço (o menor já vem marcado, para nunca ir à sacola sem peso), quantas porções e "Adicionar". O mesmo peso soma na
 * linha que já está na sacola; outro peso é outra linha. Depois de pôr, a janela fecha (a barra da sacola mostra o total).
 */
function EscolhaDoPeso({ produto, embalagem, aoAdicionar }: { produto: Produto; embalagem?: Embalagem; aoAdicionar(): void }) {
  const { linhas, adicionar } = useSacola();
  const { aberta } = useVitrineAberta();
  const pesos = pesosDe(produto);
  const [peso, setPeso] = useState<PesoDeVenda | undefined>(pesos[0]);
  const [quantidade, setQuantidade] = useState(1);
  const id = useId();
  if (!estaAVenda(produto)) return <ControleDaSacola produto={produto} />;

  async function por() {
    if (peso === undefined) return;
    const jaHavia = linhas.find((l) => l.produtoId === produto.id && l.pesoEscolhido === peso)?.quantidade ?? 0;
    if (await adicionar(produto.id, jaHavia + quantidade, peso)) aoAdicionar();
  }

  return (
    <div className="grid gap-3">
      <h3 id={`${id}-pesos`} className="sobretitulo">
        Escolha o peso
        {/* TEXTO NOVO */}
      </h3>
      <div role="radiogroup" aria-labelledby={`${id}-pesos`} className="grid grid-cols-2 gap-2">
        {pesos.map((g) => {
          const ligado = g === peso;
          return (
            <button
              key={g}
              type="button"
              role="radio"
              aria-checked={ligado}
              onClick={() => setPeso(g)}
              className={cn(
                'flex min-w-0 items-center gap-2 rounded-md border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                ligado ? 'border-primary bg-accent text-accent-foreground' : 'bg-card hover:border-primary/50',
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="numeros block text-sm font-semibold">{rotuloDoPeso(g)}</span>
                <span className="numeros block text-[12px] text-muted-foreground">{formatarReais(precoDoPeso(produto, embalagem, g))}</span>
              </span>
              {ligado && <Check className="h-4 w-4 shrink-0" aria-hidden />}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-3">
        <CampoQuantidade compacto rotulo={produto.nome} valor={quantidade} min={1} aoMudar={setQuantidade} />
        <Button className="h-10 min-w-0 flex-1 rounded-full" disabled={!aberta || peso === undefined} onClick={() => void por()}>
          Adicionar
        </Button>
      </div>
    </div>
  );
}

/**
 * Adicionar, que vira − n + quando está na sacola; produto esgotado mostra só o aviso (não dá para pôr na sacola).
 * `forma`: 'texto' (padrão) é o botão "Adicionar"; 'mais' é o botão quadrado "+" da lista da vitrine; 'cartao' (11/11/2026)
 * é o botão cheio "+ Adicionar" dos cartões e dos destaques, que o leitor de tela ouve com o nome do produto; 'lista'
 * (12/11/2026, o desenho da dona) é o mesmo botão cheio com a sacola no lugar do "+", nas linhas da lista.
 * O produto vendido por peso (26/11/2026) não vai direto à sacola: o botão chama `aoEscolherPeso` (a janela do produto,
 * com a escolha do peso) e nunca vira − n + (cada peso é uma linha, mudada na página da sacola).
 */
export function ControleDaSacola({
  produto,
  className,
  forma = 'texto',
  aoEscolherPeso,
}: {
  produto: Produto;
  className?: string;
  forma?: 'texto' | 'mais' | 'cartao' | 'lista';
  aoEscolherPeso?: () => void;
}) {
  const { linhas, definir, adicionar } = useSacola();
  // a vitrine fechada (06/11/2026): não põe nem aumenta (diminuir e tirar continuam)
  const { aberta } = useVitrineAberta();
  const porPeso = vendidoPorPeso(produto);
  const linha = porPeso ? undefined : linhas.find((l) => l.produtoId === produto.id);
  const aoAdicionar = () => (porPeso ? aoEscolherPeso?.() : void adicionar(produto.id, 1));
  if (!estaAVenda(produto)) {
    return (
      <span className={cn('inline-flex h-10 items-center justify-center rounded-full border border-border bg-muted px-4 text-[13px] font-semibold text-muted-foreground', className)}>
        Esgotado
      </span>
    );
  }
  // pôr ou aumentar relê o produto guardado antes (`adicionar`), para não pôr na sacola algo que acabou de esgotar
  if (linha)
    return (
      <CampoQuantidade
        compacto
        rotulo={produto.nome}
        valor={linha.quantidade}
        {...(!aberta && { max: linha.quantidade })}
        aoMudar={(n) => (n > linha.quantidade ? void adicionar(produto.id, n) : definir(produto.id, n))}
      />
    );
  if (forma === 'cartao' || forma === 'lista') {
    const Icone = forma === 'lista' ? ShoppingBag : Plus;
    return (
      <button
        type="button"
        aria-label={`Adicionar ${produto.nome}`}
        disabled={!aberta}
        onClick={aoAdicionar}
        className={cn(
          'inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-[14px] font-semibold text-primary-foreground shadow-sm transition-[background-color,transform] hover:bg-primary-forte focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card motion-safe:active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-primary',
          className,
        )}
      >
        <Icone className="h-4 w-4" aria-hidden />
        Adicionar
      </button>
    );
  }
  if (forma === 'mais') {
    return (
      <button
        type="button"
        aria-label={`Adicionar ${produto.nome}`}
        disabled={!aberta}
        onClick={aoAdicionar}
        className={cn(
          'grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground shadow-sm transition-colors hover:bg-primary-forte focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-primary',
          className,
        )}
      >
        <Plus className="h-5 w-5" aria-hidden />
      </button>
    );
  }
  return (
    <Button
      variant="outline"
      className={cn('h-10 w-full rounded-full border-primary/60 text-primary-forte hover:border-primary hover:bg-accent', className)}
      disabled={!aberta}
      onClick={aoAdicionar}
    >
      Adicionar
    </Button>
  );
}

/**
 * Os detalhes de um produto na loja: o carrossel das fotos e dos vídeos (a foto de capa primeiro), o nome, o preço por
 * unidade de venda, a descrição inteira e o bloco "Informações" com tudo o que o cliente precisa para comprar (pedido
 * da dona de 16/10/2026): peso ou quantidade, quantas pessoas serve, como é vendido e o tamanho da embalagem, só o que
 * estiver preenchido (sem nada preenchido, o bloco não aparece). A área da imagem fica sempre no alto: sem foto nem
 * vídeo, o mesmo espaço neutro da lista. Um vídeo só carrega quando a parte dele aparece no carrossel e nunca toca
 * sozinho.
 */
export function DetalheDoProduto({ produto, embalagem, aoFechar }: { produto: Produto; embalagem?: Embalagem; aoFechar(): void }) {
  // a vitrine mostra até 4 fotos e 1 vídeo (os dados antigos podem ter mais: ficam só no ADM)
  const fotos = fotosDaVitrine(produto);
  const video = videoDaVitrine(produto);
  const informacoes = (
    [
      ['Peso ou quantidade', produto.pesoOuQuantidade?.trim()],
      ['Serve', produto.servePessoas ? textoDePessoas(produto.servePessoas) : ''],
      ['Vendido por', produto.unidadeDeVenda?.trim()],
      ['Embalagem', embalagem?.tamanho?.trim()],
    ] as [string, string | undefined][]
  ).filter((linha): linha is [string, string] => !!linha[1]);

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
        {fotos.length > 0 || video ? (
          <CarrosselDoProduto fotos={fotos} video={video} nome={produto.nome} />
        ) : (
          <EspacoSemFoto nome={produto.nome} />
        )}
        <div className="grid gap-4 p-5 sm:p-6">
          <DialogHeader className="gap-1 pr-8 text-left">
            <p className="sobretitulo">{produto.categoria}</p>
            <DialogTitle className="text-[22px] leading-tight">{emFrase(produto.nome)}</DialogTitle>
          </DialogHeader>
          <PrecoDoProduto produto={produto} embalagem={embalagem} grande />
          {produto.descricao && <p className="whitespace-pre-line break-words text-[14px] leading-relaxed text-muted-foreground">{produto.descricao}</p>}
          {informacoes.length > 0 && (
            <section aria-labelledby={`informacoes-${produto.id}`} className="rounded-lg border border-border bg-muted/40 px-4 py-3">
              <h3 id={`informacoes-${produto.id}`} className="sobretitulo mb-1.5">
                Informações
              </h3>
              <dl className="text-[14px]">
                {informacoes.map(([rotulo, valor]) => (
                  <div key={rotulo} className="flex items-baseline justify-between gap-3 border-b border-border/60 py-1.5 last:border-b-0">
                    <dt className="shrink-0 text-muted-foreground">{rotulo}</dt>
                    <dd className="min-w-0 break-words text-right font-medium text-foreground">{valor}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {vendidoPorPeso(produto) ? (
            <EscolhaDoPeso produto={produto} embalagem={embalagem} aoAdicionar={aoFechar} />
          ) : (
            <div className="flex justify-end">
              <div className="flex w-full justify-end sm:w-[9rem]">
                <ControleDaSacola produto={produto} className="w-full" />
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
