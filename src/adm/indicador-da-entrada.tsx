/**
 * Onde a administradora da plataforma está (pedido da dona de 11/11/2026, no lugar da faixa amarela): dentro de outra
 * loja ("Você está na loja {nome}", entrada só desta aba) ou na loja Regra 3 (o ADM do próprio Regra 3; até 12/11/2026,
 * "Loja de Testes — Regra 3"), esta com um fundo amarelo bem claro atrás do nome (12/11/2026).
 *
 * Desenho novo (pedido da dona de 11/11/2026: a aba da moldura ficava solta embaixo do topo e o cartão flutuante cobria
 * o menu da esquerda e cortava "Configurações"):
 *  - no topo, do tablet para cima: ao lado do logo, o selo "Administração geral" e o nome (`IdentificacaoNoTopo`); à
 *    direita, "Voltar à administração geral" (`VoltarNoTopo`). Nada fica embaixo do topo, então as barras que
 *    acompanham a rolagem e o menu da esquerda continuam logo abaixo dele (sem `--altura-do-aviso`);
 *  - a moldura: uma borda fina na cor da Administração geral em volta da tela (a loja por dentro não muda);
 *  - no celular, onde o topo não tem lugar: uma pílula pequena embaixo, no meio, com o nome e "Voltar".
 * Quem decide é o servidor (`dentroDoBuffet` e `outrosBuffets` da sessão); a tela nunca adivinha.
 */
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Button } from '@/componentes/ui/button';
import type { Plataforma } from '@/dados/plataforma';
import { INICIO_DA_ADMINISTRACAO_GERAL } from '@/dominio/destinos';
import { cn } from '@/lib/utils';
import { plataformaPadrao } from './outros-buffets';

/** Os textos (aprovados pela dona em 11/11/2026). */
// padrão-dos-textos: manter (nome pedido pela dona em 12/11/2026, no lugar de "Loja de Testes — Regra 3": o nome da loja Regra 3)
export const NOME_DA_LOJA_DE_TESTES = 'Loja Regra 3';
export const VOLTAR_A_ADMINISTRACAO_GERAL = 'Voltar à administração geral';
export const voceEstaNaLoja = (nome: string) => `Você está na loja ${nome}`;
const ADMINISTRACAO_GERAL = 'Administração geral';

/** O que mostrar: outra loja (a volta pede ao servidor) ou a loja de testes (a volta é um link). */
type Onde = { tipo: 'outra-loja'; nome: string } | { tipo: 'loja-de-testes' };

/** Onde a administradora está; `null`: numa loja comum, ou dentro da própria Administração geral (que tem o topo dela). */
function useOnde(): Onde | null {
  const { logado, dentroDoBuffet, outrosBuffets } = useSessaoAdm();
  const { pathname } = useLocation();
  if (!logado) return null;
  const naGeral = pathname === INICIO_DA_ADMINISTRACAO_GERAL || pathname.startsWith(`${INICIO_DA_ADMINISTRACAO_GERAL}/`);
  return dentroDoBuffet ? { tipo: 'outra-loja', nome: dentroDoBuffet.nome } : outrosBuffets && !naGeral ? { tipo: 'loja-de-testes' } : null;
}

const nomeDe = (onde: Onde) => (onde.tipo === 'outra-loja' ? onde.nome : NOME_DA_LOJA_DE_TESTES);

/** O botão de voltar: de outra loja, pede ao servidor (que diz para onde ir); da Loja de Testes, é um link. */
function BotaoDeVoltar({ onde, plataforma, curto, className }: { onde: Onde; plataforma: Plataforma; curto?: boolean; className?: string }) {
  const [erro, setErro] = useState('');
  async function voltar() {
    try {
      // a página da Administração geral que o servidor diz (/regra3/adm/geral/lojas)
      const { voltar: endereco } = await plataforma.sair();
      window.location.assign(endereco);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }
  const conteudo = (
    <>
      <ArrowLeft aria-hidden />
      {curto ? 'Voltar' : VOLTAR_A_ADMINISTRACAO_GERAL}
    </>
  );
  const rotulo = curto ? VOLTAR_A_ADMINISTRACAO_GERAL : undefined;
  return (
    <>
      {onde.tipo === 'outra-loja' ? (
        <Button size="sm" variant="outline" aria-label={rotulo} className={className} onClick={() => void voltar()}>
          {conteudo}
        </Button>
      ) : (
        <Button asChild size="sm" variant="outline" className={className}>
          <Link to={INICIO_DA_ADMINISTRACAO_GERAL} aria-label={rotulo}>
            {conteudo}
          </Link>
        </Button>
      )}
      {erro && (
        <span
          role="alert"
          className="absolute bottom-[calc(100%+0.5rem)] right-0 max-w-[min(24rem,calc(100vw-2rem))] rounded-md border border-destructive/40 bg-card px-3 py-2 text-[13px] text-destructive shadow-elevado md:bottom-auto md:right-4 md:top-[calc(100%+0.5rem)]"
        >
          {erro}
        </span>
      )}
    </>
  );
}

/** O selo "Administração geral" ao lado do logo. */
function Selo() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-geral-suave px-2.5 py-0.5 text-[12px] font-semibold text-geral-forte ring-1 ring-inset ring-geral/25">
      <ShieldCheck className="size-3.5" aria-hidden />
      {ADMINISTRACAO_GERAL}
    </span>
  );
}

/** No topo, ao lado do logo (do tablet para cima): o selo e onde ela está. */
export function IdentificacaoNoTopo() {
  const onde = useOnde();
  if (!onde) return null;
  const rotulo = onde.tipo === 'outra-loja' ? voceEstaNaLoja(onde.nome) : NOME_DA_LOJA_DE_TESTES;
  return (
    // na loja Regra 3 (12/11/2026), um fundo amarelo bem claro, para não confundir com as outras lojas (que ficam como estão)
    <div
      role="status"
      data-aviso-da-plataforma
      className={cn('hidden min-w-0 items-center gap-2.5 md:flex', onde.tipo === 'loja-de-testes' && 'rounded-full bg-geral-regra3 py-1 pl-1 pr-3 ring-1 ring-inset ring-geral/20')}
    >
      {/* o fio que separa do logo; na pílula amarela da loja Regra 3, a própria pílula separa */}
      {onde.tipo === 'outra-loja' && <span className="h-6 w-px shrink-0 bg-border" aria-hidden />}
      <Selo />
      <span className="min-w-0 truncate text-sm font-semibold text-foreground">{rotulo}</span>
    </div>
  );
}

/** No topo, à direita (do tablet para cima): "Voltar à administração geral". */
export function VoltarNoTopo({ plataforma = plataformaPadrao }: { plataforma?: Plataforma }) {
  const onde = useOnde();
  if (!onde) return null;
  return <BotaoDeVoltar onde={onde} plataforma={plataforma} className="hidden border-geral/40 md:inline-flex" />;
}

/** A moldura em volta da tela e, no celular, a pílula embaixo com o nome e "Voltar". */
export function IndicadorDaEntrada({ plataforma = plataformaPadrao }: { plataforma?: Plataforma }) {
  const onde = useOnde();
  if (!onde) return null;
  return (
    <>
      <div aria-hidden data-moldura-da-plataforma className="pointer-events-none fixed inset-0 z-40 border-2 border-geral/70 print:hidden" />
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 md:hidden print:hidden">
        <section
          aria-label={nomeDe(onde)}
          data-pilula-da-plataforma
          className={cn(
            'pointer-events-auto relative flex min-w-0 max-w-full items-center gap-2 rounded-full border border-geral/30 py-1 pl-3 pr-1 shadow-elevado',
            onde.tipo === 'loja-de-testes' ? 'bg-geral-regra3' : 'bg-card',
          )}
        >
          <ShieldCheck className="size-4 shrink-0 text-geral-forte" aria-hidden />
          <span className="min-w-0 truncate text-[13px] font-semibold">{nomeDe(onde)}</span>
          <BotaoDeVoltar
            onde={onde}
            plataforma={plataforma}
            curto
            className="h-8 shrink-0 rounded-full border-transparent bg-geral px-3 text-[13px] text-geral-foreground hover:bg-geral/90 hover:text-geral-foreground"
          />
        </section>
      </div>
    </>
  );
}

/** A altura de um elemento na página (`--altura-do-aviso`), enquanto ele existir (o menu da Administração geral). */
export function useAlturaDoAviso() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const elemento = ref.current;
    if (!elemento) return;
    const raiz = document.documentElement;
    const medir = () => raiz.style.setProperty('--altura-do-aviso', `${elemento.offsetHeight}px`);
    medir();
    const observador = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(medir);
    observador?.observe(elemento);
    return () => {
      observador?.disconnect();
      raiz.style.removeProperty('--altura-do-aviso');
    };
  }, []);
  return ref;
}
