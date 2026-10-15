import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PackageCheck, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Input } from '@/componentes/ui/input';
import { useReceitas } from '@/dados/consultas';
import { invalidarEstoque, usePreparos } from '@/dados/consultas-estoque';
import { useRepositorios } from '@/dados/contexto';
import { formatarReais, lerNumero } from '@/dominio/dinheiro';
import { preparoAtivo, validarPreparo, type DadosDoPreparo, type PreparoComCusto } from '@/dominio/estoque';
import { mesmaGrandeza, UNIDADES, type Unidade } from '@/dominio/insumos';
import type { Receita } from '@/dominio/produtos';
import { emTitulo } from '@/lib/titulo';
import { AvisoDeSucesso, CampoSeletor, Dado, Janela, ListaDeErros, mensagemDoErro, quantidadeComUnidade, RodapeDaJanela, semAcento, textoDoNumero } from './estoque-comum';

type Aberta = { janela: 'novo' } | { janela: 'editar' | 'excluir' | 'pronto'; id: string } | null;

/**
 * `/adm/preparos`: os preparos prontos (o que já foi produzido e está guardado), com estoque separado do dos insumos.
 * As ações são Registrar Pronto, Editar e Excluir. O saldo muda pela cozinha (a etapa que usa o preparo o desconta; a
 * etapa que o produz o registra) e por "Registrar Pronto" (pedido da dona de 14/10/2026): o preparo feito antes, sem
 * usar agora numa receita, entra no estoque por uma movimentação de produção, uma vez só. O cartão diz para que ele
 * serve ("Receita: Torta de Maçã · Preparo Pronto: Recheio") ou que é independente, sem receita. Excluir só vale para
 * o preparo nunca usado; o usado pode ser desativado (e reativado depois).
 */
export function Preparos() {
  const lista = usePreparos();
  const receitas = useReceitas();
  const [busca, setBusca] = useState('');
  const [aberta, setAberta] = useState<Aberta>(null);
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
    if (!p.receitaId) return 'Sem Receita · Preparo Pronto Independente';
    if (!receita) return `Preparo Pronto: ${p.nome}`;
    const doBloco = receita.blocos.length > 1 ? receita.blocos[p.blocoDaReceita ?? 0]?.nome : undefined;
    return `Receita: ${receita.titulo} · Preparo Pronto: ${doBloco ?? p.nome}`;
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
        titulo="Preparos Prontos"
        acao={
          <Button onClick={() => abrir({ janela: 'novo' })}>
            <Plus aria-hidden />
            Novo Preparo
          </Button>
        }
      />
      {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
      {lista.isError && <Alerta>Não Foi Possível Carregar os Preparos Prontos.</Alerta>}
      {lista.isLoading && <Carregando />}
      {lista.data &&
        (!preparos.length ? (
          <p className="cartao p-5 text-muted-foreground">Nenhum Preparo Pronto Cadastrado.</p>
        ) : (
          <>
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
              <Input type="search" aria-label="Buscar Preparo" placeholder="Buscar Preparo" className="pl-10" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            <p className="mb-5 text-[13px] text-muted-foreground">O Saldo Muda Sozinho: a Cozinha Desconta o que Usa e Registra o que Produz.</p>
            {!visiveis.length ? (
              <p className="py-10 text-center text-muted-foreground">Nenhum Preparo Encontrado.</p>
            ) : (
              <ul aria-label="Preparos Prontos" className="grid gap-3">
                {visiveis.map((p) => {
                  const ativo = preparoAtivo(p);
                  return (
                    <li key={p.id} aria-label={p.nome} className="cartao p-4 sm:p-5">
                      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                        <div className="min-w-0">
                          <p className="break-words font-semibold">{p.nome}</p>
                          <p className="mt-0.5 break-words text-[13px] text-muted-foreground">{paraQueServe(p)}</p>
                        </div>
                        {!ativo && <span className="rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-semibold text-muted-foreground">Inativo</span>}
                      </div>
                      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                        <Dado rotulo="Unidade de Controle">{p.unidade}</Dado>
                        <Dado rotulo={p.custoCalculado ? 'Custo Calculado' : 'Custo Registrado'}>
                          {formatarReais(p.custoAtual)} / {p.unidade}
                        </Dado>
                        <Dado rotulo="Saldo">
                          <span className="font-semibold">{quantidadeComUnidade(p.saldo, p.unidade)}</span>
                        </Dado>
                        {p.armazenamento && <Dado rotulo="Formato de Armazenamento">{p.armazenamento}</Dado>}
                        {p.validade && <Dado rotulo="Validade">{p.validade}</Dado>}
                      </dl>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {ativo && (
                          <Button size="sm" aria-label={`Registrar Pronto: ${p.nome}`} onClick={() => abrir({ janela: 'pronto', id: p.id })}>
                            <PackageCheck aria-hidden />
                            Registrar Pronto
                          </Button>
                        )}
                        <Button variant="outline" size="sm" aria-label={`Editar: ${p.nome}`} onClick={() => abrir({ janela: 'editar', id: p.id })}>
                          <Pencil aria-hidden />
                          Editar
                        </Button>
                        <Button variant="ghost" size="sm" aria-label={`Excluir: ${p.nome}`} onClick={() => abrir({ janela: 'excluir', id: p.id })}>
                          <Trash2 aria-hidden />
                          Excluir
                        </Button>
                        {!ativo && <BotaoReativar preparo={p} aoReativar={() => concluir('Preparo Reativado.')} />}
                      </div>
                    </li>
                  );
                })}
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
          aoSalvar={() => concluir('Preparo Salvo.')}
        />
      )}
      {aberta?.janela === 'pronto' && doItem && <JanelaDePronto preparo={doItem} aoFechar={() => setAberta(null)} aoRegistrar={() => concluir('Quantidade Registrada em Preparos Prontos.')} />}
      {aberta?.janela === 'excluir' && doItem && <JanelaDeExcluir preparo={doItem} aoFechar={() => setAberta(null)} aoConcluir={concluir} />}
    </>
  );
}

/**
 * "Registrar Pronto": o preparo feito agora fica guardado, sem ser usado numa receita. Lança uma movimentação de
 * produção (a chave da operação nasce quando a janela abre: clicar duas vezes, ou tentar de novo depois de uma falha,
 * nunca registra duas vezes). A quantidade pode vir em outra unidade da mesma medida.
 */
function JanelaDePronto({ preparo, aoFechar, aoRegistrar }: { preparo: PreparoComCusto; aoFechar(): void; aoRegistrar(): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const [chaveDaOperacao] = useState(() => `pronto:${preparo.id}:${globalThis.crypto.randomUUID()}`);
  const [quantidade, setQuantidade] = useState('');
  const [unidade, setUnidade] = useState<Unidade>(preparo.unidade);
  const [responsavel, setResponsavel] = useState('');
  const registrar = useMutation({
    mutationFn: () =>
      repos.estoque.lancar({
        alvo: 'preparo',
        alvoId: preparo.id,
        tipo: 'producao',
        quantidade: lerNumero(quantidade) ?? Number.NaN,
        unidade,
        chaveDaOperacao,
        ...(responsavel.trim() ? { responsavel: responsavel.trim() } : {}),
        observacao: 'Preparo pronto registrado, sem uso numa receita.',
      }),
    onSuccess: async () => {
      await invalidarEstoque(consultas);
      aoRegistrar();
    },
  });
  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!registrar.isPending) registrar.mutate();
  }
  return (
    <Janela titulo={`Registrar Pronto: ${preparo.nome}`} aoFechar={aoFechar}>
      <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4">
        <dl>
          <Dado rotulo="Saldo Atual">{quantidadeComUnidade(preparo.saldo, preparo.unidade)}</Dado>
        </dl>
        <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
          <Campo rotulo="Quantidade Pronta" inputMode="decimal" autoComplete="off" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
          <CampoSeletor rotulo="Unidade" value={unidade} onChange={(e) => setUnidade(e.target.value as Unidade)}>
            {UNIDADES.filter((u) => mesmaGrandeza(u, preparo.unidade)).map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </CampoSeletor>
        </div>
        <Campo rotulo="Responsável (Opcional)" autoComplete="off" value={responsavel} onChange={(e) => setResponsavel(e.target.value)} />
        {registrar.isError && <Alerta className="mb-0">{mensagemDoErro(registrar.error, 'Não Foi Possível Registrar.')}</Alerta>}
        <RodapeDaJanela aoCancelar={aoFechar} acao={registrar.isPending ? 'Registrando…' : 'Registrar'} ocupado={registrar.isPending} />
      </form>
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
      aoConcluir(emUso ? 'Preparo Desativado.' : 'Preparo Excluído.');
    },
  });
  return (
    <Janela titulo={`Excluir: ${preparo.nome}`} aoFechar={aoFechar}>
      <div className="grid gap-4 px-6 pt-4">
        {emUso ? (
          <Alerta tipo="aviso" className="mb-0">
            <p className="font-semibold">Este Preparo Não Pode Ser Excluído.</p>
            <ul className="mt-1 grid gap-0.5">
              {preparo.usos.map((u) => (
                <li key={u}>{emTitulo(u, titulos)}</li>
              ))}
            </ul>
            <p className="mt-2">
              {ativo
                ? 'Você Pode Desativar: Ele Sai das Receitas Novas e da Cozinha, e o Histórico Fica Guardado.'
                : 'Ele Já Está Desativado: o Histórico Fica Guardado.'}
            </p>
          </Alerta>
        ) : (
          <p className="text-sm">O Preparo Será Excluído de Vez. Ele Nunca Foi Usado, Então Nenhum Histórico se Perde.</p>
        )}
        {agir.isError && <Alerta className="mb-0">{mensagemDoErro(agir.error, 'Não Foi Possível Excluir o Preparo.')}</Alerta>}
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
 * Cadastro e edição de um preparo pronto. A receita de origem é opcional; numa receita da planilha com mais de um
 * preparo, escolhe-se qual deles. O custo vem da receita quando dá para calcular; senão, vale o registrado aqui.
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
    const recusas = validarPreparo(dados, preparos).map((m) => emTitulo(m));
    setErros(recusas);
    if (!recusas.length) salvar.mutate(dados);
  }

  const mensagens = erros.length ? erros : salvar.isError ? [mensagemDoErro(salvar.error, 'Não Foi Possível Salvar o Preparo.')] : [];
  return (
    <Janela titulo={inicial ? 'Editar Preparo' : 'Novo Preparo'} aoFechar={aoFechar}>
      <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4">
        <Campo rotulo="Nome" autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} />
        <CampoSeletor rotulo="Unidade de Controle" value={unidade} onChange={(e) => setUnidade(e.target.value as Unidade | '')}>
          <option value="">Escolha</option>
          {UNIDADES.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </CampoSeletor>
        <CampoSeletor
          rotulo="Receita de Origem (Opcional)"
          value={receitaId}
          onChange={(e) => {
            setReceitaId(e.target.value);
            setBloco(0);
          }}
        >
          <option value="">Sem Receita</option>
          {ordenadas.map((r) => (
            <option key={r.id} value={r.id}>
              {r.titulo}
            </option>
          ))}
        </CampoSeletor>
        {blocos.length > 1 && (
          <CampoSeletor rotulo="Preparo da Receita" value={bloco} onChange={(e) => setBloco(Number(e.target.value))}>
            {blocos.map((b, i) => (
              <option key={i} value={i}>
                {b.nome}
              </option>
            ))}
          </CampoSeletor>
        )}
        {inicial?.custoCalculado && (
          <dl>
            <Dado rotulo="Custo Calculado">
              {formatarReais(inicial.custoAtual)} / {inicial.unidade}
            </Dado>
          </dl>
        )}
        <Campo rotulo="Custo Registrado (R$)" inputMode="decimal" autoComplete="off" value={custo} onChange={(e) => setCusto(e.target.value)} />
        <Campo rotulo="Formato de Armazenamento (Opcional)" autoComplete="off" value={armazenamento} onChange={(e) => setArmazenamento(e.target.value)} />
        <Campo rotulo="Validade (Opcional)" autoComplete="off" value={validade} onChange={(e) => setValidade(e.target.value)} />
        {inicial && (
          <dl>
            <Dado rotulo="Saldo em Estoque">{quantidadeComUnidade(inicial.saldo, inicial.unidade)}</Dado>
          </dl>
        )}
        <ListaDeErros erros={mensagens} />
        <RodapeDaJanela aoCancelar={aoFechar} acao={salvar.isPending ? 'Salvando…' : 'Salvar'} ocupado={salvar.isPending} />
      </form>
    </Janela>
  );
}
