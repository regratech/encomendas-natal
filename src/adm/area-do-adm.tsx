/**
 * A área do ADM inteira num arquivo só de entrada (análise de desempenho de 28/10/2026): o app carrega este pedaço do
 * código só quando alguém abre `/adm` (`React.lazy` em `app.tsx`). A loja, a página de entrar, a cozinha e o entregador
 * não baixam as telas do ADM. Tudo daqui vem num pedaço só: trocar de página dentro do ADM não espera outro download.
 */
import { LogOut } from 'lucide-react';
import { Suspense, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { SinoDaCaixa } from './caixa-de-entrada';
import { BotaoDoMenu, MenuFixo, PainelDoMenu, useMenuLateral } from './menu-lateral';
import { IdentificacaoNoTopo, IndicadorDaEntrada, VoltarNoTopo } from './indicador-da-entrada';
import { ProvedorDaGuardaDeSaida, useSairComGuarda } from './rascunho-do-produto';
import { useSessao, useSessaoAdm, useSessaoCliente } from '@/autenticacao/sessao';
import { prefixoDaLoja } from '@/dominio/endereco-da-loja';
import { Button } from '@/componentes/ui/button';
import { useGuardaDoPapel } from '@/cliente/area-de-acesso';
import { irParaEntrarGeral, IrParaEntrarGeral } from '@/cliente/entrar-geral';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Topo } from '@/componentes/topo';
import { areaDoCaminho, AREAS, podeAcessar, type Area } from '@/dominio/permissoes';
import { cn } from '@/lib/utils';

export { CaixaDeEntrada } from './caixa-de-entrada';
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
export { AvisosDaGeral, InicioDaGeral, LayoutGeral, ModelosDaGeral, NovidadesDaGeral } from './administracao-geral';
export { FichaDoBuffet } from './ficha-do-buffet';
export { AbrirVitrineDoBuffet, EntrarNaLojaNestaAba } from './abrir-vitrine-do-buffet';
export { Notificacoes } from './notificacoes';
export { NossosModelos } from './nossos-modelos';
export { EmbalagensDosModelos, EventosDosModelos, InsumosDosModelos, LayoutDosModelos, ProdutosDosModelos, ReceitasDosModelos } from './modelos-festa-salva';
export { PedidoAdm } from './pedido-adm';
export { Producao } from './producao';
export { Pedidos } from './pedidos';
export { Preparos } from './preparos';
export { ProdutoAdm } from './produto-adm';
export { Produtos } from './produtos';
export { Receita } from './receita';
export { Receitas } from './receitas';
export { Relatorio } from './relatorio';
export { Avaliacoes } from './avaliacoes';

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
        // a caixa de entrada (09/11/2026): só o administrador do buffet (o sino confere o perfil)
        sino={logado ? <SinoDaCaixa /> : undefined}
        // a administradora da plataforma (11/11/2026): no topo, o selo "Administração geral" com o nome da loja e a volta
        selo={logado ? <IdentificacaoNoTopo /> : undefined}
        direita={
          logado ? (
            <>
              <BotaoSairDoAdm sair={() => void sairDoAdm()} />
              {/* "Voltar à administração geral" por último, depois de todos os ícones do topo (pedido da dona de 13/11/2026) */}
              <VoltarNoTopo />
            </>
          ) : undefined
        }
      />
      {/* a administradora da plataforma: dentro de outra loja (só nesta aba) ou na Loja de Testes: a moldura e, no celular, a pílula */}
      {logado && <IndicadorDaEntrada />}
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
