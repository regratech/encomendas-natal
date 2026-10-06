import { Outlet, useRoutes } from 'react-router-dom';
import { ExigeCliente } from '@/cliente/area-de-acesso';
import { Confirmacao } from '@/cliente/confirmacao';
import { CriarConta } from '@/cliente/criar-conta';
import { Entrar } from '@/cliente/entrar';
import { Finalizar } from '@/cliente/finalizar';
import { Loja } from '@/cliente/loja';
import { BarraDaSacola, ProvedorDaSacola } from '@/cliente/sacola';
import { RecuperarSenha } from '@/cliente/recuperar-senha';
import { Topo } from '@/componentes/topo';
import { Cabecalho } from '@/componentes/pagina';

function LayoutCliente() {
  return (
    <ProvedorDaSacola>
      <Topo area="cliente" />
      <main className="mx-auto max-w-5xl px-4 pb-28 sm:px-6">
        <Outlet />
      </main>
      <BarraDaSacola />
    </ProvedorDaSacola>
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
        {
          element: <ExigeCliente />,
          children: [
            { path: 'finalizar', element: <Finalizar /> },
            { path: 'pedido/:id/recebido', element: <Confirmacao /> },
          ],
        },
        { path: '*', element: <Loja /> },
      ],
    },
  ]);
}
