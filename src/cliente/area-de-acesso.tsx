import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useSessao, useSessaoCliente } from '@/autenticacao/sessao';
import { Carregando } from '@/componentes/pagina';
import { LogoDoInicio } from '@/componentes/topo';
import { caminhoInterno, paginaDeEntrar } from '@/dominio/destinos';

/** Logo centralizada e, abaixo dela, o cartão das telas de acesso (entrar, criar conta, recuperar senha). */
export function CartaoDeAcesso(props: {
  titulo: string;
  children: ReactNode;
  /** Seta de voltar acima da logo. */
  voltar?: ReactNode;
  /** Linha abaixo do cartão (ex.: "Não Tem Conta? Criar Conta"). */
  rodape?: ReactNode;
}) {
  const { titulo, children, voltar, rodape } = props;
  return (
    <div className="mx-auto mt-8 w-full max-w-[400px] sm:mt-14">
      {voltar && <div className="mb-4">{voltar}</div>}
      <div className="mb-7 flex justify-center">
        {/* o logo leva ao início da tela de quem está usando (a loja, para quem ainda não entrou) */}
        <LogoDoInicio altura={36} rotulo="Início" />
      </div>
      <section className="cartao px-5 py-7 sm:px-8 sm:py-9">
        <h1 className="mb-7 text-center text-[26px] font-semibold leading-tight">{titulo}</h1>
        {children}
      </section>
      {rodape && <div className="mt-6 text-center text-sm text-muted-foreground">{rodape}</div>}
    </div>
  );
}

/** Link de texto abaixo do cartão de acesso ("Criar Conta", "Entrar"). */
export const LINK_DO_RODAPE =
  'font-semibold text-primary-forte underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** Linha "ou" entre o formulário e o botão do Google. */
export function Separador() {
  return (
    <div className="my-6 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-fraca">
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
export function useGuardaDoPapel(permitido: boolean): ReactNode | null {
  const { carregando } = useSessao();
  const local = useLocation();
  if (permitido) return null;
  if (carregando) return <Carregando />;
  const estado = semAnterior(local) ? { semAnterior: true } : undefined;
  return <Navigate to={paginaDeEntrar(local.pathname + local.search)} state={estado} replace />;
}

/** A página foi a primeira aberta no app (nada do app antes dela no histórico)? */
export const semAnterior = (local: { key: string; state: unknown }) => local.key === 'default' || !!(local.state as { semAnterior?: unknown } | null)?.semAnterior;

/** Rota que só abre com conta de cliente; sem conta, vai para /entrar e depois volta. */
export function ExigeCliente() {
  const { conta, carregando } = useSessaoCliente();
  const guarda = useGuardaDoPapel(!!conta);
  if (carregando && !conta) return <Carregando />;
  return guarda ?? <Outlet />;
}

/** O `?voltar=` do endereço (ou, de antes, o `state.voltar` da navegação), só quando é um caminho deste site. */
export function voltarDoEndereco(parametros: URLSearchParams, estado: unknown): string | undefined {
  return caminhoInterno(parametros.get('voltar')) ?? caminhoInterno((estado as { voltar?: unknown } | null)?.voltar);
}

/** O caminho levando o `?voltar=` adiante (de Entrar para Criar Conta e de volta). */
export const comVoltar = (caminho: string, voltar?: string) => (voltar ? `${caminho}?${new URLSearchParams({ voltar })}` : caminho);
