import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Printer, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { invalidarCompras, useListaDeCompras, useProdutos } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { lerOrigem, quantidadesDoItem, SEM_DATA, type ItemDaLista } from '@/dominio/compras';
import { quantidadeDoIngrediente, rotuloDaOrigem, TABELA } from './producao';

/**
 * As produções de origem do item: datas em ordem ("Sem data" por último), cada uma com os produtos que pediram o
 * ingrediente ("qui, 24/12 (Bolo, Torta)"). As origens antigas, do dia inteiro, mostram só a data.
 */
function origensDoItem(item: ItemDaLista, nomeDoProduto: (id: string) => string | undefined): string {
  const porData = new Map<string, Set<string>>();
  for (const p of item.partes) {
    const { data, produtoId } = lerOrigem(p.origem);
    const nomes = porData.get(data) ?? new Set<string>();
    const nome = produtoId ? nomeDoProduto(produtoId) : undefined;
    if (nome) nomes.add(nome);
    porData.set(data, nomes);
  }
  return [...porData.entries()]
    .sort(([a], [b]) => (a === SEM_DATA ? 1 : b === SEM_DATA ? -1 : a.localeCompare(b)))
    .map(([data, nomes]) => (nomes.size ? `${rotuloDaOrigem(data)} (${[...nomes].join(', ')})` : rotuloDaOrigem(data)))
    .join(' · ');
}

/** `/adm/compras`: o que falta comprar, vindo das faltas marcadas na Produção; cada ingrediente uma vez, somado. */
export function ListaDeCompras() {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const lista = useListaDeCompras();
  const produtos = useProdutos();
  const nomeDoProduto = (id: string) => produtos.data?.find((p) => p.id === id)?.nome;
  const remover = useMutation({
    mutationFn: (chave: string) => repos.compras.remover(chave),
    onSettled: () => invalidarCompras(consultas),
  });

  if (lista.isLoading) return <Carregando />;
  if (lista.isError) return <Alerta className="mt-8">Não foi possível carregar a lista de compras.</Alerta>;
  const itens = [...(lista.data ?? [])].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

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
                <th className={`${TABELA.cabeca} w-12 print:hidden`}>
                  <span className="sr-only">Remover</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {itens.map((i) => (
                <tr key={i.chave} className="print:break-inside-avoid">
                  <td className={`${TABELA.celula} pr-3`}>
                    <span className="block font-semibold">{i.nome}</span>
                    <span className="numeros block text-[13px] text-muted-foreground">{origensDoItem(i, nomeDoProduto)}</span>
                  </td>
                  <td className={`${TABELA.celula} ${TABELA.numero}`}>
                    {quantidadesDoItem(i).map((q) => (
                      <span key={q.unidade} className="block">
                        {quantidadeDoIngrediente(q.quantidade, q.unidade)}
                      </span>
                    ))}
                  </td>
                  <td className={`${TABELA.celula} pl-2 text-right align-middle print:hidden`}>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remover ${i.nome}`}
                      title="Remover"
                      disabled={remover.isPending}
                      onClick={() => remover.mutate(i.chave)}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
