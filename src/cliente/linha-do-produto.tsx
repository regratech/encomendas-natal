import { UtensilsCrossed } from 'lucide-react';
import { useState } from 'react';
import { estaAVenda, type Embalagem, type Produto } from '@/dominio/produtos';
import { enderecoDaMidia } from '@/lib/midia';
import { cn } from '@/lib/utils';
import { ControleDaSacola, DetalheDoProduto, PrecoDoProduto, resumoDoProduto } from './detalhe-do-produto';

/**
 * Linha da lista da loja: a foto do produto em destaque (quadrada, sempre do mesmo tamanho, carregada só quando
 * aparece), o nome, a descrição (se houver), "R$ x / unidade" (ou a unidade de venda do cadastro) e, embaixo, o
 * essencial para comprar numa linha só: o peso ou a quantidade e "serve N pessoas", só o que estiver preenchido (o
 * resto fica na janela do produto, no bloco "Informações"); o Adicionar fica à direita no computador e embaixo do
 * texto no celular. Produto sem foto mostra um espaço neutro do mesmo tamanho, para a lista ficar uniforme. O nome e a
 * foto abrem os detalhes do produto, com as fotos e o vídeo. Esgotado visível: a linha fica apagada, com o aviso "Esgotado" no lugar do botão.
 */
export function LinhaDoProduto({ produto, embalagem }: { produto: Produto; embalagem?: Embalagem }) {
  const [aberto, setAberto] = useState(false);
  const esgotado = !estaAVenda(produto);
  const capa = produto.fotos?.[0];
  const resumo = resumoDoProduto(produto);

  return (
    <article className="flex items-start gap-3.5 py-4 sm:items-center sm:gap-5 sm:py-[18px]">
      <button
        type="button"
        tabIndex={-1}
        aria-hidden
        data-foto-do-produto={capa ? 'foto' : 'sem-foto'}
        onClick={() => setAberto(true)}
        className={cn('aspect-square w-[88px] shrink-0 overflow-hidden rounded-lg border border-border/60 bg-muted sm:w-[112px]', esgotado && 'opacity-55')}
      >
        {capa ? (
          <img src={enderecoDaMidia(capa)} alt="" width={112} height={112} loading="lazy" decoding="async" className="h-full w-full object-cover" />
        ) : (
          <span className="grid h-full w-full place-items-center bg-gradient-to-br from-muted to-accent/40 text-fraca/60">
            <UtensilsCrossed className="h-6 w-6" strokeWidth={1.5} />
          </span>
        )}
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-6">
        <div className={cn('min-w-0 flex-1', esgotado && 'opacity-55')}>
          <h3 className="font-titulo text-[16px] font-semibold leading-snug text-foreground sm:text-[17px]">
            <button
              type="button"
              onClick={() => setAberto(true)}
              className="rounded-sm text-left underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {produto.nome}
            </button>
          </h3>
          {produto.descricao && <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-muted-foreground">{produto.descricao}</p>}
          <PrecoDoProduto produto={produto} embalagem={embalagem} />
          {resumo && (
            <p data-resumo-do-produto className="mt-1 text-[13px] font-medium leading-snug text-foreground/80">
              {resumo}
            </p>
          )}
        </div>
        <div className="flex w-[7.75rem] shrink-0 sm:justify-end">
          <ControleDaSacola produto={produto} className="w-full" />
        </div>
      </div>
      {aberto && <DetalheDoProduto produto={produto} embalagem={embalagem} aoFechar={() => setAberto(false)} />}
    </article>
  );
}
