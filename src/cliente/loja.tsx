import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { IconeDaCategoria } from '@/componentes/icone-da-categoria';
import { useCategorias, useConfiguracao, useEmbalagens, useIconesDasCategorias, useProdutosAoVivo } from '@/dados/consultas';
import { CATEGORIAS_DE_FABRICA, categoriasDaTela } from '@/dominio/categorias';
import { iconeDe, type IdDoIcone } from '@/dominio/icones-das-categorias';
import { apareceNaLoja, estaAVenda, type Embalagem, type Produto } from '@/dominio/produtos';
import { modoDaVitrineDe, type ModoDeExibicao } from '@/dominio/vitrine-publica';
import { cn } from '@/lib/utils';
import { CapaDaLoja } from './capa-da-loja';
import { DestaquesDaLoja } from './destaques-da-loja';
import { useEntradaSuave } from './entrada-suave';
import { CartaoDoProduto, LinhaDoProduto } from './linha-do-produto';
import { RodapeDaLoja } from './rodape-da-loja';
import { AVISO_DE_ESGOTADOS, MENSAGEM_ACABOU_DE_ESGOTAR, useSacola } from './sacola';
import { useBuscaDaLoja } from './topo-da-loja';

/** Sem acento e em minúsculas: "pao" acha "Pão". */
export function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** O id da seção de uma categoria, para a barra levar até ela: "Pratos Principais" vira `categoria-pratos-principais`. */
export function idDaCategoria(categoria: string): string {
  return `categoria-${semAcento(categoria).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
}

/**
 * `/`: a loja. Começa pela capa do buffet; a busca pelo nome fica no topo da página (`topo-da-loja`). No alto (fixas ao
 * rolar), a barra de categorias (03/11/2026): todas as seções ficam na página ao mesmo tempo; clicar numa categoria
 * rola até a seção dela e, ao rolar, a categoria do trecho visível fica marcada. Abaixo, os produtos por categoria (nome,
 * preço por unidade e o "+" de adicionar). Fora Da Vitrine não aparece; Esgotado Visível aparece apagado, com o aviso
 * "Esgotado" e sem o "+". Embaixo, o rodapé com os contatos do buffet.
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
  // a categoria marcada na barra: a do trecho que está na tela (ou a que acabou de ser clicada)
  const [marcada, setMarcada] = useState<string | null>(null);
  const barra = useRef<HTMLDivElement>(null);
  // O aviso de itens esgotados vale para esta visita à loja.
  useEffect(() => dispensarAviso, [dispensarAviso]);

  const erro = produtos.isError || embalagens.isError;
  // espera a configuração (o modo da loja) para não mostrar a lista e logo trocar pelos cartões; sem ela, a lista. Espera
  // também a lista de categorias (a ordem das abas); se ela falhar, os produtos aparecem na ordem de fábrica.
  const pronto =
    !!produtos.data && !!embalagens.data && (!!configuracao.data || configuracao.isError) && (!!listaDeCategorias.data || listaDeCategorias.isError);
  const modo = modoDaVitrineDe(configuracao.data?.modoDaVitrine);
  const aVenda = useMemo(() => (pronto ? produtos.data!.filter(apareceNaLoja) : []), [pronto, produtos.data]);
  // O filtro só oferece as categorias que têm algo na vitrine, na ordem da lista do buffet (04/11/2026); a de um produto
  // antigo que ficou fora da lista vem no fim.
  const categorias = categoriasDaTela(listaDeCategorias.data ?? CATEGORIAS_DE_FABRICA, aVenda.map((p) => p.categoria)).filter((c) => aVenda.some((p) => p.categoria === c));
  const termo = semAcento(busca);
  const secoes = categorias
    .map((c) => ({ categoria: c, itens: aVenda.filter((p) => p.categoria === c && (!termo || semAcento(p.nome).includes(termo))) }))
    .filter((s) => s.itens.length > 0);
  const filtrando = !!termo;
  // a faixa "Destaques" (11/11/2026): os produtos marcados que dá para pôr na sacola, na ordem da vitrine; some na busca
  const destaques = filtrando ? [] : categorias.flatMap((c) => aVenda.filter((p) => p.categoria === c && p.destaqueNaVitrine && estaAVenda(p)));
  const idsDasSecoes = secoes.map((s) => idDaCategoria(s.categoria)).join(',');
  const ativa = marcada && idsDasSecoes.split(',').includes(marcada) ? marcada : (idsDasSecoes.split(',')[0] ?? null);

  // Marca a categoria da seção que está na faixa de cima da tela (sem `IntersectionObserver`, como no jsdom, fica a primeira).
  useEffect(() => {
    const ids = idsDasSecoes ? idsDasSecoes.split(',') : [];
    if (ids.length === 0 || typeof IntersectionObserver === 'undefined') return;
    const visiveis = new Set<string>();
    const observador = new IntersectionObserver(
      (entradas) => {
        for (const e of entradas) {
          if (e.isIntersecting) visiveis.add(e.target.id);
          else visiveis.delete(e.target.id);
        }
        const primeira = ids.find((id) => visiveis.has(id));
        if (primeira) setMarcada(primeira);
      },
      // a faixa de cima da tela, abaixo do topo e da barra (h-16 + a barra) e antes da metade da tela
      { rootMargin: '-130px 0px -55% 0px' },
    );
    for (const id of ids) {
      const secao = document.getElementById(id);
      if (secao) observador.observe(secao);
    }
    return () => observador.disconnect();
  }, [idsDasSecoes]);

  // no celular a barra rola de lado: traz a categoria marcada para dentro dela
  useEffect(() => {
    const alvo = barra.current?.querySelector<HTMLElement>('[aria-current="true"]');
    const faixa = barra.current;
    if (!alvo || !faixa || typeof faixa.scrollTo !== 'function') return;
    faixa.scrollTo({ left: alvo.offsetLeft - faixa.clientWidth / 2 + alvo.offsetWidth / 2, behavior: 'smooth' });
  }, [ativa]);

  function irPara(categoria: string) {
    const id = idDaCategoria(categoria);
    setMarcada(id);
    document.getElementById(id)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }

  return (
    <>
      {/* o nome do buffet vem na capa; o título da página fica para leitores de tela */}
      <h1 className="sr-only">Produtos</h1>
      <CapaDaLoja />
      {destaques.length > 0 && <DestaquesDaLoja produtos={destaques} embalagens={embalagens.data!} />}
      <div className="mx-auto max-w-3xl pt-5 sm:pt-8 lg:max-w-none">
        {esgotouAgora && <Alerta tipo="aviso">{MENSAGEM_ACABOU_DE_ESGOTAR}</Alerta>}
        {saiuEsgotado && <Alerta tipo="aviso">{AVISO_DE_ESGOTADOS}</Alerta>}
        {erro && <Alerta>Não foi possível carregar os produtos. Atualize a página para tentar novamente.</Alerta>}
        {!pronto && !erro && <Carregando texto="Carregando…" />}

        {pronto && aVenda.length === 0 && (
          <div className="py-16 text-center">
            <p className="font-titulo text-lg font-semibold">Nenhum produto à venda no momento.</p>
          </div>
        )}

        {categorias.length > 1 && secoes.length > 0 && (
          <div className="sticky top-16 z-20 -mx-4 mb-2 bg-background/95 px-4 pb-3 pt-2 backdrop-blur sm:-mx-6 sm:px-6">
            <nav
              ref={barra}
              aria-label="Categorias"
              className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
            >
              {secoes.map((s) => (
                <Filtro key={s.categoria} ligado={ativa === idDaCategoria(s.categoria)} icone={iconeDe(icones, s.categoria)} aoClicar={() => irPara(s.categoria)}>
                  {s.categoria}
                </Filtro>
              ))}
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

        {secoes.map((s) => (
          <section key={s.categoria} id={idDaCategoria(s.categoria)} aria-labelledby={`titulo-${idDaCategoria(s.categoria)}`} className="mb-10 scroll-mt-32 last:mb-4">
            <div className="flex items-baseline justify-between gap-3 border-b border-foreground/80 pb-2">
              <h2 id={`titulo-${idDaCategoria(s.categoria)}`} className="font-titulo text-[19px] font-semibold sm:text-[21px]">
                {s.categoria}
              </h2>
              {filtrando && <span className="numeros shrink-0 text-[12px] text-fraca">{s.itens.length === 1 ? '1 produto' : `${s.itens.length} produtos`}</span>}
            </div>
            <ProdutosDaSecao itens={s.itens} embalagens={embalagens.data!} celular={modo.celular} computador={modo.computador} />
          </section>
        ))}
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
    // a lista fica sempre em uma coluna (um produto por linha); os cartões, em grade
    const aparece = modo === 'lista' ? 'lg:block' : 'lg:grid';
    const visibilidade = tela === 'celular' ? 'lg:hidden' : tela === 'computador' ? `hidden ${aparece}` : '';
    return modo === 'lista' ? (
      <ul key={tela} data-modo-da-loja="lista" data-tela={tela} className={visibilidade}>
        {itens.map((p, i) => (
          <ItemQueSurge key={p.id} indice={i} className="border-b border-border last:border-b-0">
            <LinhaDoProduto produto={p} embalagem={embalagemDe(p)} />
          </ItemQueSurge>
        ))}
      </ul>
    ) : (
      // a foto grande em cima (11/11/2026): duas colunas já no celular, três no computador e quatro no largo
      <ul key={tela} data-modo-da-loja="cartoes" data-tela={tela} className={cn('grid grid-cols-2 gap-3 pt-4 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4', visibilidade)}>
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

function Filtro({ ligado, icone, aoClicar, children }: { ligado: boolean; icone?: IdDoIcone; aoClicar(): void; children: string }) {
  return (
    <button
      type="button"
      aria-current={ligado ? 'true' : undefined}
      onClick={aoClicar}
      className={cn(
        'inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        // a escolhida segue o tema ativo: o fundo é o destaque e o texto, o "sobre o destaque" (nada de cor fixa)
        ligado ? 'border-primary bg-primary text-primary-foreground shadow-sm hover:border-primary-forte hover:bg-primary-forte' :'border-input bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground',
      )}
    >
      <IconeDaCategoria id={icone} />
      {children}
    </button>
  );
}
