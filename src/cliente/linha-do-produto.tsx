import { useState } from 'react';
import { arredondar, formatarReais } from '@/dominio/dinheiro';
import { valorUnitario } from '@/dominio/precificacao';
import { estaAVenda, type Embalagem, type Produto } from '@/dominio/produtos';
import { enderecoDaMidia } from '@/lib/midia';
import { cn } from '@/lib/utils';
import { ControleDaSacola, DetalheDoProduto, textoDeServe } from './detalhe-do-produto';

/**
 * Linha da lista da loja: a primeira foto em miniatura (se houver), o nome em destaque, a descrição (se houver),
 * "R$ x / Unidade" e, quando preenchidos, o peso ou a quantidade e "Serve X Pessoas"; à direita, Adicionar. Sem foto
 * nem descrição, a linha fica só com nome, preço e botão. O nome (e a miniatura) abre os detalhes do produto, com as
 * fotos e o vídeo. Esgotado Visível: a linha fica apagada, com o aviso "Esgotado" no lugar do botão.
 */
export function LinhaDoProduto({ produto, embalagem }: { produto: Produto; embalagem?: Embalagem }) {
  const [aberto, setAberto] = useState(false);
  const esgotado = !estaAVenda(produto);
  const capa = produto.fotos?.[0];
  const extras = [produto.pesoOuQuantidade, produto.servePessoas ? textoDeServe(produto.servePessoas) : ''].filter(Boolean);

  return (
    <article className="flex items-center gap-3 py-4 sm:gap-6 sm:py-[18px]">
      <div className={cn('flex min-w-0 flex-1 items-center gap-3', esgotado && 'opacity-55')}>
        {capa && (
          <button
            type="button"
            tabIndex={-1}
            aria-hidden
            onClick={() => setAberto(true)}
            className="h-12 w-12 shrink-0 overflow-hidden rounded-md bg-muted sm:h-[72px] sm:w-[72px]"
          >
            <img src={enderecoDaMidia(capa)} alt="" width={72} height={72} loading="lazy" decoding="async" className="h-full w-full object-cover" />
          </button>
        )}
        <div className="min-w-0 flex-1">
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
          <p className="numeros mt-1 text-[14px]">
            <span className="font-semibold text-primary-forte">{formatarReais(arredondar(valorUnitario(produto, embalagem)))}</span>{' '}
            <span className="text-[13px] text-fraca">/ Unidade</span>
          </p>
          {extras.length > 0 && <p className="mt-0.5 text-[12px] leading-snug text-fraca">{extras.join(' · ')}</p>}
        </div>
      </div>
      <div className="flex w-[7.75rem] shrink-0 justify-end">
        <ControleDaSacola produto={produto} className="w-full" />
      </div>
      {aberto && <DetalheDoProduto produto={produto} embalagem={embalagem} aoFechar={() => setAberto(false)} />}
    </article>
  );
}
