import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { useState } from 'react';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { useAgenda, usePrecos, useProdutos, useReceitas } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { dataLocal, formatarDataCurta } from '@/dominio/agenda';
import { porUnidade } from '@/dominio/custos';
import { formatarReais, numeroBR } from '@/dominio/dinheiro';
import { rotuloDaQuantidade } from '@/dominio/pedidos';
import { ingredientesParaComprar, produtosDoDia, unidadesParaProducao, type ProdutoDoDia } from '@/dominio/producao';
import { relogio } from '@/lib/relogio';

const SEM_DATA = 'sem-data';

/** As células das tabelas simples do ADM (Produção e Relatório). */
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

const quantidadeDoIngrediente = (q: number, unidade: string) => `${numeroBR(q, porUnidade(unidade) ? 2 : 1)} ${unidade}`;

/** `/adm/producao`: o que produzir numa data da agenda e os ingredientes a comprar, pelas receitas. */
export function Producao() {
  const { pedidos } = useRepositorios();
  const lista = useQuery({ queryKey: ['pedidos-adm'], queryFn: () => pedidos.listar() });
  const produtos = useProdutos();
  const receitas = useReceitas();
  const precos = usePrecos();
  const agenda = useAgenda();
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const [soConfirmados, setSoConfirmados] = useState(false);

  if (lista.isLoading || produtos.isLoading || receitas.isLoading || precos.isLoading || agenda.isLoading) return <Carregando />;
  if (lista.isError || produtos.isError || receitas.isError || precos.isError || agenda.isError) {
    return <Alerta className="mt-8">Não foi possível carregar a produção.</Alerta>;
  }

  const ativos = (lista.data ?? []).filter((p) => !p.excluidoEm);
  const datas = [...new Set([...(agenda.data?.datas ?? []).map((d) => d.data), ...ativos.flatMap((p) => (p.entrega?.data ? [p.entrega.data] : []))])].sort();
  const temSemData = ativos.some((p) => !p.entrega?.data);
  const hoje = dataLocal(relogio.agora());
  const padrao = datas.find((d) => d >= hoje) ?? (temSemData ? SEM_DATA : datas[datas.length - 1]) ?? SEM_DATA;
  const valor = escolhida ?? padrao;
  const data = valor === SEM_DATA ? null : valor;

  const doDia = produtosDoDia(ativos, data, { soConfirmados });
  const compras = ingredientesParaComprar(
    Object.fromEntries(doDia.map((l) => [l.produtoId, unidadesParaProducao(l)])),
    produtos.data ?? [],
    receitas.data ?? [],
    precos.data ?? {},
  );
  const temPessoas = doDia.some((l) => l.pessoas > 0);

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
          <select className="campo-caixa numeros min-w-[12rem]" value={valor} onChange={(e) => setEscolhida(e.target.value)}>
            {datas.map((d) => (
              <option key={d} value={d}>
                {formatarDataCurta(d)}
              </option>
            ))}
            {(temSemData || !datas.length) && <option value={SEM_DATA}>Sem data</option>}
          </select>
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
            {/* REGRA PENDENTE: pedidos por pessoa entram na lista de compras como 10 pessoas = 1 receita (o preço por pessoa da planilha). */}
            {temPessoas && <p className="mt-3 text-[13px] text-muted-foreground">Pedidos por pessoa: 10 pessoas = 1 receita do produto.</p>}
          </section>

          <section className="cartao p-5">
            <h2 className="mb-3 font-titulo text-lg font-semibold">Ingredientes a comprar</h2>
            {compras.semReceita.length > 0 && (
              <Alerta tipo="aviso">
                Sem receita (fora da lista): <span className="font-semibold">{compras.semReceita.join(', ')}</span>
              </Alerta>
            )}
            {compras.linhas.length > 0 && (
              <table aria-label="Ingredientes a comprar" className={TABELA.tabela}>
                <thead>
                  <tr>
                    <th className={TABELA.cabeca}>Ingrediente</th>
                    <th className={`${TABELA.cabeca} text-right`}>Qtd. bruta</th>
                    <th className={`${TABELA.cabeca} text-right`}>Custo estimado</th>
                  </tr>
                </thead>
                <tbody>
                  {compras.linhas.map((l) => (
                    <tr key={`${l.nome}|${l.unidade}`} className="print:break-inside-avoid">
                      <td className={`${TABELA.celula} pr-3`}>{l.nome}</td>
                      <td className={`${TABELA.celula} ${TABELA.numero} pr-3`}>{quantidadeDoIngrediente(l.quantidade, l.unidade)}</td>
                      <td className={`${TABELA.celula} ${TABELA.numero}`}>{formatarReais(l.custo)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" colSpan={2} className={`${TABELA.rodape} text-left`}>
                      Total
                    </th>
                    <td className={`${TABELA.rodape} ${TABELA.numero} text-primary-forte`}>{formatarReais(compras.total)}</td>
                  </tr>
                </tfoot>
              </table>
            )}
          </section>
        </div>
      )}
    </>
  );
}
