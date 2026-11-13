import { Suspense, useEffect, useLayoutEffect, useState, type ComponentType, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Navigate, Outlet, useLocation, useParams, useRoutes, type RouteObject } from 'react-router-dom';
import { NOTIFICACOES_POR_EMAIL_LIGADAS } from '@/dominio/notificacoes';
import { Acompanhar } from '@/cliente/acompanhar';
import { ExigeCliente, PAGINAS_DE_ACESSO } from '@/cliente/area-de-acesso';
import { CompletarCadastro } from '@/cliente/completar-cadastro';
import { Confirmacao } from '@/cliente/confirmacao';
import { LugarDoRodape } from '@/cliente/rodape-da-loja';
import { CriarConta } from '@/cliente/criar-conta';
import { Entrar } from '@/cliente/entrar';
import { Finalizar } from '@/cliente/finalizar';
import { Loja } from '@/cliente/loja';
import { PaginaDaSacola } from '@/cliente/pagina-da-sacola';
import { PaginaDasAvaliacoes } from '@/cliente/avaliacoes';
import { MeusPedidos } from '@/cliente/meus-pedidos';
import { Perfil } from '@/cliente/perfil';
import { PedidoDoCliente } from '@/cliente/pedido-do-cliente';
import { BarraDaSacola, ProvedorDaSacola, useBarraDaSacolaVisivel } from '@/cliente/sacola';
import { FaixaDaVitrineFechada } from '@/cliente/vitrine-aberta';
import { AcoesDoTopo, ProvedorDaBusca } from '@/cliente/topo-da-loja';
import { RecuperarSenha } from '@/cliente/recuperar-senha';
import { CriarSenha } from '@/cliente/criar-senha';
import { EntrarGeral } from '@/cliente/entrar-geral';
import { Privacidade, Termos } from '@/cliente/paginas-legais';
import { SoAdministradoresNoRegra3 } from '@/cliente/so-administradores-no-regra3';
import { useSessao } from '@/autenticacao/sessao';
import { Carregando } from '@/componentes/pagina';
import { Topo } from '@/componentes/topo';
import { pedacoDoCodigo } from '@/lib/pedaco-do-codigo';
import { AREAS } from '@/dominio/permissoes';
import { areaDoCaminho as areaDaTela } from '@/dominio/destinos';
import { prefixoDaLoja } from '@/dominio/endereco-da-loja';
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
const CaixaDeEntrada = doAdm((m) => m.CaixaDeEntrada);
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
const Avaliacoes = doAdm((m) => m.Avaliacoes);
const NossosModelos = doAdm((m) => m.NossosModelos);
const Configuracoes = doAdm((m) => m.Configuracoes);
const OutrosBuffets = doAdm((m) => m.OutrosBuffets);
const FichaDoBuffet = doAdm((m) => m.FichaDoBuffet);
const AbrirVitrineDoBuffet = doAdm((m) => m.AbrirVitrineDoBuffet);
const EntrarNaLojaNestaAba = doAdm((m) => m.EntrarNaLojaNestaAba);
const LayoutGeral = doAdm((m) => m.LayoutGeral);
const InicioDaGeral = doAdm((m) => m.InicioDaGeral);
const AvisosDaGeral = doAdm((m) => m.AvisosDaGeral);
const NovidadesDaGeral = doAdm((m) => m.NovidadesDaGeral);
const ModelosDaGeral = doAdm((m) => m.ModelosDaGeral);
// a biblioteca dos modelos (12/11/2026): as páginas de Modelos festa salva
const LayoutDosModelos = doAdm((m) => m.LayoutDosModelos);
const ProdutosDosModelos = doAdm((m) => m.ProdutosDosModelos);
const ReceitasDosModelos = doAdm((m) => m.ReceitasDosModelos);
const InsumosDosModelos = doAdm((m) => m.InsumosDosModelos);
const EmbalagensDosModelos = doAdm((m) => m.EmbalagensDosModelos);
const EventosDosModelos = doAdm((m) => m.EventosDosModelos);
const Usuarios = doAdm((m) => m.Usuarios);
const Notificacoes = doAdm((m) => m.Notificacoes);
const AreaDaCozinha = pedacoDaCozinha.componente((m) => m.AreaDaCozinha);
const AreaDoEntregador = pedacoDoEntregador.componente((m) => m.AreaDoEntregador);

/** Enquanto o pedaço da área baixa (uma vez por visita), o mesmo "Carregando…" das telas. */
const comEspera = (filho: ReactNode) => <Suspense fallback={<Carregando />}>{filho}</Suspense>;

/** O lugar do rodapé: o espaço da barra da sacola só existe embaixo dele quando a barra está na tela. */
function FundoDoRodape({ aoCriar, barraPossivel }: { aoCriar: (e: HTMLElement | null) => void; barraPossivel: boolean }) {
  const barra = useBarraDaSacolaVisivel() && barraPossivel;
  // o -mt-28 desfaz o espaço de baixo do <main>, que serve à barra da sacola; o rodapé guarda o seu só quando a barra aparece
  return <div ref={aoCriar} data-fundo-do-rodape className={cn('-mt-28 empty:hidden', barra && 'pb-20')} />;
}

function LayoutCliente() {
  const { pathname } = useLocation();
  // o lugar do rodapé da loja, fora da largura do <main>: a faixa ocupa a tela de ponta a ponta
  const [lugarDoRodape, setLugarDoRodape] = useState<HTMLElement | null>(null);
  // as páginas de acesso (redesign de 16/10/2026) ocupam a tela inteira, com a própria moldura: sem o topo e sem a sacola
  const acesso = PAGINAS_DE_ACESSO.includes(pathname);
  return (
    <ProvedorDaSacola>
      <ProvedorDaBusca>
        {!acesso && <Topo area="cliente" direita={<AcoesDoTopo />} />}
        {/* a vitrine fechada (06/11/2026): a faixa no alto, em todas as páginas da loja */}
        {!acesso && <FaixaDaVitrineFechada />}
        <LugarDoRodape.Provider value={lugarDoRodape}>
          <main className={acesso ? undefined : cn('mx-auto max-w-5xl px-4 pb-28 sm:px-6', pathname === '/' && 'xl:max-w-7xl')}>
            <Outlet />
          </main>
        </LugarDoRodape.Provider>
        <FundoDoRodape aoCriar={setLugarDoRodape} barraPossivel={!acesso && pathname !== '/sacola' && pathname !== '/finalizar'} />
        {/* a barra da sacola aparece também sem login (03/11/2026); some nas páginas que já são a sacola e o fechamento */}
        {!acesso && pathname !== '/sacola' && pathname !== '/finalizar' && <BarraDaSacola />}
      </ProvedorDaBusca>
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

/** A administração em `/adm` (a mesma árvore no endereço de um buffet e na raiz do endereço principal). */
const ROTA_DO_ADM: RouteObject = {
  path: '/adm',
  element: comEspera(<LayoutAdm />),
  children: [
    { index: true, element: <Navigate to="/adm/pedidos" replace /> },
    { path: 'pedidos', element: <Pedidos /> },
    { path: 'pedidos/:id', element: <PedidoAdm /> },
    // a comanda é uma página para imprimir (o topo e o menu somem na impressão)
    { path: 'pedidos/:id/comanda', element: <Comanda /> },
    { path: 'entregas', element: <Entregas /> },
    // Pedidos › Avaliações (12/11/2026)
    { path: 'avaliacoes', element: <Avaliacoes /> },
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
    // Nossos modelos (09/11/2026): o catálogo do Regra 3 que o buffet copia
    { path: 'nossos-modelos', element: <NossosModelos /> },
    { path: 'relatorio', element: <Relatorio /> },
    // a caixa de entrada (09/11/2026): o sino do topo leva aqui (só o administrador do buffet)
    { path: 'caixa-de-entrada', element: <CaixaDeEntrada /> },
    { path: 'configuracoes', element: <Configuracoes /> },
    // "Outras lojas" foi para a Administração geral › Lojas (11/11/2026): os endereços antigos levam para lá
    { path: 'outros-buffets', element: <Navigate to="/adm/geral/lojas" replace /> },
    { path: 'outros-buffets/:id/*', element: <ParaAsLojas /> },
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
};

/** `/adm/outros-buffets/:id` (e `/vitrine`), endereços antigos: a mesma página em Administração geral › Lojas. */
function ParaAsLojas() {
  const { id = '', '*': resto = '' } = useParams();
  return <Navigate to={`/adm/geral/lojas/${encodeURIComponent(id)}${resto ? `/${resto}` : ''}`} replace />;
}

/**
 * A Administração geral (pedido da dona de 11/11/2026): só a administradora da plataforma, no endereço do Regra 3 (o
 * layout confere a sessão e manda os outros para o ADM da loja). Topo e menu próprios; as páginas são as de antes.
 */
const ROTA_DA_ADMINISTRACAO_GERAL: RouteObject = {
  path: '/adm/geral',
  element: comEspera(<LayoutGeral />),
  children: [
    { index: true, element: <InicioDaGeral /> },
    { path: 'lojas', element: <OutrosBuffets /> },
    // a ficha da loja (pedido da dona de 28/10/2026)
    { path: 'lojas/:id', element: <FichaDoBuffet /> },
    // o endereço da loja (09/11/2026): entra nela nesta aba e abre a vitrine
    { path: 'lojas/:id/vitrine', element: <AbrirVitrineDoBuffet /> },
    // "Entrar na loja" (12/11/2026): a aba nova entra nela e abre o ADM dela
    { path: 'lojas/:id/entrar', element: <EntrarNaLojaNestaAba /> },
    { path: 'avisos', element: <AvisosDaGeral /> },
    { path: 'novidades', element: <NovidadesDaGeral /> },
    {
      path: 'modelos',
      element: <LayoutDosModelos />,
      children: [
        { index: true, element: <ModelosDaGeral /> },
        { path: 'produtos', element: <ProdutosDosModelos /> },
        { path: 'receitas', element: <ReceitasDosModelos /> },
        { path: 'receitas/nova', element: <FormularioDaReceita /> },
        { path: 'receitas/:id', element: <Receita /> },
        { path: 'receitas/:id/editar', element: <FormularioDaReceita /> },
        { path: 'insumos', element: <InsumosDosModelos /> },
        { path: 'embalagens', element: <EmbalagensDosModelos /> },
        { path: 'eventos', element: <EventosDosModelos /> },
      ],
    },
    { path: '*', element: <Navigate to="/adm/geral" replace /> },
  ],
};

/** As duas áreas do app no endereço de um buffet: a loja do cliente em `/` e a administração em `/adm`. */
const ROTAS_DE_SEMPRE: RouteObject[] = [
  ROTA_DA_ADMINISTRACAO_GERAL,
  ROTA_DO_ADM,
  // a tela do entregador: fora do ADM e da loja, com acesso próprio
  { path: '/entregador/*', element: comEspera(<AreaDoEntregador />) },
  // a tela da cozinha (14/10/2026): também fora do ADM, com acesso próprio (as comandas)
  { path: '/cozinha/*', element: comEspera(<AreaDaCozinha />) },
  {
    path: '/*',
    element: (
      <SoAdministradoresNoRegra3>
        <LayoutCliente />
      </SoAdministradoresNoRegra3>
    ),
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
      // 03/11/2026: a vitrine e a sacola abrem sem login; a conta só é pedida ao continuar o pedido
      { path: 'sacola', element: <PaginaDaSacola /> },
      // as avaliações da loja (12/11/2026): a aba só com elas, aberta pela nota perto do nome da loja
      { path: 'avaliacoes', element: <PaginaDasAvaliacoes /> },
      { path: '*', element: <Loja /> },
      {
        // as páginas do cliente pedem a conta (a vitrine, acima, não): quem fecha a compra passa antes pela página de
        // entrar, que volta para cá depois
        element: <ExigeCliente />,
        children: [
          { path: 'finalizar', element: <Finalizar /> },
          { path: 'pedido/:id/recebido', element: <Confirmacao /> },
          { path: 'perfil', element: <Perfil /> },
          { path: 'meus-pedidos', element: <MeusPedidos /> },
          { path: 'meus-pedidos/:id', element: <PedidoDoCliente /> },
        ],
      },
    ],
  },
];

/**
 * Entrar geral (pedido da dona de 04/11/2026): na raiz do endereço principal não há loja nem buffet. Só a página de
 * entrar dos administradores (em qualquer outro caminho, inclusive o `/entrar?voltar=` da guarda do ADM), o ADM do
 * buffet de quem entrou e as páginas da senha.
 */
const ROTAS_DA_RAIZ: RouteObject[] = [
  ROTA_DO_ADM,
  { path: '/criar-senha', element: <CriarSenha /> },
  { path: '/recuperar-senha', element: <RecuperarSenha /> },
  { path: '/privacidade', element: <Privacidade /> },
  { path: '/termos', element: <Termos /> },
  { path: '*', element: <EntrarGeral /> },
];

/** As rotas do app: as da raiz do endereço principal ou as de sempre (o servidor diz qual, em `useSessao().raiz`). */
export function RotasDoApp() {
  useTemaDaArea();
  const { raiz } = useSessao();
  // os hooks sempre na mesma ordem: as rotas são escolhidas, nunca um useRoutes a mais ou a menos
  const rotas = useRoutes(raiz ? ROTAS_DA_RAIZ : ROTAS_DE_SEMPRE);
  // sem barra no endereço, a raiz ou não só se sabe pelo servidor: enquanto isso, nada da loja (que chamaria a API)
  if (raiz === undefined && prefixoDaLoja(globalThis.location?.pathname ?? '/') === '') return <Carregando />;
  return rotas;
}
