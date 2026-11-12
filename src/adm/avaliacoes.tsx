import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, MessageSquare, Star } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Label } from '@/componentes/ui/label';
import { useRepositorios } from '@/dados/contexto';
import { ErroDeAcesso } from '@/dados/repositorios';
import { Estrelas, RespostaDaLoja } from '@/cliente/avaliacoes';
import { dataCurta } from '@/cliente/meus-pedidos';
import { MAXIMO_DA_RESPOSTA, mediaEmTexto, textoDasAvaliacoes, type AvaliacaoNoAdm } from '@/dominio/avaliacoes';
import { numeroDoPedido } from '@/dominio/pedidos';
import { emFrase } from '@/lib/titulo';
import { cn } from '@/lib/utils';

const CHAVE = ['avaliacoes-adm'];

/**
 * `/adm/avaliacoes` (Pedidos › Avaliações, 12/11/2026): todas as avaliações da loja, da mais nova para a mais antiga,
 * com o pedido e o nome completo do cliente. O administrador responde em público ("Resposta da loja") e esconde ou
 * mostra cada uma: a escondida sai da vitrine e da média.
 */
export function Avaliacoes() {
  const { avaliacoes } = useRepositorios();
  const lista = useQuery({ queryKey: CHAVE, queryFn: () => avaliacoes.listar() });

  if (lista.isLoading) return <Carregando />;
  if (lista.isError) return <Alerta className="mt-8">Não foi possível carregar as avaliações.</Alerta>;
  const todas = lista.data ?? [];
  const visiveis = todas.filter((a) => !a.avaliacao.escondida);
  const media = visiveis.length ? Math.round((visiveis.reduce((s, a) => s + a.avaliacao.nota, 0) / visiveis.length) * 10) / 10 : 0;

  return (
    <>
      <Cabecalho
        titulo="Avaliações"
        icone={Star}
        texto={
          visiveis.length > 0 ? (
            <span className="inline-flex flex-wrap items-center gap-2">
              <Estrelas nota={media} />
              <span className="numeros font-semibold text-foreground">{mediaEmTexto(media)}</span>
              <span className="numeros">· {textoDasAvaliacoes(visiveis.length)} na vitrine</span>
            </span>
          ) : undefined
        }
      />
      {todas.length === 0 ? (
        <div className="rounded-lg border border-dashed border-input px-6 py-14 text-center">
          <Star className="mx-auto h-8 w-8 text-fraca" aria-hidden />
          <p className="mt-3 font-titulo text-lg font-semibold">Nenhuma avaliação ainda.</p>
        </div>
      ) : (
        <ul className="grid gap-3">
          {todas.map((a) => (
            <li key={a.pedidoId}>
              <CartaoNoAdm item={a} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function CartaoNoAdm({ item }: { item: AvaliacaoNoAdm }) {
  const { avaliacoes } = useRepositorios();
  const consultas = useQueryClient();
  const a = item.avaliacao;
  const [respondendo, setRespondendo] = useState(false);
  const [texto, setTexto] = useState(a.resposta?.texto ?? '');
  const depois = () => {
    void consultas.invalidateQueries({ queryKey: CHAVE });
    void consultas.invalidateQueries({ queryKey: ['avaliacoes-da-loja'] });
  };
  const responder = useMutation({
    mutationFn: () => avaliacoes.responder(item.pedidoId, texto),
    onSuccess: () => {
      setRespondendo(false);
      depois();
    },
  });
  const esconder = useMutation({ mutationFn: () => avaliacoes.esconder(item.pedidoId, !a.escondida), onSuccess: depois });
  const falha = responder.error ?? esconder.error;
  const erro = falha ? (falha instanceof ErroDeAcesso ? emFrase(falha.message) : 'Não foi possível salvar.') : '';

  return (
    <article aria-label={`Avaliação do pedido ${numeroDoPedido(item.numero)}`} className={cn('cartao grid gap-3 p-4 sm:p-5', a.escondida && 'bg-muted/50')}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <Link to={`/adm/pedidos/${encodeURIComponent(item.pedidoId)}`} className="numeros font-titulo text-[17px] font-semibold hover:underline">
              {numeroDoPedido(item.numero)}
            </Link>
            <span className="break-words font-medium">{item.cliente}</span>
            <span className="numeros text-[13px] text-muted-foreground">{dataCurta(a.em)}</span>
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Estrelas nota={a.nota} />
            {a.escondida && (
              <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-semibold text-muted-foreground">Escondida</span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setRespondendo((r) => !r)} disabled={responder.isPending}>
            <MessageSquare className="mr-1.5 h-4 w-4" aria-hidden />
            Responder
          </Button>
          <Button variant="outline" size="sm" onClick={() => esconder.mutate()} disabled={esconder.isPending}>
            {a.escondida ? <Eye className="mr-1.5 h-4 w-4" aria-hidden /> : <EyeOff className="mr-1.5 h-4 w-4" aria-hidden />}
            {a.escondida ? 'Mostrar' : 'Esconder'}
          </Button>
        </div>
      </div>
      {a.comentario && <p className="whitespace-pre-line break-words text-sm">{a.comentario}</p>}
      {a.resposta && !respondendo && <RespostaDaLoja texto={a.resposta.texto} />}
      {respondendo && (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!responder.isPending) responder.mutate();
          }}
        >
          <div className="flex items-baseline justify-between gap-3">
            <Label htmlFor={`resposta-${item.pedidoId}`}>Resposta da loja</Label>
            <span className="numeros text-[12px] text-muted-foreground" aria-hidden>
              {`${texto.length}/${MAXIMO_DA_RESPOSTA}`}
            </span>
          </div>
          <textarea
            id={`resposta-${item.pedidoId}`}
            rows={3}
            maxLength={MAXIMO_DA_RESPOSTA}
            className="campo-caixa h-auto min-h-[5rem] resize-y py-2.5"
            value={texto}
            disabled={responder.isPending}
            onChange={(e) => setTexto(e.target.value)}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setTexto(a.resposta?.texto ?? '');
                setRespondendo(false);
              }}
            >
              Cancelar
            </Button>
            <Button type="submit" size="sm" disabled={responder.isPending}>
              {responder.isPending ? 'Salvando…' : 'Salvar'}
            </Button>
          </div>
        </form>
      )}
      {erro && <Alerta className="mb-0">{erro}</Alerta>}
    </article>
  );
}
