import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Input } from '@/componentes/ui/input';
import { Label } from '@/componentes/ui/label';
import { useRepositorios } from '@/dados/contexto';
import type { Repositorios } from '@/dados/repositorios';
import { ErroDeAcesso } from '@/dominio/erros';
import { cancelarPedido, MENSAGEM_PEDIDO_NA_LIXEIRA, numeroDoPedido, type Pedido } from '@/dominio/pedidos';
import { emFrase } from '@/lib/titulo';
import { cn } from '@/lib/utils';

/** As ações em lote que não são troca de situação (essas ficam na janela da mudança em lote). */
export type AcaoEmLote = 'cancelar' | 'reabrir' | 'lixeira' | 'restaurar' | 'apagar';

interface DadosDaAcao {
  /** O nome do botão na barra e o título da janela. */
  nome: string;
  /** O que a janela explica antes de confirmar. */
  explicacao: string;
  /** O botão que confirma. */
  confirmar: string;
  /** Como cada pedido feito aparece no resultado ("Cancelado"). */
  feito: string;
  /** Como a revisão conta os que vão mudar ("Pedido Será Cancelado" / "Pedidos Serão Cancelados"). */
  vai: [string, string];
  destrutiva?: boolean;
  /** Por que o pedido fica de fora (pelas mesmas regras do pedido sozinho); `null` = entra. */
  foraPorque(p: Pedido): string | null;
  executar(r: Repositorios, p: Pedido, motivo: string): Promise<unknown>;
}

const MENSAGEM_NAO_CANCELADO = 'O pedido não está cancelado.';
const MENSAGEM_JA_CANCELADO = 'O pedido já está cancelado.';
const MENSAGEM_FORA_DA_LIXEIRA = 'O pedido não está na lixeira.';

export const ACOES_EM_LOTE: Record<AcaoEmLote, DadosDaAcao> = {
  cancelar: {
    nome: 'Cancelar pedidos',
    explicacao: 'Os pedidos cancelados saem da produção e das entregas. É possível reabri-los depois.',
    confirmar: 'Cancelar pedidos',
    feito: 'Cancelado',
    vai: ['pedido será cancelado', 'pedidos serão cancelados'],
    destrutiva: true,
    foraPorque: (p) => {
      if (p.cancelamento) return MENSAGEM_JA_CANCELADO;
      try {
        cancelarPedido(p, undefined, new Date().toISOString());
        return null;
      } catch (erro) {
        return erro instanceof Error ? erro.message : String(erro);
      }
    },
    executar: (r, p, motivo) => r.pedidos.cancelar(p.id, { ...(motivo.trim() && { motivo: motivo.trim() }), por: 'Administrador' }),
  },
  reabrir: {
    nome: 'Reabrir pedidos',
    explicacao: 'O pagamento e a entrega voltam a valer como estavam.',
    confirmar: 'Reabrir pedidos',
    feito: 'Reaberto',
    vai: ['pedido será reaberto', 'pedidos serão reabertos'],
    foraPorque: (p) => (p.excluidoEm ? MENSAGEM_PEDIDO_NA_LIXEIRA : p.cancelamento ? null : MENSAGEM_NAO_CANCELADO),
    executar: (r, p) => r.pedidos.reabrir(p.id),
  },
  lixeira: {
    nome: 'Mover para a lixeira',
    explicacao: 'É possível restaurá-los pela lixeira.',
    confirmar: 'Mover para a lixeira',
    feito: 'Movido para a lixeira',
    vai: ['pedido vai para a lixeira', 'pedidos vão para a lixeira'],
    foraPorque: (p) => (p.excluidoEm ? MENSAGEM_PEDIDO_NA_LIXEIRA : null),
    executar: (r, p) => r.pedidos.excluir(p.id),
  },
  restaurar: {
    nome: 'Restaurar',
    explicacao: 'Os pedidos voltam para a lista como estavam.',
    confirmar: 'Restaurar pedidos',
    feito: 'Restaurado',
    vai: ['pedido será restaurado', 'pedidos serão restaurados'],
    foraPorque: (p) => (p.excluidoEm ? null : MENSAGEM_FORA_DA_LIXEIRA),
    executar: (r, p) => r.pedidos.restaurar(p.id),
  },
  apagar: {
    nome: 'Apagar de vez',
    explicacao: 'Os pedidos e os comprovantes serão apagados. Esta ação não pode ser desfeita.',
    confirmar: 'Apagar de vez',
    feito: 'Apagado',
    vai: ['pedido será apagado para sempre', 'pedidos serão apagados para sempre'],
    destrutiva: true,
    foraPorque: (p) => (p.excluidoEm ? null : MENSAGEM_FORA_DA_LIXEIRA),
    executar: (r, p) => r.pedidos.apagar(p.id),
  },
};

/** O resultado de um pedido do lote. */
interface ResultadoDaAcao {
  id: string;
  numero: number;
  cliente: string;
  feito: boolean;
  motivo?: string;
}

const contagem = (n: number, [um, varios]: [string, string]) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);

/**
 * Uma ação em lote (cancelar, reabrir, mover para a lixeira, restaurar ou apagar de vez), em dois tempos na mesma
 * janela: a revisão (cada pedido selecionado com o que vai acontecer ou por que fica de fora, pelas regras do pedido
 * sozinho; no cancelar, o motivo opcional) e, depois de confirmar, o resultado de cada um como o sistema devolveu.
 * Cada pedido é gravado pelo mesmo caminho do pedido sozinho: um que falhe não impede os outros.
 */
export function JanelaDaAcaoEmLote({ acao, pedidos: selecionados, aoFechar, aoAplicar }: { acao: AcaoEmLote; pedidos: Pedido[]; aoFechar(): void; aoAplicar(): void }) {
  const repositorios = useRepositorios();
  const consultas = useQueryClient();
  const idMotivo = useId();
  const dados = ACOES_EM_LOTE[acao];
  // os pedidos desta janela são os da hora em que ela abriu (a lista por trás se atualiza sozinha)
  const [doLote] = useState(selecionados);
  const [motivo, setMotivo] = useState('');
  const aplicar = useMutation({
    mutationFn: async (): Promise<ResultadoDaAcao[]> => {
      const resultados: ResultadoDaAcao[] = [];
      for (const p of doLote) {
        const base = { id: p.id, numero: p.numero, cliente: p.dados.nomeCompleto };
        const fora = dados.foraPorque(p);
        if (fora) {
          resultados.push({ ...base, feito: false, motivo: fora });
          continue;
        }
        try {
          await dados.executar(repositorios, p, motivo);
          resultados.push({ ...base, feito: true });
        } catch (erro) {
          resultados.push({ ...base, feito: false, motivo: erro instanceof ErroDeAcesso ? erro.message : 'Não foi possível salvar.' });
        }
      }
      return resultados;
    },
    onSuccess: () => {
      void consultas.invalidateQueries({ queryKey: ['pedidos-adm'] });
      void consultas.invalidateQueries({ queryKey: ['pedido'] });
      void consultas.invalidateQueries({ queryKey: ['pedidos-da-conta'] });
      void consultas.invalidateQueries({ queryKey: ['entregador'] });
      aoAplicar();
    },
  });
  const resultados = aplicar.data;
  const linhas: ResultadoDaAcao[] =
    resultados ?? doLote.map((p) => ({ id: p.id, numero: p.numero, cliente: p.dados.nomeCompleto, feito: !dados.foraPorque(p), motivo: dados.foraPorque(p) ?? undefined }));
  const vao = linhas.filter((r) => r.feito).length;
  const ficam = linhas.length - vao;

  function textoDaLinha(r: ResultadoDaAcao): string {
    if (r.feito) return resultados ? dados.feito : emFrase(dados.vai[0].replace(/^pedido /, ''));
    return `${resultados ? 'Não alterado' : 'Não será alterado'}: ${emFrase(r.motivo ?? '')}`;
  }

  return (
    <Dialog open onOpenChange={(aberta) => !aberta && !aplicar.isPending && aoFechar()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto">
        <DialogHeader className="pr-6">
          <DialogTitle>{resultados ? 'Resultado' : dados.nome}</DialogTitle>
          <DialogDescription>
            {resultados
              ? `${contagem(vao, ['pedido alterado', 'pedidos alterados'])} · ${contagem(ficam, ['não alterado', 'não alterados'])}`
              : `${contagem(doLote.length, ['pedido selecionado', 'pedidos selecionados'])}. ${dados.explicacao}`}
          </DialogDescription>
        </DialogHeader>

        {!resultados && (
          <p role="status" className="text-sm font-medium">
            {contagem(vao, dados.vai)} · {contagem(ficam, ['não será alterado', 'não serão alterados'])}
          </p>
        )}

        {!resultados && acao === 'cancelar' && (
          <div className="space-y-1.5">
            <Label htmlFor={idMotivo}>Motivo (opcional)</Label>
            <Input id={idMotivo} value={motivo} maxLength={200} disabled={aplicar.isPending} onChange={(e) => setMotivo(e.target.value)} />
          </div>
        )}

        <ul aria-label={resultados ? 'Resultado por pedido' : 'Pedidos selecionados'} className="grid max-h-[40vh] gap-2 overflow-y-auto text-sm">
          {linhas.map((r) => (
            <li key={r.id} className={cn('rounded-md border border-border/70 px-3 py-2', !r.feito && 'bg-muted/60')}>
              <p className="flex items-baseline gap-2">
                <span className="numeros font-semibold">{numeroDoPedido(r.numero)}</span>
                <span className="min-w-0 truncate">{r.cliente}</span>
              </p>
              <p className={cn('mt-0.5 text-[13px]', r.feito ? (resultados ? 'font-medium text-success' : 'text-foreground') : 'text-muted-foreground')}>{textoDaLinha(r)}</p>
            </li>
          ))}
        </ul>

        {aplicar.isError && <Alerta className="mb-0">Não foi possível salvar.</Alerta>}
        <DialogFooter>
          {resultados ? (
            <Button onClick={aoFechar}>Concluir</Button>
          ) : (
            <>
              <Button variant="outline" disabled={aplicar.isPending} onClick={aoFechar}>
                Voltar
              </Button>
              <Button variant={dados.destrutiva ? 'destructive' : 'default'} disabled={vao === 0 || aplicar.isPending} onClick={() => aplicar.mutate()}>
                {aplicar.isPending ? 'Salvando…' : dados.confirmar}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
