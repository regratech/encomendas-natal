import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, UtensilsCrossed } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { useCategorias, useEmbalagens, useProdutos } from '@/dados/consultas';
import { criarProdutosFestasalva } from '@/dados/produtos-festasalva';
import { categoriasDaTela } from '@/dominio/categorias';
import { arredondar, formatarReais } from '@/dominio/dinheiro';
import { precoDeVenda } from '@/dominio/precificacao';
import type { Produto } from '@/dominio/produtos';
import { enderecoDaMiniatura } from '@/lib/midia';
import { emFrase } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { ContagemDaSelecao } from './selecao-em-lote';

/** O aviso antes de excluir (texto da dona, 05/11/2026). */
export const AVISO_DE_EXCLUIR = 'Excluir os produtos marcados do seu cardápio? As receitas e os insumos que só eles usam também saem.';
/** Quando algum dos marcados tem encomenda em aberto e fica (05/11/2026). */
export const AVISO_DE_ENCOMENDAS_EM_ABERTO = 'Alguns produtos têm encomendas em aberto e continuam no cardápio até serem entregues.';

/** A lista do servidor: só o administrador de outro buffet (sem o aviso do servidor, nem pergunta e fica vazia). */
export function useProdutosFestasalva() {
  const { produtosFestasalva } = useSessaoAdm();
  return useQuery({ queryKey: ['produtos-festasalva'], queryFn: () => criarProdutosFestasalva().listar(), enabled: produtosFestasalva });
}

/** O que a marca "Já no seu cardápio" faz: leva à página da cópia do buffet (`para`) ou abre a janela dela (`aoClicar`). */
export type AbrirACopia = { para: string } | { aoClicar(): void };

/** A cópia que o buffet tem de um produto do Regra 3: a marca `origemNoRegra3` ou, nos antigos sem ela, o mesmo id. */
export function copiaNoBuffet(produtos: Produto[], idNoRegra3: string): Produto | undefined {
  return (
    produtos.find((p) => p.origemNoRegra3 === idNoRegra3) ??
    produtos.find((p) => p.id === idNoRegra3 && !p.criadoNoAdm && p.origemNoRegra3 === undefined)
  );
}

/** Minúsculas e sem acento, para a busca ignorar os dois. */
export function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** O que a página põe no painel: a marca da cópia, a busca e a categoria escolhidas, e o campo e as pílulas dela. */
export interface PropsDoPainel {
  abrirACopia(idNoRegra3: string): AbrirACopia | undefined;
  /** O texto da busca da página (sem acento e sem maiúscula, pelo nome). */
  busca?: string;
  /** A pílula escolhida na página (`null`: todas). */
  categoria?: string | null;
  /** O campo da busca da página, na barra do alto do painel (à esquerda). */
  campoDeBusca?: ReactNode;
  /** As pílulas de categoria da página, logo embaixo da barra. */
  filtros?: ReactNode;
  /** Um título acima da lista (em Receitas, onde a lista do Regra 3 é de produtos). */
  titulo?: string;
}

/**
 * "Produtos Festa salva" (pedido da dona de 05/11/2026): os produtos do Regra 3 com uma caixinha cada e a marca "Já no seu
 * cardápio". "Importar" traz os marcados que o buffet ainda não tem (com receitas, insumos sem saldo, embalagens, fotos e
 * vídeos); "Excluir" (com aviso) tira os marcados que vieram de lá, com as receitas e os insumos que só eles usam.
 * Desde 09/11/2026 "a aba já é a janela" (decisão da dona): é o corpo da aba de Produtos e de Receitas (desde 10/11/2026
 * "Produtos Festa salva" e "Receitas Festa salva"), sem botão; só o administrador de outro buffet (o servidor diz; o
 * Regra 3 não vê). `abrirACopia` faz da marca o caminho até a cópia do buffet, como as linhas das outras abas.
 * Arrumação de 10/11/2026 ("está muito desorganizado"): uma barra só no alto (a busca à esquerda; "Marcar todos", a
 * contagem, "Excluir" e "Importar" à direita), que acompanha a rolagem; a lista por categoria, com os mesmos títulos das
 * outras abas; cada linha com a caixinha, a foto e o preço de venda da cópia (quando o buffet já tem; a lista do
 * servidor não traz os do Regra 3) e a marca numa coluna à direita.
 */
export function PainelProdutosFestasalva(props: PropsDoPainel) {
  const { produtosFestasalva } = useSessaoAdm();
  return produtosFestasalva ? <ListaProdutosFestasalva {...props} /> : null;
}

const MARCA_DA_COPIA = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-success-suave px-2.5 py-1 text-[12px] font-medium text-success';

function ListaProdutosFestasalva({ abrirACopia, busca = '', categoria = null, campoDeBusca, filtros, titulo }: PropsDoPainel) {
  const api = useMemo(() => criarProdutosFestasalva(), []);
  const consultas = useQueryClient();
  const lista = useProdutosFestasalva();
  const doBuffet = useProdutos();
  const embalagens = useEmbalagens();
  const listaDeCategorias = useCategorias();
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const [comEncomenda, setComEncomenda] = useState(false);
  const termo = semAcento(busca.trim());
  // só os que batem com a busca e a categoria: "Marcar todos" marca os que estão à vista
  const produtos = (lista.data ?? []).filter((p) => (!termo || semAcento(p.nome).includes(termo)) && (categoria === null || p.categoria === categoria));
  const selecionados = produtos.filter((p) => marcados.has(p.id));
  const paraImportar = selecionados.filter((p) => !p.noCardapio).map((p) => p.id);
  const paraExcluir = selecionados.filter((p) => p.noCardapio).map((p) => p.id);
  const todos = produtos.length > 0 && selecionados.length === produtos.length;
  const grupos = categoriasDaTela(listaDeCategorias.data ?? [], produtos.map((p) => p.categoria))
    .map((c) => ({ categoria: c, itens: produtos.filter((p) => p.categoria === c) }))
    .filter((g) => g.itens.length > 0);

  const mudar = useMutation({
    // devolve os que ficaram por ter encomenda em aberto (só ao excluir)
    mutationFn: async ({ acao, ids }: { acao: 'importar' | 'excluir'; ids: string[] }): Promise<string[]> => {
      if (acao === 'excluir') return (await api.excluir(ids)).mantidos;
      await api.importar(ids);
      return [];
    },
    onSuccess: async (mantidos) => {
      setComEncomenda(mantidos.length > 0);
      setMarcados(new Set());
      setConfirmando(false);
      // os produtos, as receitas, os insumos e as embalagens mudaram: tudo é lido de novo
      await consultas.invalidateQueries();
    },
  });

  function alternar(id: string) {
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  /** A marca "Já no seu cardápio": com a cópia achada, leva até ela. */
  function marcaDaCopia(idNoRegra3: string) {
    const abrir = abrirACopia(idNoRegra3);
    const classe = `${MARCA_DA_COPIA} underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`;
    const conteudo = (
      <>
        <Check className="h-3.5 w-3.5" aria-hidden />
        Já no seu cardápio
      </>
    );
    if (!abrir) return <span className={MARCA_DA_COPIA}>{conteudo}</span>;
    if ('para' in abrir)
      return (
        <Link to={abrir.para} className={classe}>
          {conteudo}
        </Link>
      );
    return (
      <button type="button" onClick={abrir.aoClicar} className={classe}>
        {conteudo}
      </button>
    );
  }

  return (
    <div className="mb-8">
      {/* a barra do alto acompanha a rolagem, logo abaixo do cabeçalho do ADM (e do aviso amarelo da plataforma, quando há) */}
      <div className="sticky top-[calc(4rem+var(--altura-do-aviso,0px))] z-20 -mx-1 mb-4 bg-background/95 px-1 py-1">
        <div role="toolbar" aria-label="Produtos Festa salva" className="cartao flex flex-wrap items-center gap-x-4 gap-y-2 p-2 sm:flex-nowrap">
          {campoDeBusca && <div className="w-full min-w-0 sm:flex-1">{campoDeBusca}</div>}
          <div className={cn('flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-2 sm:w-auto sm:flex-nowrap sm:px-1', !campoDeBusca && 'sm:w-full')}>
            {/* marcar e desmarcar tudo de uma vez (pedido da dona de 05/11/2026); com parte marcada, o traço */}
            <CaixaDeSelecao
              rotulo="Marcar todos"
              classeDoContorno="items-center whitespace-nowrap text-[13px] font-medium"
              checked={todos}
              indeterminado={selecionados.length > 0 && !todos}
              disabled={mudar.isPending || produtos.length === 0}
              onChange={(e) => setMarcados(e.target.checked ? new Set(produtos.map((p) => p.id)) : new Set())}
            />
            <ContagemDaSelecao quantos={selecionados.length} />
            <div className="ml-auto flex gap-2">
              <Button variant="outline" size="sm" disabled={mudar.isPending || paraExcluir.length === 0 || confirmando} onClick={() => setConfirmando(true)}>
                Excluir
              </Button>
              <Button size="sm" disabled={mudar.isPending || paraImportar.length === 0} onClick={() => mudar.mutate({ acao: 'importar', ids: paraImportar })}>
                Importar
              </Button>
            </div>
          </div>
        </div>
        {confirmando && (
          <div className="cartao mt-2 grid gap-3 p-4" role="alertdialog" aria-label="Excluir">
            <p className="text-sm">{AVISO_DE_EXCLUIR}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" size="sm" disabled={mudar.isPending} onClick={() => setConfirmando(false)}>
                Cancelar
              </Button>
              <Button variant="destructive" size="sm" disabled={mudar.isPending} onClick={() => mudar.mutate({ acao: 'excluir', ids: paraExcluir })}>
                Excluir
              </Button>
            </div>
          </div>
        )}
      </div>
      {comEncomenda && (
        <p role="status" className="mb-4 text-sm text-muted-foreground">
          {AVISO_DE_ENCOMENDAS_EM_ABERTO}
        </p>
      )}
      {mudar.isError && <Alerta>{mudar.error instanceof Error ? mudar.error.message : String(mudar.error)}</Alerta>}
      {filtros}
      {titulo && <h2 className="mb-4 font-titulo text-lg font-semibold">{titulo}</h2>}
      {lista.isLoading ? (
        <Carregando />
      ) : lista.isError ? (
        <Alerta>{lista.error instanceof Error ? lista.error.message : 'Não foi possível carregar.'}</Alerta>
      ) : (
        <ul aria-label="Produtos Festa salva">
          {grupos.map((g) => (
            <li key={g.categoria}>
              <section aria-label={g.categoria} className="mb-8">
                <h3 className="sobretitulo mb-3">{g.categoria}</h3>
                <ul className="cartao overflow-hidden">
                  {g.itens.map((p) => {
                    const copia = p.noCardapio && doBuffet.data ? copiaNoBuffet(doBuffet.data, p.id) : undefined;
                    const capa = copia?.fotos?.[0];
                    const preco = copia ? precoDeVenda(copia, embalagens.data?.find((e) => e.id === copia.embalagemId)) : null;
                    return (
                      <li
                        key={p.id}
                        className={cn('flex flex-wrap items-center border-t border-border/60 first:border-t-0 sm:flex-nowrap', marcados.has(p.id) && 'bg-accent/40')}
                      >
                        <CaixaDeSelecao
                          checked={marcados.has(p.id)}
                          onChange={() => alternar(p.id)}
                          disabled={mudar.isPending}
                          aria-label={`${emFrase(p.nome)} (${p.categoria})`}
                          classeDoContorno="flex min-w-0 flex-1 basis-full items-center gap-3 py-3 pl-4 pr-3 sm:basis-0"
                          rotulo={
                            <>
                              <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-md border border-border/60 bg-muted text-fraca/60">
                                {capa ? (
                                  <img src={enderecoDaMiniatura(capa)} alt="" width={40} height={40} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                                ) : (
                                  <UtensilsCrossed className="h-4 w-4" strokeWidth={1.5} aria-hidden />
                                )}
                              </span>
                              <span className="min-w-0 flex-1 font-medium leading-snug">{emFrase(p.nome)}</span>
                              {preco !== null && <b className="numeros shrink-0 text-[13px] font-semibold">{formatarReais(arredondar(preco))}</b>}
                            </>
                          }
                        />
                        {p.noCardapio && <div className="flex w-full justify-end px-4 pb-3 sm:w-48 sm:shrink-0 sm:py-3">{marcaDaCopia(p.id)}</div>}
                      </li>
                    );
                  })}
                </ul>
              </section>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
