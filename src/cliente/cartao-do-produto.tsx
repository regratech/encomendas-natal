import { SeletorDeQuantidade } from '@/componentes/seletor-de-quantidade';
import { Button } from '@/componentes/ui/button';
import { arredondar, formatarReais } from '@/dominio/dinheiro';
import { montarItem } from '@/dominio/pedidos';
import { valorUnitario } from '@/dominio/precificacao';
import type { Embalagem, Produto } from '@/dominio/produtos';
import { useSacola } from './sacola';

/** Cartão quase quadrado, sem área de foto: nome, "R$ x / unidade" e o botão; depois de adicionado, o − número + e o valor. */
export function CartaoDoProduto({ produto, embalagem }: { produto: Produto; embalagem?: Embalagem }) {
  const { linhas, definir } = useSacola();
  const linha = linhas.find((l) => l.produtoId === produto.id);

  return (
    <article className="cartao flex w-full min-w-0 self-stretch p-3.5 before:block before:w-0 before:shrink-0 before:pb-[100%] before:content-[''] sm:p-4">
      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className="line-clamp-3 font-titulo text-[17px] font-semibold leading-snug sm:text-lg">{produto.nome}</h3>
        {produto.descricao && <p className="mt-1 line-clamp-2 text-[12px] text-muted-foreground max-sm:hidden">{produto.descricao}</p>}
        <div className="mt-auto flex flex-col pt-3">
          <p className="numeros">
            <span className="font-semibold">{formatarReais(arredondar(valorUnitario(produto, embalagem)))}</span>{' '}
            <span className="text-[12px] text-muted-foreground">/ unidade</span>
          </p>

          <div className="pt-3">
            {!linha ? (
              <Button size="sm" className="w-full" onClick={() => definir(produto.id, 1)}>
                Adicionar
              </Button>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <SeletorDeQuantidade valor={linha.quantidade} aoMudar={(n) => definir(produto.id, n)} />
                <span className="numeros text-sm font-semibold">{formatarReais(montarItem(produto, embalagem, 'unidades', linha.quantidade).valor)}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
