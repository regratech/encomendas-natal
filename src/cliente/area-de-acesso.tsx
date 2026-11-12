import { ArrowLeft, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useSessao, useSessaoAdm, useSessaoCliente } from '@/autenticacao/sessao';
import { BotaoDoTema } from '@/componentes/botao-do-tema';
import { Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { LogoDoInicio } from '@/componentes/topo';
import { areaDoCaminho, caminhoInterno, paginaDeEntrar } from '@/dominio/destinos';
import { cn } from '@/lib/utils';

/** As páginas de acesso: abrem sem o topo da loja e sem a barra da sacola, só com a moldura de `CartaoDeAcesso`. */
export const PAGINAS_DE_ACESSO = ['/entrar', '/criar-conta', '/recuperar-senha', '/criar-senha', '/completar-cadastro'];

/** Arco fino de enfeite, na cor de destaque do conjunto em uso (`currentColor`). */
function Arco({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 200" fill="none" aria-hidden="true" focusable="false" className={cn('pointer-events-none absolute', className)}>
      <path d="M4 196A192 192 0 0 1 196 4" stroke="currentColor" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** A troca entre Entrar e Criar Conta: no computador, no alto à direita; no celular, abaixo do formulário. */
export interface TrocaDeAcesso {
  /** Só no celular, antes do link ("Não Tem Conta?"). */
  pergunta: string;
  /** Só no computador, antes do link ("Já Tem Conta?"), com a seta. */
  perguntaNoComputador?: string;
  rotulo: string;
  para: string;
}

/**
 * A moldura das telas de acesso (redesign de 16/10/2026, o desenho que a dona escolheu): fundo suave com dois arcos
 * finos e um cartão grande. Com `painel` (Entrar e Criar Conta), no computador o cartão tem o painel da esquerda (logo,
 * traço, frase e texto) e o formulário à direita; no celular, é um cartão só, com o logo no alto e "Voltar ao Início".
 * Sem `painel` (Esqueci Minha Senha, Criar Senha, Completar Cadastro), é o cartão só em qualquer tela. TODAS as cores
 * vêm das variáveis do tema (o conjunto de Configurações › Identidade Visual): nada de cor escrita aqui.
 */
export function CartaoDeAcesso(props: {
  titulo: string;
  subtitulo?: string;
  children: ReactNode;
  /** O painel da esquerda, no computador. */
  painel?: { frase: string; texto: string };
  /** Seta de voltar no alto do cartão (sem painel). */
  voltar?: ReactNode;
  troca?: TrocaDeAcesso;
  /** Esconde o "Voltar ao início" do celular (a página que já é o início, como o entrar geral da raiz). */
  semVoltarAoInicio?: boolean;
  /**
   * Uma palavra no lugar do logo, no painel e no alto do cartão (06/11/2026: "ADMINISTRADOR" no entrar geral,
   * "COZINHA" e "ENTREGADOR" nas páginas de entrar da equipe). Sem ela, o logo de sempre.
   */
  palavra?: string;
}) {
  const { titulo, subtitulo, children, painel, voltar, troca, semVoltarAoInicio, palavra } = props;
  return (
    <div
      data-tela-de-acesso
      className="relative isolate flex min-h-[100dvh] w-full min-w-0 items-start justify-center overflow-hidden bg-background bg-[radial-gradient(ellipse_at_top_left,hsl(var(--destaque-suave))_0%,transparent_60%)] px-4 pb-6 pt-16 sm:items-center sm:pb-10 lg:px-8"
    >
      {/* o sol/lua (Modo Claro e Modo Escuro), no alto da tela, acima do cartão */}
      <BotaoDoTema className="absolute right-3 top-3 z-10 sm:right-5" />
      <Arco className="-left-20 -top-20 -z-10 hidden h-64 w-64 text-primary/30 sm:block" />
      <Arco className="-bottom-24 -right-16 -z-10 hidden h-72 w-72 rotate-180 text-primary/25 sm:block" />
      <div
        className={cn(
          'relative w-full min-w-0 overflow-hidden rounded-[28px] border border-border/70 bg-card shadow-elevado',
          painel ? 'max-w-[480px] lg:grid lg:min-h-[640px] lg:max-w-[1080px] lg:grid-cols-[38fr_62fr]' : 'max-w-[480px]',
        )}
      >
        {painel && (
          <aside data-painel-de-acesso className="relative hidden flex-col overflow-hidden bg-accent px-10 pb-16 pt-12 lg:flex xl:px-12">
            {palavra ? <Palavra texto={palavra} grande /> : <LogoDoInicio altura={40} rotulo="Início" />}
            <span aria-hidden className="mt-12 block h-0.5 w-10 rounded-full bg-primary" />
            <p className="mt-6 font-titulo text-[32px] font-semibold leading-[1.15] tracking-[-0.015em] text-foreground [text-wrap:balance]">{painel.frase}</p>
            <p className="mt-4 max-w-[30ch] text-muted-foreground">{painel.texto}</p>
            {/* a forma macia e o arco fino do pé do painel */}
            <span aria-hidden className="pointer-events-none absolute -bottom-40 -left-28 h-80 w-80 rounded-full bg-primary/[0.07]" />
            <Arco className="-bottom-10 -right-10 h-48 w-48 text-primary/40" />
          </aside>
        )}
        <section className="flex min-w-0 flex-col px-5 py-6 sm:px-10 sm:py-10 lg:px-14 lg:py-10 xl:px-20">
          {/* o alto do cartão no celular (com painel) ou sempre (sem painel): o logo e o caminho de volta */}
          <div className={cn('mb-8 flex items-center justify-between gap-3', painel && 'lg:hidden')}>
            {palavra ? <Palavra texto={palavra} /> : <LogoDoInicio altura={26} rotulo="Início" />}
            {painel ? (semVoltarAoInicio ? null : (
              <Link to="/" className={cn(LINK_DO_RODAPE, 'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[13px] sm:text-sm')}>
                <ArrowLeft aria-hidden className="size-4" />
                Voltar ao início
              </Link>
            )) : (
              voltar
            )}
          </div>
          {troca && (
            <p className="order-last mt-8 text-center text-sm text-muted-foreground lg:order-first lg:mb-6 lg:mt-0 lg:self-end">
              <span className="lg:hidden">{troca.pergunta} </span>
              {troca.perguntaNoComputador && (
                <span className="hidden lg:inline">
                  <ArrowLeft aria-hidden className="mr-1 inline size-4 align-[-3px]" />
                  {troca.perguntaNoComputador}{' '}
                </span>
              )}
              <Link to={troca.para} className={LINK_DO_RODAPE}>
                {troca.rotulo}
              </Link>
            </p>
          )}
          <div className="mx-auto w-full max-w-[420px] lg:my-auto">
            <h1 className="font-titulo text-[28px] font-semibold leading-tight sm:text-[32px]">{titulo}</h1>
            {subtitulo && <p className="mt-2 text-muted-foreground">{subtitulo}</p>}
            <div className="mt-7">{children}</div>
          </div>
        </section>
      </div>
    </div>
  );
}

/** A palavra no lugar do logo (`CartaoDeAcesso`): na mesma altura dele, em letras de título. */
function Palavra({ texto, grande }: { texto: string; grande?: boolean }) {
  return <p className={cn('font-titulo font-semibold tracking-[0.06em] text-foreground', grande ? 'text-[30px] leading-10' : 'text-[20px] leading-[26px]')}>{texto}</p>;
}

/** A linha pequena do escudo, no formulário de Criar Conta (em Entrar ela saiu, a pedido da dona em 16/10). */
export function NotaDeSeguranca({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn('flex items-center justify-center gap-2 text-[13px] text-muted-foreground', className)}>
      <ShieldCheck aria-hidden className="size-4 shrink-0 text-primary" />
      <span className="[text-wrap:balance]">{children}</span>
    </p>
  );
}

/** O olho do campo da senha: mostra ou esconde o que foi digitado. */
export function BotaoVerSenha({ visivel, aoTrocar }: { visivel: boolean; aoTrocar(): void }) {
  return (
    <Button type="button" variant="ghost" size="icon" aria-label={visivel ? 'Esconder senha' : 'Mostrar senha'} aria-pressed={visivel} onClick={aoTrocar}>
      {visivel ? <EyeOff /> : <Eye />}
    </Button>
  );
}

/** Link de texto das telas de acesso ("Criar Conta", "Entrar", "Esqueceu Sua Senha?"). */
export const LINK_DO_RODAPE =
  'font-semibold text-primary-forte underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';

/** Linha "ou" entre o formulário e o botão do Google. */
export function Separador() {
  return (
    <div className="my-6 flex items-center gap-3 text-[13px] text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      ou
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

/**
 * Quem pode abrir esta parte do app (as guardas das telas, iguais à regra do servidor): sem a sessão DESTA área, vai
 * para a página única de entrar com `?voltar=` (volta para cá depois), mesmo que outra área esteja aberta no mesmo
 * navegador (16/10/2026: as sessões de cada área convivem; a cozinha entra no computador da dona sem tirar o
 * administrador). Enquanto pergunta quem entrou, espera.
 */
export function useGuardaDoPapel(permitido: boolean, paraEntrar?: (voltar: string) => ReactNode | null): ReactNode | null {
  const { carregando, contas } = useSessao();
  const local = useLocation();
  if (permitido) return null;
  if (carregando) return <Carregando />;
  // sessões por aba: contas desta área abertas em outras abas. Desde 29/10/2026 (pedido da dona) a aba nova não
  // pergunta mais qual usar ("Escolha a conta" saiu): usa a primeira sozinha; outra conta, só saindo e entrando de novo
  if (contas && contas.area === areaDoCaminho(local.pathname)) return <UsarContaAberta voltar={local.pathname + local.search} />;
  // a área pode ter a própria página de entrar (o ADM: a de entrar geral, na raiz do site); sem ela, a de sempre
  const propria = paraEntrar?.(local.pathname + local.search);
  if (propria) return propria;
  const estado = semAnterior(local) ? { semAnterior: true } : undefined;
  return <Navigate to={paginaDeEntrar(local.pathname + local.search)} state={estado} replace />;
}

/**
 * A aba nova de uma área com contas já abertas em outras abas deste navegador passa a usar a primeira delas, sem
 * perguntar (29/10/2026: a dona pediu para tirar a tela "Escolha a conta", que repetia a mesma conta). Se não der
 * (a sessão venceu no meio), vai para a página de entrar.
 */
function UsarContaAberta({ voltar }: { voltar: string }) {
  const { contas, usarConta } = useSessao();
  const [falhou, setFalhou] = useState(false);
  const primeira = contas?.lista[0]?.aba;
  useEffect(() => {
    if (!primeira) return;
    let ativo = true;
    usarConta(primeira, voltar).catch(() => ativo && setFalhou(true));
    return () => {
      ativo = false;
    };
  }, [primeira, voltar, usarConta]);
  if (falhou || !primeira) return <Navigate to={paginaDeEntrar(voltar)} replace />;
  return <Carregando />;
}

/** A página foi a primeira aberta no app (nada do app antes dela no histórico)? */
export const semAnterior = (local: { key: string; state: unknown }) => local.key === 'default' || !!(local.state as { semAnterior?: unknown } | null)?.semAnterior;

/** Rota que só abre com conta de cliente; sem conta, vai para /entrar e depois volta. */
export function ExigeCliente() {
  const { conta, carregando } = useSessaoCliente();
  // o pedido de teste (12/11/2026): sem conta, a administradora da plataforma abre o Finalizar e a "Encomenda recebida"
  const { clienteDeTeste } = useSessaoAdm();
  const { pathname } = useLocation();
  const teste = !!clienteDeTeste && (pathname === '/finalizar' || /^\/pedido\/[^/]+\/recebido$/.test(pathname));
  const guarda = useGuardaDoPapel(!!conta || teste);
  if (carregando && !conta) return <Carregando />;
  return guarda ?? <Outlet />;
}

/** O `?voltar=` do endereço (ou, de antes, o `state.voltar` da navegação), só quando é um caminho deste site. */
export function voltarDoEndereco(parametros: URLSearchParams, estado: unknown): string | undefined {
  return caminhoInterno(parametros.get('voltar')) ?? caminhoInterno((estado as { voltar?: unknown } | null)?.voltar);
}

/** O caminho levando o `?voltar=` adiante (de Entrar para Criar Conta e de volta). */
export const comVoltar = (caminho: string, voltar?: string) => (voltar ? `${caminho}?${new URLSearchParams({ voltar })}` : caminho);
