import { Bike } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CAMINHO_DOS_ENTREGADORES } from '@/adm/usuarios';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Label } from '@/componentes/ui/label';
import { Seletor } from '@/componentes/ui/seletor';
import { useVeiculos } from '@/dados/consultas';
import { useAtribuirEntrega, useEntregadores } from '@/dados/consultas-entregas';
import {
  APLICATIVOS_DE_ENTREGA,
  atribuicaoLida,
  MAXIMO_DAS_OBSERVACOES_DA_ENTREGA,
  MODALIDADES_DE_ENTREGA,
  NOME_DA_MODALIDADE,
  rotuloDaAtribuicao,
  type ModalidadeDeEntrega,
  type NovaAtribuicao,
} from '@/dominio/atribuicao';
import { NOME_DO_TIPO_DE_VEICULO, NOME_DO_VINCULO, TIPOS_DE_VEICULO, type EntregadorNaTela, type TipoDeVeiculo } from '@/dominio/entregadores';
import { ErroDeAcesso } from '@/dominio/erros';
import { numeroDoPedido, type Pedido } from '@/dominio/pedidos';
import { MENSAGEM_VEICULO_SEM_TIPO, rotuloDoVeiculo, veiculosDoTipo, type Veiculo } from '@/dominio/veiculos';
import { cn } from '@/lib/utils';

const OUTRO = 'Outro';
const LINK = 'font-medium text-primary-forte underline-offset-4 hover:underline';

function Formulario({ pedido: p, aoFechar }: { pedido: Pedido; aoFechar(): void }) {
  const cadastro = useEntregadores();
  const veiculos = useVeiculos();
  const atribuir = useAtribuirEntrega();
  // o carro e a moto do buffet de antes abrem como Entregador Particular, já com o tipo
  const a = atribuicaoLida(p.atribuicao);
  const [modalidade, setModalidade] = useState<ModalidadeDeEntrega | ''>(a?.modalidade ?? '');
  const [entregadorId, setEntregadorId] = useState(a?.modalidade === 'entregador' ? (a.entregadorId ?? '') : '');
  const [tipo, setTipo] = useState<TipoDeVeiculo | ''>(a?.modalidade === 'entregador' ? (a.tipoDeVeiculo ?? '') : '');
  const daLista = a?.modalidade === 'aplicativo' && (APLICATIVOS_DE_ENTREGA as readonly string[]).includes(a.aplicativo);
  const [aplicativo, setAplicativo] = useState<string>(a?.modalidade !== 'aplicativo' ? APLICATIVOS_DE_ENTREGA[0] : daLista ? a.aplicativo : OUTRO);
  const [outroAplicativo, setOutroAplicativo] = useState(a?.modalidade === 'aplicativo' && !daLista ? a.aplicativo : '');
  const [observacoes, setObservacoes] = useState(a?.modalidade === 'aplicativo' ? (a.observacoes ?? '') : '');
  const [veiculoId, setVeiculoId] = useState(p.veiculoId ?? '');
  const [erro, setErro] = useState('');

  // só os ativos; o que já leva este pedido continua na lista mesmo desativado (para aparecer escolhido)
  const entregadores = (cadastro.data ?? []).filter((e: EntregadorNaTela) => e.ativo || e.id === entregadorId);
  const todosOsVeiculos: Veiculo[] = veiculos.data ?? [];
  // só os veículos com o tipo (o sem tipo não aparece até ganhar o tipo em Veículos)
  const doTipo = tipo ? veiculosDoTipo(todosOsVeiculos, tipo) : todosOsVeiculos.filter((v) => v.tipo);
  const veiculoRemovido = !!veiculoId && !!veiculos.data && !todosOsVeiculos.some((v) => v.id === veiculoId);
  const veiculoSemTipo = !!veiculoId && todosOsVeiculos.some((v) => v.id === veiculoId && !v.tipo);
  const veiculoDeOutroTipo = !!veiculoId && !veiculoRemovido && !veiculoSemTipo && !doTipo.some((v) => v.id === veiculoId);

  function escolherEntregador(id: string) {
    setEntregadorId(id);
    setErro('');
    // o tipo de costume do entregador já vem escolhido (dá para trocar)
    const habitual = entregadores.find((e) => e.id === id)?.tipoDeVeiculo;
    if (!tipo && habitual) setTipo(habitual);
  }

  function nova(): NovaAtribuicao | string {
    if (modalidade === '') return null;
    if (modalidade === 'entregador') {
      if (!entregadorId) return 'Escolha o Entregador.';
      if (!tipo) return 'Escolha o Tipo de Veículo: Moto ou Carro.';
      if (veiculoSemTipo) return MENSAGEM_VEICULO_SEM_TIPO;
      if (veiculoDeOutroTipo) return 'O Veículo Não É do Tipo Escolhido.';
      // o veículo removido do cadastro continua no pedido se ninguém trocar
      return { modalidade, entregadorId, tipoDeVeiculo: tipo, veiculoId: veiculoRemovido ? undefined : veiculoId || null };
    }
    const nome = aplicativo === OUTRO ? outroAplicativo.trim() : aplicativo;
    return nome ? { modalidade, aplicativo: nome, observacoes: observacoes.trim() } : 'Informe o Nome do Aplicativo.';
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    const atribuicao = nova();
    if (typeof atribuicao === 'string') return setErro(atribuicao);
    setErro('');
    atribuir.mutate({ id: p.id, atribuicao }, { onSuccess: aoFechar });
  }

  return (
    <form onSubmit={enviar} noValidate className="grid gap-4">
      <div className="space-y-1.5">
        <Label htmlFor="modalidade-da-entrega">Modalidade</Label>
        <Seletor
          id="modalidade-da-entrega"
          value={modalidade}
          onChange={(e) => {
            setModalidade(e.target.value as ModalidadeDeEntrega | '');
            setErro('');
          }}
        >
          <option value="">Sem Atribuição</option>
          {MODALIDADES_DE_ENTREGA.map((m) => (
            <option key={m} value={m}>
              {NOME_DA_MODALIDADE[m]}
            </option>
          ))}
        </Seletor>
      </div>

      {modalidade === 'entregador' && (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="entregador-da-entrega">Entregador</Label>
            <Seletor id="entregador-da-entrega" value={entregadorId} disabled={cadastro.isLoading} onChange={(e) => escolherEntregador(e.target.value)}>
              <option value="">Escolha o Entregador</option>
              {entregadores.map((m) => (
                <option key={m.id} value={m.id}>
                  {`${m.nome} · ${NOME_DO_VINCULO[m.vinculo]}${m.ativo ? '' : ' (Desativado)'}`}
                </option>
              ))}
            </Seletor>
            {cadastro.isError && <p className="text-[13px] text-destructive">Não Foi Possível Carregar os Entregadores.</p>}
            {cadastro.data && entregadores.length === 0 && (
              <p className="text-[13px] text-muted-foreground">
                Nenhum Entregador Cadastrado. Cadastre em{' '}
                <Link to={CAMINHO_DOS_ENTREGADORES} onClick={aoFechar} className={LINK}>
                  Configurações, Acessos da Equipe
                </Link>
                .
              </p>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="tipo-de-veiculo-da-entrega">Tipo de Veículo</Label>
              <Seletor id="tipo-de-veiculo-da-entrega" value={tipo} onChange={(e) => (setTipo(e.target.value as TipoDeVeiculo | ''), setErro(''))}>
                <option value="">Escolha Moto ou Carro</option>
                {TIPOS_DE_VEICULO.map((t) => (
                  <option key={t} value={t}>
                    {NOME_DO_TIPO_DE_VEICULO[t]}
                  </option>
                ))}
              </Seletor>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="veiculo-da-entrega">Veículo (Opcional)</Label>
              <Seletor id="veiculo-da-entrega" value={veiculoId} disabled={veiculos.isLoading} onChange={(e) => (setVeiculoId(e.target.value), setErro(''))}>
                <option value="">Sem Veículo do Cadastro</option>
                {(veiculoRemovido || veiculoSemTipo || veiculoDeOutroTipo) && (
                  <option value={veiculoId} disabled>
                    {veiculoRemovido ? 'Veículo Removido' : veiculoSemTipo ? 'Veículo sem Tipo' : 'Veículo de Outro Tipo'}
                  </option>
                )}
                {doTipo.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.motorista ? `${rotuloDoVeiculo(v)} · ${v.motorista}` : rotuloDoVeiculo(v)}
                  </option>
                ))}
              </Seletor>
            </div>
          </div>
          {veiculos.data && todosOsVeiculos.length > 0 && doTipo.length === 0 && (
            <p className="-mt-2 text-[13px] text-muted-foreground">
              <Link to="/adm/entregas?veiculos=1" onClick={aoFechar} className={LINK}>
                Defina o Tipo em Veículos.
              </Link>
            </p>
          )}
          {veiculos.data && todosOsVeiculos.length === 0 && (
            <p className="-mt-2 text-[13px] text-muted-foreground">
              Nenhum Veículo Cadastrado. Cadastre em{' '}
              <Link to="/adm/entregas?veiculos=1" onClick={aoFechar} className={LINK}>
                Entregas, Veículos
              </Link>
              .
            </p>
          )}
          <p className="-mt-2 text-[13px] text-muted-foreground">Vale para o Entregador do Buffet e para o de Fora. Quem Tem Acesso Vê o Pedido na Própria Tela.</p>
        </>
      )}

      {modalidade === 'aplicativo' && (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="aplicativo-da-entrega">Aplicativo ou Empresa</Label>
            <Seletor id="aplicativo-da-entrega" value={aplicativo} onChange={(e) => (setAplicativo(e.target.value), setErro(''))}>
              {[...APLICATIVOS_DE_ENTREGA, OUTRO].map((nome) => (
                <option key={nome} value={nome}>
                  {nome}
                </option>
              ))}
            </Seletor>
          </div>
          {aplicativo === OUTRO && <Campo rotulo="Nome do Aplicativo" value={outroAplicativo} maxLength={40} onChange={(e) => (setOutroAplicativo(e.target.value), setErro(''))} />}
          <Campo
            rotulo="Observações"
            value={observacoes}
            maxLength={MAXIMO_DAS_OBSERVACOES_DA_ENTREGA}
            placeholder="Ex.: Código de Rastreio, Nome do Motorista"
            onChange={(e) => setObservacoes(e.target.value)}
          />
          <p className="-mt-2 text-[13px] text-muted-foreground">É Só um Registro: O Sistema Não Chama o Aplicativo.</p>
        </>
      )}

      {erro && <Alerta className="mb-0">{erro}</Alerta>}
      {atribuir.isError && <Alerta className="mb-0">{atribuir.error instanceof ErroDeAcesso ? atribuir.error.message : 'Não Foi Possível Salvar.'}</Alerta>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={aoFechar}>
          Cancelar
        </Button>
        <Button type="submit" disabled={atribuir.isPending}>
          Salvar
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Janela "Quem Leva a Entrega?": o administrador escolhe entre Entregador Particular (do cadastro de Entregadores, com o
 * tipo de veículo e, se quiser, um veículo do cadastro desse tipo) e Serviço de Entrega (Uber, 99 ou outro). Fechar ou
 * "Cancelar" não muda nada. `pedido` nulo = fechada.
 */
export function AtribuirEntrega({ pedido, aoFechar }: { pedido: Pedido | null; aoFechar(): void }) {
  return (
    <Dialog open={!!pedido} onOpenChange={(o) => !o && aoFechar()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader className="pr-6">
          <DialogTitle>Quem Leva a Entrega?</DialogTitle>
          <DialogDescription>
            Pedido <span className="numeros">{pedido && numeroDoPedido(pedido.numero)}</span>
            {pedido && ` · ${pedido.dados.nomeCompleto}`}
          </DialogDescription>
        </DialogHeader>
        {pedido && <Formulario key={pedido.id} pedido={pedido} aoFechar={aoFechar} />}
      </DialogContent>
    </Dialog>
  );
}

/**
 * A linha "quem leva" do cartão das Entregas: mostra a atribuição ("Entregador Particular · João · Moto") ou "Atribuir
 * Entrega", e um toque abre a janela.
 */
export function BotaoDaAtribuicao(props: { pedido: Pedido; veiculos: Veiculo[] | undefined; entregadores: EntregadorNaTela[] | undefined; desativado?: boolean; aoAbrir(): void }) {
  const { pedido: p, veiculos, entregadores, desativado, aoAbrir } = props;
  const rotulo = rotuloDaAtribuicao(p, veiculos, entregadores);
  return (
    <button
      type="button"
      draggable={false}
      disabled={desativado}
      aria-label={`Quem Leva o Pedido ${numeroDoPedido(p.numero)}`}
      title={rotulo ?? undefined}
      onClick={aoAbrir}
      className={cn(
        'flex h-8 w-full min-w-0 items-center gap-2 rounded-md border border-input bg-card px-2.5 text-left text-[12px] transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60',
        !rotulo && 'border-dashed text-muted-foreground',
      )}
    >
      <Bike className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{rotulo ?? 'Atribuir Entrega'}</span>
    </button>
  );
}
