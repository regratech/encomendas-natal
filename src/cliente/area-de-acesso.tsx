import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Logo } from '@/componentes/logo';
import { Carregando } from '@/componentes/pagina';

/** Logo centralizada e, abaixo dela, o cartão das telas de acesso (entrar, criar conta, recuperar senha). */
export function CartaoDeAcesso({ titulo, children, voltar }: { titulo: string; children: ReactNode; /** Seta de voltar acima da logo. */ voltar?: ReactNode }) {
  return (
    <div className="mx-auto mt-8 max-w-sm sm:mt-12">
      {voltar && <div className="mb-4">{voltar}</div>}
      <div className="mb-6 flex justify-center">
        <Logo altura={36} decorativa />
      </div>
      <section className="cartao p-6 sm:p-8">
        <h1 className="mb-6 text-[24px] font-semibold leading-tight">{titulo}</h1>
        {children}
      </section>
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
