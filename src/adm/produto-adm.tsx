import { Pencil } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Campo } from '@/componentes/campo';
import { Alerta, Carregando } from '@/componentes/pagina';
import { useEmbalagens, useProdutos, type ProdutoComCusto } from '@/dados/consultas';
import { PAX_BASE_DA_PLANILHA } from '@/dados/semente';
import { formatarReais, lerNumero, numeroBR } from '@/dominio/dinheiro';
import { linhaDaPlanilha } from '@/dominio/precificacao';
import type { Embalagem } from '@/dominio/produtos';
import { CAMPOS_DE_PRECO, CampoDePreco, SeletorDeEmbalagem, type CampoEditavel } from './campo-de-preco';
import { mensagemDoErro, useSalvarEmbalagem } from './embalagens';
import { FormularioEmbalagem, JanelaDaEmbalagem } from './formulario-embalagem';
import { useSalvarProduto } from './usar-salvar-produto';

/** Linha de grupo da tabela (Quantidades, Custo e margem, Venda). */
function Grupo({ children }: { children: ReactNode }) {
  return (
    <tr>
      <th colSpan={2} scope="colgroup" className="sobretitulo border-t border-border/80 bg-muted/40 px-4 pb-2 pt-4 text-left">
        {children}
      </th>
    </tr>
  );
}

/** Linha só de leitura: o nome da coluna da planilha e o valor. */
function Linha({ rotulo, children, destaque }: { rotulo: ReactNode; children: ReactNode; destaque?: boolean }) {
  return (
    <tr className="border-t border-border/60">
      <th scope="row" className="px-4 py-2.5 text-left font-normal text-muted-foreground">
        {rotulo}
      </th>
      <td className={destaque ? 'numeros px-4 py-2.5 text-right font-semibold' : 'numeros px-4 py-2.5 text-right'}>{children}</td>
    </tr>
  );
}

/** Rótulo de linha editável: o nome ligado ao campo e o lápis. */
function RotuloEditavel({ para, children }: { para: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <label htmlFor={para}>{children}</label>
      <Pencil className="h-3 w-3 text-primary" aria-hidden />
    </span>
  );
}

/** Linha com campo (✎): o campo de preço, que só salva ao sair, se válido e mudado. */
function LinhaEditavel({ campo, valor, aoSalvar }: { campo: CampoEditavel; valor: number; aoSalvar(n: number): void }) {
  const id = useId();
  return (
    <tr className="border-t border-border/60 bg-accent/20">
      <th scope="row" className="px-4 py-2 text-left font-medium">
        <RotuloEditavel para={id}>{CAMPOS_DE_PRECO[campo].nome}</RotuloEditavel>
      </th>
      <td className="px-4 py-2 text-right">
        <CampoDePreco id={id} campo={campo} valor={valor} aoSalvar={aoSalvar} />
      </td>
    </tr>
  );
}

/** `/adm/produtos/:id`: o produto em tabela, nas colunas da planilha; só três campos de preço e a embalagem são editáveis. */
export function ProdutoAdm() {
  const { id = '' } = useParams();
  const produtos = useProdutos();
  const embalagens = useEmbalagens();
  if (produtos.isLoading || embalagens.isLoading) return <Carregando />;
  const produto = produtos.data?.find((p) => p.id === id);
  if (!produto || !embalagens.data) return <Alerta className="mt-8">Produto não encontrado.</Alerta>;
  return <Ficha produto={produto} embalagens={embalagens.data} />;
}

function Ficha({ produto, embalagens }: { produto: ProdutoComCusto; embalagens: Embalagem[] }) {
  const salvarEmbalagem = useSalvarEmbalagem();
  const { salvar } = useSalvarProduto(produto.id);
  const [paxTexto, setPaxTexto] = useState(String(PAX_BASE_DA_PLANILHA));
  const [nova, setNova] = useState(false);
  // Ao abrir ou fechar a janela, o aviso de erro do salvamento anterior não fica para trás.
  const { reset: limparErroDaEmbalagem } = salvarEmbalagem;
  useEffect(() => limparErroDaEmbalagem(), [nova, limparErroDaEmbalagem]);

  // "Sem embalagem" (embalagemId vazio) não acha nenhuma: vale 0.
  const embalagem = embalagens.find((e) => e.id === produto.embalagemId);
  const lidoPax = lerNumero(paxTexto);
  const pax = lidoPax !== null && Number.isInteger(lidoPax) && lidoPax >= 1 ? lidoPax : null;
  const qtdeTotal = pax === null ? null : pax * produto.porPax;
  const linha = linhaDaPlanilha(produto, embalagem);
  const mudar = (campo: CampoEditavel) => (n: number) => salvar.mutate({ [campo]: n });

  return (
    <div className="mx-auto mt-8 grid max-w-xl gap-4">
      <Link to="/adm/produtos" className="text-sm font-medium text-primary-forte underline-offset-4 hover:underline">
        ← Produtos
      </Link>
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[26px] font-semibold leading-tight sm:text-[30px]">{produto.nome}</h1>
          <p className="sobretitulo mt-1">{produto.categoria}</p>
        </div>
        <div className="w-20 shrink-0">
          <Campo
            rotulo="PAX"
            type="number"
            min={1}
            step={1}
            value={paxTexto}
            onChange={(e) => setPaxTexto(e.target.value)}
            aria-invalid={pax === null || undefined}
            className="numeros text-right"
          />
        </div>
      </div>

      <div className="cartao overflow-hidden">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="sobretitulo">
              <th scope="col" className="px-4 pb-2 pt-3 text-left font-semibold">
                Coluna da planilha
              </th>
              <th scope="col" className="px-4 pb-2 pt-3 text-right font-semibold">
                Valor
              </th>
            </tr>
          </thead>
          <tbody>
            <Grupo>Quantidades</Grupo>
            <Linha rotulo="UND">{produto.unidade}</Linha>
            <LinhaEditavel key={`pp-${produto.porPax}`} campo="porPax" valor={produto.porPax} aoSalvar={mudar('porPax')} />
            <Linha rotulo="Qtde total">{qtdeTotal === null ? '—' : numeroBR(qtdeTotal, 2)}</Linha>
            <LinhaEditavel key={`pu-${produto.pesoUnitario}`} campo="pesoUnitario" valor={produto.pesoUnitario} aoSalvar={mudar('pesoUnitario')} />
            <Linha rotulo="Total">{qtdeTotal === null ? '—' : `${numeroBR(qtdeTotal * produto.pesoUnitario, 0)} g`}</Linha>
            <Linha rotulo="FC">1</Linha>
            <Linha rotulo="Peso da receita">{numeroBR(produto.pesoReceita, 0)} g</Linha>
            <Linha rotulo="Rendimento por pessoas">{numeroBR(linha.rendimento, 1)}</Linha>

            <Grupo>Custo e margem</Grupo>
            <Linha
              rotulo={
                <>
                  Custo <span className="ml-1 rounded-sm bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-accent-foreground">{produto.origemDoCusto === 'receita' ? 'da receita' : 'da planilha'}</span>
                </>
              }
            >
              {formatarReais(linha.custo)}
            </Linha>
            <Linha rotulo="Mark up">{linha.markup === null ? '—' : numeroBR(linha.markup, 2, 2)}</Linha>
            <LinhaEditavel key={`pv-${produto.percentualVenda}`} campo="percentualVenda" valor={produto.percentualVenda} aoSalvar={mudar('percentualVenda')} />
            <Linha rotulo="Lucro por item">{formatarReais(linha.lucro)}</Linha>

            <Grupo>Venda</Grupo>
            <Linha rotulo="Custo sem embalagem">{formatarReais(linha.custoSemEmbalagem)}</Linha>
            <tr className="border-t border-border/60 bg-accent/20 max-sm:block">
              <th scope="row" className="px-4 py-2 text-left align-top font-medium max-sm:block max-sm:pb-0">
                <span className="block sm:pt-2">
                  <RotuloEditavel para="embalagem-do-produto">Valor embalagem</RotuloEditavel>
                </span>
              </th>
              <td className="px-4 py-2 text-right max-sm:block">
                <SeletorDeEmbalagem
                  id="embalagem-do-produto"
                  className="campo-caixa h-9 w-full text-sm"
                  embalagens={embalagens}
                  valor={produto.embalagemId}
                  aoMudar={(id) => salvar.mutate({ embalagemId: id })}
                />
                <button
                  type="button"
                  className="mt-1.5 block w-full text-right text-[13px] font-medium text-primary-forte underline-offset-4 hover:underline"
                  onClick={() => setNova(true)}
                >
                  + Cadastrar nova embalagem
                </button>
              </td>
            </tr>
            <Linha rotulo="Valor total unitário" destaque>
              {formatarReais(linha.valorTotalUnitario)}
            </Linha>
            <Linha rotulo={`Valor por pessoa (PAX ${PAX_BASE_DA_PLANILHA})`}>{formatarReais(linha.valorPorPessoa)}</Linha>
            <Linha rotulo="Valor sugerido de venda" destaque>
              {formatarReais(linha.valorSugerido)}
            </Linha>
          </tbody>
        </table>
      </div>
      {salvar.isError && <Alerta>Não foi possível salvar.</Alerta>}

      <JanelaDaEmbalagem aberta={nova} titulo="Nova embalagem" aoFechar={() => setNova(false)}>
        {nova && (
          <FormularioEmbalagem
            aoCancelar={() => setNova(false)}
            erroAoSalvar={salvarEmbalagem.isError ? mensagemDoErro(salvarEmbalagem.error) : undefined}
            aoSalvar={(e) =>
              salvarEmbalagem.mutate(
                { embalagem: e },
                {
                  onSuccess: () => {
                    // só a mudança: o produto daqui tem o custo calculado, que não se grava
                    salvar.mutate({ embalagemId: e.id });
                    setNova(false);
                  },
                },
              )
            }
          />
        )}
      </JanelaDaEmbalagem>
    </div>
  );
}
