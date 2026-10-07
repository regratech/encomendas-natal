import { Button } from '@/componentes/ui/button';
import { CampoQuantidade } from '@/componentes/ui/campo-quantidade';
import { arredondar, formatarReais } from '@/dominio/dinheiro';
import { valorUnitario } from '@/dominio/precificacao';
import type { Embalagem, Produto } from '@/dominio/produtos';
import { useSacola } from './sacola';

/**
 * Linha da lista da loja: o nome em destaque, a descrição (se houver) e "R$ x / unidade"; à direita, Adicionar, que vira
 * − n + quando está na sacola. Só recebe produtos à venda (esgotados não chegam à loja); pôr ou aumentar relê o produto
 * guardado antes (`adicionar`), para não pôr na sacola algo que acabou de esgotar.
 */
export function LinhaDoProduto({ produto, embalagem }: { produto: Produto; embalagem?: Embalagem }) {
  const { linhas, definir, adicionar } = useSacola();
  const linha = linhas.find((l) => l.produtoId === produto.id);

  return (
    <article className="flex items-center gap-3 py-4 sm:gap-6 sm:py-[18px]">
      <div className="min-w-0 flex-1">
        <h3 className="font-titulo text-[16px] font-semibold leading-snug text-primary-forte sm:text-[17px]">{produto.nome}</h3>
        {produto.descricao && <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-muted-foreground">{produto.descricao}</p>}
        <p className="numeros mt-1 text-[14px]">
          <span className="font-semibold text-foreground">{formatarReais(arredondar(valorUnitario(produto, embalagem)))}</span>{' '}
          <span className="text-[13px] text-fraca">/ unidade</span>
        </p>
      </div>
      <div className="flex w-[7.75rem] shrink-0 justify-end">
        {linha ? (
          <CampoQuantidade compacto rotulo={produto.nome} valor={linha.quantidade} aoMudar={(n) => (n > linha.quantidade ? void adicionar(produto.id, n) : definir(produto.id, n))} />
        ) : (
          <Button variant="outline" className="h-10 w-full rounded-full border-primary/60 text-primary-forte hover:border-primary hover:bg-accent" onClick={() => void adicionar(produto.id, 1)}>
            Adicionar
          </Button>
        )}
      </div>
    </article>
  );
}
