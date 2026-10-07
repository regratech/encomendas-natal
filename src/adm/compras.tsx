import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, Printer, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { invalidarCompras, useListaDeCompras, useProdutos } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { itemComprado, itemPendente, origensDoItem, produtoDaOrigem, quantidadesDoItem, type ItemDaLista } from '@/dominio/compras';
import { cn } from '@/lib/utils';
import { quantidadeDoIngrediente, TABELA } from './producao';

/** Os produtos de origem do item ("Bolo, Torta"), só pelos nomes; a marca antiga geral não tem produto. */
function produtosDoItem(item: ItemDaLista, qual: 'pendente' | 'comprada', nomeDoProduto: (id: string) => string | undefined): string {
  const nomes = origensDoItem(item, qual).flatMap((o) => {
    const id = produtoDaOrigem(o);
    const nome = id ? nomeDoProduto(id) : undefined;
    return nome ? [nome] : [];
  });
  return [...new Set(nomes)].join(', ');
}

function Quantidades({ item, qual }: { item: ItemDaLista; qual: 'pendente' | 'comprada' }) {
  return quantidadesDoItem(item, qual).map((q) => (
    <span key={q.unidade} className="block">
      {quantidadeDoIngrediente(q.quantidade, q.unidade)}
    </span>
  ));
}

/**
 * `/adm/compras`: o que falta comprar, vindo das faltas marcadas na Produção; cada ingrediente uma vez, somado.
 * "Marcar como comprado" tira o item da lista e o guarda em "Comprados" (com "Desfazer"); ele só volta se um produto
 * passar a pedir mais (ou outro produto o pedir), e só com o que falta.
 */
export function ListaDeCompras() {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const lista = useListaDeCompras();
  const produtos = useProdutos();
  const [verComprados, setVerComprados] = useState(false);
  const nomeDoProduto = (id: string) => produtos.data?.find((p) => p.id === id)?.nome;
  const mudar = useMutation({
    mutationFn: ({ acao, chave }: { acao: 'remover' | 'comprar' | 'desfazer'; chave: string }) =>
      acao === 'remover' ? repos.compras.remover(chave) : acao === 'comprar' ? repos.compras.comprar(chave) : repos.compras.desfazerCompra(chave),
    onSettled: () => invalidarCompras(consultas),
  });

  if (lista.isLoading) return <Carregando />;
  if (lista.isError) return <Alerta className="mt-8">Não foi possível carregar a lista de compras.</Alerta>;
  const todos = [...(lista.data ?? [])].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const itens = todos.filter(itemPendente);
  const comprados = todos.filter(itemComprado);

  return (
    <>
      <Cabecalho
        titulo="Lista de compras"
        acao={
          <Button variant="ghost" className="print:hidden" onClick={() => window.print()}>
            <Printer aria-hidden />
            Imprimir
          </Button>
        }
      />
      {mudar.isError && <Alerta>Não foi possível salvar.</Alerta>}
      {!itens.length ? (
        <div className="cartao p-5 text-muted-foreground">
          <p>Nenhum ingrediente na lista.</p>
          <p className="mt-1 text-sm">
            Marque o que falta em{' '}
            <Link to="/adm/producao" className="font-semibold text-primary-forte underline-offset-4 hover:underline">
              Produção
            </Link>
            .
          </p>
        </div>
      ) : (
        <section className="cartao p-5">
          <table aria-label="Lista de compras" className={TABELA.tabela}>
            <thead>
              <tr>
                <th className={TABELA.cabeca}>Ingrediente</th>
                <th className={`${TABELA.cabeca} text-right`}>Quantidade</th>
                <th className={`${TABELA.cabeca} print:hidden`}>
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {itens.map((i) => {
                const origem = produtosDoItem(i, 'pendente', nomeDoProduto);
                return (
                  <tr key={i.chave} className="print:break-inside-avoid">
                    <td className={`${TABELA.celula} pr-3`}>
                      <span className="block font-semibold">{i.nome}</span>
                      {origem && <span className="block text-[13px] text-muted-foreground">{origem}</span>}
                    </td>
                    <td className={`${TABELA.celula} ${TABELA.numero}`}>
                      <Quantidades item={i} qual="pendente" />
                    </td>
                    <td className={`${TABELA.celula} whitespace-nowrap pl-2 text-right align-middle print:hidden`}>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Marcar como comprado: ${i.nome}`}
                        title="Marcar como comprado"
                        disabled={mudar.isPending}
                        onClick={() => mudar.mutate({ acao: 'comprar', chave: i.chave })}
                      >
                        <Check aria-hidden />
                        <span className="hidden sm:inline">Marcar como comprado</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remover ${i.nome}`}
                        title="Remover"
                        disabled={mudar.isPending}
                        onClick={() => mudar.mutate({ acao: 'remover', chave: i.chave })}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {comprados.length > 0 && (
        <section className="cartao mt-5 p-5 print:hidden">
          <button
            type="button"
            aria-expanded={verComprados}
            aria-controls="lista-de-comprados"
            onClick={() => setVerComprados((v) => !v)}
            className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-1 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', verComprados && 'rotate-180')} aria-hidden />
            <span className="font-titulo text-lg font-semibold">Comprados</span>
            <span className="numeros text-sm text-muted-foreground">({comprados.length})</span>
          </button>
          <div id="lista-de-comprados" hidden={!verComprados} className="mt-2">
            <table aria-label="Comprados" className={TABELA.tabela}>
              <tbody>
                {comprados.map((i) => {
                  const origem = produtosDoItem(i, 'comprada', nomeDoProduto);
                  return (
                    <tr key={i.chave}>
                      <td className={`${TABELA.celula} pr-3`}>
                        <span className="flex items-center gap-1.5 font-semibold">
                          <Check className="h-4 w-4 text-success" aria-hidden />
                          {i.nome}
                        </span>
                        {origem && <span className="block text-[13px] text-muted-foreground">{origem}</span>}
                      </td>
                      <td className={`${TABELA.celula} ${TABELA.numero}`}>
                        <Quantidades item={i} qual="comprada" />
                      </td>
                      <td className={`${TABELA.celula} whitespace-nowrap pl-2 text-right align-middle`}>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Desfazer: ${i.nome}`}
                          title="Desfazer"
                          disabled={mudar.isPending}
                          onClick={() => mudar.mutate({ acao: 'desfazer', chave: i.chave })}
                        >
                          <RotateCcw aria-hidden />
                          <span className="hidden sm:inline">Desfazer</span>
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
