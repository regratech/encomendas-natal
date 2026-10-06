import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Campo } from '@/componentes/campo';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Label } from '@/componentes/ui/label';
import { useEmbalagens, useProdutos } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { formatarReais } from '@/dominio/dinheiro';
import { rendimentoEmPessoas, simulacao, valorUnitario } from '@/dominio/precificacao';
import type { Embalagem, Produto } from '@/dominio/produtos';
import { useSalvarEmbalagem } from './embalagens';
import { FormularioEmbalagem } from './formulario-embalagem';

type CampoDePreco = 'percentualVenda' | 'porPax' | 'pesoUnitario';

/** Número digitado (aceita vírgula); texto vazio ou inválido vira `null`. */
function lerNumero(texto: string): number | null {
  const t = texto.trim().replace(',', '.');
  if (!t || Number.isNaN(Number(t))) return null;
  return Number(t);
}

interface CampoDePrecoProps {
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

/** Campo numérico que guarda o texto enquanto se digita e só salva ao sair, se válido e mudado. */
function CampoNumericoDePreco({ rotulo, sufixo, valor, passo, minimo, maximo, valida, mensagem, aoSalvar }: CampoDePrecoProps) {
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
    <Campo
      rotulo={rotulo}
      type="number"
      step={passo}
      min={minimo}
      max={maximo}
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={sair}
      erro={erro}
      acao={sufixo ? <span className="pointer-events-none pr-2 text-sm text-muted-foreground">{sufixo}</span> : undefined}
      className={sufixo ? 'pr-9' : undefined}
    />
  );
}

function Linha({ rotulo, children, destaque }: { rotulo: ReactNode; children: ReactNode; destaque?: boolean }) {
  return (
    <p className="flex items-baseline justify-between gap-4 text-sm">
      <span className="text-muted-foreground">{rotulo}</span>
      <span className={destaque ? 'numeros font-semibold' : 'numeros'}>{children}</span>
    </p>
  );
}

const numeroBR = (n: number, casas: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: casas }).format(n);

/** `/adm/produtos/:id`: só três campos de preço editáveis, escolha da embalagem e simulação por pessoas. */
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
  const [pessoasTexto, setPessoasTexto] = useState('50');
  const [nova, setNova] = useState(false);

  const salvar = useMutation({
    // Parte do produto guardado (não do calculado), para o custo da planilha não ser sobrescrito.
    mutationFn: async (mudanca: Partial<Produto>) => {
      const guardado = (await produtos.listar()).find((x) => x.id === produto.id);
      if (guardado) await produtos.salvar({ ...guardado, ...mudanca });
    },
    onSuccess: () => void consultas.invalidateQueries({ queryKey: ['produtos'] }),
  });

  const embalagem = embalagens.find((e) => e.id === produto.embalagemId);
  const pessoas = Math.max(0, Math.floor(lerNumero(pessoasTexto) ?? 0));
  const sim = simulacao(produto, embalagem, pessoas);
  const mudar = (campo: CampoDePreco) => (n: number) => salvar.mutate({ [campo]: n });

  return (
    <div className="mx-auto mt-8 grid max-w-xl gap-4">
      <Link to="/adm/produtos" className="text-sm font-medium text-primary-forte underline-offset-4 hover:underline">
        ← Produtos
      </Link>
      <div>
        <h1 className="text-[26px] font-semibold leading-tight sm:text-[30px]">{produto.nome}</h1>
        <p className="sobretitulo mt-1">{produto.categoria}</p>
      </div>

      <section aria-labelledby="titulo-precificacao" className="cartao grid gap-4 p-5">
        <h2 id="titulo-precificacao" className="sobretitulo">
          Precificação
        </h2>
        <CampoNumericoDePreco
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
        <CampoNumericoDePreco
          key={`pp-${produto.porPax}`}
          rotulo="Por pax"
          valor={produto.porPax}
          passo="any"
          minimo={0}
          valida={(n) => n > 0}
          mensagem="Use um valor maior que zero"
          aoSalvar={mudar('porPax')}
        />
        <CampoNumericoDePreco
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
        {salvar.isError && <Alerta>Não foi possível salvar.</Alerta>}
      </section>

      <section aria-labelledby="titulo-embalagem" className="cartao grid gap-3 p-5">
        <h2 id="titulo-embalagem" className="sobretitulo">
          Embalagem
        </h2>
        <div className="space-y-1.5">
          <Label htmlFor="embalagem-do-produto">Embalagem</Label>
          <select
            id="embalagem-do-produto"
            className="campo-caixa"
            value={produto.embalagemId}
            onChange={(e) => salvar.mutate({ embalagemId: e.target.value })}
          >
            {embalagens.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome} — {formatarReais(e.custo)}
              </option>
            ))}
          </select>
        </div>
        <Button type="button" variant="outline" className="w-fit" onClick={() => setNova(true)}>
          + Cadastrar nova embalagem
        </Button>
      </section>

      <section aria-labelledby="titulo-simulacao" className="cartao grid gap-3 bg-muted/40 p-5">
        <h2 id="titulo-simulacao" className="sobretitulo">
          Simulação
        </h2>
        <Campo rotulo="Pessoas no evento" type="number" min={1} step={1} value={pessoasTexto} onChange={(e) => setPessoasTexto(e.target.value)} />
        <Linha rotulo="Quantidade">
          {numeroBR(sim.quantidade, 2)} ({numeroBR(pessoas, 0)} × {numeroBR(produto.porPax, 2)})
        </Linha>
        <Linha rotulo="Peso total">{numeroBR(sim.pesoTotal / 1000, 1)} kg</Linha>
        <Linha
          rotulo={
            <>
              Custo calculado <span className="ml-1 rounded-sm bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-accent-foreground">Regra a conectar</span>
            </>
          }
        >
          {formatarReais(sim.custo.valor)}
        </Linha>
        <Linha rotulo="Preço de venda" destaque>
          {formatarReais(sim.precoDeVenda)}
        </Linha>
        <div className="grid gap-1 border-t border-border/80 pt-3">
          <Linha rotulo="Valor da unidade">{formatarReais(valorUnitario(produto, embalagem))}</Linha>
          <Linha rotulo="Rendimento">serve cerca de {numeroBR(rendimentoEmPessoas(produto), 0)} pessoas</Linha>
        </div>
      </section>

      <Dialog open={nova} onOpenChange={setNova}>
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Nova embalagem</DialogTitle>
          </DialogHeader>
          <FormularioEmbalagem
            aoCancelar={() => setNova(false)}
            aoSalvar={(e) =>
              salvarEmbalagem.mutate(e, {
                onSuccess: () => {
                  salvar.mutate({ ...produto, embalagemId: e.id });
                  setNova(false);
                },
              })
            }
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
