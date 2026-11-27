import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShoppingBag } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/componentes/ui/button';
import { Input } from '@/componentes/ui/input';
import { Label } from '@/componentes/ui/label';
import { useEmbalagens, useProdutos } from '@/dados/consultas';
import { chaveDaLoja } from '@/dados/base-da-api';
import { useRepositorios } from '@/dados/contexto';
import { normalizarCodigo, rotuloDoCupom, type CupomDoPedido } from '@/dominio/cupons';
import { useVitrineAberta } from './vitrine-aberta';
import { arredondar, formatarReais } from '@/dominio/dinheiro';
import { textoDoFrete, type FreteDoPedido } from '@/dominio/frete';
import { montarItem, totais, type ItemDoPedido } from '@/dominio/pedidos';
import { estaAVenda, pesosDe, PESOS_DE_VENDA, vendidoPorPeso, type PesoDeVenda, type Produto } from '@/dominio/produtos';
import { useVitrineDoRegra3Fechada } from './so-administradores-no-regra3';

/**
 * A loja vende por unidade; `modo` fica na linha guardada para o formato não mudar. O produto vendido por peso
 * (26/11/2026) guarda o peso escolhido em `pesoEscolhido` (gramas) e `quantidade` é o número de porções daquele peso;
 * cada peso é uma linha. As linhas guardadas antes disso não têm o campo e continuam valendo.
 */
export interface LinhaDaSacola {
  produtoId: string;
  modo: 'unidades';
  quantidade: number;
  pesoEscolhido?: PesoDeVenda;
}

/** A mesma linha: o mesmo produto e o mesmo peso (ou os dois sem peso). */
const mesmaLinha = (l: LinhaDaSacola, produtoId: string, pesoEscolhido?: PesoDeVenda) => l.produtoId === produtoId && l.pesoEscolhido === pesoEscolhido;

/** A chave de uma linha (ou de um item) da sacola nas listas da tela: o produto e o peso. */
export const chaveDaLinha = (l: { produtoId: string; pesoEscolhido?: PesoDeVenda }) => `${l.produtoId}:${l.pesoEscolhido ?? ''}`;

/**
 * A linha combina com o jeito de vender do produto de hoje: a do produto por peso precisa de um peso que ele ainda
 * oferece; a do produto por unidade, de nenhum peso. A que não combina sai da sacola como as esgotadas (o mesmo aviso).
 */
export const linhaValeParaOProduto = (l: Pick<LinhaDaSacola, 'pesoEscolhido'>, p: Pick<Produto, 'vendaPorPeso'>) =>
  vendidoPorPeso(p) ? l.pesoEscolhido !== undefined && pesosDe(p).includes(l.pesoEscolhido) : l.pesoEscolhido === undefined;

/** A sacola guardada neste navegador: a de cada loja aberta pela barra é só dela (`encomendas:sacola@<nome>`, 03/11/2026). */
const chave = () => chaveDaLoja('encomendas:sacola');

/** Estado da navegação para a página da sacola: um aviso curto no alto (o "Repetir encomenda" usa), se houver. */
export interface AvisoParaASacola {
  aviso?: string;
}

/** Lê a sacola guardada; linhas antigas "por pessoas" (de quando a loja vendia assim) e pesos que não existem são descartados. */
function ler(): LinhaDaSacola[] {
  try {
    const bruto = JSON.parse(localStorage.getItem(chave()) ?? '[]');
    if (!Array.isArray(bruto)) return [];
    return bruto.filter(
      (l): l is LinhaDaSacola =>
        l &&
        typeof l.produtoId === 'string' &&
        l.modo === 'unidades' &&
        Number.isInteger(l.quantidade) &&
        l.quantidade > 0 &&
        (l.pesoEscolhido === undefined || (PESOS_DE_VENDA as readonly unknown[]).includes(l.pesoEscolhido)),
    );
  } catch {
    return [];
  }
}

interface ContextoDaSacola {
  linhas: LinhaDaSacola[];
  /** A quantidade da linha do produto (e do peso, no produto por peso). Quantidade 0 sem peso tira todas as linhas do produto. */
  definir(produtoId: string, quantidade: number, pesoEscolhido?: PesoDeVenda): void;
  limpar(): void;
  /**
   * Para pôr (ou aumentar) um item: relê o produto guardado antes. Se acabou de esgotar, recusa, tira o item da sacola,
   * avisa (`esgotouAgora`) e manda a tela reler os produtos. Devolve se entrou.
   */
  adicionar(produtoId: string, quantidade: number, pesoEscolhido?: PesoDeVenda): Promise<boolean>;
  /** Algum item guardado esgotou e saiu da sacola (a loja mostra um aviso curto). */
  saiuEsgotado: boolean;
  /** O cliente tentou pôr um produto que acabou de esgotar (a loja e a página da sacola mostram MENSAGEM_ACABOU_DE_ESGOTAR). */
  esgotouAgora: boolean;
  dispensarAviso(): void;
  /** O código do cupom de desconto aplicado (04/11/2026): vale da sacola até o fim do Finalizar; `limpar` também tira. */
  cupom?: string;
  usarCupom(codigo: string | undefined): void;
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
  const [cupom, usarCupom] = useState<string>();
  // o catálogo é público (03/11/2026): todo visitante, com ou sem conta, o conhece para limpar a sacola e somar o total;
  // na vitrine fechada do Regra 3 (as páginas da senha, sem o ADM), não é pedido
  const produtos = useProdutos({ enabled: !useVitrineDoRegra3Fechada() });
  const esgotadosNoCatalogo = useEsgotadosNoCatalogo();
  const consultas = useQueryClient();
  // a vitrine fechada (06/11/2026): nada entra nem aumenta na sacola (as telas também desligam os botões)
  const { aberta } = useVitrineAberta();

  // Ao conhecer o catálogo, as linhas de produtos esgotados saem da sacola guardada; também as de um peso que o
  // produto não oferece mais (ou sem peso, num produto que agora é por peso), com o mesmo aviso.
  useEffect(() => {
    if (!produtos.data) return;
    const catalogo = produtos.data;
    const sai = (l: LinhaDaSacola) => {
      const p = catalogo.find((x) => x.id === l.produtoId);
      return !!p && (!estaAVenda(p) || !linhaValeParaOProduto(l, p));
    };
    if (!linhas.some(sai)) return;
    setLinhas(linhas.filter((l) => !sai(l)));
    setSaiuEsgotado(true);
  }, [produtos.data, linhas]);

  useEffect(() => {
    try {
      localStorage.setItem(chave(), JSON.stringify(linhas));
    } catch {
      /* sem armazenamento: a sacola vale só nesta visita */
    }
  }, [linhas]);

  // Um produto (e um peso, no produto por peso) tem uma só linha: a quantidade nova substitui, quantidade 0 remove
  // (0 sem peso remove todas as linhas do produto: é o que a saída dos esgotados usa).
  const definir = useCallback((produtoId: string, quantidade: number, pesoEscolhido?: PesoDeVenda) => {
    setLinhas((atual) => {
      if (!(quantidade > 0))
        return atual.filter((l) => (pesoEscolhido === undefined ? l.produtoId !== produtoId : !mesmaLinha(l, produtoId, pesoEscolhido)));
      const nova: LinhaDaSacola = { produtoId, modo: 'unidades', quantidade, ...(pesoEscolhido !== undefined && { pesoEscolhido }) };
      if (!atual.some((l) => mesmaLinha(l, produtoId, pesoEscolhido))) return [...atual, nova];
      return atual.map((l) => (mesmaLinha(l, produtoId, pesoEscolhido) ? nova : l));
    });
  }, []);
  const limpar = useCallback(() => {
    setLinhas([]);
    usarCupom(undefined);
  }, []);

  const adicionar = useCallback(
    async (produtoId: string, quantidade: number, pesoEscolhido?: PesoDeVenda) => {
      if (!aberta) return false;
      const esgotou = (await esgotadosNoCatalogo([produtoId])).length > 0;
      if (esgotou) {
        definir(produtoId, 0);
        setEsgotouAgora(true);
        void consultas.invalidateQueries({ queryKey: ['produtos'] });
        return false;
      }
      setEsgotouAgora(false);
      definir(produtoId, quantidade, pesoEscolhido);
      return true;
    },
    [esgotadosNoCatalogo, definir, consultas, aberta],
  );

  const dispensarAviso = useCallback(() => {
    setSaiuEsgotado(false);
    setEsgotouAgora(false);
  }, []);
  const valor = useMemo(
    () => ({ linhas, definir, limpar, adicionar, saiuEsgotado, esgotouAgora, dispensarAviso, cupom, usarCupom }),
    [linhas, definir, limpar, adicionar, saiuEsgotado, esgotouAgora, dispensarAviso, cupom],
  );
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useSacola(): ContextoDaSacola {
  const c = useContext(Contexto);
  if (!c) throw new Error('useSacola precisa estar dentro de ProvedorDaSacola.');
  return c;
}

/** A pergunta ao servidor pelo desconto de um código neste subtotal (a sacola e o "Aplicar" usam a mesma). */
const perguntaDoCupom = (codigo: string, subtotal: number) => ['cupom', codigo, subtotal] as const;

/**
 * Monta os itens com os preços atuais; produtos que saíram do catálogo ou esgotaram ficam de fora.
 * `esgotados`: os ids das linhas guardadas cujo produto esgotou (o Finalizar as tira da sacola, com aviso).
 * O cupom aplicado (04/11/2026) é conferido de novo no servidor a cada subtotal: `cupom` é o código e o desconto quando
 * vale, e o `total` já vem com o desconto (só nos produtos; o frete é somado à parte); `recusaDoCupom` é o motivo
 * quando deixou de valer (o subtotal ficou abaixo do mínimo, por exemplo). `conferindoCupom`: o código aplicado ainda
 * espera a resposta do servidor (o Finalizar não confirma nesse meio-tempo, para a encomenda não ir sem o desconto).
 */
export function useItensDaSacola(): {
  itens: ItemDoPedido[];
  subtotal: number;
  total: number;
  carregando: boolean;
  esgotados: string[];
  cupom?: CupomDoPedido;
  recusaDoCupom?: string;
  conferindoCupom: boolean;
} {
  const { linhas, cupom: codigo } = useSacola();
  // na vitrine fechada do Regra 3 (as páginas da senha, sem o ADM), nada é pedido: a sacola fica vazia
  const comCatalogo = !useVitrineDoRegra3Fechada();
  const produtos = useProdutos({ enabled: comCatalogo });
  const embalagens = useEmbalagens({ enabled: comCatalogo });
  const { cupons } = useRepositorios();
  const montados = useMemo(() => {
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
      // um peso que o produto não oferece mais: a sacola tira a linha (com o aviso dos esgotados) e ela não entra no total
      if (!linhaValeParaOProduto(l, p)) continue;
      itens.push(montarItem(p, embalagens.data.find((e) => e.id === p.embalagemId), l.modo, l.quantidade, l.pesoEscolhido));
    }
    return { itens, ...totais(itens), carregando, esgotados };
  }, [linhas, produtos.data, embalagens.data, produtos.isLoading, embalagens.isLoading]);
  const conferido = useQuery({
    queryKey: perguntaDoCupom(codigo ?? '', montados.subtotal),
    queryFn: () => cupons.conferir(codigo!, montados.subtotal),
    enabled: !!codigo && montados.itens.length > 0,
    retry: false,
    staleTime: 60_000,
  });
  // depois de uma recusa, o desconto que valia antes (guardado na consulta) não vale mais
  const cupom = codigo && !conferido.isError ? conferido.data : undefined;
  const recusaDoCupom = codigo && conferido.error instanceof Error ? conferido.error.message : undefined;
  const conferindoCupom = !!codigo && montados.itens.length > 0 && conferido.isPending;
  return { ...montados, conferindoCupom, total: arredondar(montados.total - (cupom?.desconto ?? 0)), ...(cupom && { cupom }), ...(recusaDoCupom && { recusaDoCupom }) };
}

function textoDaLinhaDoFrete(frete: FreteDoPedido | 'calculando' | 'no-proximo-passo' | undefined, retirada?: boolean): string {
  if (retirada) return textoDoFrete(undefined, true);
  if (frete === 'calculando') return 'Calculando…';
  if (frete === 'no-proximo-passo') return 'Calculado no próximo passo';
  return textoDoFrete(frete, false, formatarReais);
}

/**
 * O cupom de desconto (04/11/2026), na sacola e no Resumo do Finalizar: o campo "Cupom de desconto" com "Aplicar" (o
 * servidor confere o código; a recusa aparece embaixo) ou, com um cupom aplicado, "Remover cupom". A linha do desconto
 * fica no `ResumoDosValores`. Enter no campo aplica (e não envia o formulário do pagamento em volta).
 */
export function CampoDoCupom() {
  const { cupom: aplicado, usarCupom } = useSacola();
  const { subtotal, recusaDoCupom } = useItensDaSacola();
  const { cupons } = useRepositorios();
  const consultas = useQueryClient();
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const [conferindo, setConferindo] = useState(false);
  const id = useId();

  if (aplicado)
    return (
      <div className="grid gap-2">
        {recusaDoCupom && (
          <p role="alert" className="text-[13px] text-destructive">
            {recusaDoCupom}
          </p>
        )}
        <Button variant="outline" size="sm" className="w-fit" onClick={() => usarCupom(undefined)}>
          Remover cupom
        </Button>
      </div>
    );

  async function aplicar() {
    const limpo = normalizarCodigo(codigo);
    if (!limpo || conferindo) return;
    setConferindo(true);
    setErro('');
    try {
      const conferido = await cupons.conferir(limpo, subtotal);
      consultas.setQueryData(perguntaDoCupom(conferido.codigo, subtotal), conferido);
      usarCupom(conferido.codigo);
      setCodigo('');
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : '');
    } finally {
      setConferindo(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Cupom de desconto</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          value={codigo}
          autoCapitalize="characters"
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? `${id}-erro` : undefined}
          className="uppercase"
          onChange={(e) => {
            setCodigo(e.target.value);
            setErro('');
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            void aplicar();
          }}
        />
        <Button variant="outline" className="h-11 shrink-0" disabled={conferindo || !normalizarCodigo(codigo)} onClick={() => void aplicar()}>
          Aplicar
        </Button>
      </div>
      {erro && (
        <p id={`${id}-erro`} className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}

/**
 * Subtotal, desconto do cupom, entrega e total. `frete`: o calculado (o valor e a distância), "calculando" enquanto se
 * pergunta, "no-proximo-passo" (a sacola, quando ainda não dá para calcular) ou nada ("A Combinar": os pedidos de antes
 * do frete). `retirada`: sem frete. `cupom`: a linha "Desconto ({código})", antes do frete (o desconto é só nos
 * produtos). `rotuloDoFrete`: o nome da linha ("Entrega", ou "Frete" na sacola).
 */
export function ResumoDosValores({
  subtotal,
  total,
  frete,
  retirada,
  cupom,
  rotuloDoFrete = 'Entrega',
}: {
  itens: ItemDoPedido[];
  subtotal: number;
  total: number;
  frete?: FreteDoPedido | 'calculando' | 'no-proximo-passo';
  retirada?: boolean;
  cupom?: CupomDoPedido;
  rotuloDoFrete?: string;
}) {
  return (
    <dl className="grid gap-2 text-sm">
      <div className="flex justify-between gap-4">
        <dt className="text-muted-foreground">Subtotal</dt>
        <dd className="numeros font-medium">{formatarReais(subtotal)}</dd>
      </div>
      <div className="flex justify-between gap-4 text-muted-foreground">
        <dt>{rotuloDoFrete}</dt>
        <dd className="numeros text-right">{textoDaLinhaDoFrete(frete, retirada)}</dd>
      </div>
      {/* o cupom logo abaixo da entrega, com a porcentagem no cupom de porcentagem (06/11/2026) */}
      {cupom && (
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">{rotuloDoCupom(cupom)}</dt>
          <dd className="numeros font-medium text-success">{formatarReais(-cupom.desconto)}</dd>
        </div>
      )}
      <div className="mt-1 flex items-baseline justify-between gap-4 border-t pt-3">
        <dt className="font-semibold">Total</dt>
        <dd className="numeros font-titulo text-[22px] font-semibold text-foreground">{formatarReais(total)}</dd>
      </div>
    </dl>
  );
}

/** Fixa no rodapé enquanto há itens: quantas unidades, o total e "Ver sacola", que leva à página da sacola. */
/** Se a barra da sacola (presa embaixo) está na tela: a sacola tem itens. Quem desenha o fim da página usa isto para guardar o espaço dela. */
export function useBarraDaSacolaVisivel(): boolean {
  const { itens, carregando } = useItensDaSacola();
  return !carregando && itens.length > 0;
}

export function BarraDaSacola() {
  const { itens, total, carregando } = useItensDaSacola();
  const unidades = itens.reduce((soma, i) => soma + i.quantidade, 0);
  if (carregando || itens.length === 0) return null;
  return (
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
        <Button asChild className="shrink-0">
          <Link to="/sacola">Ver sacola</Link>
        </Button>
      </div>
    </div>
  );
}
