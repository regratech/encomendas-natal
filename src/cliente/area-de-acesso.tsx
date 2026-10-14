import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Logo } from '@/componentes/logo';
import { Carregando } from '@/componentes/pagina';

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
        <Logo altura={36} decorativa />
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

/** Rota que só abre com conta de cliente; sem conta, vai para /entrar e depois volta. */
export function ExigeCliente() {
  const { conta, carregando } = useSessaoCliente();
  const local = useLocation();
  if (carregando) return <Carregando />;
  if (!conta) return <Navigate to="/entrar" state={{ voltar: local.pathname }} replace />;
  return <Outlet />;
}

/** Para onde ir depois de entrar ou criar a conta. */
export function destinoDepoisDeEntrar(estado: unknown): string {
  const voltar = (estado as { voltar?: unknown } | null)?.voltar;
  return typeof voltar === 'string' && voltar.startsWith('/') && !voltar.startsWith('//') && !voltar.startsWith('/\\') ? voltar : '/';
}
