import { Check, CookingPot, Printer } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Voltar } from '@/componentes/voltar';
import { useCaminhoDasReceitas, useNaBiblioteca } from './na-biblioteca';
import { usePrecos, useReceitas } from '@/dados/consultas';
import { usePreparos } from '@/dados/consultas-estoque';
import { podeAcessar } from '@/dominio/permissoes';
import { calcularReceita, type PreparoCalculado, type TabelaDePrecos } from '@/dominio/custos';
import { formatarReais } from '@/dominio/dinheiro';
import { ehReceitaNova } from '@/dominio/fichas';
import type { Receita as DadosDaReceita } from '@/dominio/produtos';
import { cn } from '@/lib/utils';
import { emFrase } from '@/lib/titulo';
import { ExcluirReceita } from './excluir-receita';
import { FichaDaReceitaNova } from './ficha-da-receita-nova';
import { PassoAPasso } from './passo-a-passo';
import { TabelaDeIngredientes } from './tabela-de-ingredientes';

const ESCALAS = [
  { valor: 0.5, rotulo: '½×' },
  { valor: 1, rotulo: '1×' },
  { valor: 2, rotulo: '2×' },
  { valor: 3, rotulo: '3×' },
];
const META = ['Produção', 'Validade', 'Descongelamento', 'Regeneração'];
/** Preparos com até tantos ingredientes não se partem na impressão. */
const PEQUENO = 8;

const numero = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(n);

/** `/adm/receitas/:id`: a receita com a conta pela tabela de preços, a escala e o passo a passo. */
export function Receita() {
  const { id = '' } = useParams();
  const receitas = useReceitas();
  const precos = usePrecos();
  if (receitas.isLoading || precos.isLoading) return <Carregando />;
  if (receitas.isError || precos.isError) return <Alerta className="mt-8">Não foi possível carregar a receita.</Alerta>;
  const receita = receitas.data?.find((r) => r.id === id);
  // a lista ainda está sendo relida (ex.: a receita acabou de ser criada): espera antes de dizer que não existe
  if ((!receita && receitas.isFetching) || (!precos.data && precos.isFetching)) return <Carregando />;
  if (!receita || !precos.data) return <Alerta className="mt-8">Receita não encontrada.</Alerta>;
  // receita nova (insumos e preparos prontos): a ficha técnica dela; as da planilha seguem como sempre
  if (ehReceitaNova(receita)) return <FichaDaReceitaNova receita={receita} />;
  return <Ficha receita={receita} precos={precos.data} />;
}

function Ficha({ receita, precos }: { receita: DadosDaReceita; precos: TabelaDePrecos }) {
  const [escala, setEscala] = useState(1);
  const preparos = calcularReceita(receita, precos);
  const principal = preparos[0];
  const nomes = receita.blocos.map((b) => b.nome);
  const caminho = useCaminhoDasReceitas();

  return (
    <div className="mx-auto mt-8 grid max-w-4xl gap-6">
      <Voltar destino={caminho} />
      <header className="-mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="sobretitulo">{emFrase(receita.categoria)}</p>
          <h1 className="mt-1.5 text-[26px] font-semibold leading-tight sm:text-[32px]">{emFrase(receita.titulo)}</h1>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <VerPreparoPronto receitaId={receita.id} />
          <ExcluirReceita receita={receita} />
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer aria-hidden />
            Imprimir
          </Button>
        </div>
      </header>

      <section aria-label="Números da receita" className="cartao overflow-hidden">
        {principal && (
          <div className="grid grid-cols-2 sm:grid-cols-3">
            <Numero rotulo="Custo total" destaque className="col-span-2 border-b border-border/70 sm:order-2 sm:col-span-1 sm:border-x sm:border-b-0">
              {formatarReais(principal.total * escala)}
            </Numero>
            <Numero rotulo="Rendimento" className="sm:order-1">
              {numero(principal.peso * escala)} <span className="text-[0.7em] font-medium text-muted-foreground">g</span>
            </Numero>
            <Numero rotulo="Custo por kg" className="border-l border-border/70 sm:order-3 sm:border-l-0">
              {formatarReais(principal.custoPorKg)}
            </Numero>
          </div>
        )}
        <div className={cn('grid gap-2 bg-muted/50 px-5 py-3.5 print:hidden', principal && 'border-t border-border/70')}>
          <SeletorDeEscala escala={escala} aoMudar={setEscala} />
          {escala !== 1 && <p className="text-[13px] font-medium text-accent-foreground">Para editar, volte à escala 1×.</p>}
        </div>
      </section>

      {receita.blocos.map((b, i) => (
        <Preparo key={`${b.nome}-${i}`} receita={receita} indice={i} preparo={preparos[i]} nomes={nomes} escala={escala} />
      ))}
    </div>
  );
}

/**
 * "Ver preparo pronto" (proposta 13c, 10/11/2026): a receita que guarda um preparo pronto no Estoque leva a ele (com
 * vários, um por preparo, com o nome). Só para quem abre Preparos prontos. Na biblioteca dos modelos (13/11/2026), nunca:
 * os Preparos prontos são os de uma loja (o link levaria aos da loja Regra 3).
 */
export function VerPreparoPronto({ receitaId }: { receitaId: string }) {
  const { perfil } = useSessaoAdm();
  const biblioteca = !!useNaBiblioteca();
  const pode = podeAcessar(perfil, 'preparos') && !biblioteca;
  const preparos = usePreparos();
  if (!pode) return null;
  const daReceita = (preparos.data ?? []).filter((p) => p.receitaId === receitaId);
  return daReceita.map((p) => (
    <Button key={p.id} asChild variant="outline" size="sm">
      <Link to={`/adm/preparos?preparo=${encodeURIComponent(p.id)}`}>
        <CookingPot aria-hidden />
        {daReceita.length === 1 ? 'Ver preparo pronto' : `Ver preparo pronto: ${emFrase(p.nome)}`}
      </Link>
    </Button>
  ));
}

/** A escala da receita (½×, 1×, 2×, 3×): só a vista; multiplica quantidades e custos, nunca os preços. */
export function SeletorDeEscala({ escala, aoMudar }: { escala: number; aoMudar: (escala: number) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className="sobretitulo" id="rotulo-escala">
        Escala
      </span>
      <div role="group" aria-labelledby="rotulo-escala" className="inline-flex rounded-full border border-border bg-card p-0.5 shadow-botao">
        {ESCALAS.map((e) => (
          <button
            key={e.valor}
            type="button"
            aria-pressed={escala === e.valor}
            onClick={() => aoMudar(e.valor)}
            className={cn(
              'numeros min-w-[2.75rem] rounded-full px-3 py-1 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              escala === e.valor ? 'bg-accent font-semibold text-accent-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {e.rotulo}
          </button>
        ))}
      </div>
      <p className="text-[12.5px] text-muted-foreground">Multiplica quantidades e custos para produzir mais. Não muda preços.</p>
    </div>
  );
}

export function Numero({ rotulo, destaque, className, children }: { rotulo: string; destaque?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={cn('min-w-0 px-4 py-4 text-center sm:py-5', className)}>
      <p className="sobretitulo">{rotulo}</p>
      <p
        className={cn(
          'numeros mt-1.5 whitespace-nowrap font-titulo font-semibold leading-none',
          destaque ? 'text-[26px] text-primary-forte sm:text-[28px]' : 'text-[18px] sm:text-[22px]',
        )}
      >
        {children}
      </p>
    </div>
  );
}

interface PreparoProps {
  receita: DadosDaReceita;
  indice: number;
  preparo: PreparoCalculado;
  nomes: string[];
  escala: number;
}

function Preparo({ receita, indice, preparo, nomes, escala }: PreparoProps) {
  const bloco = receita.blocos[indice];
  const [salvo, setSalvo] = useState(false);
  const relogio = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(relogio.current), []);
  /** Mostra "Salvo" por 2 s (cada nova gravação recomeça a contagem). */
  function marcarSalvo() {
    setSalvo(true);
    clearTimeout(relogio.current);
    relogio.current = setTimeout(() => setSalvo(false), 2000);
  }
  const meta = META.filter((k) => bloco.meta[k]?.trim());

  return (
    <section aria-label={bloco.nome} className={cn('cartao grid gap-6 p-5 sm:p-7', bloco.ingredientes.length <= PEQUENO && 'print:break-inside-avoid')}>
      <div className="grid gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <h2 className="text-[19px] font-semibold leading-snug sm:text-xl">{emFrase(bloco.nome)}</h2>
          {salvo && (
            <span role="status" className="flex items-center gap-1 text-[12px] font-medium text-success print:hidden">
              <Check className="h-3.5 w-3.5" aria-hidden />
              Salvo
            </span>
          )}
        </div>
        {meta.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {meta.map((k) => (
              <li key={k} className="rounded-full border border-border/80 bg-muted/60 px-3 py-1 text-[12px] leading-snug">
                <span className="font-semibold">{k}</span> <span className="text-muted-foreground">{bloco.meta[k]}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <TabelaDeIngredientes preparo={preparo} nomesDosPreparos={nomes} escala={escala} aoSalvar={marcarSalvo} />
      <div className="border-t border-border/70 pt-6">
        <PassoAPasso receita={receita} indice={indice} editavel={escala === 1} />
      </div>
      {bloco.observacoes.length > 0 && (
        <div className="grid gap-2 rounded-md bg-muted/50 px-4 py-3.5">
          <h3 className="sobretitulo">Observações</h3>
          <ul className="grid list-disc gap-1 pl-4 text-[13.5px] text-muted-foreground marker:text-fraca">
            {bloco.observacoes.map((o, i) => (
              <li key={i}>{o}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
