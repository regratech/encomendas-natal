import { Outlet, useRoutes } from 'react-router-dom';
import { CriarConta } from '@/cliente/criar-conta';
import { Entrar } from '@/cliente/entrar';
import { RecuperarSenha } from '@/cliente/recuperar-senha';
import { Topo } from '@/componentes/topo';
import { Cabecalho } from '@/componentes/pagina';

function LayoutCliente() {
  return (
    <>
      <Topo area="cliente" />
      <main className="mx-auto max-w-5xl px-4 pb-28 sm:px-6">
        <Outlet />
      </main>
    </>
  );
}

function LayoutAdm() {
  return (
    <>
      <Topo area="adm" />
      <main className="mx-auto max-w-5xl px-4 pb-28 sm:px-6">
        <Outlet />
      </main>
    </>
  );
}

/** As duas áreas do app: a loja do cliente em `/` e a administração em `/adm`. */
export function RotasDoApp() {
  return useRoutes([
    { path: '/adm/*', element: <LayoutAdm />, children: [{ path: '*', element: <Cabecalho titulo="Pedidos" /> }] },
    {
      path: '/*',
      element: <LayoutCliente />,
      children: [
        { path: 'entrar', element: <Entrar /> },
        { path: 'criar-conta', element: <CriarConta /> },
        { path: 'recuperar-senha', element: <RecuperarSenha /> },
        { path: '*', element: <Cabecalho titulo="Encomendas de Natal" /> },
      ],
    },
  ]);
}
