/**
 * Onde a administradora da plataforma está (pedido da dona de 11/11/2026, no lugar da faixa amarela): dentro de outra
 * loja ("Você está na loja {nome}", entrada só desta aba) ou na Loja de Testes — Regra 3 (o ADM do próprio Regra 3).
 * A dona escolheu na prévia as duas juntas (11/11/2026, textos aprovados):
 *  - a moldura: uma borda fina na cor da Administração geral em volta da tela, com uma aba pequena no canto de cima
 *    (o nome e "Voltar à administração geral"); a loja por dentro não muda;
 *  - o cartão flutuante: um cartão pequeno fixo no canto de baixo (o logo e o nome da loja, "Administrando como Festa
 *    salva" e "Voltar à administração geral"), que recolhe numa pílula.
 * A aba da moldura ocupa altura logo abaixo do topo: ela fica em `--altura-do-aviso` (o mesmo nome de antes), para as
 * barras que acompanham a rolagem ficarem logo abaixo dela. O cartão não ocupa altura (fica por cima, no canto).
 * Quem decide é o servidor (`dentroDoBuffet` e `outrosBuffets` da sessão); a tela nunca adivinha.
 */
import { ArrowLeft, Building2, ChevronDown, ChevronUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { useLogosDoBuffet } from '@/componentes/identidade-visual';
import { Logo } from '@/componentes/logo';
import { Button } from '@/componentes/ui/button';
import type { Plataforma } from '@/dados/plataforma';
import { INICIO_DA_ADMINISTRACAO_GERAL } from '@/dominio/destinos';
import { cn } from '@/lib/utils';
import { plataformaPadrao } from './outros-buffets';

/** Os textos (aprovados pela dona em 11/11/2026). */
// padrão-dos-textos: manter (texto aprovado pela dona em 11/11/2026: os nomes da Loja de Testes e da Administração geral)
export const NOME_DA_LOJA_DE_TESTES = 'Loja de Testes — Regra 3';
export const VOLTAR_A_ADMINISTRACAO_GERAL = 'Voltar à administração geral';
export const ADMINISTRANDO_COMO = 'Administrando como Festa salva';
export const voceEstaNaLoja = (nome: string) => `Você está na loja ${nome}`;

/** O que mostrar: outra loja (a volta pede ao servidor) ou a loja de testes (a volta é um link). */
type Onde = { tipo: 'outra-loja'; nome: string } | { tipo: 'loja-de-testes' };

export function IndicadorDaEntrada({ plataforma = plataformaPadrao }: { plataforma?: Plataforma }) {
  const { dentroDoBuffet, outrosBuffets } = useSessaoAdm();
  const { pathname } = useLocation();
  const [erro, setErro] = useState('');
  // dentro da Administração geral não há indicador (ela tem o próprio topo)
  const naGeral = pathname === INICIO_DA_ADMINISTRACAO_GERAL || pathname.startsWith(`${INICIO_DA_ADMINISTRACAO_GERAL}/`);
  const onde: Onde | null = dentroDoBuffet ? { tipo: 'outra-loja', nome: dentroDoBuffet.nome } : outrosBuffets && !naGeral ? { tipo: 'loja-de-testes' } : null;
  if (!onde) return null;
  async function voltar() {
    try {
      // a página da Administração geral que o servidor diz (/regra3/adm/geral/lojas)
      const { voltar: endereco } = await plataforma.sair();
      window.location.assign(endereco);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }
  const botao = (tamanho: 'sm' | 'xs') =>
    onde.tipo === 'outra-loja' ? (
      <Button size="sm" variant="outline" className={cn('border-geral bg-card text-foreground', tamanho === 'xs' && 'h-7 px-2.5 text-[12px]')} onClick={() => void voltar()}>
        <ArrowLeft aria-hidden />
        {VOLTAR_A_ADMINISTRACAO_GERAL}
      </Button>
    ) : (
      <Button asChild size="sm" variant="outline" className={cn('border-geral bg-card text-foreground', tamanho === 'xs' && 'h-7 px-2.5 text-[12px]')}>
        <Link to={INICIO_DA_ADMINISTRACAO_GERAL}>
          <ArrowLeft aria-hidden />
          {VOLTAR_A_ADMINISTRACAO_GERAL}
        </Link>
      </Button>
    );
  const rotulo = onde.tipo === 'outra-loja' ? voceEstaNaLoja(onde.nome) : NOME_DA_LOJA_DE_TESTES;
  return (
    <>
      <Moldura rotulo={rotulo} botao={botao('xs')} erro={erro} />
      <CartaoFlutuante nome={onde.tipo === 'outra-loja' ? onde.nome : NOME_DA_LOJA_DE_TESTES} botao={botao('sm')} />
    </>
  );
}

/** A altura de um elemento na página (`--altura-do-aviso`), enquanto ele existir. */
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

/** (A) A moldura: a borda em volta da tela e a aba no canto de cima, à direita, logo abaixo do topo. */
function Moldura({ rotulo, botao, erro }: { rotulo: string; botao: React.ReactNode; erro: string }) {
  const ref = useAlturaDoAviso();
  return (
    <>
      <div aria-hidden data-moldura-da-plataforma className="pointer-events-none fixed inset-0 z-40 border-[3px] border-geral print:hidden" />
      {/* a linha da aba acompanha a rolagem logo abaixo do topo; só a aba recebe cliques */}
      <div ref={ref} data-aviso-da-plataforma className="pointer-events-none sticky top-16 z-30 flex justify-end px-[3px] print:hidden">
        <div role="status" className="pointer-events-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-x-3 gap-y-1 rounded-bl-md bg-geral py-1 pl-3 pr-2 text-[13px] font-semibold text-geral-foreground shadow-cartao">
          <span className="min-w-0 truncate">{rotulo}</span>
          {botao}
          {erro && <span className="basis-full text-right font-normal">{erro}</span>}
        </div>
      </div>
    </>
  );
}

const CHAVE_RECOLHIDO = 'encomendas:indicador-recolhido';

/** (B) O cartão flutuante no canto de baixo, à direita; recolhe numa pílula (lembrado nesta aba). */
function CartaoFlutuante({ nome, botao }: { nome: string; botao: React.ReactNode }) {
  const [recolhido, setRecolhido] = useState(() => {
    try {
      return sessionStorage.getItem(CHAVE_RECOLHIDO) === '1';
    } catch {
      return false;
    }
  });
  function mudar(valor: boolean) {
    setRecolhido(valor);
    try {
      sessionStorage.setItem(CHAVE_RECOLHIDO, valor ? '1' : '0');
    } catch {
      // sem armazenamento, só não lembra
    }
  }
  const { logo, logoEscuro } = useLogosDoBuffet();
  // o logo da loja; sem logo, o ícone de loja
  const marca = (altura: number) => (logo || logoEscuro ? <Logo altura={altura} decorativa semLogo="nada" /> : <Building2 className="size-4 text-geral-forte" aria-hidden />);
  // no computador largo, embaixo do menu da esquerda (não cobre os botões da página); nas telas menores, no canto direito
  const lugar = 'fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-40 lg:left-3 lg:right-auto print:hidden';
  if (recolhido)
    return (
      <button
        type="button"
        data-cartao-da-plataforma
        aria-expanded={false}
        onClick={() => mudar(false)}
        className={cn(lugar, 'flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border-2 border-geral bg-card py-1.5 pl-2 pr-3 text-[13px] font-semibold shadow-elevado transition-colors hover:bg-geral-suave')}
      >
        <span className="grid h-6 shrink-0 place-items-center overflow-hidden">
          {marca(18)}
        </span>
        <span className="min-w-0 truncate">{nome}</span>
        <ChevronUp className="h-4 w-4 shrink-0 text-geral-forte" aria-hidden />
      </button>
    );
  return (
    <section
      aria-label={nome}
      data-cartao-da-plataforma
      className={cn(lugar, 'w-[min(20rem,calc(100vw-2rem))] overflow-hidden lg:w-[13.5rem] rounded-lg border border-border/80 bg-card shadow-elevado')}
    >
      <div className="h-1 bg-geral" aria-hidden />
      <div className="grid gap-3 p-3.5">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-14 shrink-0 place-items-center overflow-hidden rounded-md border border-border/80 bg-background px-1">
            {marca(22)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-titulo text-[15px] font-semibold leading-snug">{nome}</p>
            <p className="text-[12px] font-medium text-geral-forte">{ADMINISTRANDO_COMO}</p>
          </div>
          <button
            type="button"
            aria-expanded
            aria-label="Recolher"
            onClick={() => mudar(true)}
            className="-mr-1 -mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ChevronDown className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <div className="[&>*]:h-auto [&>*]:min-h-9 [&>*]:w-full [&>*]:whitespace-normal [&>*]:py-1.5 [&>*]:leading-tight">{botao}</div>
      </div>
    </section>
  );
}
