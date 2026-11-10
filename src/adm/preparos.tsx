import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Boxes, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Input } from '@/componentes/ui/input';
import { useReceitas } from '@/dados/consultas';
import { invalidarEstoque, useMovimentacoes, usePreparos } from '@/dados/consultas-estoque';
import { useRepositorios } from '@/dados/contexto';
import { formatarReais, lerNumero, numeroBR } from '@/dominio/dinheiro';
import { preparoAtivo, validarPreparo, type DadosDoPreparo, type PreparoComCusto } from '@/dominio/estoque';
import { UNIDADES, type Unidade } from '@/dominio/insumos';
import { podeAcessar } from '@/dominio/permissoes';
import type { Receita } from '@/dominio/produtos';
import { emFrase } from '@/lib/titulo';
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
  type LancamentoManual,
} from './estoque-comum';

type Aberta = { janela: 'novo' } | { janela: 'editar' | 'excluir' | 'ver'; id: string } | null;
const ROTULO_DO_CUSTO: Record<NonNullable<PreparoComCusto['origemDoCusto']>, string> = {
  producao: 'Custo real (produções)',
  receita: 'Custo calculado',
  registrado: 'Custo registrado',
};

/**
 * `/adm/preparos`: os Preparos Prontos como preparações intermediárias (pedido da dona de 16/10/2026). Cada preparo tem
 * a receita dele (ingredientes e rendimento), o saldo, o custo real e quem o usa.
 *
 * Desde 03/11/2026 (pedido da dona) o preparo pronto é só para armazenar: não há mais "Produzir" nem o aviso e o filtro
 * "Precisa produzir" (04/11/2026) aqui; o que foi feito
 * entra pela Entrada da janela do preparo. A cozinha consome o preparo do saldo (a baixa de sempre). Entrada, Perda,
 * Ajuste e o Histórico ficam na janela do preparo (tocar no cartão). Excluir só vale
 * para o preparo nunca usado; o usado pode ser desativado (e reativado depois).
 */
export function Preparos() {
  const lista = usePreparos();
  const receitas = useReceitas();
  const [busca, setBusca] = useState('');
  // proposta 13c: `?preparo=<id>` (o "Ver preparo pronto" da receita) abre o preparo inteiro
  const [parametros] = useSearchParams();
  const [aberta, setAberta] = useState<Aberta>(() => {
    const id = parametros.get('preparo');
    return id ? { janela: 'ver', id } : null;
  });
  const [aviso, setAviso] = useState('');

  const preparos = lista.data ?? [];
  const termo = semAcento(busca.trim());
  const visiveis = preparos
    .filter((p) => !termo || semAcento(p.nome).includes(termo))
    .sort((a, b) => Number(preparoAtivo(b)) - Number(preparoAtivo(a)) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const doItem = aberta && 'id' in aberta ? preparos.find((p) => p.id === aberta.id) : undefined;
  /** "Receita: Torta de Maçã · Preparo Pronto: Recheio" (o preparo da receita que ele guarda), ou o independente. */
  function paraQueServe(p: PreparoComCusto): string {
    const receita = p.receitaId ? receitas.data?.find((r) => r.id === p.receitaId) : undefined;
    if (!p.receitaId) return 'Sem receita · Preparo pronto independente';
    if (!receita) return `Preparo pronto: ${emFrase(p.nome)}`;
    const doBloco = receita.blocos.length > 1 ? receita.blocos[p.blocoDaReceita ?? 0]?.nome : undefined;
    return `Receita: ${emFrase(receita.titulo)} · Preparo pronto: ${emFrase(doBloco ?? p.nome)}`;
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
            <div className="relative mb-5">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
              <Input type="search" aria-label="Buscar preparo" placeholder="Buscar preparo" className="pl-10" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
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
      {aberta?.janela === 'ver' && doItem && (
        <JanelaDoPreparoInteiro
          preparo={doItem}
          paraQueServe={paraQueServe(doItem)}
          comReceita={!!doItem.receitaId && !!receitas.data?.some((r) => r.id === doItem.receitaId)}
          aoFechar={() => setAberta(null)}
        />
      )}
      {aberta?.janela === 'excluir' && doItem && <JanelaDeExcluir preparo={doItem} aoFechar={() => setAberta(null)} aoConcluir={concluir} />}
    </>
  );
}

/**
 * A capa do preparo (pedido da dona de 16/10/2026): só o nome, o saldo e o custo, com Editar e Excluir. Tocar
 * no cartão abre a janela com tudo (os dados, onde é usado, a Perda, o Ajuste e o Histórico).
 */
function CartaoDoPreparo({ preparo: p, aoAbrir, aoReativar }: { preparo: PreparoComCusto; aoAbrir(a: Aberta): void; aoReativar(): void }) {
  const ativo = preparoAtivo(p);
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
          <span className="min-w-0 break-words font-semibold">{emFrase(p.nome)}</span>
          {!ativo && <span className="rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-semibold text-muted-foreground">Inativo</span>}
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
 * O preparo inteiro (aberto ao tocar no cartão): os dados, para que serve e onde é usado, e o estoque dele: Perda e
 * Ajuste (e a Entrada do que foi feito) e o histórico.
 */
function JanelaDoPreparoInteiro({ preparo: p, paraQueServe, comReceita, aoFechar }: { preparo: PreparoComCusto; paraQueServe: string; comReceita: boolean; aoFechar(): void }) {
  const { perfil } = useSessaoAdm();
  const painel = useId();
  const [aberto, setAberto] = useState<LancamentoManual | null>(null);
  const [aviso, setAviso] = useState('');
  const historico = useMovimentacoes({ alvo: 'preparo', alvoId: p.id });
  const resumo = p.resumo && (p.resumo.produzido > 0 || p.resumo.consumido > 0 || p.resumo.perdido > 0) ? p.resumo : null;
  return (
    <Janela titulo={emFrase(p.nome)} aoFechar={aoFechar} larga>
      <div className="grid gap-4 px-6 pb-6 pt-4">
        <p className="break-words text-[13px] text-muted-foreground">{paraQueServe}</p>
        {/* proposta 13c: o preparo da receita leva a ela */}
        {comReceita && podeAcessar(perfil, 'receitas') && (
          <div>
            <Button asChild variant="outline" size="sm">
              <Link to={`/adm/receitas/${p.receitaId}`}>
                <BookOpen aria-hidden />
                Ver receita
              </Link>
            </Button>
          </div>
        )}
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
          {resumo && (
            <Dado rotulo="Produzido · Consumido · Perdido" className="col-span-2">
              {numeroBR(resumo.produzido, 3)} · {numeroBR(resumo.consumido, 3)} · {numeroBR(resumo.perdido, 3)} {p.unidade}
            </Dado>
          )}
          {p.armazenamento && <Dado rotulo="Formato de armazenamento">{p.armazenamento}</Dado>}
          {p.validade && <Dado rotulo="Validade">{p.validade}</Dado>}
        </dl>
        {(p.usadoEm ?? []).length > 0 && <p className="break-words text-[13px] text-muted-foreground">Usado em: {p.usadoEm!.join(' · ')}.</p>}
        {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
        {preparoAtivo(p) && (
          <BotoesDeLancamento
            tipos={['compra', 'perda', 'ajuste']}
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
    <Janela titulo={`Excluir: ${emFrase(preparo.nome)}`} aoFechar={aoFechar}>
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
 * insumos). O custo vem das produções, da receita ou, sem elas, do registrado aqui. O Estoque Mínimo saiu em 04/11/2026
 * junto com o "Precisa produzir" (pedido da dona).
 */
function JanelaDoPreparo({ inicial, preparos, receitas, aoFechar, aoSalvar }: PropsDoFormulario) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [unidade, setUnidade] = useState<Unidade | ''>(inicial?.unidade ?? '');
  const [receitaId, setReceitaId] = useState(inicial?.receitaId ?? '');
  const [bloco, setBloco] = useState(inicial?.blocoDaReceita ?? 0);
  const [custo, setCusto] = useState(inicial ? textoDoNumero(inicial.custoUnitario) : '');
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
    const dados: DadosDoPreparo = {
      ...(inicial ? { id: inicial.id } : {}),
      nome,
      unidade: unidade as Unidade,
      ...(receitaId ? { receitaId } : {}),
      ...(receitaId && blocos.length > 1 ? { blocoDaReceita: bloco } : {}),
      ...(custoUnitario !== undefined ? { custoUnitario } : {}),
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
              {emFrase(r.titulo)}
            </option>
          ))}
        </CampoSeletor>
        {blocos.length > 1 && (
          <CampoSeletor rotulo="Preparo da receita" value={bloco} onChange={(e) => setBloco(Number(e.target.value))}>
            {blocos.map((b, i) => (
              <option key={i} value={i}>
                {emFrase(b.nome)}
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
