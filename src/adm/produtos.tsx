import { Pencil } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { useEmbalagens, useProdutos } from '@/dados/consultas';
import { PAX_BASE_DA_PLANILHA } from '@/dados/semente';
import { arredondar, formatarReais, numeroBR } from '@/dominio/dinheiro';
import { linhaDaPlanilha } from '@/dominio/precificacao';
import { CATEGORIAS, type Embalagem, type Produto } from '@/dominio/produtos';
import { CAMPOS_DE_PRECO, CampoDePreco, SeletorDeEmbalagem, type CampoEditavel } from './campo-de-preco';
import { useSalvarProduto } from './usar-salvar-produto';

/** As colunas da planilha, na ordem: nome curto no cabeçalho e o completo no `title`; ✎ nas que se digitam. */
const COLUNAS: { curto: string; nome: string; editavel?: boolean }[] = [
  { curto: 'Produto', nome: 'Produto' },
  { curto: 'UND', nome: 'UND' },
  { curto: 'Por pax', nome: 'Por pax', editavel: true },
  { curto: 'Peso unit.', nome: 'Peso unitário (g)', editavel: true },
  { curto: 'Peso rec.', nome: 'Peso da receita (g)' },
  { curto: 'Rend.', nome: 'Rendimento' },
  { curto: 'Custo', nome: 'Custo da receita' },
  { curto: 'Mark up', nome: 'Mark up' },
  { curto: '% venda', nome: '% de venda', editavel: true },
  { curto: 'Lucro', nome: 'Lucro por item' },
  { curto: 'Custo s/ emb.', nome: 'Custo sem embalagem' },
  { curto: 'Embalagem', nome: 'Embalagem', editavel: true },
  { curto: 'Total unit.', nome: 'Valor total unitário' },
  { curto: 'Por pessoa', nome: `Valor por pessoa (PAX ${PAX_BASE_DA_PLANILHA})` },
  { curto: 'Sugerido', nome: 'Valor sugerido de venda' },
];

// A primeira coluna fica parada na rolagem lateral: precisa de fundo opaco. O tom suave vem por cima, como sombra interna.
const FIXA = 'sticky left-0 z-10 bg-card shadow-[inset_-1px_0_0_hsl(var(--borda))]';
const TOM_SUAVE = 'shadow-[inset_-1px_0_0_hsl(var(--borda)),inset_0_0_0_100vmax_hsl(var(--suave)/0.6)]';
const NUMERO = 'numeros whitespace-nowrap px-3 py-2 text-right align-middle';

/** `/adm/produtos`: a planilha da dona, uma tabela por categoria, com Por pax, Peso unitário, % de venda e embalagem editáveis na linha. */
export function Produtos() {
  const produtos = useProdutos();
  const embalagens = useEmbalagens();
  const pronto = !!produtos.data && !!embalagens.data;
  const erro = produtos.isError || embalagens.isError;
  const secoes = CATEGORIAS.map((categoria) => ({ categoria, itens: (pronto ? produtos.data! : []).filter((p) => p.categoria === categoria) })).filter((s) => s.itens.length > 0);

  return (
    <>
      <Cabecalho titulo="Produtos" />
      {pronto ? null : erro ? <Alerta>Não foi possível carregar os produtos.</Alerta> : <Carregando />}
      {/* No computador a planilha sai da coluna do app e usa até 80rem, para caberem mais colunas sem rolar. */}
      <div className="lg:relative lg:left-1/2 lg:w-[max(100%,min(calc(100vw-4rem),80rem))] lg:-translate-x-1/2">
        {secoes.map((s) => (
          <TabelaDaCategoria key={s.categoria} categoria={s.categoria} produtos={s.itens} embalagens={embalagens.data!} />
        ))}
      </div>
    </>
  );
}

function TabelaDaCategoria({ categoria, produtos, embalagens }: { categoria: string; produtos: Produto[]; embalagens: Embalagem[] }) {
  const linhas = produtos.map((p) => linhaDaPlanilha(p, embalagens.find((e) => e.id === p.embalagemId)));
  // Soma dos valores como aparecem nas linhas (centavos já arredondados), para o total bater com a coluna.
  const soma = (campo: 'custo' | 'custoSemEmbalagem' | 'valorSugerido') => arredondar(linhas.reduce((t, l) => t + arredondar(l[campo]), 0));
  const totais: Record<string, number> = {
    'Custo da receita': soma('custo'),
    'Custo sem embalagem': soma('custoSemEmbalagem'),
    'Valor sugerido de venda': soma('valorSugerido'),
  };

  return (
    <section aria-label={categoria} className="mb-8">
      <h2 className="sobretitulo mb-3">{categoria}</h2>
      <div className="cartao overflow-x-auto">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="sobretitulo bg-muted/60">
              {COLUNAS.map((c, i) => (
                <th
                  key={c.nome}
                  scope="col"
                  title={c.nome}
                  className={`whitespace-nowrap px-3 pb-2 pt-3 font-semibold ${i === 0 ? `${FIXA} ${TOM_SUAVE} text-left` : 'text-right'}`}
                >
                  <span className="inline-flex items-center gap-1">
                    {c.curto}
                    {c.editavel && <Pencil className="h-3 w-3 text-primary" aria-hidden />}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {produtos.map((p, i) => (
              <LinhaDoProduto key={p.id} produto={p} embalagens={embalagens} zebra={i % 2 === 1} />
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-border bg-muted/60 font-semibold">
              <th scope="row" className={`${FIXA} ${TOM_SUAVE} whitespace-nowrap px-3 py-2.5 text-left`}>
                Total da categoria
              </th>
              {COLUNAS.slice(1).map((c) => (
                <td key={c.nome} className={NUMERO}>
                  {c.nome in totais ? formatarReais(totais[c.nome]) : ''}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

function LinhaDoProduto({ produto: p, embalagens, zebra }: { produto: Produto; embalagens: Embalagem[]; zebra: boolean }) {
  const { salvar, salvo } = useSalvarProduto(p.id);
  const l = linhaDaPlanilha(p, embalagens.find((e) => e.id === p.embalagemId));
  const campo = (c: CampoEditavel) => (
    <td className={NUMERO}>
      <CampoDePreco
        key={`${c}-${p[c]}`}
        compacto
        campo={c}
        valor={p[c]}
        rotulo={`${CAMPOS_DE_PRECO[c].nome} de ${p.nome}`}
        aoSalvar={(n) => salvar.mutate({ [c]: n })}
      />
    </td>
  );

  return (
    <tr className={`border-t border-border/60 ${zebra ? 'bg-muted/60' : ''}`}>
      <th scope="row" className={`${FIXA} ${zebra ? TOM_SUAVE : ''} min-w-[11rem] max-w-[15rem] px-3 py-2 text-left align-middle font-normal`}>
        <Link to={`/adm/produtos/${p.id}`} className="font-semibold leading-snug underline-offset-4 hover:text-primary-forte hover:underline">
          {p.nome}
        </Link>
        <span role="status" className="block h-4 text-[11px] font-semibold leading-4 text-success">
          {salvo ? 'Salvo' : ''}
        </span>
        {salvar.isError && <span className="block text-[11px] text-destructive">Não foi possível salvar.</span>}
      </th>
      <td className={NUMERO}>{p.unidade}</td>
      {campo('porPax')}
      {campo('pesoUnitario')}
      <td className={NUMERO}>{numeroBR(p.pesoReceita, 0)}</td>
      <td className={NUMERO}>{numeroBR(l.rendimento, 1)}</td>
      <td className={NUMERO}>{formatarReais(l.custo)}</td>
      <td className={NUMERO}>{l.markup === null ? '—' : numeroBR(l.markup, 2, 2)}</td>
      {campo('percentualVenda')}
      <td className={NUMERO}>{formatarReais(l.lucro)}</td>
      <td className={NUMERO}>{formatarReais(l.custoSemEmbalagem)}</td>
      <td className="px-3 py-2 align-middle">
        <SeletorDeEmbalagem
          rotulo={`Embalagem de ${p.nome}`}
          className="campo-caixa h-8 w-auto min-w-[10rem] px-2 py-0 text-[13px]"
          embalagens={embalagens}
          valor={p.embalagemId}
          aoMudar={(id) => salvar.mutate({ embalagemId: id })}
        />
      </td>
      <td className={`${NUMERO} font-semibold`}>{formatarReais(l.valorTotalUnitario)}</td>
      <td className={NUMERO}>{formatarReais(l.valorPorPessoa)}</td>
      <td className={`${NUMERO} font-semibold`}>{formatarReais(l.valorSugerido)}</td>
    </tr>
  );
}
