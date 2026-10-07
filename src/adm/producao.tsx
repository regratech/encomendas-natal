import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ListChecks, Printer, ShoppingCart } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Seletor } from '@/componentes/ui/seletor';
import { invalidarCompras, useFaltasDaProducao, useListaDeCompras, usePrecos, useProdutos, useReceitas } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { dataLocal, formatarDataCurta } from '@/dominio/agenda';
import { chaveDoIngrediente, estadoDoIngrediente, SEM_DATA, type EstadoDoIngrediente } from '@/dominio/compras';
import { normalizarNome, porUnidade } from '@/dominio/custos';
import { formatarReais, numeroBR } from '@/dominio/dinheiro';
import { rotuloDaQuantidade } from '@/dominio/pedidos';
import { ingredientesParaComprar, produtosDoDia, unidadesParaProducao, type IngredienteParaComprar, type ProdutoDoDia } from '@/dominio/producao';
import { relogio } from '@/lib/relogio';
import { cn } from '@/lib/utils';

/** As células das tabelas simples do ADM (Produção, Lista de compras e Relatório). */
export const TABELA = {
  tabela: 'w-full text-sm',
  cabeca: 'sobretitulo border-b border-border/80 pb-2 text-left font-semibold',
  celula: 'border-b border-border/50 py-2.5 align-baseline',
  numero: 'numeros whitespace-nowrap text-right',
  rodape: 'pt-3 font-semibold',
};

/** "2 unidades · 20 pessoas" (o que houver). */
export function rotuloDasQuantidades(l: Pick<ProdutoDoDia, 'unidades' | 'pessoas'>): string {
  const partes = [];
  if (l.unidades) partes.push(rotuloDaQuantidade({ modo: 'unidades', quantidade: l.unidades }));
  if (l.pessoas) partes.push(rotuloDaQuantidade({ modo: 'pessoas', quantidade: l.pessoas }));
  return partes.join(' · ');
}

export const quantidadeDoIngrediente = (q: number, unidade: string) => `${numeroBR(q, porUnidade(unidade) ? 2 : 1)} ${unidade}`;

/** "qui, 24/12" ou "Sem data": de qual produção veio um item da lista de compras. */
export const rotuloDaOrigem = (origem: string) => (origem === SEM_DATA ? 'Sem data' : formatarDataCurta(origem));

const SELO: Record<EstadoDoIngrediente, string> = {
  Disponível: 'bg-muted text-muted-foreground',
  Falta: 'bg-destructive/10 text-destructive',
  'Na lista de compras': 'bg-accent text-accent-foreground',
};

function SeloDoIngrediente({ estado }: { estado: EstadoDoIngrediente }) {
  return (
    <span className={cn('mt-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold', SELO[estado])}>
      {estado === 'Na lista de compras' && <ShoppingCart className="h-3 w-3" aria-hidden />}
      {estado}
    </span>
  );
}

/**
 * `/adm/producao`: o que produzir numa data (as datas dos pedidos, ou "Sem data") e os ingredientes necessários,
 * pelas receitas. Cada ingrediente fica Disponível ou, marcado como Falta, vai na hora para a Lista de compras.
 */
export function Producao() {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const lista = useQuery({ queryKey: ['pedidos-adm'], queryFn: () => repos.pedidos.listar() });
  const produtos = useProdutos();
  const receitas = useReceitas();
  const precos = usePrecos();
  const compras = useListaDeCompras();
  const faltas = useFaltasDaProducao();
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const [soConfirmados, setSoConfirmados] = useState(false);

  const mudar = useMutation({
    mutationFn: async (acao: { marcar: IngredienteParaComprar[]; desmarcar: IngredienteParaComprar[]; origem: string }) => {
      for (const l of acao.marcar) await repos.compras.adicionar({ nome: l.nome, unidade: l.unidade, quantidade: l.quantidade }, acao.origem);
      for (const l of acao.desmarcar) await repos.compras.removerOrigem(normalizarNome(l.nome), acao.origem, l.unidade);
    },
    onSettled: () => invalidarCompras(consultas),
  });

  const consultasDaPagina = [lista, produtos, receitas, precos, compras, faltas];
  if (consultasDaPagina.some((c) => c.isLoading)) return <Carregando />;
  if (consultasDaPagina.some((c) => c.isError)) return <Alerta className="mt-8">Não foi possível carregar a produção.</Alerta>;

  const ativos = (lista.data ?? []).filter((p) => !p.excluidoEm);
  const datas = [...new Set(ativos.flatMap((p) => (p.entrega?.data ? [p.entrega.data] : [])))].sort();
  const temSemData = ativos.some((p) => !p.entrega?.data);
  const hoje = dataLocal(relogio.agora());
  const padrao = datas.find((d) => d >= hoje) ?? (temSemData ? SEM_DATA : datas[datas.length - 1]) ?? SEM_DATA;
  const valor = escolhida ?? padrao;
  const data = valor === SEM_DATA ? null : valor;
  const origem = data ?? SEM_DATA;

  const doDia = produtosDoDia(ativos, data, { soConfirmados });
  const necessarios = ingredientesParaComprar(
    Object.fromEntries(doDia.map((l) => [l.produtoId, unidadesParaProducao(l)])),
    produtos.data ?? [],
    receitas.data ?? [],
    precos.data ?? {},
  );
  const temPessoas = doDia.some((l) => l.pessoas > 0);
  const estado = (l: IngredienteParaComprar) => estadoDoIngrediente(chaveDoIngrediente(l.nome, l.unidade), origem, faltas.data ?? {}, compras.data ?? []);
  const foraDaLista = necessarios.linhas.filter((l) => estado(l) !== 'Na lista de compras');

  return (
    <>
      <Cabecalho
        titulo="Produção"
        texto={<span className="numeros">{data ? formatarDataCurta(data) : 'Sem data'}</span>}
        acao={
          <Button variant="ghost" className="print:hidden" onClick={() => window.print()}>
            <Printer aria-hidden />
            Imprimir
          </Button>
        }
      />

      <div className="cartao mb-5 flex flex-wrap items-end gap-x-6 gap-y-3 p-4 print:hidden">
        <label className="grid gap-1.5 text-sm font-medium">
          Data
          <Seletor className="numeros" classeDoContorno="min-w-[12rem]" icone={<CalendarDays />} value={valor} onChange={(e) => setEscolhida(e.target.value)}>
            {datas.map((d) => (
              <option key={d} value={d}>
                {formatarDataCurta(d)}
              </option>
            ))}
            {(temSemData || !datas.length) && <option value={SEM_DATA}>Sem data</option>}
          </Seletor>
        </label>
        <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="h-4 w-4 accent-primary" checked={soConfirmados} onChange={(e) => setSoConfirmados(e.target.checked)} />
          Só pagamento confirmado
        </label>
      </div>

      {!doDia.length ? (
        <p className="cartao p-5 text-muted-foreground">Nenhum pedido para esta data.</p>
      ) : (
        <div className="grid gap-5">
          <section className="cartao p-5 print:break-inside-avoid">
            <h2 className="mb-3 font-titulo text-lg font-semibold">Produtos</h2>
            <table aria-label="Produtos" className={TABELA.tabela}>
              <thead>
                <tr>
                  <th className={TABELA.cabeca}>Produto</th>
                  <th className={`${TABELA.cabeca} text-right`}>Quantidade</th>
                  <th className={`${TABELA.cabeca} text-right`}>Pedidos</th>
                </tr>
              </thead>
              <tbody>
                {doDia.map((l) => (
                  <tr key={l.produtoId}>
                    <td className={`${TABELA.celula} pr-3 font-semibold`}>{l.nome}</td>
                    <td className={`${TABELA.celula} ${TABELA.numero}`}>{rotuloDasQuantidades(l)}</td>
                    <td className={`${TABELA.celula} ${TABELA.numero} w-16`}>{l.pedidos}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* REGRA PENDENTE: como converter pedidos antigos por pessoa em produção. */}
            {temPessoas && <p className="mt-3 text-[13px] text-muted-foreground">Pedidos antigos por pessoa ficam fora da lista de compras.</p>}
          </section>

          <section className="cartao p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <h2 className="font-titulo text-lg font-semibold">Ingredientes necessários</h2>
              <div className="flex flex-wrap gap-1 print:hidden">
                {foraDaLista.length > 0 && (
                  <Button variant="ghost" size="sm" disabled={mudar.isPending} onClick={() => mudar.mutate({ marcar: foraDaLista, desmarcar: [], origem })}>
                    <ListChecks aria-hidden />
                    Marcar todos como faltando
                  </Button>
                )}
                <Button asChild variant="ghost" size="sm">
                  <Link to="/adm/compras">
                    <ShoppingCart aria-hidden />
                    Ver lista de compras
                  </Link>
                </Button>
              </div>
            </div>
            {necessarios.semReceita.length > 0 && (
              <Alerta tipo="aviso">
                Sem receita (fora da lista): <span className="font-semibold">{necessarios.semReceita.join(', ')}</span>
              </Alerta>
            )}
            {necessarios.linhas.length > 0 && (
              <>
                <table aria-label="Ingredientes necessários" className={TABELA.tabela}>
                  <thead>
                    <tr>
                      <th className={`${TABELA.cabeca} w-14 print:hidden`}>Falta</th>
                      <th className={TABELA.cabeca}>Ingrediente</th>
                      <th className={`${TABELA.cabeca} text-right`}>Quantidade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {necessarios.linhas.map((l) => {
                      const e = estado(l);
                      const marcada = e !== 'Disponível';
                      return (
                        <tr key={`${l.nome}|${l.unidade}`} className="print:break-inside-avoid">
                          <td className={`${TABELA.celula} align-middle print:hidden`}>
                            <input
                              type="checkbox"
                              className="h-5 w-5 accent-primary"
                              aria-label={`Falta: ${l.nome}`}
                              checked={marcada}
                              disabled={mudar.isPending}
                              onChange={() => mudar.mutate(marcada ? { marcar: [], desmarcar: [l], origem } : { marcar: [l], desmarcar: [], origem })}
                            />
                          </td>
                          <td className={`${TABELA.celula} pr-3`}>
                            <span className="block">{l.nome}</span>
                            <SeloDoIngrediente estado={e} />
                          </td>
                          <td className={`${TABELA.celula} ${TABELA.numero}`}>{quantidadeDoIngrediente(l.quantidade, l.unidade)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="mt-3 text-right text-sm text-muted-foreground">
                  Custo estimado: <span className="numeros font-semibold text-primary-forte">{formatarReais(necessarios.total)}</span>
                </p>
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}
