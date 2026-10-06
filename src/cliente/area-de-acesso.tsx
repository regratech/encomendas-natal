import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Carregando } from '@/componentes/pagina';

/** Cartão centralizado das telas de acesso (entrar, criar conta, recuperar senha). */
export function CartaoDeAcesso({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="cartao mx-auto mt-10 max-w-sm p-6 sm:p-8">
      <h1 className="mb-6 text-[24px] font-semibold leading-tight">{titulo}</h1>
      {children}
    </section>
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
