import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Seletor } from '@/componentes/ui/seletor';
import { invalidarTarefas, useEquipeDaCozinha, useTarefas } from '@/dados/consultas-cozinha';
import { useRepositorios } from '@/dados/contexto';
import type { TarefaNoQuadro } from '@/dados/repositorios-cozinha';
import { lerNumero } from '@/dominio/dinheiro';
import { converter, mesmaGrandeza, UNIDADES, type Unidade } from '@/dominio/insumos';
import { AREAS, podeAcessar } from '@/dominio/permissoes';
import {
  ESTADOS_DA_TAREFA,
  linhasBaixadas,
  tarefasDoMembro,
  tarefasPorPedido,
  tarefasPorPreparo,
  temFalta,
  validarMembro,
  type DadosDoMembro,
  type Devolucao,
  type EstadoDaTarefa,
  type MembroDaCozinha,
} from '@/dominio/tarefas';
import { emTitulo } from '@/lib/titulo';
import { AvisoDeSucesso, CampoSeletor, Janela, ListaDeErros, RodapeDaJanela, textoDoNumero } from './estoque-comum';
import {
  AvisoSemConta,
  avisoDoPedido,
  MarcaDePedidoCancelado,
  paradaPeloCancelamento,
  HistoricoDaTarefa,
  ListaDaBaixa,
  mensagemDaRegra,
  nomesDaTarefa,
  quantidadeDaEtapa,
  resumoDoPedido,
  rotuloDasUnidades,
  rotuloDoPedido,
  SeloDaTarefa,
  TabelaDaConferencia,
  Vazio,
  Visoes,
} from './tarefas-comum';

const ABAS = [
  { id: 'tarefas', nome: 'Tarefas' },
  { id: 'equipe', nome: 'Equipe' },
] as const;

/**
 * `/adm/cozinha`: a área da cozinha (quem abre é decidido em `permissoes.ts`, área `cozinha`). Tarefas: o que fazer,
 * quanto, para qual pedido, de qual etapa da receita e quem está encarregado; começar baixa o estoque uma vez só.
 * Equipe: nome, função e as tarefas de cada pessoa. Nenhuma tela daqui mostra cliente, preço ou custo.
 */
export function Cozinha() {
  const [busca, setBusca] = useSearchParams();
  const aba = busca.get('aba') === 'equipe' ? 'equipe' : 'tarefas';
  return (
    <>
      <Cabecalho titulo="Cozinha" />
      <div className="mb-4">
        <Visoes rotulo="Área da Cozinha" opcoes={ABAS} valor={aba} aoMudar={(a) => setBusca(a === 'equipe' ? { aba: 'equipe' } : {}, { replace: true })} />
      </div>
      {aba === 'equipe' ? <Equipe /> : <Tarefas />}
    </>
  );
}

const VISOES = [
  { id: 'pedido', nome: 'Por Pedido' },
  { id: 'preparo', nome: 'Por Preparo' },
] as const;

type Filtro = 'para-fazer' | 'todas' | EstadoDaTarefa;
const NOME_DO_FILTRO: Record<Filtro, string> = {
  'para-fazer': 'Para Fazer (Liberadas e em Andamento)',
  Planejada: 'Planejadas',
  Liberada: 'Liberadas',
  'Em Andamento': 'Em Andamento',
  Concluída: 'Concluídas',
  Cancelada: 'Canceladas',
  todas: 'Todas',
};
const passa = (t: TarefaNoQuadro, f: Filtro) => f === 'todas' || (f === 'para-fazer' ? t.estado === 'Liberada' || t.estado === 'Em Andamento' : t.estado === f);

type Aberta = { janela: 'iniciar' | 'concluir' | 'cancelar'; id: string } | null;

function Tarefas() {
  const tarefas = useTarefas();
  const equipe = useEquipeDaCozinha();
  const [visao, setVisao] = useState<'pedido' | 'preparo'>('pedido');
  const [filtro, setFiltro] = useState<Filtro>('para-fazer');
  const [responsavel, setResponsavel] = useState('');
  const [aberta, setAberta] = useState<Aberta>(null);
  const [aviso, setAviso] = useState('');

  if (tarefas.isLoading || equipe.isLoading) return <Carregando />;
  if (tarefas.isError || equipe.isError) return <Alerta>Não Foi Possível Carregar as Tarefas da Cozinha.</Alerta>;

  const todas = tarefas.data ?? [];
  const pessoas = equipe.data ?? [];
  const visiveis = todas.filter((t) => passa(t, filtro) && (!responsavel || (responsavel === 'sem' ? !t.responsavelId : t.responsavelId === responsavel)));
  const daJanela = aberta ? todas.find((t) => t.id === aberta.id) : undefined;
  const abrir = (janela: NonNullable<Aberta>['janela'], id: string) => {
    setAviso('');
    setAberta({ janela, id });
  };
  const concluir = (mensagem: string) => {
    setAberta(null);
    setAviso(mensagem);
  };
  const cartao = (t: TarefaNoQuadro, comPedido: boolean) => <CartaoDaTarefa key={t.id} tarefa={t} equipe={pessoas} comPedido={comPedido} aoAbrir={abrir} />;

  return (
    <>
      {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
      <div className="mb-5 grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] sm:items-center">
        <Visoes<'pedido' | 'preparo'> rotulo="Organizar as Tarefas" opcoes={VISOES} valor={visao} aoMudar={setVisao} />
        <Seletor aria-label="Situação das Tarefas" value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)}>
          {(['para-fazer', ...ESTADOS_DA_TAREFA, 'todas'] as Filtro[]).map((f) => (
            <option key={f} value={f}>
              {NOME_DO_FILTRO[f]} ({todas.filter((t) => passa(t, f)).length})
            </option>
          ))}
        </Seletor>
        <Seletor aria-label="Responsável pelas Tarefas" value={responsavel} onChange={(e) => setResponsavel(e.target.value)}>
          <option value="">Toda a Equipe</option>
          <option value="sem">Sem Responsável</option>
          {pessoas.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nome}
            </option>
          ))}
        </Seletor>
      </div>

      {!todas.length ? (
        <Vazio>Nenhuma Tarefa. As Tarefas Nascem na Produção, na Visão por Pedido.</Vazio>
      ) : !visiveis.length ? (
        <p className="py-10 text-center text-muted-foreground">Nenhuma Tarefa Nesta Situação.</p>
      ) : visao === 'pedido' ? (
        <div className="grid gap-5">
          {tarefasPorPedido(visiveis).map((g) => {
            const pedido = g.tarefas[0].pedido;
            const avisoDoGrupo = avisoDoPedido(pedido);
            return (
              <section key={g.pedidoId} aria-label={rotuloDoPedido(g.numero)}>
                <h2 className="numeros font-titulo text-lg font-semibold">{resumoDoPedido(pedido)}</h2>
                {pedido.observacoes && (
                  <p className="mt-1 break-words text-sm">
                    <span className="font-semibold">Observações: </span>
                    {pedido.observacoes}
                  </p>
                )}
                {avisoDoGrupo && (
                  <Alerta tipo="aviso" className="mb-0 mt-2">
                    {avisoDoGrupo}
                  </Alerta>
                )}
                <ul aria-label={`Tarefas: ${rotuloDoPedido(g.numero)}`} className="mt-3 grid gap-3 md:grid-cols-2">
                  {g.tarefas.map((t) => cartao(t, false))}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-5">
          {tarefasPorPreparo(visiveis).map((g) => (
            <section key={g.chave} aria-label={g.etapa}>
              <h2 className="break-words font-titulo text-lg font-semibold">{g.etapa}</h2>
              <p className="numeros text-sm text-muted-foreground">
                Total: {quantidadeDaEtapa(g.quantidade, g.unidade)} · {g.pedidos.length === 1 ? 'Pedido' : 'Pedidos'}: {g.pedidos.map((n) => rotuloDoPedido(n).replace('Pedido ', '')).join(', ')}
              </p>
              <ul aria-label={`Tarefas: ${g.etapa}`} className="mt-3 grid gap-3 md:grid-cols-2">
                {g.tarefas.map((t) => cartao(t, true))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {daJanela && aberta?.janela === 'iniciar' && (
        <JanelaDeIniciar tarefa={daJanela} aoFechar={() => setAberta(null)} aoIniciar={() => concluir('Tarefa Iniciada. O Estoque Foi Baixado.')} aoCancelarTarefa={() => abrir('cancelar', daJanela.id)} />
      )}
      {daJanela && aberta?.janela === 'concluir' && <JanelaDeConcluir tarefa={daJanela} aoFechar={() => setAberta(null)} aoConcluir={() => concluir('Tarefa Concluída.')} />}
      {daJanela && aberta?.janela === 'cancelar' && <JanelaDeCancelar tarefa={daJanela} aoFechar={() => setAberta(null)} aoCancelar={() => concluir('Tarefa Cancelada.')} />}
    </>
  );
}

interface PropsDoCartao {
  tarefa: TarefaNoQuadro;
  equipe: readonly MembroDaCozinha[];
  /** Na visão por preparo, o cartão diz de qual pedido é a tarefa. */
  comPedido: boolean;
  aoAbrir(janela: NonNullable<Aberta>['janela'], id: string): void;
}

/** Uma tarefa: o que fazer, quanto, para qual pedido, quem está encarregado, o que usa do estoque e as ações do estado. */
function CartaoDaTarefa({ tarefa: t, equipe, comPedido, aoAbrir }: PropsDoCartao) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const [historico, setHistorico] = useState(false);
  const atribuir = useMutation({ mutationFn: (membroId: string | null) => repos.tarefas.atribuir(t.id, membroId), onSuccess: () => invalidarTarefas(consultas) });
  const final = t.estado === 'Concluída' || t.estado === 'Cancelada';
  const quem = `${t.etapa}, ${rotuloDoPedido(t.pedido.numero)}`;
  // quem saiu da equipe continua aparecendo na tarefa que já era dele
  const opcoes = equipe.filter((m) => m.ativo || m.id === t.responsavelId);
  const avisoDaTarefa = comPedido ? avisoDoPedido(t.pedido) : null;

  return (
    <li aria-label={quem} className="cartao flex min-w-0 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <p className="break-words text-base font-semibold">{t.etapa}</p>
          {t.produtoNome !== t.etapa && <p className="break-words text-[13px] text-muted-foreground">{t.produtoNome}</p>}
        </div>
        <span className="flex flex-wrap items-center gap-1.5">
          {paradaPeloCancelamento(t) && <MarcaDePedidoCancelado />}
          <SeloDaTarefa estado={t.estado} />
        </span>
      </div>
      <p className="numeros text-sm">
        <span className="text-lg font-semibold">{quantidadeDaEtapa(t.quantidade, t.unidade)}</span>
        {t.unidade !== 'und' && <span className="text-muted-foreground"> · {rotuloDasUnidades(t.unidades)}</span>}
      </p>
      {comPedido && (
        <div className="text-sm">
          <p className="numeros font-semibold">{resumoDoPedido(t.pedido)}</p>
          {t.pedido.observacoes && (
            <p className="break-words">
              <span className="font-semibold">Observações: </span>
              {t.pedido.observacoes}
            </p>
          )}
        </div>
      )}
      {avisoDaTarefa && (
        <Alerta tipo="aviso" className="mb-0">
          {avisoDaTarefa}
        </Alerta>
      )}

      <CampoSeletor rotulo="Responsável" aria-label={`Responsável: ${quem}`} compacto value={t.responsavelId ?? ''} disabled={final || atribuir.isPending} onChange={(e) => atribuir.mutate(e.target.value || null)}>
        <option value="">Sem Responsável</option>
        {opcoes.map((m) => (
          <option key={m.id} value={m.id}>
            {m.nome} ({m.funcao})
          </option>
        ))}
      </CampoSeletor>
      {atribuir.isError && <Alerta className="mb-0">{mensagemDaRegra(atribuir.error, 'Não Foi Possível Mudar o Responsável.', equipe.map((m) => m.nome))}</Alerta>}

      <AvisoSemConta tarefa={t} />
      {t.conferencia && !t.semConta && (
        <div>
          <p className="sobretitulo mb-1">O que Esta Etapa Usa</p>
          <TabelaDaConferencia conferencia={t.conferencia} titulo={`O que Usa: ${quem}`} />
        </div>
      )}
      {t.baixa && (
        <div>
          <p className="sobretitulo mb-1">Baixa do Estoque</p>
          <ListaDaBaixa linhas={t.baixa.linhas} />
        </div>
      )}
      {t.producaoRegistrada && (
        <p className="numeros text-[13px] text-muted-foreground">
          Entrou em Preparos Prontos: {t.producaoRegistrada.nome}, {quantidadeDaEtapa(t.producaoRegistrada.quantidade, t.producaoRegistrada.unidade)}
        </p>
      )}
      {t.devolucao && (
        <p className="numeros break-words text-[13px] text-muted-foreground">
          Voltou ao Estoque:{' '}
          {t.devolucao.linhas.filter((l) => l.quantidade > 0).length
            ? t.devolucao.linhas
                .filter((l) => l.quantidade > 0)
                .map((l) => `${l.nome} ${quantidadeDaEtapa(l.quantidade, l.unidade)}`)
                .join('; ')
            : 'Nada'}
        </p>
      )}

      <div className="mt-auto flex flex-wrap gap-1.5">
        {t.estado === 'Planejada' && <p className="text-[13px] text-muted-foreground">Aguardando Liberação na Produção.</p>}
        {t.estado === 'Liberada' && !paradaPeloCancelamento(t) && (
          <Button size="sm" className="min-h-10" aria-label={`Iniciar: ${quem}`} onClick={() => aoAbrir('iniciar', t.id)}>
            Iniciar
          </Button>
        )}
        {t.estado === 'Em Andamento' && (
          <Button size="sm" className="min-h-10" aria-label={`Concluir: ${quem}`} onClick={() => aoAbrir('concluir', t.id)}>
            Concluir
          </Button>
        )}
        {(t.estado === 'Liberada' || t.estado === 'Em Andamento') && (
          <Button variant="outline" size="sm" className="min-h-10" aria-label={`Cancelar: ${quem}`} onClick={() => aoAbrir('cancelar', t.id)}>
            Cancelar
          </Button>
        )}
        <Button variant="ghost" size="sm" className="min-h-10" aria-expanded={historico} aria-label={`Histórico: ${quem}`} onClick={() => setHistorico((h) => !h)}>
          Histórico
        </Button>
      </div>
      {historico && <HistoricoDaTarefa tarefa={t} />}
    </li>
  );
}

/**
 * Começar a tarefa: mostra o que sai do estoque. Com tudo em estoque, confirma e baixa. Faltando, nada é baixado sem
 * decisão: seguir baixando o que existe, registrar a entrada antes ou cancelar a tarefa.
 */
function JanelaDeIniciar({ tarefa: t, aoFechar, aoIniciar, aoCancelarTarefa }: { tarefa: TarefaNoQuadro; aoFechar(): void; aoIniciar(): void; aoCancelarTarefa(): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const { perfil } = useSessaoAdm();
  const iniciar = useMutation({
    mutationFn: (comFalta: boolean) => repos.tarefas.iniciar(t.id, comFalta ? { seFaltar: 'baixar-o-que-existe' } : {}),
    onSuccess: async () => {
      await invalidarTarefas(consultas);
      aoIniciar();
    },
    // o estoque pode ter mudado desde que a tela foi lida: relê para mostrar a falta de agora
    onError: () => invalidarTarefas(consultas),
  });
  const conferencia = t.conferencia ?? { linhas: [] };
  const falta = temFalta(conferencia);
  return (
    <Janela titulo={`Iniciar: ${t.etapa}`} aoFechar={aoFechar} larga>
      <div className="grid gap-4 px-4 py-4 sm:px-6">
        <p className="numeros text-sm">
          {resumoDoPedido(t.pedido)} · <span className="font-semibold">{quantidadeDaEtapa(t.quantidade, t.unidade)}</span>
        </p>
        <AvisoSemConta tarefa={t} />
        {!t.semConta && <TabelaDaConferencia conferencia={conferencia} titulo={`Estoque para Iniciar: ${t.etapa}`} />}
        {falta ? (
          <Alerta tipo="aviso" className="mb-0">
            <p className="font-semibold">Não Há Saldo Suficiente no Estoque.</p>
            <p>Nada Foi Baixado. Escolha como Seguir.</p>
          </Alerta>
        ) : (
          !t.semConta && <p className="text-[13px] text-muted-foreground">Ao Iniciar, o Estoque É Baixado uma Vez Só.</p>
        )}
        {iniciar.isError && <Alerta className="mb-0">{mensagemDaRegra(iniciar.error, 'Não Foi Possível Iniciar a Tarefa.', nomesDaTarefa(t))}</Alerta>}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
          <Button variant="ghost" onClick={aoFechar}>
            Voltar
          </Button>
          {falta ? (
            <>
              <Button variant="ghost" onClick={aoCancelarTarefa}>
                Cancelar Tarefa
              </Button>
              {podeAcessar(perfil, 'insumos') ? (
                <Button asChild variant="outline">
                  <Link to={AREAS.insumos}>Registrar Entrada Primeiro</Link>
                </Button>
              ) : (
                <p className="self-center text-[13px] text-muted-foreground">Para Registrar a Entrada, Fale com Quem Cuida do Estoque.</p>
              )}
              <Button disabled={iniciar.isPending} onClick={() => iniciar.mutate(true)}>
                Prosseguir Baixando o que Existe
              </Button>
            </>
          ) : (
            <Button disabled={iniciar.isPending} onClick={() => iniciar.mutate(false)}>
              {t.semConta ? 'Iniciar' : 'Iniciar e Baixar o Estoque'}
            </Button>
          )}
        </div>
      </div>
    </Janela>
  );
}

/** Concluir a tarefa. Se a etapa tem um Preparo Pronto cadastrado, dá para registrar o que foi produzido (uma vez só). */
function JanelaDeConcluir({ tarefa: t, aoFechar, aoConcluir }: { tarefa: TarefaNoQuadro; aoFechar(): void; aoConcluir(): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const preparo = t.preparoDaEtapa;
  const combina = preparo !== undefined && mesmaGrandeza(t.unidade, preparo.unidade);
  // REGRA PENDENTE: quando guardar a etapa em Preparos Prontos. Por ora vem marcado nas etapas internas e desmarcado na montagem.
  const [guardar, setGuardar] = useState(preparo !== undefined && !t.principal);
  const [quantidade, setQuantidade] = useState(preparo && combina ? textoDoNumero(Number(converter(t.quantidade, t.unidade, preparo.unidade).toFixed(3))) : '');
  const [unidade, setUnidade] = useState<Unidade>(preparo?.unidade ?? 'g');
  const [erro, setErro] = useState('');
  const concluir = useMutation({
    mutationFn: (dados?: { quantidade: number; unidade: Unidade }) => repos.tarefas.concluir(t.id, dados ? { preparo: dados } : {}),
    onSuccess: async () => {
      await invalidarTarefas(consultas);
      aoConcluir();
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (concluir.isPending) return;
    setErro('');
    if (!preparo || !guardar) return concluir.mutate(undefined);
    const numero = lerNumero(quantidade);
    if (numero === null || !(numero > 0)) return setErro('Informe a Quantidade Produzida.');
    concluir.mutate({ quantidade: numero, unidade });
  }

  const mensagem = erro || (concluir.isError ? mensagemDaRegra(concluir.error, 'Não Foi Possível Concluir a Tarefa.', nomesDaTarefa(t)) : '');
  return (
    <Janela titulo={`Concluir: ${t.etapa}`} aoFechar={aoFechar}>
      <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4">
        <p className="numeros text-sm">
          {resumoDoPedido(t.pedido)} · <span className="font-semibold">{quantidadeDaEtapa(t.quantidade, t.unidade)}</span>
        </p>
        <p className="text-[13px] text-muted-foreground">Concluir Não Baixa o Estoque de Novo.</p>
        {preparo && (
          <>
            <label className="flex items-start gap-2.5 text-sm">
              <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-primary" checked={guardar} onChange={(e) => setGuardar(e.target.checked)} />
              <span className="min-w-0 break-words">Registrar em Preparos Prontos: {preparo.nome}</span>
            </label>
            {guardar && (
              <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
                <Campo rotulo="Quantidade Produzida" inputMode="decimal" autoComplete="off" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
                <CampoSeletor rotulo="Unidade" value={unidade} onChange={(e) => setUnidade(e.target.value as Unidade)}>
                  {UNIDADES.filter((u) => mesmaGrandeza(u, preparo.unidade)).map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </CampoSeletor>
              </div>
            )}
          </>
        )}
        {mensagem && <Alerta className="mb-0">{mensagem}</Alerta>}
        <RodapeDaJanela aoCancelar={aoFechar} acao={concluir.isPending ? 'Concluindo…' : 'Concluir Tarefa'} ocupado={concluir.isPending} />
      </form>
    </Janela>
  );
}

/**
 * Cancelar a tarefa. Antes da baixa, é só confirmar. Depois da baixa, nada volta sozinho: quem cancela diz o nome e,
 * item por item, quanto volta ao estoque (zero se foi usado ou perdido). Tudo fica no histórico.
 */
function JanelaDeCancelar({ tarefa: t, aoFechar, aoCancelar }: { tarefa: TarefaNoQuadro; aoFechar(): void; aoCancelar(): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const baixadas = linhasBaixadas(t);
  const [voltas, setVoltas] = useState<Record<string, string>>({});
  const [responsavel, setResponsavel] = useState('');
  const [motivo, setMotivo] = useState('');
  const [erros, setErros] = useState<string[]>([]);
  const cancelar = useMutation({
    mutationFn: (devolucoes: Devolucao[] | undefined) => repos.tarefas.cancelar(t.id, { responsavel, motivo, ...(devolucoes ? { devolucoes } : {}) }),
    onSuccess: async () => {
      await invalidarTarefas(consultas);
      aoCancelar();
    },
  });
  const chave = (l: { alvo: string; alvoId: string | null }) => `${l.alvo}|${l.alvoId}`;

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (cancelar.isPending) return;
    if (!baixadas.length) return cancelar.mutate(undefined);
    const recusas: string[] = [];
    if (!responsavel.trim()) recusas.push('Informe o Nome de Quem Está Cancelando a Tarefa.');
    const devolucoes = baixadas.map((l): Devolucao => {
      const numero = lerNumero(voltas[chave(l)] ?? '');
      if (numero === null || numero < 0) recusas.push(`Informe Quanto Volta ao Estoque: ${l.nome} (Pode Ser Zero).`);
      else if (numero > l.baixado + 1e-9) recusas.push(`${l.nome}: Não Pode Voltar Mais do que Saiu (${quantidadeDaEtapa(l.baixado, l.unidade)}).`);
      return { alvo: l.alvo, alvoId: l.alvoId!, quantidade: numero ?? 0, unidade: l.unidade };
    });
    setErros(recusas);
    if (!recusas.length) cancelar.mutate(devolucoes);
  }

  const mensagens = erros.length ? erros : cancelar.isError ? [mensagemDaRegra(cancelar.error, 'Não Foi Possível Cancelar a Tarefa.', nomesDaTarefa(t))] : [];
  return (
    <Janela titulo={`Cancelar: ${t.etapa}`} aoFechar={aoFechar} larga={baixadas.length > 0}>
      <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4">
        <p className="numeros text-sm">
          {resumoDoPedido(t.pedido)} · <span className="font-semibold">{quantidadeDaEtapa(t.quantidade, t.unidade)}</span>
        </p>
        {baixadas.length > 0 ? (
          <>
            <Alerta tipo="aviso" className="mb-0">
              <p className="font-semibold">O Estoque Desta Tarefa Já Foi Baixado.</p>
              <p>Nada Volta Sozinho. Informe Quanto Volta de Cada Item: Zero se Foi Usado ou Perdido.</p>
            </Alerta>
            <ul aria-label="Devolução ao Estoque" className="grid gap-3">
              {baixadas.map((l) => (
                <li key={chave(l)}>
                  <Campo
                    rotulo={`Volta ao Estoque: ${l.nome} (${l.unidade})`}
                    inputMode="decimal"
                    autoComplete="off"
                    value={voltas[chave(l)] ?? ''}
                    onChange={(e) => setVoltas((v) => ({ ...v, [chave(l)]: e.target.value }))}
                  />
                  <p className="numeros mt-1 text-[13px] text-muted-foreground">Baixado: {quantidadeDaEtapa(l.baixado, l.unidade)}</p>
                </li>
              ))}
            </ul>
            <Campo rotulo="Responsável pelo Cancelamento" autoComplete="off" value={responsavel} onChange={(e) => setResponsavel(e.target.value)} />
          </>
        ) : (
          <p className="text-[13px] text-muted-foreground">O Estoque Desta Tarefa Ainda Não Foi Baixado: Nada Muda no Estoque.</p>
        )}
        <Campo rotulo="Motivo (Opcional)" autoComplete="off" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        <ListaDeErros erros={mensagens} />
        <div className="sticky bottom-0 z-10 -mx-6 flex flex-col-reverse gap-2 border-t border-border/60 bg-card px-6 py-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" onClick={aoFechar}>
            Voltar
          </Button>
          <Button type="submit" variant="destructive" disabled={cancelar.isPending}>
            {cancelar.isPending ? 'Cancelando…' : 'Cancelar Tarefa'}
          </Button>
        </div>
      </form>
    </Janela>
  );
}

type JanelaDaEquipe = { janela: 'nova' } | { janela: 'editar'; id: string } | null;

/** A equipe da cozinha: nome, função e as tarefas em curso de cada pessoa (com o pedido de cada uma). */
function Equipe() {
  const equipe = useEquipeDaCozinha();
  const tarefas = useTarefas();
  const [aberta, setAberta] = useState<JanelaDaEquipe>(null);
  const [aviso, setAviso] = useState('');

  if (equipe.isLoading || tarefas.isLoading) return <Carregando />;
  if (equipe.isError || tarefas.isError) return <Alerta>Não Foi Possível Carregar a Equipe.</Alerta>;
  const pessoas = [...(equipe.data ?? [])].sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const emEdicao = aberta?.janela === 'editar' ? pessoas.find((m) => m.id === aberta.id) : undefined;

  return (
    <>
      {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
      <div className="mb-4 flex justify-end">
        <Button
          onClick={() => {
            setAviso('');
            setAberta({ janela: 'nova' });
          }}
        >
          <Plus aria-hidden />
          Nova Pessoa
        </Button>
      </div>
      {!pessoas.length ? (
        <Vazio>Nenhuma Pessoa na Equipe.</Vazio>
      ) : (
        <ul aria-label="Equipe da Cozinha" className="grid gap-3 md:grid-cols-2">
          {pessoas.map((m) => {
            const dela = tarefasDoMembro(tarefas.data ?? [], m.id);
            return (
              <li key={m.id} aria-label={m.nome} className="cartao flex min-w-0 flex-col gap-2 p-4">
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  <div className="min-w-0">
                    <p className="break-words font-semibold">{m.nome}</p>
                    <p className="break-words text-sm text-muted-foreground">{m.funcao}</p>
                  </div>
                  {!m.ativo && <span className="rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-semibold text-muted-foreground">Fora da Equipe</span>}
                </div>
                <div>
                  <p className="sobretitulo mb-1">Tarefas Atribuídas</p>
                  {!dela.length ? (
                    <p className="text-[13px] text-muted-foreground">Nenhuma Tarefa em Curso.</p>
                  ) : (
                    <ul aria-label={`Tarefas de ${m.nome}`} className="grid gap-1 text-sm">
                      {dela.map((t) => (
                        <li key={t.id} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 border-t border-border/60 pt-1 first:border-t-0">
                          <span className="numeros min-w-0 break-words">
                            {t.etapa} · {rotuloDoPedido(t.pedido.numero)} · {quantidadeDaEtapa(t.quantidade, t.unidade)}
                          </span>
                          <SeloDaTarefa estado={t.estado} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="mt-auto">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Editar: ${m.nome}`}
                    onClick={() => {
                      setAviso('');
                      setAberta({ janela: 'editar', id: m.id });
                    }}
                  >
                    Editar
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {(aberta?.janela === 'nova' || emEdicao) && (
        <JanelaDaPessoa
          inicial={emEdicao}
          aoFechar={() => setAberta(null)}
          aoSalvar={() => {
            setAberta(null);
            setAviso('Pessoa Salva.');
          }}
        />
      )}
    </>
  );
}

function JanelaDaPessoa({ inicial, aoFechar, aoSalvar }: { inicial?: MembroDaCozinha; aoFechar(): void; aoSalvar(): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [funcao, setFuncao] = useState(inicial?.funcao ?? '');
  const [ativo, setAtivo] = useState(inicial?.ativo ?? true);
  const [erros, setErros] = useState<string[]>([]);
  const salvar = useMutation({
    mutationFn: (dados: DadosDoMembro) => repos.equipeDaCozinha.salvar(dados),
    onSuccess: async () => {
      await invalidarTarefas(consultas);
      aoSalvar();
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (salvar.isPending) return;
    const dados: DadosDoMembro = { ...(inicial ? { id: inicial.id } : {}), nome, funcao, ativo };
    const recusas = validarMembro(dados).map((m) => emTitulo(m));
    setErros(recusas);
    if (!recusas.length) salvar.mutate(dados);
  }

  const mensagens = erros.length ? erros : salvar.isError ? [mensagemDaRegra(salvar.error, 'Não Foi Possível Salvar a Pessoa.')] : [];
  return (
    <Janela titulo={inicial ? 'Editar Pessoa' : 'Nova Pessoa'} aoFechar={aoFechar}>
      <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4">
        <Campo rotulo="Nome" autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} />
        <Campo rotulo="Função" autoComplete="off" value={funcao} onChange={(e) => setFuncao(e.target.value)} />
        {inicial && (
          <label className="flex items-center gap-2.5 text-sm">
            <input type="checkbox" className="h-5 w-5 shrink-0 accent-primary" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
            Na Equipe (Pode Receber Tarefas)
          </label>
        )}
        <ListaDeErros erros={mensagens} />
        <RodapeDaJanela aoCancelar={aoFechar} acao={salvar.isPending ? 'Salvando…' : 'Salvar'} ocupado={salvar.isPending} />
      </form>
    </Janela>
  );
}
