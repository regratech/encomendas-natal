import { BookOpen, Check, ChevronRight, Copy, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AbasDasSecoes } from '@/adm/secao-de-configuracao';
import { useEhORegra3 } from '@/autenticacao/sessao';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Input } from '@/componentes/ui/input';
import { usePrecos, useProdutos } from '@/dados/consultas';
import { useCadastro } from '@/dados/consultas-estoque';
import { calcularReceita, type TabelaDePrecos } from '@/dominio/custos';
import { formatarReais } from '@/dominio/dinheiro';
import { calcularFicha, ehReceitaNova, type Cadastro } from '@/dominio/fichas';
import type { Receita } from '@/dominio/produtos';
import { cn } from '@/lib/utils';
import { emFrase } from '@/lib/titulo';
import { reaisPorUnidade } from './ficha-da-receita-nova';
import { BotaoImportarPlanilha } from './botao-importar-planilha';
import { copiaNoBuffet, PainelProdutosFestasalva } from './produtos-festasalva';

/** Minúsculas e sem acento, para a busca ignorar os dois. */
function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const PILULA =
  'shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** As receitas novas salvas antes de 21/10/2026 podem estar sem categoria: ficam juntas neste grupo. */
const SEM_CATEGORIA = 'Sem categoria';

/** Os nomes dos ingredientes de uma receita (da planilha: as linhas dos preparos; nova: os insumos e preparos prontos). */
function ingredientesDe(r: Receita, cadastro: Cadastro): string[] {
  if (ehReceitaNova(r)) return calcularFicha(r, cadastro).componentes.map((c) => c.nome);
  return r.blocos.flatMap((b) => b.ingredientes.map((i) => i[0]));
}

type AbaDasReceitas = 'minhas-receitas' | 'do-regra3';
const ABAS_DAS_RECEITAS: { id: AbaDasReceitas; titulo: string; icone: typeof BookOpen }[] = [
  { id: 'minhas-receitas', titulo: 'Minhas receitas', icone: BookOpen },
  { id: 'do-regra3', titulo: 'Do Regra 3', icone: Copy },
];

/**
 * `/adm/receitas`: busca por nome ou ingrediente, atalhos de categoria e as receitas agrupadas por categoria, com o custo
 * calculado. As receitas da planilha e as novas (criadas em "Nova Receita") ficam na mesma lista. Abas (09/11/2026):
 * "Minhas receitas" (as criadas pelo buffet; a página abre nela) e "Do Regra 3" (as copiadas de lá, com
 * `origemNoRegra3`); no próprio Regra 3 a segunda some e todas são "minhas". A busca e as categorias valem dentro da aba.
 * "Do Regra 3" "já é a janela" (09/11/2026): no alto, a mesma lista de produtos do Regra 3 que o botão (que saiu)
 * abria, com "Já no seu cardápio" levando à receita da cópia; embaixo, as receitas copiadas, como antes.
 */
export function Receitas() {
  const { cadastro, carregando, erro } = useCadastro();
  const precos = usePrecos();
  const produtos = useProdutos();
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState<string | null>(null);
  const [aba, setAba] = useState<AbaDasReceitas>('minhas-receitas');
  const ehRegra3 = useEhORegra3();
  const abas = ehRegra3 ? ABAS_DAS_RECEITAS.filter((a) => a.id !== 'do-regra3') : ABAS_DAS_RECEITAS;
  const excluida = (useLocation().state as { excluida?: boolean } | null)?.excluida === true;

  // "Do Regra 3": as copiadas de lá; no próprio Regra 3, todas são dele
  const todas = (cadastro?.receitas ?? []).filter((r) => (!ehRegra3 && !!r.origemNoRegra3) === (aba === 'do-regra3'));
  const categorias = todas.map((r) => r.categoria).filter((c, i, a) => a.indexOf(c) === i);
  const termo = semAcento(busca.trim());
  const visiveis = todas.filter(
    (r) =>
      (!categoria || r.categoria === categoria) &&
      (!termo || semAcento(r.titulo).includes(termo) || (cadastro !== undefined && ingredientesDe(r, cadastro).some((i) => semAcento(i).includes(termo)))),
  );
  const grupos = categorias
    .map((c) => ({ categoria: c, receitas: visiveis.filter((r) => r.categoria === c) }))
    .filter((g) => g.receitas.length > 0);

  return (
    <div className="mx-auto max-w-3xl">
      <Cabecalho
        titulo="Receitas"
        acao={
          <div className="flex flex-wrap gap-2">
            <BotaoImportarPlanilha tipos={['receitas']} />
            <Button asChild>
              <Link to="/adm/receitas/nova">
                <Plus aria-hidden />
                Nova receita
              </Link>
            </Button>
          </div>
        }
      />
      {excluida && (
        <p role="status" className="mb-4 flex items-center gap-1.5 text-[13px] font-medium text-success">
          <Check className="h-4 w-4" aria-hidden />
          Receita excluída.
        </p>
      )}
      {(erro || precos.isError) && <Alerta>Não foi possível carregar as receitas.</Alerta>}
      {(carregando || precos.isLoading) && <Carregando />}
      {cadastro && precos.data && (
        <>
          <div className="mb-6">
            <AbasDasSecoes
              rotulo="Receitas"
              deitadas
              ativa={aba}
              aoEscolher={(id) => {
                setAba(id as AbaDasReceitas);
                setCategoria(null);
              }}
              partes={abas}
            />
          </div>
          <div role="tabpanel" id={`painel-${aba}`} aria-labelledby={`aba-${aba}`}>
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
              <Input
                type="search"
                aria-label="Buscar receita"
                placeholder="Receita ou ingrediente"
                className="pl-10"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </div>
            {aba === 'do-regra3' && (
              <PainelProdutosFestasalva
                busca={busca}
                abrirACopia={(idNoRegra3) => {
                  const receitaId = copiaNoBuffet(produtos.data ?? [], idNoRegra3)?.receitaId;
                  return receitaId && cadastro.receitas.some((r) => r.id === receitaId) ? { para: `/adm/receitas/${receitaId}` } : undefined;
                }}
              />
            )}
            {/* sem receita copiada, a aba "Do Regra 3" é só a lista do Regra 3 */}
            {(aba !== 'do-regra3' || todas.length > 0) && (
              <>
                <nav aria-label="Categorias" className="-mx-4 mb-8 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
                  {[null, ...categorias].map((c) => (
                    <button
                      key={c ?? 'todas'}
                      type="button"
                      aria-pressed={categoria === c}
                      onClick={() => setCategoria(c)}
                      className={cn(PILULA, categoria === c ? 'border-primary bg-accent font-semibold text-accent-foreground' : 'bg-card text-muted-foreground')}
                    >
                      {c === null ? 'Todas' : c || SEM_CATEGORIA}
                    </button>
                  ))}
                </nav>
                {grupos.length === 0 ? (
                  <p className="py-10 text-center text-muted-foreground">Nenhuma receita encontrada.</p>
                ) : (
                  grupos.map((g) => <Grupo key={g.categoria} categoria={g.categoria || SEM_CATEGORIA} receitas={g.receitas} precos={precos.data} cadastro={cadastro} />)
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Uma categoria: título discreto e as receitas numa folha só, uma por linha (nome à esquerda, custo à direita). */
function Grupo({ categoria, receitas, precos, cadastro }: { categoria: string; receitas: Receita[]; precos: TabelaDePrecos; cadastro: Cadastro }) {
  return (
    <section aria-label={categoria} className="mb-8">
      <h2 className="sobretitulo mb-3 flex items-baseline gap-2">
        {emFrase(categoria)}
        <span className="numeros font-medium tracking-normal">{receitas.length}</span>
      </h2>
      <ul className="cartao overflow-hidden">
        {receitas.map((r) => {
          const { detalhe, total, porUnidade } = resumoDaReceita(r, precos, cadastro);
          return (
            <li key={r.id} className="border-t border-border/60 first:border-t-0">
              <Link
                to={`/adm/receitas/${r.id}`}
                className="group flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium leading-snug">{emFrase(r.titulo)}</span>
                  <span className="mt-0.5 block text-[13px] text-muted-foreground">{detalhe}</span>
                </span>
                <span className="numeros flex shrink-0 flex-col items-end text-right leading-tight">
                  {total !== null && <span className="font-semibold">{formatarReais(total)}</span>}
                  {porUnidade && <span className="mt-1 text-[12px] text-fraca">{porUnidade}</span>}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-fraca transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** O que a linha da lista mostra: quantos preparos (ou ingredientes), o custo total e o custo por kg (ou por unidade do rendimento). */
function resumoDaReceita(r: Receita, precos: TabelaDePrecos, cadastro: Cadastro): { detalhe: string; total: number | null; porUnidade: string | null } {
  if (ehReceitaNova(r)) {
    const ficha = calcularFicha(r, cadastro);
    const n = ficha.componentes.length;
    return {
      detalhe: `${n} ${n === 1 ? 'ingrediente' : 'ingredientes'}`,
      total: ficha.total,
      porUnidade: ficha.custoPorRendimento !== null && ficha.rendimento ? reaisPorUnidade(ficha.custoPorRendimento, ficha.rendimento.unidade) : null,
    };
  }
  const principal = calcularReceita(r, precos)[0];
  return {
    detalhe: `${r.blocos.length} ${r.blocos.length === 1 ? 'preparo' : 'preparos'}`,
    total: principal?.total ?? 0,
    porUnidade: principal && principal.custoPorKg > 0 ? `${formatarReais(principal.custoPorKg)}/kg` : null,
  };
}
