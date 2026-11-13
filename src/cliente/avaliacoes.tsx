import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { useConfiguracao } from '@/dados/consultas';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Voltar } from '@/componentes/voltar';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Label } from '@/componentes/ui/label';
import { useRepositorios } from '@/dados/contexto';
import { ErroDeAcesso } from '@/dados/repositorios';
import { avaliacoesLigadasDe, MAXIMO_DO_COMENTARIO, mediaEmTexto, NOTA_MAXIMA, podeAvaliar, textoDasAvaliacoes, type AvaliacaoDoPedido, type AvaliacaoPublica, type AvaliacoesDaLoja } from '@/dominio/avaliacoes';
import type { Pedido } from '@/dominio/pedidos';
import { emFrase } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { dataCurta } from './meus-pedidos';
import { useNomeDoBuffet } from './nome-do-buffet';

const NOTAS = Array.from({ length: NOTA_MAXIMA }, (_, i) => i + 1);

/** "4 de 5 estrelas": como a nota é lida em voz alta. */
export const notaEmTexto = (nota: number) => `${nota} de ${NOTA_MAXIMA} ${nota === 1 ? 'estrela' : 'estrelas'}`;

/** As cinco estrelas de uma nota (só para ver; o texto vai no `aria-label`). */
export function Estrelas({ nota, className }: { nota: number; className?: string }) {
  return (
    <span role="img" aria-label={notaEmTexto(nota)} className={cn('inline-flex items-center gap-0.5', className)}>
      {NOTAS.map((n) => (
        <Star key={n} aria-hidden className={cn('h-4 w-4', n <= nota + 0.25 ? 'fill-current text-warning' : 'text-fraca')} />
      ))}
    </span>
  );
}

/** A consulta das avaliações da loja (públicas). */
export function useAvaliacoesDaLoja() {
  const { avaliacoes } = useRepositorios();
  return useQuery({ queryKey: ['avaliacoes-da-loja'], queryFn: () => avaliacoes.daLoja() });
}

/**
 * As avaliações ligadas na loja (13/11/2026): a chave da configuração; `carregando` enquanto ela não chegou (sem
 * configuração, desligadas).
 */
export function useAvaliacoesLigadas() {
  const configuracao = useConfiguracao();
  return { carregando: configuracao.isLoading, ligadas: avaliacoesLigadasDe(configuracao.data?.avaliacoesLigadas) };
}

/**
 * Perto do nome da loja, na capa (12/11/2026): a estrela, a média e "{n} avaliações"; leva à página "Avaliações"
 * (pedido da dona: uma aba só com as avaliações). Só com as avaliações ligadas na loja (13/11/2026) e, ligadas, sempre,
 * mesmo sem nenhuma avaliação: a média começa em 4 e a quantidade é só a das avaliações de verdade.
 */
export function NotaDaLoja({ className }: { className?: string }) {
  const { ligadas } = useAvaliacoesLigadas();
  const consulta = useAvaliacoesDaLoja();
  const loja = consulta.data;
  if (!ligadas || !loja) return null;
  return (
    <Link
      to="/avaliacoes"
      className={cn(
        'inline-flex w-fit items-center gap-1.5 rounded-sm text-[13px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      <Star className="h-4 w-4 fill-current text-warning" aria-hidden />
      <span className="numeros font-semibold text-foreground">{mediaEmTexto(loja.media)}</span>
      <span className="numeros underline-offset-2 hover:underline">({textoDasAvaliacoes(loja.total)})</span>
    </Link>
  );
}

/** Quantas avaliações a página mostra de cada vez ("Ver mais" mostra outras tantas). */
export const AVALIACOES_POR_VEZ = 10;

/**
 * `/avaliacoes` (12/11/2026, a aba só com as avaliações): o nome da loja, o resumo (a média, as estrelas, a quantidade e
 * as barras de 5 a 1 estrela) e a lista das visíveis, da mais nova para a mais antiga, de 10 em 10 ("Ver mais").
 */
export function PaginaDasAvaliacoes() {
  const consulta = useAvaliacoesDaLoja();
  const chave = useAvaliacoesLigadas();
  const nome = useNomeDoBuffet();
  const [quantas, setQuantas] = useState(AVALIACOES_POR_VEZ);
  const loja = consulta.data;
  // com as avaliações desligadas na loja (13/11/2026), a página não existe: volta ao começo da loja
  if (!chave.carregando && !chave.ligadas) return <Navigate to="/" replace />;
  return (
    <div className="mx-auto mt-6 grid max-w-3xl gap-6 sm:mt-8">
      <div className="grid gap-3">
        <Voltar destino="/" />
        <div>
          <p className="sobretitulo">{nome}</p>
          <h1 className="mt-1 text-[28px] font-semibold leading-tight sm:text-[32px]">Avaliações</h1>
        </div>
      </div>
      {consulta.isLoading || chave.carregando ? (
        <Carregando />
      ) : consulta.isError ? (
        <Alerta>Não foi possível carregar as avaliações.</Alerta>
      ) : !loja || loja.total === 0 ? (
        <div className="rounded-lg border border-dashed border-input px-6 py-14 text-center">
          <Star className="mx-auto h-8 w-8 text-fraca" aria-hidden />
          <p className="mt-3 font-titulo text-lg font-semibold">Nenhuma avaliação ainda.</p>
        </div>
      ) : (
        <>
          <ResumoDasAvaliacoes loja={loja} />
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border/80 bg-card shadow-cartao">
            {loja.avaliacoes.slice(0, quantas).map((a, i) => (
              <li key={`${a.em}-${i}`} className="px-4 py-4 sm:px-6">
                <CartaoDaAvaliacao avaliacao={a} />
              </li>
            ))}
          </ul>
          {quantas < loja.avaliacoes.length && (
            <Button variant="outline" className="justify-self-center" onClick={() => setQuantas((q) => q + AVALIACOES_POR_VEZ)}>
              Ver mais
            </Button>
          )}
        </>
      )}
    </div>
  );
}

/** O resumo: a média grande, as estrelas, a quantidade e uma barra por nota (de 5 a 1 estrela). */
function ResumoDasAvaliacoes({ loja }: { loja: AvaliacoesDaLoja }) {
  const porNota = (n: number) => loja.avaliacoes.filter((a) => a.nota === n).length;
  return (
    <section aria-label="Resumo das avaliações" className="cartao grid gap-5 p-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:gap-8 sm:p-6">
      <div className="grid justify-items-center gap-1 text-center sm:justify-items-start sm:text-left">
        <p className="numeros font-titulo text-[44px] font-semibold leading-none">{mediaEmTexto(loja.media)}</p>
        <Estrelas nota={loja.media} className="[&_svg]:h-5 [&_svg]:w-5" />
        <p className="numeros text-sm text-muted-foreground">{textoDasAvaliacoes(loja.total)}</p>
      </div>
      <ul className="grid gap-1.5">
        {[...NOTAS].reverse().map((n) => {
          const quantas = porNota(n);
          return (
            <li key={n} className="grid grid-cols-[3.5rem_minmax(0,1fr)_2rem] items-center gap-3 text-[13px]">
              <span className="numeros inline-flex items-center gap-1 text-muted-foreground">
                {n}
                <Star className="h-3.5 w-3.5 fill-current text-warning" aria-hidden />
              </span>
              <span className="h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${notaEmTexto(n)}: ${textoDasAvaliacoes(quantas)}`}>
                <span className="block h-full rounded-full bg-warning" style={{ width: `${loja.total ? (quantas / loja.total) * 100 : 0}%` }} />
              </span>
              <span className="numeros text-right text-muted-foreground">{quantas}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Uma avaliação pública: o primeiro nome, a data, as estrelas, o comentário e a resposta da loja. */
function CartaoDaAvaliacao({ avaliacao: a }: { avaliacao: AvaliacaoPublica }) {
  return (
    <article className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-semibold">{a.cliente}</p>
        <p className="numeros text-[12px] text-muted-foreground">{dataCurta(a.em)}</p>
      </div>
      <Estrelas nota={a.nota} />
      {a.comentario && <p className="whitespace-pre-line break-words text-sm">{a.comentario}</p>}
      {a.resposta && <RespostaDaLoja texto={a.resposta.texto} />}
    </article>
  );
}

/** A resposta pública da loja, embaixo da avaliação. */
export function RespostaDaLoja({ texto }: { texto: string }) {
  return (
    <div className="mt-1 rounded-md bg-muted px-3 py-2 text-sm">
      <p className="sobretitulo mb-0.5">Resposta da loja</p>
      <p className="whitespace-pre-line break-words">{texto}</p>
    </div>
  );
}

/**
 * "Avaliar pedido" (12/11/2026): no pedido entregue ou retirado, ainda sem avaliação. Abre a janela "Como foi o seu
 * pedido?" com as estrelas e o comentário opcional; depois de enviar, "Obrigado pela avaliação." (não dá para mudar).
 * Já avaliado, mostra a avaliação feita (e a resposta da loja, quando há).
 */
export function AvaliacaoDoPedidoNaTela(props: { pedido: Pedido; aoAvaliar?(a: AvaliacaoDoPedido): void; className?: string; soBotao?: boolean }) {
  const { pedido, aoAvaliar, className, soBotao } = props;
  const [aberta, setAberta] = useState(false);
  const { ligadas } = useAvaliacoesLigadas();
  // com as avaliações desligadas na loja (13/11/2026), nada de "Avaliar pedido" nem de estrelas no pedido
  if (!ligadas) return null;
  if (pedido.avaliacao) return soBotao ? null : <AvaliacaoFeita avaliacao={pedido.avaliacao} className={className} />;
  if (!podeAvaliar(pedido)) return null;
  return (
    <>
      <Button variant="outline" size="sm" className={cn('h-9 px-3 text-[13px]', className)} onClick={() => setAberta(true)}>
        <Star className="mr-1.5 h-4 w-4" aria-hidden />
        Avaliar pedido
      </Button>
      <FormularioDaAvaliacao pedidoId={pedido.id} aberta={aberta} aoFechar={() => setAberta(false)} aoAvaliar={aoAvaliar} />
    </>
  );
}

/** A avaliação que o cliente já fez. */
export function AvaliacaoFeita({ avaliacao: a, className }: { avaliacao: AvaliacaoDoPedido; className?: string }) {
  return (
    <div className={cn('grid gap-1.5 text-sm', className)}>
      <p className="flex items-center gap-2">
        <span className="text-muted-foreground">Sua avaliação</span>
        <Estrelas nota={a.nota} />
      </p>
      {a.comentario && <p className="whitespace-pre-line break-words">{a.comentario}</p>}
      {a.resposta && <RespostaDaLoja texto={a.resposta.texto} />}
    </div>
  );
}

/** A janela "Como foi o seu pedido?": as estrelas (obrigatórias), o comentário opcional e "Enviar avaliação". */
export function FormularioDaAvaliacao(props: { pedidoId: string; aberta: boolean; aoFechar(): void; aoAvaliar?(a: AvaliacaoDoPedido): void }) {
  const { avaliacoes } = useRepositorios();
  const { conta } = useSessaoCliente();
  const consultas = useQueryClient();
  const [nota, setNota] = useState(0);
  const [comentario, setComentario] = useState('');
  const [feita, setFeita] = useState<AvaliacaoDoPedido>();
  const enviar = useMutation({
    // a conta vai junto só para os dados locais (testes e prévia): o servidor usa sempre a da sessão
    mutationFn: () => avaliacoes.avaliar(props.pedidoId, conta?.id ?? '', nota, comentario.trim() || undefined),
    onSuccess: (a) => {
      setFeita(a);
      void consultas.invalidateQueries({ queryKey: ['avaliacoes-da-loja'] });
    },
  });
  function fechar() {
    if (feita) props.aoAvaliar?.(feita);
    props.aoFechar();
  }
  const erro = enviar.error ? (enviar.error instanceof ErroDeAcesso ? emFrase(enviar.error.message) : 'Não foi possível enviar a avaliação.') : '';
  return (
    <Dialog open={props.aberta} onOpenChange={(a) => !a && fechar()}>
      <DialogContent>
        {feita ? (
          <div className="grid justify-items-center gap-3 py-4 text-center">
            <Estrelas nota={feita.nota} className="[&_svg]:h-6 [&_svg]:w-6" />
            <DialogTitle>Obrigado pela avaliação.</DialogTitle>
            <Button className="mt-2" onClick={fechar}>
              Fechar
            </Button>
          </div>
        ) : (
          <form
            className="grid gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (nota > 0 && !enviar.isPending) enviar.mutate();
            }}
          >
            <DialogHeader>
              <DialogTitle>Como foi o seu pedido?</DialogTitle>
            </DialogHeader>
            <fieldset className="grid justify-items-center gap-2">
              <legend className="sr-only">Nota</legend>
              <div className="flex gap-1" role="radiogroup" aria-label="Nota">
                {NOTAS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={nota === n}
                    aria-label={notaEmTexto(n)}
                    onClick={() => setNota(n)}
                    className="rounded-sm p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Star aria-hidden className={cn('h-9 w-9 transition-colors', n <= nota ? 'fill-current text-warning' : 'text-fraca hover:text-warning')} />
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <Label htmlFor="comentario-da-avaliacao">Deixe um comentário (opcional)</Label>
                <span className="numeros text-[12px] text-muted-foreground" aria-hidden>
                  {`${comentario.length}/${MAXIMO_DO_COMENTARIO}`}
                </span>
              </div>
              <textarea
                id="comentario-da-avaliacao"
                rows={4}
                maxLength={MAXIMO_DO_COMENTARIO}
                className="campo-caixa h-auto min-h-[6rem] resize-y py-2.5"
                value={comentario}
                disabled={enviar.isPending}
                onChange={(e) => setComentario(e.target.value)}
              />
            </div>
            {erro && <Alerta className="mb-0">{erro}</Alerta>}
            <Button type="submit" size="lg" disabled={nota === 0 || enviar.isPending}>
              {enviar.isPending ? 'Enviando…' : 'Enviar avaliação'}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
