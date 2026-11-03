import { useQueryClient } from '@tanstack/react-query';
import { ShoppingBag, Trash2 } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CampoQuantidade } from '@/componentes/ui/campo-quantidade';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { useEmbalagens, useProdutos } from '@/dados/consultas';
import { chaveDaLoja } from '@/dados/base-da-api';
import { useRepositorios } from '@/dados/contexto';
import { formatarReais } from '@/dominio/dinheiro';
import { textoDoFrete, type FreteDoPedido } from '@/dominio/frete';
import { montarItem, rotuloDaQuantidade, totais, type ItemDoPedido } from '@/dominio/pedidos';
import { estaAVenda } from '@/dominio/produtos';
import { emFrase } from '@/lib/titulo';

/** A loja vende só por unidade; `modo` fica na linha guardada para o formato não mudar. */
export interface LinhaDaSacola {
  produtoId: string;
  modo: 'unidades';
  quantidade: number;
}

/** A sacola guardada neste navegador: a de cada loja aberta pela barra é só dela (`encomendas:sacola@<nome>`, 03/11/2026). */
const chave = () => chaveDaLoja('encomendas:sacola');

/** Estado da navegação que pede para a barra abrir o painel da sacola ao chegar (com um aviso curto, se houver). */
export interface PedidoParaAbrirASacola {
  abrirSacola: true;
  aviso?: string;
}

/** Lê a sacola guardada; linhas antigas "por pessoas" (de quando a loja vendia assim) são descartadas. */
function ler(): LinhaDaSacola[] {
  try {
    const bruto = JSON.parse(localStorage.getItem(chave()) ?? '[]');
    if (!Array.isArray(bruto)) return [];
    return bruto.filter(
      (l): l is LinhaDaSacola =>
        l && typeof l.produtoId === 'string' && l.modo === 'unidades' && Number.isInteger(l.quantidade) && l.quantidade > 0,
    );
  } catch {
    return [];
  }
}

interface ContextoDaSacola {
  linhas: LinhaDaSacola[];
  definir(produtoId: string, quantidade: number): void;
  limpar(): void;
  /**
   * Para pôr (ou aumentar) um item: relê o produto guardado antes. Se acabou de esgotar, recusa, tira o item da sacola,
   * avisa (`esgotouAgora`) e manda a tela reler os produtos. Devolve se entrou.
   */
  adicionar(produtoId: string, quantidade: number): Promise<boolean>;
  /** Algum item guardado esgotou e saiu da sacola (a loja mostra um aviso curto). */
  saiuEsgotado: boolean;
  /** O cliente tentou pôr um produto que acabou de esgotar (a loja e o painel mostram MENSAGEM_ACABOU_DE_ESGOTAR). */
  esgotouAgora: boolean;
  dispensarAviso(): void;
  /** Esquece só o `esgotouAgora` (o painel da sacola fechou). */
  dispensarEsgotouAgora(): void;
}
const Contexto = createContext<ContextoDaSacola | null>(null);

export const AVISO_DE_ESGOTADOS = 'Alguns itens esgotaram e saíram da sacola.';
export const MENSAGEM_ACABOU_DE_ESGOTAR = 'Este produto acabou de esgotar.';
/** Mais de um item esgotou na hora de confirmar a encomenda. */
export const MENSAGEM_ACABARAM_DE_ESGOTAR = 'Alguns produtos acabaram de esgotar e saíram da sacola.';

/** Relê o catálogo guardado (não o da tela, que pode estar velho) e devolve, dos ids pedidos, os que não estão à venda. */
export function useEsgotadosNoCatalogo() {
  const { produtos } = useRepositorios();
  return useCallback(
    async (ids: string[]) => {
      const catalogo = await produtos.listar();
      return ids.filter((id) => catalogo.some((p) => p.id === id && !estaAVenda(p)));
    },
    [produtos],
  );
}

export function ProvedorDaSacola({ children }: { children: ReactNode }) {
  const [linhas, setLinhas] = useState<LinhaDaSacola[]>(ler);
  const [saiuEsgotado, setSaiuEsgotado] = useState(false);
  const [esgotouAgora, setEsgotouAgora] = useState(false);
  // o catálogo é só de quem entrou (26/10/2026): na página de entrar e no acompanhamento pelo link, sem conta, nada é pedido
  const { conta } = useSessaoCliente();
  const produtos = useProdutos({ enabled: !!conta });
  const esgotadosNoCatalogo = useEsgotadosNoCatalogo();
  const consultas = useQueryClient();

  // Ao conhecer o catálogo, as linhas de produtos esgotados saem da sacola guardada.
  useEffect(() => {
    if (!produtos.data) return;
    const esgotados = new Set(produtos.data.filter((p) => !estaAVenda(p)).map((p) => p.id));
    if (!linhas.some((l) => esgotados.has(l.produtoId))) return;
    setLinhas(linhas.filter((l) => !esgotados.has(l.produtoId)));
    setSaiuEsgotado(true);
  }, [produtos.data, linhas]);

  useEffect(() => {
    try {
      localStorage.setItem(chave(), JSON.stringify(linhas));
    } catch {
      /* sem armazenamento: a sacola vale só nesta visita */
    }
  }, [linhas]);

  // Um produto tem uma só linha: a quantidade nova substitui, quantidade 0 remove.
  const definir = useCallback((produtoId: string, quantidade: number) => {
    setLinhas((atual) => {
      if (!(quantidade > 0)) return atual.filter((l) => l.produtoId !== produtoId);
      const nova: LinhaDaSacola = { produtoId, modo: 'unidades', quantidade };
      if (!atual.some((l) => l.produtoId === produtoId)) return [...atual, nova];
      return atual.map((l) => (l.produtoId === produtoId ? nova : l));
    });
  }, []);
  const limpar = useCallback(() => setLinhas([]), []);

  const adicionar = useCallback(
    async (produtoId: string, quantidade: number) => {
      const esgotou = (await esgotadosNoCatalogo([produtoId])).length > 0;
      if (esgotou) {
        definir(produtoId, 0);
        setEsgotouAgora(true);
        void consultas.invalidateQueries({ queryKey: ['produtos'] });
        return false;
      }
      setEsgotouAgora(false);
      definir(produtoId, quantidade);
      return true;
    },
    [esgotadosNoCatalogo, definir, consultas],
  );

  const dispensarAviso = useCallback(() => {
    setSaiuEsgotado(false);
    setEsgotouAgora(false);
  }, []);
  const dispensarEsgotouAgora = useCallback(() => setEsgotouAgora(false), []);

  const valor = useMemo(
    () => ({ linhas, definir, limpar, adicionar, saiuEsgotado, esgotouAgora, dispensarAviso, dispensarEsgotouAgora }),
    [linhas, definir, limpar, adicionar, saiuEsgotado, esgotouAgora, dispensarAviso, dispensarEsgotouAgora],
  );
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useSacola(): ContextoDaSacola {
  const c = useContext(Contexto);
  if (!c) throw new Error('useSacola precisa estar dentro de ProvedorDaSacola.');
  return c;
}

/**
 * Monta os itens com os preços atuais; produtos que saíram do catálogo ou esgotaram ficam de fora.
 * `esgotados`: os ids das linhas guardadas cujo produto esgotou (o Finalizar as tira da sacola, com aviso).
 */
export function useItensDaSacola(): { itens: ItemDoPedido[]; subtotal: number; total: number; carregando: boolean; esgotados: string[] } {
  const { linhas } = useSacola();
  const produtos = useProdutos();
  const embalagens = useEmbalagens();
  return useMemo(() => {
    const itens: ItemDoPedido[] = [];
    const esgotados: string[] = [];
    const carregando = produtos.isLoading || embalagens.isLoading;
    // Sem as duas listas o preço sairia sem a embalagem: não monta nada.
    if (!produtos.data || !embalagens.data) return { itens, subtotal: 0, total: 0, carregando, esgotados };
    for (const l of linhas) {
      const p = produtos.data.find((x) => x.id === l.produtoId);
      if (!p) continue;
      if (!estaAVenda(p)) {
        esgotados.push(p.id);
        continue;
      }
      itens.push(montarItem(p, embalagens.data.find((e) => e.id === p.embalagemId), l.modo, l.quantidade));
    }
    return { itens, ...totais(itens), carregando, esgotados };
  }, [linhas, produtos.data, embalagens.data, produtos.isLoading, embalagens.isLoading]);
}

/**
 * Subtotal, entrega e total. `frete`: o calculado (o valor e a distância), "calculando" enquanto o Finalizar pergunta,
 * ou nada ("A Combinar": a sacola, que ainda não tem endereço, e os pedidos de antes do frete). `retirada`: sem frete.
 */
export function ResumoDosValores({
  subtotal,
  total,
  frete,
  retirada,
}: {
  itens: ItemDoPedido[];
  subtotal: number;
  total: number;
  frete?: FreteDoPedido | 'calculando';
  retirada?: boolean;
}) {
  return (
    <dl className="grid gap-2 text-sm">
      <div className="flex justify-between gap-4">
        <dt className="text-muted-foreground">Subtotal</dt>
        <dd className="numeros font-medium">{formatarReais(subtotal)}</dd>
      </div>
      <div className="flex justify-between gap-4 text-muted-foreground">
        <dt>Entrega</dt>
        <dd className="numeros text-right">{frete === 'calculando' ? 'Calculando…' : textoDoFrete(frete, retirada, formatarReais)}</dd>
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-4 border-t pt-3">
        <dt className="font-semibold">Total</dt>
        <dd className="numeros font-titulo text-[22px] font-semibold text-foreground">{formatarReais(total)}</dd>
      </div>
    </dl>
  );
}

/** Painel da sacola: cada item com − n + e Remover, os valores e Finalizar. */
export function PainelDaSacola({ aberto, aoFechar, aviso }: { aberto: boolean; aoFechar(): void; aviso?: string }) {
  const { definir, adicionar, esgotouAgora } = useSacola();
  const { itens, subtotal, total } = useItensDaSacola();
  const navegar = useNavigate();

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && aoFechar()}>
      <DialogContent aria-describedby={undefined} className="max-h-[88vh] gap-5 overflow-y-auto p-5 sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-xl">Sua encomenda</DialogTitle>
        </DialogHeader>
        {(aviso || esgotouAgora) && (
          <Alerta tipo="aviso" className="mb-0">
            {esgotouAgora ? MENSAGEM_ACABOU_DE_ESGOTAR : aviso}
          </Alerta>
        )}
        {itens.length === 0 ? (
          <div className="py-6 text-center">
            <ShoppingBag className="mx-auto h-8 w-8 text-fraca" aria-hidden />
            <p className="mt-3 font-semibold">Sua sacola está vazia.</p>
          </div>
        ) : (
          <>
            <ul className="-mt-1 divide-y divide-border">
              {itens.map((i) => (
                <li key={i.produtoId} className="py-3.5 first:pt-1">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 font-titulo text-[15px] font-semibold leading-snug">{i.nome}</p>
                    <Button variant="ghost" size="icon" className="-mr-1.5 -mt-1 shrink-0" aria-label={`Remover ${i.nome}`} onClick={() => definir(i.produtoId, 0)}>
                      <Trash2 />
                    </Button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <CampoQuantidade
                      compacto
                      rotulo={i.nome}
                      valor={i.quantidade}
                      aoMudar={(n) => (n > i.quantidade ? void adicionar(i.produtoId, n) : definir(i.produtoId, n))}
                    />
                    <p className="numeros text-[13px] text-muted-foreground">
                      {emFrase(rotuloDaQuantidade(i))} · {formatarReais(i.valor)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="rounded-md bg-muted/60 p-4">
              <ResumoDosValores itens={itens} subtotal={subtotal} total={total} />
            </div>
          </>
        )}
        <div className="grid gap-2">
          <Button
            size="lg"
            className="w-full"
            disabled={itens.length === 0}
            onClick={() => {
              aoFechar();
              navegar('/finalizar');
            }}
          >
            Finalizar encomenda
          </Button>
          <Button variant="ghost" className="w-full" onClick={aoFechar}>
            Continuar comprando
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Fixa no rodapé enquanto há itens: quantas unidades, o total e "Ver sacola", que abre o painel. */
export function BarraDaSacola() {
  const { itens, total, carregando } = useItensDaSacola();
  const [aberto, setAberto] = useState(false);
  const [aviso, setAviso] = useState('');
  const { dispensarEsgotouAgora } = useSacola();
  const { state, key } = useLocation();
  // "Repetir encomenda" chega à loja pedindo a sacola aberta; reage a cada navegação, não a cada render.
  useEffect(() => {
    const pedido = state as PedidoParaAbrirASacola | null;
    if (!pedido?.abrirSacola) return;
    setAberto(true);
    setAviso(pedido.aviso ?? '');
  }, [key]);
  const unidades = itens.reduce((soma, i) => soma + i.quantidade, 0);
  // Com o painel aberto, ele fica (mesmo esvaziado pelo cliente), para não sumir debaixo do dedo.
  if (carregando || (itens.length === 0 && !aberto)) return null;
  return (
    <>
      {itens.length > 0 && (
        <div
          role="region"
          aria-label="Sacola"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border/80 bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-16px_hsl(var(--sombra)/0.25)] backdrop-blur"
        >
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent text-primary-forte" aria-hidden>
                <ShoppingBag className="h-[18px] w-[18px]" />
                <span className="numeros absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-foreground">
                  {unidades}
                </span>
              </span>
              <div className="min-w-0">
                <p className="text-[12px] leading-tight text-muted-foreground">{itens.length === 1 ? '1 item' : `${itens.length} itens`}</p>
                <p className="numeros font-titulo text-lg font-semibold leading-tight">{formatarReais(total)}</p>
              </div>
            </div>
            <Button className="shrink-0" onClick={() => setAberto(true)}>
              Ver sacola
            </Button>
          </div>
        </div>
      )}
      <PainelDaSacola
        aberto={aberto}
        aviso={aviso}
        aoFechar={() => {
          setAberto(false);
          setAviso('');
          dispensarEsgotouAgora(); // o "acabou de esgotar" vale só para esta abertura do painel
        }}
      />
    </>
  );
}
