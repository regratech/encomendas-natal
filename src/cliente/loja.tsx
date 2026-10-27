import { Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { useConfiguracao, useEmbalagens, useProdutosAoVivo } from '@/dados/consultas';
import { apareceNaLoja, CATEGORIAS, type Categoria, type Embalagem, type Produto } from '@/dominio/produtos';
import { modoDaVitrineDe, type ModoDeExibicao } from '@/dominio/vitrine-publica';
import { cn } from '@/lib/utils';
import { CartaoDoProduto, LinhaDoProduto } from './linha-do-produto';
import { RodapeDaLoja } from './rodape-da-loja';
import { AVISO_DE_ESGOTADOS, MENSAGEM_ACABOU_DE_ESGOTAR, useSacola } from './sacola';

/** Sem acento e em minúsculas: "pao" acha "Pão". */
export function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/**
 * `/`: a loja. No alto (fixos ao rolar), a busca pelo nome e as categorias (filtro, uma por vez); abaixo, a lista por
 * categoria, em linhas (nome, preço por unidade e Adicionar). Fora Da Vitrine não aparece; Esgotado Visível aparece
 * apagado, com o aviso "Esgotado" e sem Adicionar. Embaixo, o rodapé com os contatos do buffet.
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
  const configuracao = useConfiguracao();
  const { saiuEsgotado, esgotouAgora, dispensarAviso } = useSacola();
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState<Categoria | null>(null);
  // O aviso de itens esgotados vale para esta visita à loja.
  useEffect(() => dispensarAviso, [dispensarAviso]);

  const erro = produtos.isError || embalagens.isError;
  // espera a configuração (o modo da loja) para não mostrar a lista e logo trocar pelos cartões; sem ela, a lista
  const pronto = !!produtos.data && !!embalagens.data && (!!configuracao.data || configuracao.isError);
  const modo = modoDaVitrineDe(configuracao.data?.modoDaVitrine);
  const cartoesNoComputador = modo.computador === 'cartoes';
  const aVenda = useMemo(() => (pronto ? produtos.data!.filter(apareceNaLoja) : []), [pronto, produtos.data]);
  // O filtro só oferece as categorias que têm algo na vitrine.
  const categorias = CATEGORIAS.filter((c) => aVenda.some((p) => p.categoria === c));
  const termo = semAcento(busca);
  const secoes = categorias
    .filter((c) => !categoria || c === categoria)
    .map((c) => ({ categoria: c, itens: aVenda.filter((p) => p.categoria === c && (!termo || semAcento(p.nome).includes(termo))) }))
    .filter((s) => s.itens.length > 0);
  const filtrando = !!termo || !!categoria;

  function verTudo() {
    setBusca('');
    setCategoria(null);
  }

  return (
    <>
      {/* a loja mostra só a logo no topo; o título fica para leitores de tela */}
      <h1 className="sr-only">Produtos</h1>
      <div className={cn('mx-auto max-w-3xl pt-5 sm:pt-8', cartoesNoComputador && 'lg:max-w-none')}>
        {esgotouAgora && <Alerta tipo="aviso">{MENSAGEM_ACABOU_DE_ESGOTAR}</Alerta>}
        {saiuEsgotado && <Alerta tipo="aviso">{AVISO_DE_ESGOTADOS}</Alerta>}
        {erro && <Alerta>Não foi possível carregar os produtos. Atualize a página para tentar de novo.</Alerta>}
        {!pronto && !erro && <Carregando texto="Carregando…" />}

        {pronto && aVenda.length === 0 && (
          <div className="py-16 text-center">
            <p className="font-titulo text-lg font-semibold">Nenhum produto à venda no momento.</p>
          </div>
        )}

        {aVenda.length > 0 && (
          <div className="sticky top-16 z-20 -mx-4 mb-5 bg-background/95 px-4 pb-3 pt-2 backdrop-blur sm:-mx-6 sm:px-6">
            <div role="search" className="relative">
              <label htmlFor="busca-produto" className="sr-only">
                Buscar produto
              </label>
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
              <input
                id="busca-produto"
                type="search"
                autoComplete="off"
                enterKeyHint="search"
                placeholder="Buscar pelo nome do produto"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                className="campo-caixa h-12 rounded-full pl-11 pr-12 text-[15px] shadow-[0_1px_2px_hsl(var(--sombra)/0.04)] [&::-webkit-search-cancel-button]:hidden"
              />
              {busca && (
                <button
                  type="button"
                  aria-label="Limpar busca"
                  onClick={() => setBusca('')}
                  className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
            {categorias.length > 1 && (
              <div
                role="group"
                aria-label="Categorias"
                className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden"
              >
                <Filtro ligado={!categoria} aoClicar={() => setCategoria(null)}>
                  Todas
                </Filtro>
                {categorias.map((c) => (
                  <Filtro key={c} ligado={categoria === c} aoClicar={() => setCategoria(categoria === c ? null : c)}>
                    {c}
                  </Filtro>
                ))}
              </div>
            )}
          </div>
        )}

        {aVenda.length > 0 && secoes.length === 0 && (
          <div role="status" className="py-14 text-center">
            <p className="font-titulo text-lg font-semibold">Nenhum produto encontrado</p>
            <p className="mt-1 break-words text-sm text-muted-foreground">
              Nada com “{busca.trim()}”{categoria ? ` em ${categoria}` : ''}.
            </p>
            <Button variant="outline" className="mt-5" onClick={verTudo}>
              Ver todos os produtos
            </Button>
          </div>
        )}

        {secoes.map((s, i) => (
          <section key={s.categoria} aria-labelledby={`categoria-${i}`} className="mb-10 last:mb-4">
            <div className="flex items-baseline justify-between gap-3 border-b border-foreground/80 pb-2">
              <h2 id={`categoria-${i}`} className="font-titulo text-[19px] font-semibold sm:text-[21px]">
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
    const visibilidade = tela === 'celular' ? 'lg:hidden' : tela === 'computador' ? (modo === 'lista' ? 'hidden lg:block' : 'hidden lg:grid') : '';
    return modo === 'lista' ? (
      <ul key={tela} data-modo-da-loja="lista" data-tela={tela} className={cn('divide-y divide-border', visibilidade)}>
        {itens.map((p) => (
          <li key={p.id}>
            <LinhaDoProduto produto={p} embalagem={embalagemDe(p)} />
          </li>
        ))}
      </ul>
    ) : (
      <ul key={tela} data-modo-da-loja="cartoes" data-tela={tela} className={cn('grid grid-cols-2 gap-3 pt-4 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4', visibilidade)}>
        {itens.map((p) => (
          <li key={p.id} className="min-w-0">
            <CartaoDoProduto produto={p} embalagem={embalagemDe(p)} />
          </li>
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

function Filtro({ ligado, aoClicar, children }: { ligado: boolean; aoClicar(): void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={ligado}
      onClick={aoClicar}
      className={cn(
        'h-9 shrink-0 whitespace-nowrap rounded-full border px-4 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        // a escolhida segue o tema ativo: o fundo é o destaque e o texto, o "sobre o destaque" (nada de cor fixa)
        ligado ? 'border-primary bg-primary text-primary-foreground shadow-sm hover:border-primary-forte hover:bg-primary-forte' :'border-input bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground',
      )}
    >
      {children}
    </button>
  );
}
