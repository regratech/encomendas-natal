import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useSessao, useSessaoAdm } from '@/autenticacao/sessao';
import { Carregando } from '@/componentes/pagina';
import { nomeDaLojaNoCaminho } from '@/dominio/endereco-da-loja';
import { IrParaEntrarGeral } from './entrar-geral';

/**
 * As páginas que abrem em `/regra3` para qualquer pessoa: as da senha. A de entrar do cliente (`/entrar`, com Criar
 * conta e Google) não: o administrador entra pela página de entrar geral, na raiz do site.
 */
export const PAGINAS_ABERTAS_NO_REGRA_3 = ['/recuperar-senha', '/criar-senha'];

/** Numa página aberta do Regra 3, sem o ADM entrado: a loja não pede o catálogo (o servidor recusaria). */
const VitrineFechada = createContext(false);
export const useVitrineDoRegra3Fechada = () => useContext(VitrineFechada);

/**
 * A vitrine do Regra 3 é só dos administradores (isolamento, 06/11/2026): em `/regra3`, fora das páginas abertas e sem
 * o ADM entrado, a tela vai para a página de entrar geral dos administradores, na raiz do site (sem `voltar`, como o ADM
 * aberto dentro da barra da loja). Vale o ADM entrado, nunca a sessão de cliente (o servidor ainda pode lembrar um
 * cliente antigo do Regra 3). Nos outros buffets e fora de uma loja, nada muda.
 * O roteador da loja usa o nome dela como `basename`: o nome vem do endereço do navegador, a página, do roteador.
 */
export function SoAdministradoresNoRegra3({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { logado, carregando } = useSessaoAdm();
  const { usarAdmDeOutraAba } = useSessao();
  const doRegra3 = nomeDaLojaNoCaminho(window.location.pathname) === 'regra3';
  const aberta = PAGINAS_ABERTAS_NO_REGRA_3.includes(pathname);
  // as sessões são por aba e a aba nova da loja é da área do cliente ("Sua vitrine › Abrir", o endereço digitado): antes
  // de ir para a página de entrar geral, a aba passa a usar o administrador aberto em outra aba, como uma aba nova do ADM
  const [conferida, setConferida] = useState(false);
  // nos outros buffets também (09/11/2026), sem esperar: o administrador entrado em outra aba vê "Importar logo" na vitrine
  const conferir = !(doRegra3 && aberta) && !carregando && !logado && !conferida;
  useEffect(() => {
    if (!conferir) return;
    let ativo = true;
    void usarAdmDeOutraAba().finally(() => ativo && setConferida(true));
    return () => {
      ativo = false;
    };
  }, [conferir, usarAdmDeOutraAba]);
  if (!doRegra3) return <>{children}</>;
  if (aberta) return <VitrineFechada.Provider value={!logado}>{children}</VitrineFechada.Provider>;
  if (carregando || (!logado && !conferida)) return <Carregando />;
  if (!logado) return <IrParaEntrarGeral />;
  return <>{children}</>;
}
