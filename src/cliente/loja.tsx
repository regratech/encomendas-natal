import { ChevronRight, LayoutGrid } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { IconeDaCategoria } from '@/componentes/icone-da-categoria';
import { useCategorias, useConfiguracao, useEmbalagens, useIconesDasCategorias, useProdutosAoVivo } from '@/dados/consultas';
import { CATEGORIAS_DE_FABRICA, categoriasDaTela } from '@/dominio/categorias';
import { iconeDe } from '@/dominio/icones-das-categorias';
import { apareceNaLoja, type Embalagem, type Produto } from '@/dominio/produtos';
import { comoMostrarTodasDe, destaquesDe, primeirosDaCategoria, PRODUTOS_POR_CATEGORIA_EM_TODAS } from '@/dominio/todas-na-vitrine';
import { modoDaVitrineDe, type ModoDeExibicao } from '@/dominio/vitrine-publica';
import { cn } from '@/lib/utils';
import { CapaDaLoja } from './capa-da-loja';
import { useEntradaSuave } from './entrada-suave';
import { CartaoDoProduto, LinhaDoProduto } from './linha-do-produto';
import { RodapeDaLoja } from './rodape-da-loja';
import { AVISO_DE_ESGOTADOS, MENSAGEM_ACABOU_DE_ESGOTAR, useSacola } from './sacola';
import { useBuscaDaLoja } from './topo-da-loja';

/** Sem acento e em minúsculas: "pao" acha "Pão". */
export function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** O id da seção de uma categoria: "Pratos Principais" vira `categoria-pratos-principais`. */
export function idDaCategoria(categoria: string): string {
  return `categoria-${semAcento(categoria).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
}


/**
 * `/`: a loja. Começa pela capa do buffet; a busca pelo nome fica no topo da página (`topo-da-loja`). No alto (fixa ao
 * rolar), a barra de categorias do desenho da dona (12/11/2026): "Todas" primeiro e depois as categorias com produto,
 * cada uma com o seu ícone. "Todas" mostra todas as categorias, cada uma com os primeiros produtos
 * (`PRODUTOS_POR_CATEGORIA_EM_TODAS`) e o "Ver todas" quando há mais; escolher uma categoria (ou o "Ver todas" dela)
 * mostra só ela, inteira. Buscando, aparece tudo o que a busca achou. Fora Da Vitrine não aparece; Esgotado Visível
 * aparece apagado, com o aviso "Esgotado" e sem o botão. Embaixo, o rodapé com os contatos do buffet.
 *
 * Lista ou cartões (26/10/2026): a dona escolhe em Configurações › Identidade visual, à parte para o computador e para o
 * celular. A troca é só por CSS, na largura `lg` do Tailwind (1024 px: abaixo é celular, inclusive o tablet em pé; dali
 * para cima, computador): quando os dois modos são diferentes, os dois vêm na página e cada um aparece só na sua
 * largura, sem esperar o JavaScript medir a tela (nada pisca). As fotos do modo escondido não carregam (`loading="lazy"`).
 */
export function Loja() {
  // Relê quando a versão do servidor muda (o ADM esgotou um produto), a cada 15 s e ao voltar à janela: a mudança chega em segundos.
  const produtos = useProdutosAoVivo();
  const embalagens = useEmbalagens();
  const listaDeCategorias = useCategorias();
  // o ícone de cada categoria (11/11/2026): chega depois, sem segurar a vitrine (sem ele, só o nome)
  const icones = useIconesDasCategorias().data;
  const configuracao = useConfiguracao();
  const { saiuEsgotado, esgotouAgora, dispensarAviso } = useSacola();
  const { busca, setBusca } = useBuscaDaLoja();
  // a categoria escolhida na barra (null: "Todas")
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const barra = useRef<HTMLElement>(null);
  const inicioDosProdutos = useRef<HTMLDivElement>(null);
  // O aviso de itens esgotados vale para esta visita à loja.
  useEffect(() => dispensarAviso, [dispensarAviso]);

  const erro = produtos.isError || embalagens.isError;
  // espera a configuração (o modo da loja) para não mostrar a lista e logo trocar pelos cartões; sem ela, a lista. Espera
  // também a lista de categorias (a ordem das abas); se ela falhar, os produtos aparecem na ordem de fábrica.
  const pronto =
    !!produtos.data && !!embalagens.data && (!!configuracao.data || configuracao.isError) && (!!listaDeCategorias.data || listaDeCategorias.isError);
  const modo = modoDaVitrineDe(configuracao.data?.modoDaVitrine);
  const aVenda = useMemo(() => (pronto ? produtos.data!.filter(apareceNaLoja) : []), [pronto, produtos.data]);
  // A barra só oferece as categorias que têm algo na vitrine, na ordem da lista do buffet (04/11/2026); a de um produto
  // antigo que ficou fora da lista vem no fim.
  const categorias = categoriasDaTela(listaDeCategorias.data ?? CATEGORIAS_DE_FABRICA, aVenda.map((p) => p.categoria)).filter((c) => aVenda.some((p) => p.categoria === c));
  const termo = semAcento(busca);
  const secoes = categorias
    .map((c) => ({ categoria: c, itens: aVenda.filter((p) => p.categoria === c && (!termo || semAcento(p.nome).includes(termo))) }))
    .filter((s) => s.itens.length > 0);
  const filtrando = !!termo;
  // a escolhida que a busca deixou sem produto volta a "Todas" (nunca uma página vazia com a barra marcada)
  const ativa = escolhida && secoes.some((s) => s.categoria === escolhida) ? escolhida : null;
  const naTela = ativa ? secoes.filter((s) => s.categoria === ativa) : secoes;
  // "Todas" com "Ver todas" (12/11/2026): os primeiros de cada categoria, os destaques da loja na frente; com "Cardápio
  // completo", cada categoria inteira
  const resumida = !ativa && !filtrando && comoMostrarTodasDe(configuracao.data?.comoMostrarTodas) === 'com-ver-todas';
  const destaques = destaquesDe(configuracao.data?.destaquesNaCategoria);
  const temBarra = categorias.length > 1 && secoes.length > 0;

  // no celular a barra rola de lado: traz a escolhida para o meio dela; "Todas" (a primeira) volta ao começo, inteira à
  // vista. A posição é medida na própria barra (o `offsetLeft` contava o recuo da faixa de fora e cortava o "Todas").
  useEffect(() => {
    const faixa = barra.current;
    if (!faixa || typeof faixa.scrollTo !== 'function') return;
    const alvo = ativa ? faixa.querySelector<HTMLElement>('[aria-current="true"]') : null;
    if (!alvo) {
      faixa.scrollTo({ left: 0, behavior: 'smooth' });
      return;
    }
    const dentro = alvo.getBoundingClientRect().left - faixa.getBoundingClientRect().left + faixa.scrollLeft;
    faixa.scrollTo({ left: Math.max(0, dentro - (faixa.clientWidth - alvo.offsetWidth) / 2), behavior: 'smooth' });
  }, [ativa, temBarra]);

  function escolher(categoria: string | null) {
    setEscolhida(categoria);
    // quem já desceu a página volta ao começo dos produtos (quem está no alto fica onde está)
    const inicio = inicioDosProdutos.current;
    if (inicio && inicio.getBoundingClientRect().top < 0) inicio.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }

  return (
    <>
      {/* o nome do buffet vem na capa; o título da página fica para leitores de tela */}
      <h1 className="sr-only">Produtos</h1>
      <CapaDaLoja />
      <div ref={inicioDosProdutos} className="mx-auto max-w-3xl scroll-mt-16 pt-5 sm:pt-7 lg:max-w-none">
        {esgotouAgora && <Alerta tipo="aviso">{MENSAGEM_ACABOU_DE_ESGOTAR}</Alerta>}
        {saiuEsgotado && <Alerta tipo="aviso">{AVISO_DE_ESGOTADOS}</Alerta>}
        {erro && <Alerta>Não foi possível carregar os produtos. Atualize a página para tentar novamente.</Alerta>}
        {!pronto && !erro && <Carregando texto="Carregando…" />}

        {pronto && aVenda.length === 0 && (
          <div className="py-16 text-center">
            <p className="font-titulo text-lg font-semibold">Nenhum produto à venda no momento.</p>
          </div>
        )}

        {temBarra && (
          <div className="sticky top-16 z-20 -mx-4 mb-5 bg-background/95 px-4 pb-3 pt-2 backdrop-blur sm:-mx-6 sm:px-6">
            {/* a faixa que rola tem folga dos lados (a borda, a sombra e o anel do "Todas" não ficam cortados no começo). A
                folga fica numa faixa de dentro, do tamanho das pílulas (13/11/2026): a do fim, no próprio elemento que rola,
                alguns navegadores (o do iPhone) ignoravam, e a última categoria ficava um pouco cortada */}
            <nav
              ref={barra}
              aria-label="Categorias"
              className="-mx-4 scroll-px-4 overflow-x-auto py-1 [scrollbar-width:none] sm:-mx-1 sm:scroll-px-1 [&::-webkit-scrollbar]:hidden"
            >
              <div data-faixa-das-categorias className="flex w-max gap-2 px-4 sm:gap-2.5 sm:px-1">
                <Filtro ligado={!ativa} icone={<LayoutGrid aria-hidden strokeWidth={1.75} className="h-4 w-4 shrink-0" />} aoClicar={() => escolher(null)}>
                  Todas
                </Filtro>
                {secoes.map((s) => (
                  <Filtro key={s.categoria} ligado={ativa === s.categoria} icone={<IconeDaCategoria id={iconeDe(icones, s.categoria)} />} aoClicar={() => escolher(s.categoria)}>
                    {s.categoria}
                  </Filtro>
                ))}
              </div>
            </nav>
          </div>
        )}

        {aVenda.length > 0 && secoes.length === 0 && (
          <div role="status" className="py-14 text-center">
            <p className="font-titulo text-lg font-semibold">Nenhum produto encontrado</p>
            <p className="mt-1 break-words text-sm text-muted-foreground">
              Nada com “{busca.trim()}”.
            </p>
            <Button variant="outline" className="mt-5" onClick={() => setBusca('')}>
              Ver todos os produtos
            </Button>
          </div>
        )}

        {naTela.map((s) => {
          const id = idDaCategoria(s.categoria);
          const itens = resumida ? primeirosDaCategoria(s.itens, destaques, PRODUTOS_POR_CATEGORIA_EM_TODAS) : s.itens;
          const mais = resumida && s.itens.length > itens.length;
          return (
            <section key={s.categoria} id={id} aria-labelledby={`titulo-${id}`} className="mb-10 scroll-mt-32 last:mb-4">
              <div className="mb-4 flex items-end justify-between gap-3">
                {/* o título na letra dos títulos do projeto com um traço curto na cor de destaque embaixo (o desenho da dona, 12/11/2026) */}
                {/* o traço tem a largura do nome da categoria (13/11/2026): o bloco fica do tamanho do título */}
                <div className="w-fit min-w-0 max-w-full">
                  <h2 id={`titulo-${id}`} className="break-words font-titulo text-[22px] font-semibold leading-tight text-foreground sm:text-[26px]">
                    {s.categoria}
                  </h2>
                  <span aria-hidden data-traco-do-titulo className="mt-1.5 block h-[3px] w-full rounded-full bg-primary" />
                </div>
                {filtrando ? (
                  <span className="numeros shrink-0 pb-1 text-[12px] text-fraca">{s.itens.length === 1 ? '1 produto' : `${s.itens.length} produtos`}</span>
                ) : (
                  mais && (
                    <button
                      type="button"
                      aria-label={`Ver todos os produtos de ${s.categoria}`}
                      onClick={() => escolher(s.categoria)}
                      className="inline-flex shrink-0 items-center gap-0.5 rounded-sm pb-1 text-[13px] font-semibold text-primary-forte underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Ver todas
                      <ChevronRight className="h-4 w-4" aria-hidden />
                    </button>
                  )
                )}
              </div>
              <ProdutosDaSecao itens={itens} embalagens={embalagens.data!} celular={modo.celular} computador={modo.computador} />
            </section>
          );
        })}
      </div>
      {pronto && <RodapeDaLoja />}
    </>
  );
}

/**
 * Os produtos de uma categoria no modo escolhido. Modos iguais: uma vez só. Diferentes: os dois, cada um visível só na
 * sua largura (`lg:hidden` e `hidden lg:…`).
 */
function ProdutosDaSecao(props: { itens: Produto[]; embalagens: Embalagem[]; celular: ModoDeExibicao; computador: ModoDeExibicao }) {
  const { itens, embalagens, celular, computador } = props;
  const embalagemDe = (p: Produto) => embalagens.find((e) => e.id === p.embalagemId);
  const desenhar = (modo: ModoDeExibicao, tela: 'todas' | 'celular' | 'computador') => {
    const visibilidade = tela === 'celular' ? 'lg:hidden' : tela === 'computador' ? `hidden ${modo === 'lista' ? 'lg:block' : 'lg:grid'}` : '';
    return modo === 'lista' ? (
      // a lista fica sempre em uma coluna: um produto por linha, cada linha no seu cartão (12/11/2026)
      <ul key={tela} data-modo-da-loja="lista" data-tela={tela} className={cn('space-y-3', visibilidade)}>
        {itens.map((p, i) => (
          <ItemQueSurge key={p.id} indice={i} className="min-w-0">
            <LinhaDoProduto produto={p} embalagem={embalagemDe(p)} />
          </ItemQueSurge>
        ))}
      </ul>
    ) : (
      // a foto grande em cima: duas colunas já no celular e quatro no computador (o desenho da dona, 12/11/2026)
      <ul key={tela} data-modo-da-loja="cartoes" data-tela={tela} className={cn('grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:gap-5', visibilidade)}>
        {itens.map((p, i) => (
          <ItemQueSurge key={p.id} indice={i} className="min-w-0">
            <CartaoDoProduto produto={p} embalagem={embalagemDe(p)} />
          </ItemQueSurge>
        ))}
      </ul>
    );
  };
  if (celular === computador) return desenhar(celular, 'todas');
  return (
    <>
      {desenhar(celular, 'celular')}
      {desenhar(computador, 'computador')}
    </>
  );
}

/** Um produto da lista ou da grade com a entrada suave (`entrada-suave.tsx`). */
function ItemQueSurge({ indice, className, children }: { indice: number; className: string; children: ReactNode }) {
  const surgir = useEntradaSuave<HTMLLIElement>(indice);
  return (
    <li ref={surgir.ref} data-surgir={surgir['data-surgir']} style={surgir.style} className={cn(className, surgir.className)}>
      {children}
    </li>
  );
}

function Filtro({ ligado, icone, aoClicar, children }: { ligado: boolean; icone?: ReactNode; aoClicar(): void; children: string }) {
  return (
    <button
      type="button"
      aria-current={ligado ? 'true' : undefined}
      onClick={aoClicar}
      className={cn(
        'inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-5',
        // a escolhida segue o tema ativo: o fundo é o destaque e o texto, o "sobre o destaque" (nada de cor fixa)
        ligado
          ? 'border-primary bg-primary text-primary-foreground shadow-sm hover:border-primary-forte hover:bg-primary-forte'
          : 'border-border bg-card text-foreground/80 hover:border-primary/50 hover:text-foreground',
      )}
    >
      {icone}
      {children}
    </button>
  );
}
