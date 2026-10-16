import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Boxes, ChefHat, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useId, useMemo, useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Input } from '@/componentes/ui/input';
import { useReceitas } from '@/dados/consultas';
import { invalidarEstoque, useCadastro, useMovimentacoes, usePreparos } from '@/dados/consultas-estoque';
import { useRepositorios } from '@/dados/contexto';
import { formatarReais, lerNumero, numeroBR } from '@/dominio/dinheiro';
import { preparoAtivo, validarPreparo, type DadosDoPreparo, type PreparoComCusto } from '@/dominio/estoque';
import { converter, mesmaGrandeza, UNIDADES, type Unidade } from '@/dominio/insumos';
import { consolidar, custoDasNecessidades, necessidadesParaProduzir } from '@/dominio/preparos';
import type { Receita } from '@/dominio/produtos';
import { emFrase } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import {
  AvisoDeSucesso,
  BotoesDeLancamento,
  CampoSeletor,
  Dado,
  Janela,
  ListaDeErros,
  ListaDeMovimentacoes,
  mensagemDoErro,
  PainelDeMovimentacao,
  quantidadeComUnidade,
  RodapeDaJanela,
  semAcento,
  textoDoNumero,
  useNomeDoAdm,
  type LancamentoManual,
} from './estoque-comum';

type Aberta = { janela: 'novo' } | { janela: 'editar' | 'excluir' | 'produzir' | 'ver'; id: string } | null;
type Filtro = 'todos' | 'produzir';

const ROTULO_DO_CUSTO: Record<NonNullable<PreparoComCusto['origemDoCusto']>, string> = {
  producao: 'Custo real (produções)',
  receita: 'Custo calculado',
  registrado: 'Custo registrado',
};
const FILTROS: readonly (readonly [Filtro, string])[] = [
  ['todos', 'Todos'],
  ['produzir', 'Precisa produzir'],
];

/**
 * `/adm/preparos`: os Preparos Prontos como preparações intermediárias (pedido da dona de 16/10/2026). Cada preparo tem
 * a receita dele (ingredientes e rendimento), o saldo do que já foi produzido, o custo real, quem o usa e se precisa
 * produzir (abaixo do mínimo ou abaixo do que os pedidos em produção vão consumir).
 *
 * "Produzir" registra o que DE FATO saiu e baixa os insumos da receita feita, uma vez só; o produzido vira saldo. A
 * cozinha consome o preparo do saldo (a baixa de sempre). Perda, Ajuste e o Histórico ficam na janela do preparo (tocar no cartão). Excluir só vale
 * para o preparo nunca usado; o usado pode ser desativado (e reativado depois).
 */
export function Preparos() {
  const lista = usePreparos();
  const receitas = useReceitas();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [aberta, setAberta] = useState<Aberta>(null);
  const [aviso, setAviso] = useState('');

  const preparos = lista.data ?? [];
  const termo = semAcento(busca.trim());
  const precisa = (p: PreparoComCusto) => preparoAtivo(p) && (p.aProduzir ?? 0) > 0;
  const precisam = preparos.filter(precisa);
  const visiveis = preparos
    .filter((p) => !termo || semAcento(p.nome).includes(termo))
    .filter((p) => filtro === 'todos' || precisa(p))
    .sort((a, b) => Number(preparoAtivo(b)) - Number(preparoAtivo(a)) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const doItem = aberta && 'id' in aberta ? preparos.find((p) => p.id === aberta.id) : undefined;
  /** "Receita: Torta de Maçã · Preparo Pronto: Recheio" (o preparo da receita que ele guarda), ou o independente. */
  function paraQueServe(p: PreparoComCusto): string {
    const receita = p.receitaId ? receitas.data?.find((r) => r.id === p.receitaId) : undefined;
    if (!p.receitaId) return 'Sem receita · Preparo pronto independente';
    if (!receita) return `Preparo pronto: ${p.nome}`;
    const doBloco = receita.blocos.length > 1 ? receita.blocos[p.blocoDaReceita ?? 0]?.nome : undefined;
    return `Receita: ${receita.titulo} · Preparo pronto: ${doBloco ?? p.nome}`;
  }

  function abrir(janela: Aberta) {
    setAviso('');
    setAberta(janela);
  }
  function concluir(mensagem: string) {
    setAberta(null);
    setAviso(mensagem);
  }

  return (
    <>
      <Cabecalho
        titulo="Preparos prontos"
        acao={
          <Button onClick={() => abrir({ janela: 'novo' })}>
            <Plus aria-hidden />
            Novo preparo
          </Button>
        }
      />
      {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
      {lista.isError && <Alerta>Não foi possível carregar os preparos prontos.</Alerta>}
      {lista.isLoading && <Carregando />}
      {lista.data &&
        (!preparos.length ? (
          <p className="cartao p-5 text-muted-foreground">Nenhum preparo pronto cadastrado.</p>
        ) : (
          <>
            {precisam.length > 0 && (
              <section aria-label="Precisa produzir" className="mb-5 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3.5 sm:px-5">
                <h2 className="text-[15px] font-semibold">Precisa produzir</h2>
                <ul className="mt-1.5 grid gap-2">
                  {precisam.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
                      <span className="min-w-0">
                        <span className="font-semibold">{p.nome}</span>: {quantidadeComUnidade(p.aProduzir ?? 0, p.unidade)}
                        <span className="block text-[12.5px] text-muted-foreground">{(p.motivosParaProduzir ?? []).join(' ')}</span>
                      </span>
                      <Button size="sm" variant="outline" aria-label={`Produzir agora: ${p.nome}`} onClick={() => abrir({ janela: 'produzir', id: p.id })}>
                        <ChefHat aria-hidden />
                        Produzir
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
              <Input type="search" aria-label="Buscar preparo" placeholder="Buscar preparo" className="pl-10" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            <div role="group" aria-label="Mostrar" className="mb-3 inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-border/80 bg-card p-1">
              {FILTROS.map(([id, nome]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filtro === id}
                  onClick={() => setFiltro(id)}
                  className={cn(
                    'min-h-9 rounded-md px-3 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    filtro === id ? 'bg-accent text-primary-forte' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {nome}
                </button>
              ))}
            </div>
            <p className="mb-5 text-[13px] text-muted-foreground">Produzir baixa os insumos da receita e põe no saldo o que de fato saiu. A cozinha desconta do saldo o que usa.</p>
            {!visiveis.length ? (
              <p className="py-10 text-center text-muted-foreground">Nenhum preparo encontrado.</p>
            ) : (
              <ul aria-label="Preparos prontos" className="grid gap-3">
                {visiveis.map((p) => (
                  <CartaoDoPreparo key={p.id} preparo={p} aoAbrir={abrir} aoReativar={() => concluir('Preparo reativado.')} />
                ))}
              </ul>
            )}
          </>
        ))}

      {(aberta?.janela === 'novo' || (aberta?.janela === 'editar' && doItem)) && (
        <JanelaDoPreparo
          inicial={aberta.janela === 'editar' ? doItem : undefined}
          preparos={preparos}
          receitas={receitas.data ?? []}
          aoFechar={() => setAberta(null)}
          aoSalvar={() => concluir('Preparo salvo.')}
        />
      )}
      {aberta?.janela === 'produzir' && doItem && <JanelaDeProduzir preparo={doItem} aoFechar={() => setAberta(null)} aoProduzir={concluir} />}
      {aberta?.janela === 'ver' && doItem && <JanelaDoPreparoInteiro preparo={doItem} paraQueServe={paraQueServe(doItem)} aoFechar={() => setAberta(null)} />}
      {aberta?.janela === 'excluir' && doItem && <JanelaDeExcluir preparo={doItem} aoFechar={() => setAberta(null)} aoConcluir={concluir} />}
    </>
  );
}

/**
 * A capa do preparo (pedido da dona de 16/10/2026): só o nome, o saldo e o custo, com Produzir, Editar e Excluir. Tocar
 * no cartão abre a janela com tudo (os dados, onde é usado, a Perda, o Ajuste e o Histórico).
 */
function CartaoDoPreparo({ preparo: p, aoAbrir, aoReativar }: { preparo: PreparoComCusto; aoAbrir(a: Aberta): void; aoReativar(): void }) {
  const ativo = preparoAtivo(p);
  const precisa = ativo && (p.aProduzir ?? 0) > 0;
  return (
    <li aria-label={p.nome} className="cartao p-4 sm:p-5">
      <button
        type="button"
        aria-label={`Ver tudo: ${p.nome}`}
        aria-haspopup="dialog"
        onClick={() => aoAbrir({ janela: 'ver', id: p.id })}
        className="-m-1.5 block w-[calc(100%+0.75rem)] rounded-md p-1.5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <span className="min-w-0 break-words font-semibold">{p.nome}</span>
          {!ativo && <span className="rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-semibold text-muted-foreground">Inativo</span>}
          {precisa && <span className="rounded-full bg-warning/20 px-2.5 py-0.5 text-[12px] font-semibold text-foreground">Precisa produzir</span>}
        </span>
        <span className="numeros mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] text-muted-foreground">
          <span>
            Saldo: <span className="font-semibold text-foreground">{quantidadeComUnidade(p.saldo, p.unidade)}</span>
          </span>
          <span>
            Custo: {formatarReais(p.custoAtual)} / {p.unidade}
          </span>
        </span>
      </button>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {ativo && (
          <Button size="sm" aria-label={`Produzir: ${p.nome}`} onClick={() => aoAbrir({ janela: 'produzir', id: p.id })}>
            <ChefHat aria-hidden />
            Produzir
          </Button>
        )}
        <Button variant="outline" size="sm" aria-label={`Editar: ${p.nome}`} onClick={() => aoAbrir({ janela: 'editar', id: p.id })}>
          <Pencil aria-hidden />
          Editar
        </Button>
        <Button variant="ghost" size="sm" aria-label={`Excluir: ${p.nome}`} onClick={() => aoAbrir({ janela: 'excluir', id: p.id })}>
          <Trash2 aria-hidden />
          Excluir
        </Button>
        {!ativo && <BotaoReativar preparo={p} aoReativar={aoReativar} />}
      </div>
    </li>
  );
}

/**
 * "Produzir": quantas vezes a receita foi feita (o planejado = vezes × rendimento) e quanto DE FATO saiu. Antes de
 * confirmar, a janela mostra o que vai ser baixado de cada insumo (com o saldo de agora) e o custo real de 1 unidade.
 * Com falta, a regra recusa e nada muda. A chave da operação nasce quando a janela abre: clicar duas vezes, ou tentar
 * de novo depois de uma falha, nunca baixa nem produz duas vezes.
 */
function JanelaDeProduzir({ preparo, aoFechar, aoProduzir }: { preparo: PreparoComCusto; aoFechar(): void; aoProduzir(mensagem: string): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const { cadastro } = useCadastro();
  const nomeDaSessao = useNomeDoAdm();
  const [chaveDaOperacao] = useState(() => `produzir:${preparo.id}:${globalThis.crypto.randomUUID()}`);
  const temReceita = !!preparo.rendimento;
  const [vezes, setVezes] = useState('1');
  const [quantidade, setQuantidade] = useState('');
  const [unidade, setUnidade] = useState<Unidade>(preparo.unidade);
  const [responsavel, setResponsavel] = useState('');
  const nVezes = lerNumero(vezes);
  const produzida = lerNumero(quantidade);
  const planejado = temReceita && nVezes !== null && nVezes > 0 ? preparo.rendimento!.quantidade * nVezes : null;
  const baixas = useMemo(
    () => (cadastro && temReceita && nVezes !== null && nVezes > 0 ? consolidar(necessidadesParaProduzir(preparo, cadastro, nVezes), cadastro) : []),
    [cadastro, temReceita, nVezes, preparo],
  );
  const custo = cadastro ? custoDasNecessidades(baixas, cadastro) : null;
  const produzidaNoPreparo = produzida !== null && produzida > 0 ? converter(produzida, unidade, preparo.unidade) : null;
  const faltam = baixas.some((b) => b.falta > 0 || b.problema);
  const produzir = useMutation({
    mutationFn: () =>
      repos.preparos.produzir({
        preparoId: preparo.id,
        ...(temReceita ? { vezes: nVezes ?? Number.NaN } : {}),
        quantidadeProduzida: produzida ?? Number.NaN,
        unidade,
        chaveDaOperacao,
        ...(!nomeDaSessao && responsavel.trim() ? { responsavel: responsavel.trim() } : {}),
      }),
    onSuccess: async (r) => {
      await invalidarEstoque(consultas);
      aoProduzir(`Produção registrada: ${quantidadeComUnidade(Math.abs(r.producao.quantidade), r.producao.unidade)} de ${preparo.nome}.`);
    },
  });
  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!produzir.isPending) produzir.mutate();
  }
  return (
    <Janela titulo={`Produzir: ${preparo.nome}`} aoFechar={aoFechar} larga>
      <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
          <Dado rotulo="Saldo atual">{quantidadeComUnidade(preparo.saldo, preparo.unidade)}</Dado>
          <Dado rotulo="Rendimento da receita">{temReceita ? quantidadeComUnidade(preparo.rendimento!.quantidade, preparo.unidade) : 'Sem receita'}</Dado>
          {(preparo.aProduzir ?? 0) > 0 && <Dado rotulo="Sugestão">{quantidadeComUnidade(preparo.aProduzir!, preparo.unidade)}</Dado>}
        </dl>
        {!temReceita && (
          <Alerta tipo="aviso" className="mb-0">
            {preparo.receitaId
              ? 'A receita deste preparo não tem rendimento na mesma medida dele: ajuste o rendimento da receita para produzir.' // padrão-dos-textos: manter (nome do botão Editar)
              : 'Preparo sem receita: nenhum insumo será baixado. Ligue uma receita em Editar para a produção baixar os insumos.'}
          </Alerta>
        )}
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_7rem]">
          {temReceita && <Campo rotulo="Vezes da receita" inputMode="decimal" autoComplete="off" value={vezes} onChange={(e) => setVezes(e.target.value)} />}
          <Campo
            rotulo="Quantidade produzida (real)"
            inputMode="decimal"
            autoComplete="off"
            placeholder={planejado !== null ? numeroBR(converter(planejado, preparo.unidade, unidade), 3) : undefined}
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
          />
          <CampoSeletor rotulo="Unidade" value={unidade} onChange={(e) => setUnidade(e.target.value as Unidade)}>
            {UNIDADES.filter((u) => mesmaGrandeza(u, preparo.unidade)).map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </CampoSeletor>
        </div>
        {planejado !== null && (
          <p className="numeros -mt-2 text-[13px] text-muted-foreground">
            Planejado: {quantidadeComUnidade(planejado, preparo.unidade)}. Informe o que de fato saiu: a diferença muda o custo de cada unidade.
          </p>
        )}
        {temReceita && baixas.length > 0 && (
          <section aria-label="O que vai ser baixado" className="rounded-md bg-muted/60 px-3 py-2.5">
            <p className="sobretitulo mb-1">O que vai ser baixado do estoque</p>
            <ul className="grid gap-1 text-[13.5px]">
              {baixas.map((b) => (
                <li key={`${b.tipo}|${b.id ?? b.nome}|${b.unidade}`} className="flex flex-wrap justify-between gap-x-3">
                  <span className="min-w-0 break-words">
                    {b.nome}
                    {b.tipo === 'preparo' && <span className="text-muted-foreground"> (Preparo pronto)</span>}
                  </span>
                  <span className={cn('numeros', (b.falta > 0 || b.problema) && 'font-semibold text-destructive')}>
                    −{quantidadeComUnidade(b.quantidade, b.unidade)}
                    {b.saldo !== null && <span className="font-normal text-muted-foreground"> (Saldo {quantidadeComUnidade(b.saldo, b.unidade)})</span>}
                  </span>
                </li>
              ))}
            </ul>
            {faltam && <p className="mt-1.5 text-[12.5px] font-semibold text-destructive">Falta estoque: registre a entrada ou corrija o saldo antes de produzir.</p>}
          </section>
        )}
        {temReceita && custo && produzidaNoPreparo !== null && (
          <p className="numeros text-[13.5px]">
            {custo.semPreco.length ? (
              <span className="text-muted-foreground">Custo incompleto: sem preço em {custo.semPreco.join(', ')}.</span>
            ) : (
              <>
                Custo real: <b>{formatarReais(custo.total / produzidaNoPreparo)}</b> / {preparo.unidade}
                <span className="text-muted-foreground">
                  {' '}
                  ({formatarReais(custo.total)} ÷ {quantidadeComUnidade(produzidaNoPreparo, preparo.unidade)})
                </span>
              </>
            )}
          </p>
        )}
        {nomeDaSessao ? (
          <p className="text-[13px] text-muted-foreground">
            Responsável: <span className="font-semibold text-foreground">{nomeDaSessao}</span> (quem entrou).
          </p>
        ) : (
          <Campo rotulo="Responsável (opcional)" autoComplete="name" value={responsavel} onChange={(e) => setResponsavel(e.target.value)} />
        )}
        {produzir.isError && <Alerta className="mb-0">{mensagemDoErro(produzir.error, 'Não foi possível produzir.')}</Alerta>}
        <RodapeDaJanela aoCancelar={aoFechar} acao={produzir.isPending ? 'Produzindo…' : temReceita ? 'Produzir e baixar insumos' : 'Registrar produção'} ocupado={produzir.isPending} />
      </form>
    </Janela>
  );
}

/**
 * O preparo inteiro (aberto ao tocar no cartão): os dados, para que serve e onde é usado, e o estoque dele: Perda e
 * Ajuste (a entrada é só por Produzir) e o histórico.
 */
function JanelaDoPreparoInteiro({ preparo: p, paraQueServe, aoFechar }: { preparo: PreparoComCusto; paraQueServe: string; aoFechar(): void }) {
  const painel = useId();
  const [aberto, setAberto] = useState<LancamentoManual | null>(null);
  const [aviso, setAviso] = useState('');
  const historico = useMovimentacoes({ alvo: 'preparo', alvoId: p.id });
  const resumo = p.resumo && (p.resumo.produzido > 0 || p.resumo.consumido > 0 || p.resumo.perdido > 0) ? p.resumo : null;
  return (
    <Janela titulo={p.nome} aoFechar={aoFechar} larga>
      <div className="grid gap-4 px-6 pb-6 pt-4">
        <p className="break-words text-[13px] text-muted-foreground">{paraQueServe}</p>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
          <Dado rotulo="Saldo">
            <span className="font-semibold">{quantidadeComUnidade(p.saldo, p.unidade)}</span>
          </Dado>
          <Dado rotulo="Unidade de controle">{p.unidade}</Dado>
          <Dado rotulo={ROTULO_DO_CUSTO[p.origemDoCusto ?? (p.custoCalculado ? 'receita' : 'registrado')]}>
            {formatarReais(p.custoAtual)} / {p.unidade}
          </Dado>
          {p.receitaId && <Dado rotulo="Rendimento da receita">{p.rendimento ? quantidadeComUnidade(p.rendimento.quantidade, p.rendimento.unidade) : 'Sem rendimento'}</Dado>}
          {(p.demanda ?? 0) > 0 && <Dado rotulo="Pedidos vão usar">{quantidadeComUnidade(p.demanda!, p.unidade)}</Dado>}
          {p.estoqueMinimo !== undefined && <Dado rotulo="Estoque mínimo">{quantidadeComUnidade(p.estoqueMinimo, p.unidade)}</Dado>}
          {resumo && (
            <Dado rotulo="Produzido · Consumido · Perdido" className="col-span-2">
              {numeroBR(resumo.produzido, 3)} · {numeroBR(resumo.consumido, 3)} · {numeroBR(resumo.perdido, 3)} {p.unidade}
            </Dado>
          )}
          {p.armazenamento && <Dado rotulo="Formato de armazenamento">{p.armazenamento}</Dado>}
          {p.validade && <Dado rotulo="Validade">{p.validade}</Dado>}
          <Dado rotulo="Entrada">Só por produzir</Dado>
        </dl>
        {(p.usadoEm ?? []).length > 0 && <p className="break-words text-[13px] text-muted-foreground">Usado em: {p.usadoEm!.join(' · ')}.</p>}
        {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
        {preparoAtivo(p) && (
          <BotoesDeLancamento
            tipos={['perda', 'ajuste']}
            aberto={aberto}
            controla={painel}
            aoEscolher={(t) => {
              setAviso('');
              setAberto(t);
            }}
          />
        )}
        {aberto && (
          <PainelDeMovimentacao
            key={aberto}
            id={painel}
            alvo="preparo"
            item={p}
            tipo={aberto}
            aoFechar={() => setAberto(null)}
            aoLancar={() => {
              setAberto(null);
              setAviso('Movimentação lançada.');
            }}
          />
        )}
        <section aria-label="Histórico">
          <h3 className="sobretitulo mb-1 flex items-center gap-1.5">
            <Boxes aria-hidden className="h-3.5 w-3.5" />
            Histórico
          </h3>
          {historico.data?.length ? <ListaDeMovimentacoes movimentacoes={historico.data} /> : <p className="py-2 text-[13px] text-muted-foreground">Nenhuma movimentação.</p>}
        </section>
      </div>
    </Janela>
  );
}

/** Reativar um preparo desativado: ele volta para as receitas novas e para a cozinha. */
function BotaoReativar({ preparo, aoReativar }: { preparo: PreparoComCusto; aoReativar(): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const reativar = useMutation({
    mutationFn: () => repos.preparos.definirAtivo(preparo.id, true),
    onSuccess: async () => {
      await invalidarEstoque(consultas);
      aoReativar();
    },
  });
  return (
    <Button variant="ghost" size="sm" aria-label={`Reativar: ${preparo.nome}`} disabled={reativar.isPending} onClick={() => reativar.mutate()}>
      <RotateCcw aria-hidden />
      Reativar
    </Button>
  );
}

/**
 * Excluir, com confirmação. O preparo nunca usado é excluído de vez. O que tem histórico ou é usado por uma receita não
 * pode ser excluído: a janela explica por que e oferece desativar (o histórico e o saldo ficam guardados).
 */
function JanelaDeExcluir({ preparo, aoFechar, aoConcluir }: { preparo: PreparoComCusto; aoFechar(): void; aoConcluir(mensagem: string): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const titulos = (useReceitas().data ?? []).map((r) => r.titulo);
  const emUso = preparo.usos.length > 0;
  const ativo = preparoAtivo(preparo);
  const agir = useMutation({
    mutationFn: async () => (emUso ? void (await repos.preparos.definirAtivo(preparo.id, false)) : repos.preparos.excluir(preparo.id)),
    onSuccess: async () => {
      await invalidarEstoque(consultas);
      aoConcluir(emUso ? 'Preparo desativado.' : 'Preparo excluído.');
    },
  });
  return (
    <Janela titulo={`Excluir: ${preparo.nome}`} aoFechar={aoFechar}>
      <div className="grid gap-4 px-6 pt-4">
        {emUso ? (
          <Alerta tipo="aviso" className="mb-0">
            <p className="font-semibold">Este preparo não pode ser excluído.</p>
            <ul className="mt-1 grid gap-0.5">
              {preparo.usos.map((u) => (
                <li key={u}>{emFrase(u, titulos)}</li>
              ))}
            </ul>
            <p className="mt-2">
              {ativo
                ? 'Você pode desativar: ele sai das receitas novas e da cozinha, e o histórico fica guardado.'
                : 'Ele já está desativado: o histórico fica guardado.'}
            </p>
          </Alerta>
        ) : (
          <p className="text-sm">O preparo será excluído de vez. Ele nunca foi usado, então nenhum histórico se perde.</p>
        )}
        {agir.isError && <Alerta className="mb-0">{mensagemDoErro(agir.error, 'Não foi possível excluir o preparo.')}</Alerta>}
        <div className="sticky bottom-0 z-10 -mx-6 flex flex-col-reverse gap-2 border-t border-border/60 bg-card px-6 py-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" onClick={aoFechar}>
            Voltar
          </Button>
          {(!emUso || ativo) && (
            <Button type="button" variant={emUso ? 'default' : 'destructive'} disabled={agir.isPending} onClick={() => agir.mutate()}>
              {emUso ? 'Desativar' : 'Excluir'}
            </Button>
          )}
        </div>
      </div>
    </Janela>
  );
}

interface PropsDoFormulario {
  inicial?: PreparoComCusto;
  preparos: readonly PreparoComCusto[];
  receitas: readonly Receita[];
  aoFechar(): void;
  aoSalvar(): void;
}

/**
 * Cadastro e edição de um preparo pronto. A receita é o que o produz: uma receita nova (insumos e outros preparos, com
 * rendimento) ou um preparo de uma receita da planilha. Sem receita, o preparo é independente (a produção não baixa
 * insumos). O Estoque Mínimo (opcional) faz o preparo aparecer em "Precisa Produzir". O custo vem das produções, da
 * receita ou, sem elas, do registrado aqui.
 */
function JanelaDoPreparo({ inicial, preparos, receitas, aoFechar, aoSalvar }: PropsDoFormulario) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [unidade, setUnidade] = useState<Unidade | ''>(inicial?.unidade ?? '');
  const [receitaId, setReceitaId] = useState(inicial?.receitaId ?? '');
  const [bloco, setBloco] = useState(inicial?.blocoDaReceita ?? 0);
  const [custo, setCusto] = useState(inicial ? textoDoNumero(inicial.custoUnitario) : '');
  const [minimo, setMinimo] = useState(textoDoNumero(inicial?.estoqueMinimo));
  const [armazenamento, setArmazenamento] = useState(inicial?.armazenamento ?? '');
  const [validade, setValidade] = useState(inicial?.validade ?? '');
  const [erros, setErros] = useState<string[]>([]);
  const salvar = useMutation({
    mutationFn: (dados: DadosDoPreparo) => repos.preparos.salvar(dados),
    onSuccess: async () => {
      await invalidarEstoque(consultas);
      aoSalvar();
    },
  });
  const blocos = receitas.find((r) => r.id === receitaId)?.blocos ?? [];
  const ordenadas = [...receitas].sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'));

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (salvar.isPending) return;
    const custoUnitario = custo.trim() === '' ? undefined : (lerNumero(custo) ?? Number.NaN);
    const estoqueMinimo = minimo.trim() === '' ? undefined : (lerNumero(minimo) ?? Number.NaN);
    const dados: DadosDoPreparo = {
      ...(inicial ? { id: inicial.id } : {}),
      nome,
      unidade: unidade as Unidade,
      ...(receitaId ? { receitaId } : {}),
      ...(receitaId && blocos.length > 1 ? { blocoDaReceita: bloco } : {}),
      ...(custoUnitario !== undefined ? { custoUnitario } : {}),
      ...(estoqueMinimo !== undefined ? { estoqueMinimo } : {}),
      ...(validade.trim() ? { validade } : {}),
      ...(armazenamento.trim() ? { armazenamento } : {}),
    };
    const recusas = validarPreparo(dados, preparos).map((m) => emFrase(m));
    setErros(recusas);
    if (!recusas.length) salvar.mutate(dados);
  }

  const mensagens = erros.length ? erros : salvar.isError ? [mensagemDoErro(salvar.error, 'Não foi possível salvar o preparo.')] : [];
  return (
    <Janela titulo={inicial ? 'Editar preparo' : 'Novo preparo'} aoFechar={aoFechar}>
      <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4">
        <Campo rotulo="Nome" autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} />
        <CampoSeletor rotulo="Unidade de controle" value={unidade} onChange={(e) => setUnidade(e.target.value as Unidade | '')}>
          <option value="">Escolha</option>
          {UNIDADES.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </CampoSeletor>
        <CampoSeletor
          rotulo="Receita de origem (opcional)"
          value={receitaId}
          onChange={(e) => {
            setReceitaId(e.target.value);
            setBloco(0);
          }}
        >
          <option value="">Sem receita</option>
          {ordenadas.map((r) => (
            <option key={r.id} value={r.id}>
              {r.titulo}
            </option>
          ))}
        </CampoSeletor>
        {blocos.length > 1 && (
          <CampoSeletor rotulo="Preparo da receita" value={bloco} onChange={(e) => setBloco(Number(e.target.value))}>
            {blocos.map((b, i) => (
              <option key={i} value={i}>
                {b.nome}
              </option>
            ))}
          </CampoSeletor>
        )}
        {inicial?.custoCalculado && (
          <dl>
            <Dado rotulo={ROTULO_DO_CUSTO[inicial.origemDoCusto ?? 'receita']}>
              {formatarReais(inicial.custoAtual)} / {inicial.unidade}
            </Dado>
          </dl>
        )}
        <Campo rotulo="Custo registrado (R$)" inputMode="decimal" autoComplete="off" value={custo} onChange={(e) => setCusto(e.target.value)} />
        <Campo rotulo="Estoque mínimo (opcional)" inputMode="decimal" autoComplete="off" value={minimo} onChange={(e) => setMinimo(e.target.value)} />
        <Campo rotulo="Formato de armazenamento (opcional)" autoComplete="off" value={armazenamento} onChange={(e) => setArmazenamento(e.target.value)} />
        <Campo rotulo="Validade (opcional)" autoComplete="off" value={validade} onChange={(e) => setValidade(e.target.value)} />
        {inicial && (
          <dl>
            <Dado rotulo="Saldo em estoque">{quantidadeComUnidade(inicial.saldo, inicial.unidade)}</Dado>
          </dl>
        )}
        <ListaDeErros erros={mensagens} />
        <RodapeDaJanela aoCancelar={aoFechar} acao={salvar.isPending ? 'Salvando…' : 'Salvar'} ocupado={salvar.isPending} />
      </form>
    </Janela>
  );
}
