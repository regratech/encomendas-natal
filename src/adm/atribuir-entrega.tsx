import { Bike } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Label } from '@/componentes/ui/label';
import { Seletor } from '@/componentes/ui/seletor';
import { useVeiculos } from '@/dados/consultas';
import { useAtribuirEntrega, useUsuarios } from '@/dados/consultas-entregas';
import {
  APLICATIVOS_DE_ENTREGA,
  MAXIMO_DAS_OBSERVACOES_DA_ENTREGA,
  MODALIDADES_DE_ENTREGA,
  NOME_DA_MODALIDADE,
  rotuloDaAtribuicao,
  type ModalidadeDeEntrega,
  type NovaAtribuicao,
} from '@/dominio/atribuicao';
import type { ContaDaEquipe } from '@/dominio/usuarios';
import { ErroDeAcesso } from '@/dominio/erros';
import { numeroDoPedido, type Pedido } from '@/dominio/pedidos';
import { rotuloDoVeiculo, type Veiculo } from '@/dominio/veiculos';
import { cn } from '@/lib/utils';

const OUTRO = 'Outro';
const LINK = 'font-medium text-primary-forte underline-offset-4 hover:underline';

function Formulario({ pedido: p, aoFechar }: { pedido: Pedido; aoFechar(): void }) {
  const equipe = useUsuarios();
  const veiculos = useVeiculos();
  const atribuir = useAtribuirEntrega();
  const a = p.atribuicao;
  const [modalidade, setModalidade] = useState<ModalidadeDeEntrega | ''>(a?.modalidade ?? '');
  const [entregadorId, setEntregadorId] = useState(a?.modalidade === 'entregador' ? a.entregadorId : '');
  const daLista = a?.modalidade === 'aplicativo' && (APLICATIVOS_DE_ENTREGA as readonly string[]).includes(a.aplicativo);
  const [aplicativo, setAplicativo] = useState<string>(a?.modalidade !== 'aplicativo' ? APLICATIVOS_DE_ENTREGA[0] : daLista ? a.aplicativo : OUTRO);
  const [outroAplicativo, setOutroAplicativo] = useState(a?.modalidade === 'aplicativo' && !daLista ? a.aplicativo : '');
  const [observacoes, setObservacoes] = useState(a?.modalidade === 'aplicativo' ? (a.observacoes ?? '') : '');
  const [veiculoId, setVeiculoId] = useState(p.veiculoId ?? '');
  const [erro, setErro] = useState('');

  // só contas ativas de entregador; a que já leva este pedido continua na lista mesmo desativada (para aparecer escolhida)
  const entregadores = (equipe.data ?? []).filter((m: ContaDaEquipe) => m.perfil === 'entregador' && (m.ativo || m.id === entregadorId));
  const listaDeVeiculos: Veiculo[] = veiculos.data ?? [];
  const veiculoRemovido = !!veiculoId && !!veiculos.data && !listaDeVeiculos.some((v) => v.id === veiculoId);

  function nova(): NovaAtribuicao | string {
    if (modalidade === '') return null;
    if (modalidade === 'entregador') return entregadorId ? { modalidade, entregadorId } : 'Escolha o Entregador.';
    if (modalidade === 'aplicativo') {
      const nome = aplicativo === OUTRO ? outroAplicativo.trim() : aplicativo;
      return nome ? { modalidade, aplicativo: nome, observacoes: observacoes.trim() } : 'Informe o Nome do Aplicativo.';
    }
    // o veículo removido do cadastro continua no pedido se ninguém trocar
    return { modalidade, veiculoId: veiculoRemovido ? undefined : veiculoId || null };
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
        <div className="space-y-1.5">
          <Label htmlFor="entregador-da-entrega">Entregador</Label>
          <Seletor id="entregador-da-entrega" value={entregadorId} disabled={equipe.isLoading} onChange={(e) => (setEntregadorId(e.target.value), setErro(''))}>
            <option value="">Escolha o Entregador</option>
            {entregadores.map((m) => (
              <option key={m.id} value={m.id}>
                {m.ativo ? m.nome : `${m.nome} (Desativado)`}
              </option>
            ))}
          </Seletor>
          {equipe.isError && <p className="text-[13px] text-destructive">Não Foi Possível Carregar os Entregadores.</p>}
          {equipe.data && entregadores.length === 0 && (
            <p className="text-[13px] text-muted-foreground">
              Nenhum Entregador Cadastrado. Cadastre em{' '}
              <Link to="/adm/configuracoes/acessos" onClick={aoFechar} className={LINK}>
                Configurações, Acessos da Equipe
              </Link>
              .
            </p>
          )}
          <p className="text-[13px] text-muted-foreground">O Pedido Aparece no Acesso do Entregador Escolhido.</p>
        </div>
      )}

      {modalidade === 'aplicativo' && (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="aplicativo-da-entrega">Aplicativo</Label>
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

      {(modalidade === 'carro' || modalidade === 'moto') && (
        <div className="space-y-1.5">
          <Label htmlFor="veiculo-da-entrega">Veículo</Label>
          <Seletor id="veiculo-da-entrega" value={veiculoId} disabled={veiculos.isLoading} onChange={(e) => setVeiculoId(e.target.value)}>
            <option value="">Sem Veículo</option>
            {veiculoRemovido && (
              <option value={veiculoId} disabled>
                Veículo Removido
              </option>
            )}
            {listaDeVeiculos.map((v) => (
              <option key={v.id} value={v.id}>
                {v.motorista ? `${rotuloDoVeiculo(v)} · ${v.motorista}` : rotuloDoVeiculo(v)}
              </option>
            ))}
          </Seletor>
          {veiculos.data && listaDeVeiculos.length === 0 && (
            <p className="text-[13px] text-muted-foreground">
              Nenhum Veículo Cadastrado. Cadastre em{' '}
              <Link to="/adm/entregas?veiculos=1" onClick={aoFechar} className={LINK}>
                Entregas → Veículos
              </Link>
              .
            </p>
          )}
        </div>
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
 * Janela "Quem Leva A Entrega?": o administrador escolhe a modalidade (Entregador Particular, Aplicativo, Carro ou
 * Moto Do Próprio Buffet) e os dados dela. Fechar ou "Cancelar" não muda nada. `pedido` nulo = fechada.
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
 * A linha "quem leva" do cartão das Entregas: mostra a atribuição ("Entregador Particular · João") ou "Atribuir
 * Entrega", e um toque abre a janela.
 */
export function BotaoDaAtribuicao(props: { pedido: Pedido; veiculos: Veiculo[] | undefined; equipe: ContaDaEquipe[] | undefined; desativado?: boolean; aoAbrir(): void }) {
  const { pedido: p, veiculos, equipe, desativado, aoAbrir } = props;
  const rotulo = rotuloDaAtribuicao(p, veiculos, equipe);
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
