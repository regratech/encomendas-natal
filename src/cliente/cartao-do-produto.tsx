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

export function CartaoDoProduto({ produto, embalagem }: { produto: Produto; embalagem?: Embalagem }) {
  const { linhas, definir } = useSacola();
  const linha = linhas.find((l) => l.produtoId === produto.id);
  const rendimento = Math.round(rendimentoEmPessoas(produto));

  function trocarModo(modo: ModoDeQuantidade) {
    if (linha?.modo === modo) return;
    definir(produto.id, modo, modo === 'pessoas' ? Math.max(1, rendimento) : 1);
  }

  return (
    <article className="cartao flex gap-4 p-4">
      {produto.foto && <img src={produto.foto} alt="" className="h-[72px] w-[72px] shrink-0 rounded-md object-cover" />}
      <div className="min-w-0 flex-1">
        <h3 className="font-titulo font-semibold">{produto.nome}</h3>
        {produto.descricao && <p className="line-clamp-2 text-[13px] text-muted-foreground">{produto.descricao}</p>}
        {rendimento > 0 && <p className="mt-1 text-[13px] text-muted-foreground">Serve cerca de {rendimento} pessoas</p>}
        <p className="numeros mt-2 font-semibold">{formatarReais(arredondar(valorUnitario(produto, embalagem)))} / unidade</p>
        <p className="numeros text-[13px] text-muted-foreground">ou {formatarReais(arredondar(valorPorPessoa(produto, embalagem)))} / pessoa</p>

        <div className="mt-3">
          {!linha ? (
            <Button size="sm" onClick={() => definir(produto.id, 'unidades', 1)}>
              Adicionar
            </Button>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <div role="radiogroup" aria-label="Comprar por" className="inline-flex gap-1.5">
                {MODOS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={linha.modo === m.id}
                    onClick={() => trocarModo(m.id)}
                    className={cn(
                      'rounded-full border px-3.5 py-1.5 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      linha.modo === m.id ? 'border-primary bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:border-primary/50',
                    )}
                  >
                    {m.rotulo}
                  </button>
                ))}
              </div>
              <SeletorDeQuantidade valor={linha.quantidade} aoMudar={(n) => definir(produto.id, linha.modo, n)} />
              <span className="numeros ml-auto text-sm font-semibold">{formatarReais(montarItem(produto, embalagem, linha.modo, linha.quantidade).valor)}</span>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
