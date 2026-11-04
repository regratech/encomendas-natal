import { ClipboardList, LogOut } from 'lucide-react';
import { Suspense, useEffect, useLayoutEffect, type ComponentType, type ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation, useRoutes } from 'react-router-dom';
import { NOTIFICACOES_POR_EMAIL_LIGADAS } from '@/dominio/notificacoes';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Button } from '@/componentes/ui/button';
import { Acompanhar } from '@/cliente/acompanhar';
import { ExigeCliente, PAGINAS_DE_ACESSO } from '@/cliente/area-de-acesso';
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
import { Carregando } from '@/componentes/pagina';
import { Topo } from '@/componentes/topo';
import { pedacoDoCodigo } from '@/lib/pedaco-do-codigo';
import { AREAS } from '@/dominio/permissoes';
import { areaDoCaminho as areaDaTela } from '@/dominio/destinos';
import { ouvirTemaDeOutrasAbas, usarAreaDoTema } from '@/lib/tema';

/**
 * Cada área fora da loja num pedaço próprio do código (análise de desempenho de 28/10/2026): quem abre a loja ou a
 * página de entrar não baixa o ADM, a cozinha nem o entregador. O pedaço da área começa a baixar assim que a rota dela
 * aparece (junto com a pergunta "quem entrou?" ao servidor), não depois.
 */
const pedacoDoAdm = pedacoDoCodigo(() => import('@/adm/area-do-adm'));
const pedacoDaCozinha = pedacoDoCodigo(() => import('@/cozinha/area-da-cozinha'));
const pedacoDoEntregador = pedacoDoCodigo(() => import('@/entregador/area-do-entregador'));
export const carregarAdm = pedacoDoAdm.carregar;
export const carregarCozinha = pedacoDaCozinha.carregar;
export const carregarEntregador = pedacoDoEntregador.carregar;
type DoAdm = Awaited<ReturnType<typeof carregarAdm>>;
const doAdm = (pegar: (m: DoAdm) => ComponentType) => pedacoDoAdm.componente(pegar);

const LayoutAdm = doAdm((m) => m.LayoutAdm);
const Pedidos = doAdm((m) => m.Pedidos);
const PedidoAdm = doAdm((m) => m.PedidoAdm);
const Comanda = doAdm((m) => m.Comanda);
const Entregas = doAdm((m) => m.Entregas);
const Producao = doAdm((m) => m.Producao);
const ListaDeCompras = doAdm((m) => m.ListaDeCompras);
const Cozinha = doAdm((m) => m.Cozinha);
const Produtos = doAdm((m) => m.Produtos);
const ProdutoAdm = doAdm((m) => m.ProdutoAdm);
const Embalagens = doAdm((m) => m.Embalagens);
const Receitas = doAdm((m) => m.Receitas);
const FormularioDaReceita = doAdm((m) => m.FormularioDaReceita);
const Receita = doAdm((m) => m.Receita);
const Insumos = doAdm((m) => m.Insumos);
const Preparos = doAdm((m) => m.Preparos);
const Relatorio = doAdm((m) => m.Relatorio);
const Configuracoes = doAdm((m) => m.Configuracoes);
const OutrosBuffets = doAdm((m) => m.OutrosBuffets);
const FichaDoBuffet = doAdm((m) => m.FichaDoBuffet);
const Usuarios = doAdm((m) => m.Usuarios);
const Notificacoes = doAdm((m) => m.Notificacoes);
const AreaDaCozinha = pedacoDaCozinha.componente((m) => m.AreaDaCozinha);
const AreaDoEntregador = pedacoDoEntregador.componente((m) => m.AreaDoEntregador);

/** Enquanto o pedaço da área baixa (uma vez por visita), o mesmo "Carregando…" das telas. */
const comEspera = (filho: ReactNode) => <Suspense fallback={<Carregando />}>{filho}</Suspense>;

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
      element: comEspera(<LayoutAdm />),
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
        // a ficha do buffet (pedido da dona de 28/10/2026)
        { path: 'outros-buffets/:id', element: <FichaDoBuffet /> },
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
    { path: '/entregador/*', element: comEspera(<AreaDoEntregador />) },
    // a tela da cozinha (14/10/2026): também fora do ADM, com acesso próprio (as comandas)
    { path: '/cozinha/*', element: comEspera(<AreaDaCozinha />) },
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
        // 03/11/2026: a vitrine abre sem login; a conta só é pedida ao fechar a compra (até a sacola ter tela própria, a loja)
        { path: 'sacola', element: <Loja /> },
        { path: '*', element: <Loja /> },
        {
          // as páginas do cliente pedem a conta (a vitrine, acima, não): quem fecha a compra passa antes pela página de
          // entrar, que volta para cá depois
          element: <ExigeCliente />,
          children: [
            { path: 'finalizar', element: <Finalizar /> },
            { path: 'pedido/:id/recebido', element: <Confirmacao /> },
            { path: 'meus-pedidos', element: <MeusPedidos /> },
            { path: 'meus-pedidos/:id', element: <PedidoDoCliente /> },
          ],
        },
      ],
    },
  ]);
}
