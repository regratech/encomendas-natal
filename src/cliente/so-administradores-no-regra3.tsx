import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Carregando } from '@/componentes/pagina';
import { paginaDeEntrar } from '@/dominio/destinos';
import { nomeDaLojaNoCaminho } from '@/dominio/endereco-da-loja';

/** As páginas que abrem em `/regra3` para qualquer pessoa: a de entrar do administrador e as da senha. */
export const PAGINAS_ABERTAS_NO_REGRA_3 = ['/entrar', '/recuperar-senha', '/criar-senha'];

/**
 * A vitrine do Regra 3 é só dos administradores (isolamento, 06/11/2026): em `/regra3`, fora das páginas abertas e sem
 * o ADM entrado, a tela vai para a página de entrar do administrador. Vale o ADM entrado, nunca a sessão de cliente
 * (o servidor ainda pode lembrar um cliente antigo do Regra 3). Nos outros buffets e fora de uma loja, nada muda.
 * O roteador da loja usa o nome dela como `basename`: o nome vem do endereço do navegador, a página, do roteador.
 */
export function SoAdministradoresNoRegra3({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { logado, carregando } = useSessaoAdm();
  if (nomeDaLojaNoCaminho(window.location.pathname) !== 'regra3' || PAGINAS_ABERTAS_NO_REGRA_3.includes(pathname)) return <>{children}</>;
  if (carregando) return <Carregando />;
  if (!logado) return <Navigate to={paginaDeEntrar('/adm/pedidos')} replace />;
  return <>{children}</>;
}
