import { Pencil } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Campo } from '@/componentes/campo';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Voltar } from '@/componentes/voltar';
import { useEmbalagens, useProdutos, type ProdutoComCusto } from '@/dados/consultas';
import { PAX_BASE_DA_PLANILHA } from '@/dados/semente';
import { formatarReais, lerNumero, numeroBR } from '@/dominio/dinheiro';
import { linhaDaPlanilha } from '@/dominio/precificacao';
import type { Embalagem } from '@/dominio/produtos';
import { emFrase } from '@/lib/titulo';
import { CAMPOS_DE_PRECO, CampoDePreco, SeletorDeEmbalagem, type CampoEditavel } from './campo-de-preco';
import { mensagemDoErro, useSalvarEmbalagem } from './embalagens';
import { FormularioEmbalagem, JanelaDaEmbalagem } from './formulario-embalagem';
import { useAvisoDeSair, useRascunhoDoProduto } from './rascunho-do-produto';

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

/** Linha com campo (✎): o campo de preço; o valor fica no rascunho até Salvar. */
function LinhaEditavel({ campo, rascunho: r }: { campo: CampoEditavel; rascunho: ReturnType<typeof useRascunhoDoProduto> }) {
  const id = useId();
  return (
    <tr className="border-t border-border/60 bg-accent/20">
      <th scope="row" className="px-4 py-2 text-left font-medium">
        <RotuloEditavel para={id}>{CAMPOS_DE_PRECO[campo].nome}</RotuloEditavel>
      </th>
      <td className="px-4 py-2 text-right">
        <CampoDePreco id={id} campo={campo} texto={r.textos[campo]} aoMudar={r.mudar(campo)} erro={r.erros[campo]} mostrarErro={r.mostrarErros} />
      </td>
    </tr>
  );
}

/**
 * `/adm/produtos/:id`: o produto em tabela, nas colunas da planilha; só três campos de preço e a embalagem são editáveis,
 * num rascunho que se grava em Salvar. Sair com mudanças pergunta.
 */
export function ProdutoAdm() {
  const { id = '' } = useParams();
  const produtos = useProdutos();
  const embalagens = useEmbalagens();
  if (produtos.isLoading || embalagens.isLoading) return <Carregando />;
  const produto = produtos.data?.find((p) => p.id === id);
  if (!produto || !embalagens.data) return <Alerta className="mt-8">Produto não encontrado.</Alerta>;
  return <Ficha key={produto.id} produto={produto} embalagens={embalagens.data} />;
}

function Ficha({ produto: guardado, embalagens }: { produto: ProdutoComCusto; embalagens: Embalagem[] }) {
  const salvarEmbalagem = useSalvarEmbalagem();
  const r = useRascunhoDoProduto(guardado);
  const { aviso } = useAvisoDeSair(r.mudou);
  const produto = r.produto;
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
  // Por peso o preço é o do kg: custo, margem e valor sugerido são números por unidade e não se aplicam.
  const porPeso = r.cadastro.porPeso;

  return (
    <div className="mx-auto mt-8 grid max-w-xl gap-4">
      <Voltar destino="/adm/produtos" />
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[26px] font-semibold leading-tight sm:text-[30px]">{emFrase(produto.nome)}</h1>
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
            <LinhaEditavel campo="porPax" rascunho={r} />
            <Linha rotulo="Qtde total">{qtdeTotal === null ? 'Sem valor' : numeroBR(qtdeTotal, 2)}</Linha>
            <LinhaEditavel campo="pesoUnitario" rascunho={r} />
            <Linha rotulo="Total">{qtdeTotal === null ? 'Sem valor' : `${numeroBR(qtdeTotal * produto.pesoUnitario, 0)} g`}</Linha>
            <Linha rotulo="FC">1</Linha>
            <Linha rotulo="Peso da receita">{numeroBR(produto.pesoReceita, 0)} g</Linha>
            <Linha rotulo="Rendimento por pessoas">{numeroBR(linha.rendimento, 1)}</Linha>

            {!porPeso && (
              <>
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
            <Linha rotulo="Mark up">{linha.markup === null ? 'Sem valor' : numeroBR(linha.markup, 2, 2)}</Linha>
            <LinhaEditavel campo="percentualVenda" rascunho={r} />
            <Linha rotulo="Lucro por item">{formatarReais(linha.lucro)}</Linha>
              </>
            )}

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
                  compacto
                  embalagens={embalagens}
                  valor={r.embalagemId}
                  aoMudar={r.mudarEmbalagem}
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
            {!porPeso && (
              <Linha rotulo="Valor sugerido de venda" destaque>
                {formatarReais(linha.valorSugerido)}
              </Linha>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-end gap-3">
        <p role="status" className="text-[13px] font-semibold text-success">
          {r.salvo ? 'Salvo' : ''}
        </p>
        <Button onClick={r.salvar} disabled={!r.mudou || r.salvando}>
          Salvar
        </Button>
      </div>
      {r.erroAoSalvar && <Alerta>{r.erroAoSalvar}</Alerta>}
      {aviso}

      <JanelaDaEmbalagem aberta={nova} titulo="Nova embalagem" aoFechar={() => setNova(false)}>
        {nova && (
          <FormularioEmbalagem
            aoCancelar={() => setNova(false)}
            erroAoSalvar={salvarEmbalagem.isError ? mensagemDoErro(salvarEmbalagem.error) : undefined}
            aoSalvar={(e, _usarEm, fornecedor) =>
              salvarEmbalagem.mutate(
                { embalagem: e, fornecedor },
                {
                  onSuccess: () => {
                    // a nova embalagem entra no rascunho; o produto se grava em Salvar
                    r.mudarEmbalagem(e.id);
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
