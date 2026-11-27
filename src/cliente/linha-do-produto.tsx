import { UtensilsCrossed } from 'lucide-react';
import { useState } from 'react';
import { estaAVenda, type Embalagem, type Produto } from '@/dominio/produtos';
import { enderecoDaMiniatura } from '@/lib/midia';
import { cn } from '@/lib/utils';
import { emFrase } from '@/lib/titulo';
import { ControleDaSacola, DetalheDoProduto, PrecoDoProduto, resumoDoProduto } from './detalhe-do-produto';

/**
 * O realce de passar o mouse (11/11/2026): só onde há mouse de verdade (no toque o realce ficaria preso) e só para quem
 * não pediu menos movimento. A foto cresce um pouco dentro do quadro (nada empurra a página).
 */
const FOTO_QUE_CRESCE =
  'motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-out [@media(hover:hover)]:motion-safe:group-hover/produto:scale-[1.05]';

/** O cartão de cada produto (lista e cartões, desenho da dona de 12/11/2026): borda fina, cantos redondos e sombra leve. */
const CARTAO =
  'group/produto min-w-0 rounded-xl border border-border bg-card shadow-[0_1px_2px_hsl(var(--sombra)/0.05)] motion-safe:transition-shadow motion-safe:duration-300 [@media(hover:hover)]:hover:shadow-elevado';

/**
 * Linha da lista da loja (desenho da dona de 12/11/2026), cada uma no seu cartão: a foto à esquerda (deitada, sempre do
 * mesmo tamanho, carregada só quando aparece), o nome e a descrição (se houver) e, embaixo, o essencial para comprar
 * numa linha só: o peso ou a quantidade e "serve N pessoas", só o que estiver preenchido (o resto fica na janela do
 * produto, no bloco "Informações"). À direita no computador (embaixo do texto no celular), o preço na cor de destaque
 * com "/ un." (ou a unidade de venda do cadastro; no produto por peso, "/ kg" e o pedido mínimo) e o botão "Adicionar"
 * com a sacola (que vira − n +; no produto por peso, abre a janela com a escolha do peso). Produto sem
 * foto mostra um espaço neutro do mesmo tamanho, para a lista ficar uniforme. O nome e a foto abrem os detalhes do
 * produto, com as fotos e o vídeo. Esgotado visível: a linha fica apagada, com o aviso "Esgotado" no lugar do botão.
 */
export function LinhaDoProduto({ produto, embalagem }: { produto: Produto; embalagem?: Embalagem }) {
  const [aberto, setAberto] = useState(false);
  const esgotado = !estaAVenda(produto);
  const capa = produto.fotos?.[0];
  const resumo = resumoDoProduto(produto);

  return (
    <article className={cn(CARTAO, 'flex items-start gap-3.5 p-3 sm:items-center sm:gap-5 sm:p-3.5')}>
      <button
        type="button"
        tabIndex={-1}
        aria-hidden
        data-foto-do-produto={capa ? 'foto' : 'sem-foto'}
        onClick={() => setAberto(true)}
        className={cn('aspect-[4/3] w-[104px] shrink-0 overflow-hidden rounded-lg bg-muted sm:w-[148px]', esgotado && 'opacity-55')}
      >
        {capa ? (
          <img src={enderecoDaMiniatura(capa)} alt="" width={148} height={111} loading="lazy" decoding="async" className={cn('h-full w-full object-cover', FOTO_QUE_CRESCE)} />
        ) : (
          <span className="grid h-full w-full place-items-center bg-gradient-to-br from-muted to-accent/40 text-fraca/60">
            <UtensilsCrossed className="h-6 w-6" strokeWidth={1.5} />
          </span>
        )}
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-6">
        <div className={cn('min-w-0 flex-1', esgotado && 'opacity-55')}>
          <h3 className="font-titulo text-[15px] font-semibold leading-snug text-foreground sm:text-[16px]">
            <button
              type="button"
              onClick={() => setAberto(true)}
              className="rounded-sm text-left underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {emFrase(produto.nome)}
            </button>
          </h3>
          {produto.descricao && <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-muted-foreground">{produto.descricao}</p>}
          {resumo && (
            <p data-resumo-do-produto className="mt-1 text-[13px] font-medium leading-snug text-foreground/80">
              {resumo}
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 sm:flex-nowrap sm:justify-end sm:gap-6">
          <PrecoDoProduto produto={produto} embalagem={embalagem} className={cn('mt-0 whitespace-nowrap text-[15px] sm:text-[17px]', esgotado && 'opacity-55')} />
          <div className="flex sm:w-[8.5rem] sm:justify-end">
            <ControleDaSacola produto={produto} forma="lista" aoEscolherPeso={() => setAberto(true)} />
          </div>
        </div>
      </div>
      {aberto && <DetalheDoProduto produto={produto} embalagem={embalagem} aoFechar={() => setAberto(false)} />}
    </article>
  );
}

/**
 * O cartão do produto, no modo "Cartões" de "Produtos na loja" (desenho da dona de 12/11/2026): a foto grande em cima
 * (4 por 3, a versão pequena, carregada só quando aparece; sem foto, o espaço neutro do mesmo tamanho), e embaixo
 * o nome, a descrição curta (duas linhas), o resumo (peso e pessoas) e, na mesma linha, o preço na cor de destaque e o botão "+ Adicionar", que vira − n + no próprio cartão.
 * A foto e o nome abrem a mesma janela do produto. Com o mouse por cima, a foto cresce um pouco e o cartão ganha
 * sombra. Esgotado visível: o cartão fica apagado, com o aviso "Esgotado" no lugar do botão.
 */
export function CartaoDoProduto({ produto, embalagem }: { produto: Produto; embalagem?: Embalagem }) {
  const [aberto, setAberto] = useState(false);
  const esgotado = !estaAVenda(produto);
  const capa = produto.fotos?.[0];
  const resumo = resumoDoProduto(produto);

  return (
    <article data-cartao-do-produto className={cn(CARTAO, 'flex h-full flex-col overflow-hidden')}>
      <div className="relative">
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          data-foto-do-produto={capa ? 'foto' : 'sem-foto'}
          onClick={() => setAberto(true)}
          className={cn('block aspect-[4/3] w-full shrink-0 overflow-hidden bg-muted', esgotado && 'opacity-55')}
        >
          {capa ? (
            <img src={enderecoDaMiniatura(capa)} alt="" width={400} height={300} loading="lazy" decoding="async" className={cn('h-full w-full object-cover', FOTO_QUE_CRESCE)} />
          ) : (
            <span className="grid h-full w-full place-items-center bg-gradient-to-br from-muted to-accent/40 text-fraca/60">
              <UtensilsCrossed className="h-9 w-9" strokeWidth={1.5} />
            </span>
          )}
        </button>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-3 sm:p-4">
        <div className={cn('min-w-0 flex-1', esgotado && 'opacity-55')}>
          <h3 className="font-titulo text-[15px] font-semibold leading-snug text-foreground sm:text-[16px]">
            <button
              type="button"
              onClick={() => setAberto(true)}
              className="rounded-sm text-left underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="line-clamp-2 break-words">{emFrase(produto.nome)}</span>
            </button>
          </h3>
          {produto.descricao && <p className="mt-1 line-clamp-2 break-words text-[12.5px] leading-snug text-muted-foreground">{produto.descricao}</p>}
          {resumo && (
            <p data-resumo-do-produto className="mt-1 text-[12.5px] font-medium leading-snug text-foreground/80">
              {resumo}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2.5">
          <PrecoDoProduto produto={produto} embalagem={embalagem} className={cn('mt-0 text-[15px]', esgotado && 'opacity-55')} />
          <ControleDaSacola produto={produto} forma="cartao" className="ml-auto h-9 px-3.5 text-[13px] max-sm:w-full" aoEscolherPeso={() => setAberto(true)} />
        </div>
      </div>
      {aberto && <DetalheDoProduto produto={produto} embalagem={embalagem} aoFechar={() => setAberto(false)} />}
    </article>
  );
}
