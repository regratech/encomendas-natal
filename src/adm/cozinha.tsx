import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { QuadroDeComandas } from '@/cozinha/comandas';
import { invalidarTarefas, useEquipeDaCozinha, useTarefas } from '@/dados/consultas-cozinha';
import { useRepositorios } from '@/dados/contexto';
import { tarefasDoMembro, validarMembro, type DadosDoMembro, type MembroDaCozinha } from '@/dominio/tarefas';
import { emTitulo } from '@/lib/titulo';
import { AbasDaProducao } from './abas-da-producao';
import { AvisoDeSucesso, Janela, ListaDeErros, RodapeDaJanela } from './estoque-comum';
import { mensagemDaRegra, quantidadeDaEtapa, rotuloDoPedido, SeloDaTarefa, Vazio, Visoes } from './tarefas-comum';

const ABAS = [
  { id: 'comandas', nome: 'Comandas' },
  { id: 'equipe', nome: 'Equipe' },
] as const;

/**
 * `/adm/cozinha` (Produção › Cozinha): as mesmas comandas da tela própria da cozinha (`/cozinha`), dentro do ADM, com
 * o que só o administrador vê: o atalho para registrar a entrada no estoque e a Equipe da cozinha (nome e função),
 * que fica só aqui. O histórico de cada tarefa continua guardado nos dados (não aparece mais na comanda, pedido de
 * 14/10/2026). Nenhuma tela daqui mostra cliente além do primeiro nome, preço ou custo.
 */
export function Cozinha() {
  const [busca, setBusca] = useSearchParams();
  const aba = busca.get('aba') === 'equipe' ? 'equipe' : 'comandas';
  return (
    <>
      <AbasDaProducao />
      <Cabecalho titulo="Cozinha" />
      {!busca.has('pedido') && (
        <div className="mb-4">
          <Visoes rotulo="Área da Cozinha" opcoes={ABAS} valor={aba} aoMudar={(a) => setBusca(a === 'equipe' ? { aba: 'equipe' } : {}, { replace: true })} />
        </div>
      )}
      {aba === 'equipe' ? <Equipe /> : <QuadroDeComandas modo="adm" />}
    </>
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
