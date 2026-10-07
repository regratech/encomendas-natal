import { Button } from '@/componentes/ui/button';
import { CampoQuantidade } from '@/componentes/ui/campo-quantidade';
import { arredondar, formatarReais } from '@/dominio/dinheiro';
import { valorUnitario } from '@/dominio/precificacao';
import type { Embalagem, Produto } from '@/dominio/produtos';
import { useSacola } from './sacola';

/**
 * Linha da lista da loja: nome e "R$ x / unidade" à esquerda; à direita, Adicionar, que vira − n + quando está na sacola.
 * Só recebe produtos à venda (esgotados não chegam à loja).
 */
export function LinhaDoProduto({ produto, embalagem }: { produto: Produto; embalagem?: Embalagem }) {
  const { linhas, definir } = useSacola();
  const linha = linhas.find((l) => l.produtoId === produto.id);

  return (
    <article className="flex items-center gap-3 px-4 py-3 sm:gap-4 sm:px-5 sm:py-3.5">
      <div className="min-w-0 flex-1">
        <h3 className="font-titulo text-[16px] font-semibold leading-snug sm:text-[17px]">{produto.nome}</h3>
        {produto.descricao && <p className="mt-0.5 line-clamp-1 text-[12px] text-muted-foreground">{produto.descricao}</p>}
        <p className="numeros mt-0.5 text-[13px]">
          <span className="font-semibold text-primary-forte">{formatarReais(arredondar(valorUnitario(produto, embalagem)))}</span>{' '}
          <span className="text-muted-foreground">/ unidade</span>
        </p>
      </div>
      <div className="flex min-w-[7.75rem] shrink-0 justify-end">
        {linha ? (
          <CampoQuantidade compacto rotulo={produto.nome} valor={linha.quantidade} aoMudar={(n) => definir(produto.id, n)} />
        ) : (
          <Button size="sm" className="w-full" onClick={() => definir(produto.id, 1)}>
            Adicionar
          </Button>
        )}
      </div>
    </article>
  );
}
