import { ClipboardList, LogOut } from 'lucide-react';
import { useEffect, useLayoutEffect } from 'react';
import { Link, Navigate, Outlet, useLocation, useRoutes } from 'react-router-dom';
import { Comanda } from '@/adm/comanda';
import { ListaDeCompras } from '@/adm/compras';
import { Configuracoes } from '@/adm/configuracoes';
import { Cozinha } from '@/adm/cozinha';
import { Embalagens } from '@/adm/embalagens';
import { FormularioDaReceita } from '@/adm/formulario-receita';
import { Entregas } from '@/adm/entregas';
import { Usuarios } from '@/adm/usuarios';
import { Insumos } from '@/adm/insumos';
import { BotaoDoMenu, MenuFixo, PainelDoMenu, useMenuLateral } from '@/adm/menu-lateral';
import { AvisoDaPlataforma, OutrosBuffets } from '@/adm/outros-buffets';
import { Notificacoes } from '@/adm/notificacoes';
import { NOTIFICACOES_POR_EMAIL_LIGADAS } from '@/dominio/notificacoes';
import { PedidoAdm } from '@/adm/pedido-adm';
import { Producao } from '@/adm/producao';
import { Pedidos } from '@/adm/pedidos';
import { Preparos } from '@/adm/preparos';
import { ProdutoAdm } from '@/adm/produto-adm';
import { Produtos } from '@/adm/produtos';
import { Receita } from '@/adm/receita';
import { Receitas } from '@/adm/receitas';
import { ProvedorDaGuardaDeSaida, useSairComGuarda } from '@/adm/rascunho-do-produto';
import { Relatorio } from '@/adm/relatorio';
import { useSessaoAdm, useSessaoCliente } from '@/autenticacao/sessao';
import { Button } from '@/componentes/ui/button';
import { Acompanhar } from '@/cliente/acompanhar';
import { ExigeCliente, PAGINAS_DE_ACESSO, useGuardaDoPapel } from '@/cliente/area-de-acesso';
import { CompletarCadastro } from '@/cliente/completar-cadastro';
import { Confirmacao } from '@/cliente/confirmacao';
import { CriarConta } from '@/cliente/criar-conta';
import { Entrar } from '@/cliente/entrar';
import { Finalizar } from '@/cliente/finalizar';
import { Loja } from '@/cliente/loja';
import { MeusPedidos } from '@/cliente/meus-pedidos';
import { PedidoDoCliente } from '@/cliente/pedido-do-cliente';
import { BarraDaSacola, ProvedorDaSacola, useSacola } from '@/cliente/sacola';
import { RecuperarSenha } from '@/cliente/recuperar-senha';
import { CriarSenha } from '@/cliente/criar-senha';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Topo } from '@/componentes/topo';
import { AreaDaCozinha } from '@/cozinha/area-da-cozinha';
import { AreaDoEntregador } from '@/entregador/area-do-entregador';
import { areaDoCaminho, AREAS, podeAcessar, type Area } from '@/dominio/permissoes';
import { areaDoCaminho as areaDaTela } from '@/dominio/destinos';
import { ouvirTemaDeOutrasAbas, usarAreaDoTema } from '@/lib/tema';
import { cn } from '@/lib/utils';

/** Lado direito do topo do cliente: com conta, "Meus pedidos" e "Sair"; sem conta, "Entrar". */
function AcoesDoTopo() {
  const { conta, carregando, sair } = useSessaoCliente();
  const { limpar } = useSacola();
  if (carregando) return null;
  if (!conta) {
    return (
      <Button asChild variant="ghost" size="sm">
        <Link to="/entrar">Entrar</Link>
      </Button>
    );
  }
  return (
    <div className="flex items-center gap-1">
      <Button asChild variant="ghost" size="sm">
        <Link to="/meus-pedidos" aria-label="Meus pedidos">
          <ClipboardList aria-hidden />
          <span className="hidden sm:inline">Meus pedidos</span>
        </Link>
      </Button>
      <Button variant="ghost" size="sm" onClick={() => {
          sair();
          limpar(); // o próximo a usar o aparelho não vê a sacola de quem saiu
        }}
        aria-label="Sair">
        <LogOut aria-hidden />
        <span className="hidden sm:inline">Sair</span>
      </Button>
    </div>
  );
}

function LayoutCliente() {
  const { pathname } = useLocation();
  const { conta } = useSessaoCliente();
  // as páginas de acesso (redesign de 16/10/2026) ocupam a tela inteira, com a própria moldura: sem o topo e sem a sacola
  const acesso = PAGINAS_DE_ACESSO.includes(pathname);
  return (
    <ProvedorDaSacola>
      {!acesso && <Topo area="cliente" direita={<AcoesDoTopo />} />}
      <main className={acesso ? undefined : 'mx-auto max-w-5xl px-4 pb-28 sm:px-6'}>
        <Outlet />
      </main>
      {/* a sacola é da loja, que só abre com a conta (26/10/2026): no acompanhamento pelo link, sem conta, não aparece */}
      {!acesso && conta && pathname !== '/finalizar' && <BarraDaSacola />}
    </ProvedorDaSacola>
  );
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
 * Área do ADM, separada da do cliente: sem sessão, qualquer rota de `/adm` leva à página única de entrar (com
 * `?voltar=`, para voltar aqui depois); com a sessão de um cliente, à loja (rodada 5).
 * Com sessão: o menu lateral (fixo no computador largo; painel pelo ☰ nas telas menores) e a página ao lado.
 * Quem decide o que o perfil abre é `permissoes.ts` (o mesmo ponto que o menu usa): uma área que o perfil não acessa
 * leva à primeira que ele acessa.
 */
function LayoutAdm() {
  const { logado, sair, perfil } = useSessaoAdm();
  const guarda = useGuardaDoPapel(logado);
  const { pathname } = useLocation();
  const menu = useMenuLateral();
  // só o quadro de Entregas usa a largura toda; nas outras páginas nada é cortado em silêncio
  const noQuadro = pathname.replace(/\/+$/, '') === '/adm/entregas';
  const area = areaDoCaminho(pathname);
  const barrada = area !== null && !podeAcessar(perfil, area);
  const permitida = (Object.keys(AREAS) as Area[]).find((a) => podeAcessar(perfil, a));
  const pagina = !barrada ? <Outlet /> : permitida ? <Navigate to={AREAS[permitida]} replace /> : <Alerta className="mt-8">Você não tem acesso a esta área.</Alerta>;
  return (
    <ProvedorDaGuardaDeSaida>
      <Topo
        area="adm"
        esquerda={logado ? <BotaoDoMenu aoClicar={menu.alternar} expandido={menu.expandido} /> : undefined}
        direita={logado ? <BotaoSairDoAdm sair={sair} /> : undefined}
      />
      {/* F4: esta aba está em outro buffet (a administradora da plataforma) */}
      {logado && <AvisoDaPlataforma />}
      <div className="flex">
        {logado && <MenuFixo recolhido={menu.recolhido} />}
        {/* em Entregas, corta o que passar da tela, sem criar rolagem lateral na página (o quadro rola por dentro) */}
        <div className={cn('min-w-0 flex-1', noQuadro && 'overflow-x-clip')}>
          <main className={cn('mx-auto px-4 pb-28 sm:px-6', noQuadro ? 'max-w-none lg:px-8' : 'max-w-5xl')}>{logado ? pagina : guarda}</main>
        </div>
      </div>
      {logado && <PainelDoMenu aberto={menu.painelAberto} aoMudar={menu.setPainelAberto} />}
    </ProvedorDaGuardaDeSaida>
  );
}

/**
 * O tema de cada interface (16/10/2026): a cada troca de página, vale o Modo Claro ou Escuro guardado para a área da
 * tela (o ADM que abre `/cozinha` passa a ver o tema da cozinha). A troca feita em outra aba só chega aqui quando é da
 * mesma área.
 */
function useTemaDaArea() {
  const { pathname } = useLocation();
  useLayoutEffect(() => usarAreaDoTema(areaDaTela(pathname)), [pathname]);
  useEffect(() => ouvirTemaDeOutrasAbas(), []);
}

/** As duas áreas do app: a loja do cliente em `/` e a administração em `/adm`. */
export function RotasDoApp() {
  useTemaDaArea();
  return useRoutes([
    {
      path: '/adm',
      element: <LayoutAdm />,
      children: [
        { index: true, element: <Navigate to="/adm/pedidos" replace /> },
        { path: 'pedidos', element: <Pedidos /> },
        { path: 'pedidos/:id', element: <PedidoAdm /> },
        // a comanda é uma página para imprimir (o topo e o menu somem na impressão)
        { path: 'pedidos/:id/comanda', element: <Comanda /> },
        { path: 'entregas', element: <Entregas /> },
        { path: 'producao', element: <Producao /> },
        { path: 'compras', element: <ListaDeCompras /> },
        { path: 'cozinha', element: <Cozinha /> },
        { path: 'produtos', element: <Produtos /> },
        { path: 'produtos/:id', element: <ProdutoAdm /> },
        { path: 'embalagens', element: <Embalagens /> },
        { path: 'receitas', element: <Receitas /> },
        { path: 'receitas/nova', element: <FormularioDaReceita /> },
        { path: 'receitas/:id', element: <Receita /> },
        { path: 'insumos', element: <Insumos /> },
        { path: 'preparos', element: <Preparos /> },
        // a página Movimentações saiu (o histórico fica dentro de cada insumo): o endereço antigo leva a Insumos
        { path: 'movimentacoes', element: <Navigate to={AREAS.insumos} replace /> },
        { path: 'receitas/:id/editar', element: <FormularioDaReceita /> },
        { path: 'relatorio', element: <Relatorio /> },
        { path: 'configuracoes', element: <Configuracoes /> },
        // F4: só a administradora da plataforma, no Regra 3 (a tela pergunta ao servidor)
        { path: 'outros-buffets', element: <OutrosBuffets /> },
        // os acessos da equipe (antes "Usuários E Acessos", um item do menu) ficam dentro de Configurações
        { path: 'configuracoes/acessos', element: <Usuarios /> },
        { path: 'usuarios', element: <Navigate to={AREAS.usuarios} replace /> },
        // endereços antigos: Equipe virou Usuários E Acessos; Veículos agora fica dentro de Entregas; Pagamento virou Configurações; a Agenda saiu (cai no *)
        { path: 'equipe', element: <Navigate to={AREAS.usuarios} replace /> },
        // pendente: a página só existe quando a chave das notificações por e-mail for ligada (senão cai no *)
        ...(NOTIFICACOES_POR_EMAIL_LIGADAS ? [{ path: 'configuracoes/notificacoes', element: <Notificacoes /> }] : []),
        { path: 'veiculos', element: <Navigate to="/adm/entregas?veiculos=1" replace /> },
        { path: 'pagamento', element: <Navigate to="/adm/configuracoes" replace /> },
        { path: '*', element: <Navigate to="/adm/pedidos" replace /> },
      ],
    },
    // a tela do entregador: fora do ADM e da loja, com acesso próprio
    { path: '/entregador/*', element: <AreaDoEntregador /> },
    // a tela da cozinha (14/10/2026): também fora do ADM, com acesso próprio (as comandas)
    { path: '/cozinha/*', element: <AreaDaCozinha /> },
    {
      path: '/*',
      element: <LayoutCliente />,
      children: [
        { path: 'entrar', element: <Entrar /> },
        { path: 'criar-conta', element: <CriarConta /> },
        { path: 'recuperar-senha', element: <RecuperarSenha /> },
        // o link do e-mail (Esqueci Minha Senha e a troca do acesso): público, como a página de entrar
        { path: 'criar-senha', element: <CriarSenha /> },
        // quem entrou pelo Google pela primeira vez confirma o nome e o telefone (vira cliente)
        { path: 'completar-cadastro', element: <CompletarCadastro /> },
        // público: quem tem o link acompanha o pedido sem conta
        { path: 'acompanhar/:id', element: <Acompanhar /> },
        {
          // a loja e as páginas do cliente pedem a conta (26/10/2026: quem abre o link do site passa antes pela página
          // de entrar, que volta para cá depois); as páginas de acesso e o acompanhamento, acima, continuam públicos
          element: <ExigeCliente />,
          children: [
            { path: 'finalizar', element: <Finalizar /> },
            { path: 'pedido/:id/recebido', element: <Confirmacao /> },
            { path: 'meus-pedidos', element: <MeusPedidos /> },
            { path: 'meus-pedidos/:id', element: <PedidoDoCliente /> },
            { path: '*', element: <Loja /> },
          ],
        },
      ],
    },
  ]);
}
