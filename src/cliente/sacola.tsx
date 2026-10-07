import { ShoppingBag, Trash2 } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { useAgenda, useEmbalagens, useProdutos } from '@/dados/consultas';
import { encomendasEncerradas } from '@/dominio/agenda';
import { formatarReais } from '@/dominio/dinheiro';
import { montarItem, rotuloDaQuantidade, totais, type ItemDoPedido } from '@/dominio/pedidos';
import { estaAVenda } from '@/dominio/produtos';
import { relogio } from '@/lib/relogio';

/** A loja vende só por unidade; `modo` fica na linha guardada para o formato não mudar. */
export interface LinhaDaSacola {
  produtoId: string;
  modo: 'unidades';
  quantidade: number;
}

const CHAVE = 'encomendas:sacola';

/** Estado da navegação que pede para a barra abrir o painel da sacola ao chegar (com um aviso curto, se houver). */
export interface PedidoParaAbrirASacola {
  abrirSacola: true;
  aviso?: string;
}

/** Lê a sacola guardada; linhas antigas "por pessoas" (de quando a loja vendia assim) são descartadas. */
function ler(): LinhaDaSacola[] {
  try {
    const bruto = JSON.parse(localStorage.getItem(CHAVE) ?? '[]');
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
  /** Algum item guardado esgotou e saiu da sacola (a loja mostra um aviso curto). */
  saiuEsgotado: boolean;
  dispensarAviso(): void;
}
const Contexto = createContext<ContextoDaSacola | null>(null);

export const AVISO_DE_ESGOTADOS = 'Alguns itens esgotaram e saíram da sacola.';

export function ProvedorDaSacola({ children }: { children: ReactNode }) {
  const [linhas, setLinhas] = useState<LinhaDaSacola[]>(ler);
  const [saiuEsgotado, setSaiuEsgotado] = useState(false);
  const produtos = useProdutos();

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
      localStorage.setItem(CHAVE, JSON.stringify(linhas));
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

  const dispensarAviso = useCallback(() => setSaiuEsgotado(false), []);

  const valor = useMemo(() => ({ linhas, definir, limpar, saiuEsgotado, dispensarAviso }), [linhas, definir, limpar, saiuEsgotado, dispensarAviso]);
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

export function ResumoDosValores({ subtotal, total }: { itens: ItemDoPedido[]; subtotal: number; total: number }) {
  return (
    <dl className="grid gap-2 text-sm">
      <div className="flex justify-between gap-4">
        <dt>Subtotal</dt>
        <dd className="numeros font-semibold">{formatarReais(subtotal)}</dd>
      </div>
      <div className="flex justify-between gap-4 text-muted-foreground">
        <dt>Entrega</dt>
        <dd>a combinar</dd>
      </div>
      <div className="flex items-baseline justify-between gap-4 border-t pt-3">
        <dt className="font-semibold">Total</dt>
        <dd className="numeros font-titulo text-2xl font-semibold text-primary-forte">{formatarReais(total)}</dd>
      </div>
    </dl>
  );
}

export function PainelDaSacola({ aberto, aoFechar, aviso }: { aberto: boolean; aoFechar(): void; aviso?: string }) {
  const { definir } = useSacola();
  const { itens, subtotal, total } = useItensDaSacola();
  const agenda = useAgenda();
  const encerradas = !!agenda.data && encomendasEncerradas(agenda.data, relogio.agora());
  const navegar = useNavigate();

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && aoFechar()}>
      <DialogContent aria-describedby={undefined} className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Sua encomenda</DialogTitle>
        </DialogHeader>
        {aviso && (
          <Alerta tipo="aviso" className="mb-0">
            {aviso}
          </Alerta>
        )}
        <ul className="grid gap-3">
          {itens.map((i) => (
            <li key={i.produtoId} className="flex items-start justify-between gap-3 text-sm">
              <div className="min-w-0">
                <p className="font-semibold">{i.nome}</p>
                <p className="numeros text-muted-foreground">
                  {rotuloDaQuantidade(i)} — {formatarReais(i.valor)}
                </p>
              </div>
              <Button variant="ghost" size="icon" aria-label={`Remover ${i.nome}`} onClick={() => definir(i.produtoId, 0)}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
        <ResumoDosValores itens={itens} subtotal={subtotal} total={total} />
        {encerradas && <p className="text-center text-sm font-semibold text-muted-foreground">Encomendas encerradas.</p>}
        <Button
          size="lg"
          className="w-full"
          disabled={itens.length === 0 || encerradas}
          onClick={() => {
            aoFechar();
            navegar('/finalizar');
          }}
        >
          Finalizar encomenda
        </Button>
      </DialogContent>
    </Dialog>
  );
}

/** Fixa no rodapé enquanto há itens; abre o painel da sacola. */
export function BarraDaSacola() {
  const { itens, total, carregando } = useItensDaSacola();
  const [aberto, setAberto] = useState(false);
  const [aviso, setAviso] = useState('');
  const { state, key } = useLocation();
  // "Repetir encomenda" chega à loja pedindo a sacola aberta; reage a cada navegação, não a cada render.
  useEffect(() => {
    const pedido = state as PedidoParaAbrirASacola | null;
    if (!pedido?.abrirSacola) return;
    setAberto(true);
    setAviso(pedido.aviso ?? '');
  }, [key]);
  if (carregando || itens.length === 0) return null;
  return (
    <>
      <div role="region" aria-label="Sacola" className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div>
            <p className="text-[13px] text-muted-foreground">{itens.length === 1 ? '1 item' : `${itens.length} itens`}</p>
            <p className="numeros font-titulo text-lg font-semibold">{formatarReais(total)}</p>
          </div>
          <Button onClick={() => setAberto(true)}>
            <ShoppingBag aria-hidden />
            Ver sacola
          </Button>
        </div>
      </div>
      <PainelDaSacola
        aberto={aberto}
        aviso={aviso}
        aoFechar={() => {
          setAberto(false);
          setAviso('');
        }}
      />
    </>
  );
}
