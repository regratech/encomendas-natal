/**
 * A área do ADM inteira num arquivo só de entrada (análise de desempenho de 28/10/2026): o app carrega este pedaço do
 * código só quando alguém abre `/adm` (`React.lazy` em `app.tsx`). A loja, a página de entrar, a cozinha e o entregador
 * não baixam as telas do ADM. Tudo daqui vem num pedaço só: trocar de página dentro do ADM não espera outro download.
 */
import { LogOut } from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { BotaoDoMenu, MenuFixo, PainelDoMenu, useMenuLateral } from './menu-lateral';
import { AvisoDaPlataforma } from './outros-buffets';
import { ProvedorDaGuardaDeSaida, useSairComGuarda } from './rascunho-do-produto';
import { useSessao, useSessaoAdm, useSessaoCliente } from '@/autenticacao/sessao';
import { prefixoDaLoja } from '@/dominio/endereco-da-loja';
import { Button } from '@/componentes/ui/button';
import { useGuardaDoPapel } from '@/cliente/area-de-acesso';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Topo } from '@/componentes/topo';
import { areaDoCaminho, AREAS, podeAcessar, type Area } from '@/dominio/permissoes';
import { cn } from '@/lib/utils';

export { Comanda } from './comanda';
export { ListaDeCompras } from './compras';
export { Configuracoes } from './configuracoes';
export { Cozinha } from './cozinha';
export { Embalagens } from './embalagens';
export { FormularioDaReceita } from './formulario-receita';
export { Entregas } from './entregas';
export { Usuarios } from './usuarios';
export { Insumos } from './insumos';
export { OutrosBuffets } from './outros-buffets';
export { FichaDoBuffet } from './ficha-do-buffet';
export { Notificacoes } from './notificacoes';
export { PedidoAdm } from './pedido-adm';
export { Producao } from './producao';
export { Pedidos } from './pedidos';
export { Preparos } from './preparos';
export { ProdutoAdm } from './produto-adm';
export { Produtos } from './produtos';
export { Receita } from './receita';
export { Receitas } from './receitas';
export { Relatorio } from './relatorio';

/**
 * A página de entrar geral dos administradores, na raiz do site (fora da barra da loja): "quando qualquer adm clica para
 * sair da página de adm precisa voltar para a página de login adm" (pedido da dona de 06/11/2026). Página inteira, porque
 * `/regra3/adm` e `/<nome>/adm` têm a barra da loja como base das rotas. `voltar` só vai junto quando é um `/adm…` da raiz.
 */
export function irParaEntrarGeral(voltar?: string) {
  window.location.assign(`${window.location.origin}${voltar ? `/?${new URLSearchParams({ voltar })}` : '/'}`);
}

function IrParaEntrarGeral({ voltar }: { voltar?: string }) {
  useEffect(() => irParaEntrarGeral(voltar), [voltar]);
  return <Carregando />;
}

/** Sair do ADM: com mudanças não salvas num produto, pergunta antes (guarda de saída). */
function BotaoSairDoAdm({ sair }: { sair(): void }) {
  const sairComGuarda = useSairComGuarda();
  return (
    <Button variant="ghost" size="sm" onClick={() => sairComGuarda(sair)} aria-label="Sair">
      <LogOut aria-hidden />
      <span className="hidden sm:inline">Sair</span>
    </Button>
  );
}

/**
 * Área do ADM, separada da do cliente: sem sessão, qualquer rota de `/adm` leva à página de entrar geral, na raiz do
 * site (06/11/2026; com `?voltar=` só no `/adm` da raiz); fora da raiz e da barra da loja, à página única de entrar;
 * com a sessão de um cliente, à loja (rodada 5). Sair também leva à página de entrar geral.
 * Com sessão: o menu lateral (fixo no computador largo; painel pelo ☰ nas telas menores) e a página ao lado.
 * Quem decide o que o perfil abre é `permissoes.ts` (o mesmo ponto que o menu usa): uma área que o perfil não acessa
 * leva à primeira que ele acessa.
 */
export function LayoutAdm() {
  const { logado, sair, perfil } = useSessaoAdm();
  const { raiz } = useSessao();
  const { conta } = useSessaoCliente();
  const [saindo, setSaindo] = useState(false);
  // sem administrador: a página de entrar geral (na raiz do endereço principal ou fora da barra da loja); a cliente
  // que entrou continua indo para a loja dela, como antes
  const guarda = useGuardaDoPapel(logado, (voltar) => {
    if (conta) return null;
    if (prefixoDaLoja(window.location.pathname)) return <IrParaEntrarGeral />;
    return raiz ? <IrParaEntrarGeral voltar={voltar} /> : null;
  });
  async function sairDoAdm() {
    setSaindo(true);
    await sair();
    irParaEntrarGeral();
  }
  const { pathname } = useLocation();
  const menu = useMenuLateral();
  // só o quadro de Entregas usa a largura toda; nas outras páginas nada é cortado em silêncio
  const noQuadro = pathname.replace(/\/+$/, '') === '/adm/entregas';
  const area = areaDoCaminho(pathname);
  const barrada = area !== null && !podeAcessar(perfil, area);
  const permitida = (Object.keys(AREAS) as Area[]).find((a) => podeAcessar(perfil, a));
  const pagina = !barrada ? (
    <Suspense fallback={<Carregando />}>
      <Outlet />
    </Suspense>
  ) : permitida ? (
    <Navigate to={AREAS[permitida]} replace />
  ) : (
    <Alerta className="mt-8">Você não tem acesso a esta área.</Alerta>
  );
  return (
    <ProvedorDaGuardaDeSaida>
      <Topo
        area="adm"
        esquerda={logado ? <BotaoDoMenu aoClicar={menu.alternar} expandido={menu.expandido} /> : undefined}
        direita={logado ? <BotaoSairDoAdm sair={() => void sairDoAdm()} /> : undefined}
      />
      {/* F4: esta aba está em outro buffet (a administradora da plataforma) */}
      {logado && <AvisoDaPlataforma />}
      <div className="flex">
        {logado && <MenuFixo recolhido={menu.recolhido} />}
        {/* em Entregas, corta o que passar da tela, sem criar rolagem lateral na página (o quadro rola por dentro) */}
        <div className={cn('min-w-0 flex-1', noQuadro && 'overflow-x-clip')}>
          <main className={cn('mx-auto px-4 pb-28 sm:px-6', noQuadro ? 'max-w-none lg:px-8' : 'max-w-5xl')}>{saindo ? <Carregando /> : logado ? pagina : guarda}</main>
        </div>
      </div>
      {logado && <PainelDoMenu aberto={menu.painelAberto} aoMudar={menu.setPainelAberto} />}
    </ProvedorDaGuardaDeSaida>
  );
}
