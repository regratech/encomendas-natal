import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Campo } from '@/componentes/campo';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { useEmbalagens, useProdutos } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { PAX_BASE_DA_PLANILHA } from '@/dados/semente';
import { formatarReais, lerNumero } from '@/dominio/dinheiro';
import { precoSemEmbalagem, rendimentoEmPessoas, valorPorPessoa, valorUnitario } from '@/dominio/precificacao';
import type { Embalagem, Produto } from '@/dominio/produtos';
import { useSalvarEmbalagem } from './embalagens';
import { FormularioEmbalagem } from './formulario-embalagem';

type CampoDePreco = 'percentualVenda' | 'porPax' | 'pesoUnitario';

const numeroBR = (n: number, casas: number, minimo = 0) =>
  new Intl.NumberFormat('pt-BR', { minimumFractionDigits: minimo, maximumFractionDigits: casas }).format(n);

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

interface LinhaEditavelProps {
  rotulo: string;
  sufixo?: string;
  valor: number;
  passo: string;
  minimo?: number;
  maximo?: number;
  valida(n: number): boolean;
  mensagem: string;
  aoSalvar(n: number): void;
}

/** Linha com campo (✎): guarda o texto enquanto se digita e só salva ao sair, se válido e mudado. */
function LinhaEditavel({ rotulo, sufixo, valor, passo, minimo, maximo, valida, mensagem, aoSalvar }: LinhaEditavelProps) {
  const id = useId();
  const [texto, setTexto] = useState(String(valor));
  const [erro, setErro] = useState<string>();

  function sair() {
    const n = lerNumero(texto);
    if (n === null || !valida(n)) {
      setErro(mensagem);
      return;
    }
    setErro(undefined);
    if (n !== valor) aoSalvar(n);
  }

  return (
    <tr className="border-t border-border/60 bg-accent/20">
      <th scope="row" className="px-4 py-2 text-left font-medium">
        <RotuloEditavel para={id}>{rotulo}</RotuloEditavel>
      </th>
      <td className="px-4 py-2 text-right">
        <span className="relative inline-flex">
          <input
            id={id}
            type="number"
            step={passo}
            min={minimo}
            max={maximo}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onBlur={sair}
            aria-invalid={erro ? true : undefined}
            aria-describedby={erro ? `${id}-erro` : undefined}
            className={`campo-caixa numeros h-9 w-28 text-right text-sm ${sufixo ? 'pr-7' : 'pr-2.5'}`}
          />
          {sufixo && <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] text-muted-foreground">{sufixo}</span>}
        </span>
        {erro && (
          <p id={`${id}-erro`} className="mt-1 text-[12px] text-destructive">
            {erro}
          </p>
        )}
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

function Ficha({ produto, embalagens }: { produto: Produto; embalagens: Embalagem[] }) {
  const { produtos } = useRepositorios();
  const consultas = useQueryClient();
  const salvarEmbalagem = useSalvarEmbalagem();
  const [paxTexto, setPaxTexto] = useState(String(PAX_BASE_DA_PLANILHA));
  const [nova, setNova] = useState(false);

  const salvar = useMutation({
    // Parte do produto guardado (não do calculado), para o custo da planilha não ser sobrescrito.
    mutationFn: async (mudanca: Partial<Produto>) => {
      const guardado = (await produtos.listar()).find((x) => x.id === produto.id);
      if (guardado) await produtos.salvar({ ...guardado, ...mudanca });
    },
    onSuccess: () => void consultas.invalidateQueries({ queryKey: ['produtos'] }),
  });

  // "Sem embalagem" (embalagemId vazio) não acha nenhuma: vale 0.
  const embalagem = embalagens.find((e) => e.id === produto.embalagemId);
  const lidoPax = lerNumero(paxTexto);
  const pax = lidoPax !== null && Number.isInteger(lidoPax) && lidoPax >= 1 ? lidoPax : null;
  const qtdeTotal = pax === null ? null : pax * produto.porPax;
  const semEmbalagem = precoSemEmbalagem(produto);
  const unitario = valorUnitario(produto, embalagem);
  const mudar = (campo: CampoDePreco) => (n: number) => salvar.mutate({ [campo]: n });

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
            <LinhaEditavel
              key={`pp-${produto.porPax}`}
              rotulo="Por pax"
              valor={produto.porPax}
              passo="any"
              minimo={0}
              valida={(n) => n > 0}
              mensagem="Use um valor maior que zero"
              aoSalvar={mudar('porPax')}
            />
            <Linha rotulo="Qtde total">{qtdeTotal === null ? '—' : numeroBR(qtdeTotal, 2)}</Linha>
            <LinhaEditavel
              key={`pu-${produto.pesoUnitario}`}
              rotulo="Peso unitário"
              sufixo="g"
              valor={produto.pesoUnitario}
              passo="any"
              minimo={0}
              valida={(n) => n > 0}
              mensagem="Use um valor maior que zero"
              aoSalvar={mudar('pesoUnitario')}
            />
            <Linha rotulo="Total">{qtdeTotal === null ? '—' : `${numeroBR(qtdeTotal * produto.pesoUnitario, 0)} g`}</Linha>
            <Linha rotulo="FC">1</Linha>
            <Linha rotulo="Peso da receita">{numeroBR(produto.pesoReceita, 0)} g</Linha>
            <Linha rotulo="Rendimento por pessoas">{numeroBR(rendimentoEmPessoas(produto), 1)}</Linha>

            <Grupo>Custo e margem</Grupo>
            <Linha
              rotulo={
                <>
                  Custo <span className="ml-1 rounded-sm bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-accent-foreground">da receita</span>
                </>
              }
            >
              {formatarReais(produto.custo)}
            </Linha>
            <Linha rotulo="Mark up">{produto.custo ? numeroBR(semEmbalagem / produto.custo, 2, 2) : '—'}</Linha>
            <LinhaEditavel
              key={`pv-${produto.percentualVenda}`}
              rotulo="% de venda"
              sufixo="%"
              valor={produto.percentualVenda}
              passo="0.1"
              minimo={0}
              maximo={99.9}
              valida={(n) => n >= 0 && n <= 99.9}
              mensagem="Use um valor de 0 a 99,9"
              aoSalvar={mudar('percentualVenda')}
            />
            <Linha rotulo="Lucro por item">{formatarReais(semEmbalagem - produto.custo)}</Linha>

            <Grupo>Venda</Grupo>
            <Linha rotulo="Custo sem embalagem">{formatarReais(semEmbalagem)}</Linha>
            <tr className="border-t border-border/60 bg-accent/20">
              <th scope="row" className="px-4 py-2 text-left align-top font-medium">
                <span className="block pt-2">
                  <RotuloEditavel para="embalagem-do-produto">Valor embalagem</RotuloEditavel>
                </span>
              </th>
              <td className="px-4 py-2 text-right">
                <select
                  id="embalagem-do-produto"
                  className="campo-caixa h-9 max-w-[15rem] text-sm"
                  value={produto.embalagemId}
                  onChange={(e) => salvar.mutate({ embalagemId: e.target.value })}
                >
                  {embalagens.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nome} — {formatarReais(e.custo)}
                    </option>
                  ))}
                  <option value="">Sem embalagem</option>
                </select>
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
              {formatarReais(unitario)}
            </Linha>
            <Linha rotulo={`Valor por pessoa (PAX ${PAX_BASE_DA_PLANILHA})`}>{formatarReais(valorPorPessoa(produto, embalagem))}</Linha>
            <Linha rotulo="Valor sugerido de venda" destaque>
              {formatarReais(unitario * produto.porPax)}
            </Linha>
          </tbody>
        </table>
      </div>
      {salvar.isError && <Alerta>Não foi possível salvar.</Alerta>}

      <Dialog open={nova} onOpenChange={setNova}>
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Nova embalagem</DialogTitle>
          </DialogHeader>
          <FormularioEmbalagem
            aoCancelar={() => setNova(false)}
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
        </DialogContent>
      </Dialog>
    </div>
  );
}
