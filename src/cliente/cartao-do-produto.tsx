import { SeletorDeQuantidade } from '@/componentes/seletor-de-quantidade';
import { Button } from '@/componentes/ui/button';
import { arredondar, formatarReais } from '@/dominio/dinheiro';
import { montarItem, type ModoDeQuantidade } from '@/dominio/pedidos';
import { rendimentoEmPessoas, valorPorPessoa, valorUnitario } from '@/dominio/precificacao';
import type { Embalagem, Produto } from '@/dominio/produtos';
import { cn } from '@/lib/utils';
import { useSacola } from './sacola';

const MODOS: { id: ModoDeQuantidade; rotulo: string }[] = [
  { id: 'unidades', rotulo: 'Unidades' },
  { id: 'pessoas', rotulo: 'Pessoas' },
];

/** Cartão quase quadrado: capa (foto ou inicial), nome, preços e o botão; depois de adicionado, o modo e o − número +. */
export function CartaoDoProduto({ produto, embalagem }: { produto: Produto; embalagem?: Embalagem }) {
  const { linhas, definir } = useSacola();
  const linha = linhas.find((l) => l.produtoId === produto.id);
  // O rendimento só serve para começar a contagem em Pessoas; o cliente não vê "serve N pessoas".
  const rendimento = Math.round(rendimentoEmPessoas(produto));

  function trocarModo(modo: ModoDeQuantidade) {
    if (linha?.modo === modo) return;
    definir(produto.id, modo, modo === 'pessoas' ? Math.max(1, rendimento) : 1);
  }

  return (
    <article className="cartao flex flex-col overflow-hidden">
      <div data-capa aria-hidden="true" className="flex aspect-square w-full items-center justify-center bg-accent/40">
        {produto.foto ? (
          <img src={produto.foto} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="font-titulo text-5xl font-semibold text-accent-foreground/70 sm:text-6xl">{produto.nome.trim().charAt(0).toUpperCase()}</span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <h3 className="line-clamp-2 font-titulo text-[15px] font-semibold leading-snug">{produto.nome}</h3>
        {produto.descricao && <p className="mt-0.5 line-clamp-2 text-[12px] text-muted-foreground">{produto.descricao}</p>}
        <p className="numeros mt-2">
          <span className="font-semibold">{formatarReais(arredondar(valorUnitario(produto, embalagem)))}</span>{' '}
          <span className="text-[12px] text-muted-foreground">/ unidade</span>
        </p>
        <p className="numeros text-[12px] text-muted-foreground">ou {formatarReais(arredondar(valorPorPessoa(produto, embalagem)))} / pessoa</p>

        <div className="mt-auto pt-3">
          {!linha ? (
            <Button size="sm" className="w-full" onClick={() => definir(produto.id, 'unidades', 1)}>
              Adicionar
            </Button>
          ) : (
            <div className="grid gap-2">
              <div role="radiogroup" aria-label="Comprar por" className="grid grid-cols-2 gap-0.5 rounded-full border bg-card p-0.5">
                {MODOS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={linha.modo === m.id}
                    onClick={() => trocarModo(m.id)}
                    className={cn(
                      'rounded-full px-1 py-1 text-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      linha.modo === m.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {m.rotulo}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <SeletorDeQuantidade valor={linha.quantidade} aoMudar={(n) => definir(produto.id, linha.modo, n)} />
                <span className="numeros text-sm font-semibold">{formatarReais(montarItem(produto, embalagem, linha.modo, linha.quantidade).valor)}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
