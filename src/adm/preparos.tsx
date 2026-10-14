import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Input } from '@/componentes/ui/input';
import { useReceitas } from '@/dados/consultas';
import { invalidarEstoque, usePreparos } from '@/dados/consultas-estoque';
import { useRepositorios } from '@/dados/contexto';
import { formatarReais, lerNumero } from '@/dominio/dinheiro';
import { validarPreparo, type DadosDoPreparo, type PreparoComCusto, type TipoDeMovimentacao } from '@/dominio/estoque';
import { UNIDADES, type Unidade } from '@/dominio/insumos';
import type { Receita } from '@/dominio/produtos';
import { emTitulo } from '@/lib/titulo';
import {
  AcoesDoEstoque,
  AvisoDeSucesso,
  CampoSeletor,
  Dado,
  Janela,
  JanelaDeMovimentacao,
  JanelaDoHistorico,
  ListaDeErros,
  mensagemDoErro,
  quantidadeComUnidade,
  RodapeDaJanela,
  semAcento,
  textoDoNumero,
} from './estoque-comum';

/** Os lançamentos de um preparo pronto: o que foi produzido, o que foi usado, o que se perdeu e o acerto da contagem. */
const LANCAMENTOS: readonly TipoDeMovimentacao[] = ['producao', 'consumo', 'perda', 'ajuste'];

type Aberta = { janela: 'novo' } | { janela: 'editar' | 'historico'; id: string } | { janela: 'lancar'; id: string; tipo: TipoDeMovimentacao } | null;

/**
 * `/adm/preparos`: os preparos prontos (o que já foi produzido e está guardado), com estoque separado do dos insumos.
 * Cadastro e edição numa janela; o saldo só muda por Produção, Consumo, Perda e Ajuste; cada item tem o seu histórico.
 */
export function Preparos() {
  const lista = usePreparos();
  const receitas = useReceitas();
  const [busca, setBusca] = useState('');
  const [aberta, setAberta] = useState<Aberta>(null);
  const [aviso, setAviso] = useState('');

  const preparos = lista.data ?? [];
  const termo = semAcento(busca.trim());
  const visiveis = preparos.filter((p) => !termo || semAcento(p.nome).includes(termo)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const doItem = aberta && 'id' in aberta ? preparos.find((p) => p.id === aberta.id) : undefined;
  const tituloDaReceita = (id: string | undefined) => (id ? receitas.data?.find((r) => r.id === id)?.titulo : undefined);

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
            <div className="relative mb-5">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
              <Input type="search" aria-label="Buscar Preparo" placeholder="Buscar Preparo" className="pl-10" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            {!visiveis.length ? (
              <p className="py-10 text-center text-muted-foreground">Nenhum Preparo Encontrado.</p>
            ) : (
              <ul aria-label="Preparos Prontos" className="grid gap-3">
                {visiveis.map((p) => (
                  <li key={p.id} className="cartao p-4 sm:p-5">
                    <p className="break-words font-semibold">{p.nome}</p>
                    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                      <Dado rotulo="Unidade de Controle">{p.unidade}</Dado>
                      <Dado rotulo={p.custoCalculado ? 'Custo Calculado' : 'Custo Registrado'}>
                        {formatarReais(p.custoAtual)} / {p.unidade}
                      </Dado>
                      <Dado rotulo="Receita de Origem">{tituloDaReceita(p.receitaId) ?? 'Sem Receita'}</Dado>
                      <Dado rotulo="Saldo">
                        <span className="font-semibold">{quantidadeComUnidade(p.saldo, p.unidade)}</span>
                      </Dado>
                      {p.armazenamento && <Dado rotulo="Armazenamento">{p.armazenamento}</Dado>}
                      {p.validade && <Dado rotulo="Validade">{p.validade}</Dado>}
                    </dl>
                    <AcoesDoEstoque
                      nome={p.nome}
                      tipos={LANCAMENTOS}
                      aoLancar={(tipo) => abrir({ janela: 'lancar', id: p.id, tipo })}
                      aoVerHistorico={() => abrir({ janela: 'historico', id: p.id })}
                      aoEditar={() => abrir({ janela: 'editar', id: p.id })}
                    />
                  </li>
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
          aoSalvar={() => concluir('Preparo Salvo.')}
        />
      )}
      {aberta?.janela === 'lancar' && doItem && (
        <JanelaDeMovimentacao alvo="preparo" item={doItem} tipo={aberta.tipo} aoFechar={() => setAberta(null)} aoLancar={() => concluir('Movimentação Lançada.')} />
      )}
      {aberta?.janela === 'historico' && doItem && <JanelaDoHistorico alvo="preparo" item={doItem} aoFechar={() => setAberta(null)} />}
    </>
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
        <Campo rotulo="Armazenamento (Opcional)" autoComplete="off" value={armazenamento} onChange={(e) => setArmazenamento(e.target.value)} />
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
