import { BookOpen, Check, ChevronRight, Copy, Plus, Search } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AbasDasSecoes } from '@/adm/secao-de-configuracao';
import { useEhORegra3, useSessaoAdm } from '@/autenticacao/sessao';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Input } from '@/componentes/ui/input';
import { usePrecos } from '@/dados/consultas';
import { useCadastro } from '@/dados/consultas-estoque';
import { calcularReceita, type TabelaDePrecos } from '@/dominio/custos';
import { formatarReais } from '@/dominio/dinheiro';
import { calcularFicha, ehReceitaNova, type Cadastro } from '@/dominio/fichas';
import { podeAcessar } from '@/dominio/permissoes';
import type { Receita } from '@/dominio/produtos';
import { cn } from '@/lib/utils';
import { emFrase } from '@/lib/titulo';
import { reaisPorUnidade } from './ficha-da-receita-nova';
import { BotaoImportarPlanilha } from './botao-importar-planilha';
import { VerEmNossosModelos } from './produtos-festasalva';
import { JanelaExcluirReceitas, JanelaTrocarCategoria } from './receitas-em-lote';
import { BarraDaSelecao, BOTAO_DA_BARRA, PilulasDeCategoria } from './selecao-em-lote';
import { useCaminhoDasReceitas, useNaBiblioteca } from './na-biblioteca';
import { AvisarAsLojas } from './nossos-modelos';
import { criarCaixaDeEntrada, type ClienteDaCaixa } from '@/dados/caixa-de-entrada';
import { criarNossosModelos } from '@/dados/nossos-modelos';

/** Minúsculas e sem acento, para a busca ignorar os dois. */
function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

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
  { id: 'do-regra3', titulo: 'Receitas Festa salva', icone: Copy },
];

/** Uma linha da lista: a receita do buffet. */
type Linha = { chave: string; categoria: string; titulo: string; receita: Receita };
const daReceita = (r: Receita): Linha => ({ chave: r.id, categoria: r.categoria, titulo: r.titulo, receita: r });

/**
 * `/adm/receitas`: busca por nome ou ingrediente, atalhos de categoria e as receitas agrupadas por categoria, com o custo
 * calculado. As receitas da planilha e as novas (criadas em "Nova Receita") ficam na mesma lista. Abas (09/11/2026):
 * "Minhas receitas" (as criadas pelo buffet; a página abre nela) e "Receitas Festa salva" (até 10/11/2026 "Do Regra 3":
 * as copiadas de lá, com `origemNoRegra3`); no próprio Regra 3 a segunda some e todas são "minhas". A busca e as
 * categorias valem dentro da aba. A aba do Regra 3 "já é a janela" (09/11/2026): no alto, a mesma lista de produtos do
 * Regra 3 que o botão (que saiu) abria, com "Já no seu cardápio" levando à receita da cópia; embaixo, as receitas.
 * Desde 10/11/2026: uma caixinha em cada linha e a barra da seleção (como em Produtos), com "Excluir" (as regras da
 * receita sozinha) e "Trocar categoria"; na aba do Regra 3, a busca fica na barra do painel e a lista de baixo
 * ("Receitas Festa salva") junta as copiadas e as que o Regra 3 oferece e o buffet ainda não tem, com "Copiar para o meu
 * buffet" (a cópia de "Nossos modelos").
 * Proposta 12 (10/11/2026): copiar do Festa salva fica só em Nossos modelos. A aba "Receitas Festa salva" é a lista das
 * que a loja já copiou, igual à de "Minhas receitas" (a busca, as pílulas, a seleção com "Trocar categoria" e "Excluir"),
 * com "Ver em Nossos modelos" para copiar outras (o painel dos produtos e as oferecidas saíram daqui).
 */
export function Receitas() {
  const { cadastro, carregando, erro } = useCadastro();
  const precos = usePrecos();
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState<string | null>(null);
  const [aba, setAba] = useState<AbaDasReceitas>('minhas-receitas');
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const [janela, setJanela] = useState<'excluir' | 'categoria' | null>(null);
  const ehRegra3 = useEhORegra3();
  const { perfil } = useSessaoAdm();
  const abas = ehRegra3 ? ABAS_DAS_RECEITAS.filter((a) => a.id !== 'do-regra3') : ABAS_DAS_RECEITAS;
  const excluida = (useLocation().state as { excluida?: boolean } | null)?.excluida === true;
  // na biblioteca dos modelos (12/11/2026): uma lista só, com "Oferecer" (às lojas) e "Avisar as lojas" em cada receita
  const biblioteca = !!useNaBiblioteca();
  const caminho = useCaminhoDasReceitas();
  const oferta = useOferta(biblioteca);

  // "Receitas Festa salva": as copiadas de lá; no próprio Regra 3, todas são dele
  const todas = (cadastro?.receitas ?? []).filter((r) => biblioteca || (!ehRegra3 && !!r.origemNoRegra3) === (aba === 'do-regra3'));
  const linhasDaAba = todas.map(daReceita);
  // as pílulas: as categorias da aba
  const categorias = linhasDaAba.map((l) => l.categoria).filter((c, i, a) => a.indexOf(c) === i);
  const termo = semAcento(busca.trim());
  const visiveis = linhasDaAba.filter(
    (l) =>
      (categoria === null || l.categoria === categoria) &&
      (!termo ||
        semAcento(l.titulo).includes(termo) ||
        (cadastro !== undefined && ingredientesDe(l.receita, cadastro).some((i) => semAcento(i).includes(termo)))),
  );
  const grupos = categorias
    .map((c) => ({ categoria: c, linhas: visiveis.filter((l) => l.categoria === c) }))
    .filter((g) => g.linhas.length > 0);
  // só contam as que estão à vista (a aba, a busca e a categoria)
  const selecionadas = visiveis.filter((l) => marcados.has(l.chave));
  const receitasSelecionadas = selecionadas.map((l) => l.receita);

  function marcar(chave: string, sim: boolean) {
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (sim) novo.add(chave);
      else novo.delete(chave);
      return novo;
    });
  }

  const campoDeBusca = (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
      <Input type="search" aria-label="Buscar receita" placeholder="Receita ou ingrediente" className="pl-10" value={busca} onChange={(e) => setBusca(e.target.value)} />
    </div>
  );
  const pilulas = categorias.length > 0 && <PilulasDeCategoria categorias={categorias} ativa={categoria} aoEscolher={setCategoria} nome={(c) => c || SEM_CATEGORIA} />;

  const lista = cadastro && precos.data && (
    <>
      {visiveis.length > 0 && (
        <BarraDaSelecao
          visiveis={visiveis.length}
          selecionados={selecionadas.length}
          ocupado={false}
          aoMarcarTodos={(sim) => setMarcados(sim ? new Set(visiveis.map((l) => l.chave)) : new Set())}
          aoLimpar={() => setMarcados(new Set())}
        >
          <Button variant="outline" size="sm" className={BOTAO_DA_BARRA} disabled={receitasSelecionadas.length === 0} onClick={() => setJanela('categoria')}>
            Trocar categoria
          </Button>
          <Button variant="outline" size="sm" className={BOTAO_DA_BARRA} disabled={receitasSelecionadas.length === 0} onClick={() => setJanela('excluir')}>
            Excluir
          </Button>
          {oferta && (
            <>
              <Button variant="outline" size="sm" className={BOTAO_DA_BARRA} disabled={oferta.ocupado || receitasSelecionadas.length === 0} onClick={() => oferta.aoOferecer(receitasSelecionadas.map((r) => r.id), true)}>
                Oferecer
              </Button>
              <Button variant="outline" size="sm" className={BOTAO_DA_BARRA} disabled={oferta.ocupado || receitasSelecionadas.length === 0} onClick={() => oferta.aoOferecer(receitasSelecionadas.map((r) => r.id), false)}>
                Tirar a oferta
              </Button>
            </>
          )}
        </BarraDaSelecao>
      )}
      {grupos.length === 0 ? (
        <p className="py-10 text-center text-muted-foreground">Nenhuma receita encontrada.</p>
      ) : (
        grupos.map((g) => (
          <Grupo
            key={g.categoria}
            categoria={g.categoria || SEM_CATEGORIA}
            linhas={g.linhas}
            precos={precos.data!}
            cadastro={cadastro}
            marcados={marcados}
            aoMarcar={marcar}
            oferta={oferta}
          />
        ))
      )}
      {oferta?.erro && <Alerta>{oferta.erro}</Alerta>}
    </>
  );

  return (
    // na biblioteca (13/11/2026), na mesma largura das outras páginas de Modelos festa salva
    <div className={biblioteca ? undefined : 'mx-auto max-w-3xl'}>
      <Cabecalho
        titulo="Receitas"
        acao={
          <div className="flex flex-wrap gap-2">
            <BotaoImportarPlanilha tipos={['receitas']} />
            {/* "Nova receita" só em "Minhas receitas" (pedido da dona de 11/11/2026) */}
            {(aba === 'minhas-receitas' || biblioteca) && (
              <Button asChild>
                <Link to={`${caminho}/nova`}>
                  <Plus aria-hidden />
                  Nova receita
                </Link>
              </Button>
            )}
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
          {!biblioteca && (
          <div className="mb-6">
            <AbasDasSecoes
              rotulo="Receitas"
              deitadas
              ativa={aba}
              aoEscolher={(id) => {
                setAba(id as AbaDasReceitas);
                setCategoria(null);
                setMarcados(new Set());
              }}
              partes={abas}
            />
          </div>
          )}
          <div role={biblioteca ? undefined : 'tabpanel'} id={biblioteca ? undefined : `painel-${aba}`} aria-labelledby={biblioteca ? undefined : `aba-${aba}`}>
            {/* proposta 12: copiar outras receitas do Festa salva é em Nossos modelos */}
            {!biblioteca && aba === 'do-regra3' && podeAcessar(perfil, 'nossos-modelos') && <VerEmNossosModelos aba="receitas" />}
            <div className="mb-3">{campoDeBusca}</div>
            {pilulas}
            {lista}
          </div>
        </>
      )}
      {janela === 'excluir' && <JanelaExcluirReceitas receitas={receitasSelecionadas} aoFechar={() => setJanela(null)} aoConcluir={() => setMarcados(new Set())} />}
      {janela === 'categoria' && (
        <JanelaTrocarCategoria
          receitas={receitasSelecionadas}
          aoFechar={() => setJanela(null)}
          aoSalvar={() => {
            setJanela(null);
            setMarcados(new Set());
          }}
        />
      )}
    </div>
  );
}

/** Uma categoria: título discreto e as receitas numa folha só, uma por linha (a caixinha, o nome à esquerda e o custo à direita). */
function Grupo({
  categoria,
  linhas,
  precos,
  cadastro,
  marcados,
  aoMarcar,
  oferta,
}: {
  categoria: string;
  linhas: Linha[];
  precos: TabelaDePrecos;
  cadastro: Cadastro;
  marcados: ReadonlySet<string>;
  aoMarcar(chave: string, sim: boolean): void;
  oferta?: Oferta | null;
}) {
  return (
    <section aria-label={categoria} className="mb-8">
      <h2 className="sobretitulo mb-3 flex items-baseline gap-2">
        {emFrase(categoria)}
        <span className="numeros font-medium tracking-normal">{linhas.length}</span>
      </h2>
      <ul className="cartao overflow-hidden">
        {linhas.map((l) => (
          <li key={l.chave} className={cn('flex items-stretch border-t border-border/60 first:border-t-0', marcados.has(l.chave) && 'bg-accent/40')}>
            <div className="flex shrink-0 items-center pl-4">
              <CaixaDeSelecao aria-label={`Selecionar ${l.titulo}`} checked={marcados.has(l.chave)} onChange={(e) => aoMarcar(l.chave, e.target.checked)} />
            </div>
            <LinhaDaReceita receita={l.receita} precos={precos} cadastro={cadastro} />
            {oferta && (
              <div className="flex shrink-0 flex-col items-end justify-center gap-1 border-l border-border/60 px-3 py-2 sm:flex-row sm:items-center sm:gap-3">
                <CaixaDeSelecao
                  rotulo="Oferecer"
                  aria-label={`${emFrase(l.titulo)}: oferecer às lojas`}
                  classeDoContorno="items-center text-[13px]"
                  checked={oferta.oferecidas.has(l.receita.id)}
                  disabled={oferta.ocupado}
                  onChange={(e) => oferta.aoOferecer([l.receita.id], e.target.checked)}
                />
                <AvisarAsLojas caixa={oferta.caixa} item="receita" id={l.receita.id} nome={l.titulo} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "Oferecer" às lojas, na biblioteca dos modelos: as oferecidas (da lista da gestão) e a marca, uma ou várias de uma vez. */
interface Oferta {
  oferecidas: ReadonlySet<string>;
  ocupado: boolean;
  erro?: string;
  caixa: ClienteDaCaixa;
  aoOferecer(ids: string[], oferecida: boolean): void;
}
function useOferta(ligada: boolean): Oferta | null {
  const [api] = useState(() => criarNossosModelos(undefined, { gestao: true }));
  const [caixa] = useState(() => criarCaixaDeEntrada());
  const consultas = useQueryClient();
  const lista = useQuery({ queryKey: ['nossos-modelos'], queryFn: () => api.listar(), enabled: ligada });
  const oferecer = useMutation({
    mutationFn: ({ ids, oferecida }: { ids: string[]; oferecida: boolean }) => api.oferecerReceitas(ids, oferecida),
    onSuccess: () => consultas.invalidateQueries({ queryKey: ['nossos-modelos'] }),
  });
  if (!ligada) return null;
  return {
    oferecidas: new Set((lista.data?.receitas ?? []).filter((r) => r.oferecida).map((r) => r.id)),
    ocupado: oferecer.isPending || !lista.data,
    ...(oferecer.isError && { erro: oferecer.error instanceof Error ? oferecer.error.message : 'Não foi possível salvar.' }),
    caixa,
    aoOferecer: (ids, oferecida) => oferecer.mutate({ ids, oferecida }),
  };
}

function LinhaDaReceita({ receita: r, precos, cadastro }: { receita: Receita; precos: TabelaDePrecos; cadastro: Cadastro }) {
  const { detalhe, total, porUnidade } = resumoDaReceita(r, precos, cadastro);
  const caminho = useCaminhoDasReceitas();
  return (
    <Link
      to={`${caminho}/${r.id}`}
      className="group flex min-w-0 flex-1 items-center gap-3 py-3.5 pl-3 pr-4 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:pr-5"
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
