import { ClipboardList, LogOut } from 'lucide-react';
import { Link, Navigate, Outlet, useLocation, useRoutes } from 'react-router-dom';
import { Agenda } from '@/adm/agenda';
import { Comanda } from '@/adm/comanda';
import { ListaDeCompras } from '@/adm/compras';
import { Embalagens } from '@/adm/embalagens';
import { EntrarAdm } from '@/adm/entrar-adm';
import { Entregas } from '@/adm/entregas';
import { PagamentoAdm } from '@/adm/pagamento-adm';
import { Painel } from '@/adm/painel';
import { PedidoAdm } from '@/adm/pedido-adm';
import { Producao } from '@/adm/producao';
import { Pedidos } from '@/adm/pedidos';
import { ProdutoAdm } from '@/adm/produto-adm';
import { Produtos } from '@/adm/produtos';
import { Receita } from '@/adm/receita';
import { Receitas } from '@/adm/receitas';
import { ProvedorDaGuardaDeSaida, useSairComGuarda } from '@/adm/rascunho-do-produto';
import { Relatorio } from '@/adm/relatorio';
import { Veiculos } from '@/adm/veiculos';
import { useSessaoAdm, useSessaoCliente } from '@/autenticacao/sessao';
import { Button } from '@/componentes/ui/button';
import { Acompanhar } from '@/cliente/acompanhar';
import { ExigeCliente } from '@/cliente/area-de-acesso';
import { Confirmacao } from '@/cliente/confirmacao';
import { CriarConta } from '@/cliente/criar-conta';
import { Entrar } from '@/cliente/entrar';
import { Finalizar } from '@/cliente/finalizar';
import { Loja } from '@/cliente/loja';
import { MeusPedidos } from '@/cliente/meus-pedidos';
import { PedidoDoCliente } from '@/cliente/pedido-do-cliente';
import { BarraDaSacola, ProvedorDaSacola, useSacola } from '@/cliente/sacola';
import { RecuperarSenha } from '@/cliente/recuperar-senha';
import { Topo } from '@/componentes/topo';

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
  return (
    <ProvedorDaSacola>
      <Topo area="cliente" direita={<AcoesDoTopo />} />
      <main className="mx-auto max-w-5xl px-4 pb-28 sm:px-6">
        <Outlet />
      </main>
      {pathname !== '/finalizar' && <BarraDaSacola />}
    </ProvedorDaSacola>
  );
}

/** Sair do ADM: com mudanças não salvas num produto, pergunta antes (guarda de saída). */
function BotaoSairDoAdm({ sair }: { sair(): void }) {
  const sairComGuarda = useSairComGuarda();
  return (
    <Button variant="ghost" size="sm" onClick={() => sairComGuarda(sair)}>
      Sair
    </Button>
  );
}

/** Área do ADM, separada da do cliente: sem sessão do ADM, qualquer rota de `/adm` mostra o formulário de acesso. */
function LayoutAdm() {
  const { logado, sair } = useSessaoAdm();
  const { pathname } = useLocation();
  // só o quadro de Entregas vai de ponta a ponta; nas outras páginas nada é cortado em silêncio
  const noQuadro = pathname.replace(/\/+$/, '') === '/adm/entregas';
  return (
    <ProvedorDaGuardaDeSaida>
      <Topo
        area="adm"
        direita={logado ? <BotaoSairDoAdm sair={sair} /> : undefined}
      />
      {/* em Entregas, corta o que passar da tela (o quadro vai de ponta a ponta), sem criar rolagem lateral na página */}
      <div className={noQuadro ? 'overflow-x-clip' : undefined}>
        <main className="mx-auto max-w-5xl px-4 pb-28 sm:px-6">{logado ? <Outlet /> : <EntrarAdm />}</main>
      </div>
    </ProvedorDaGuardaDeSaida>
  );
}

/** As duas áreas do app: a loja do cliente em `/` e a administração em `/adm`. */
export function RotasDoApp() {
  return useRoutes([
    {
      path: '/adm',
      element: <LayoutAdm />,
      children: [
        { index: true, element: <Navigate to="/adm/pedidos" replace /> },
        // a comanda fica fora das abas: é uma página para imprimir
        { path: 'pedidos/:id/comanda', element: <Comanda /> },
        {
          element: <Painel />,
          children: [
            { path: 'pedidos', element: <Pedidos /> },
            { path: 'pedidos/:id', element: <PedidoAdm /> },
            { path: 'entregas', element: <Entregas /> },
            { path: 'agenda', element: <Agenda /> },
            { path: 'producao', element: <Producao /> },
            { path: 'compras', element: <ListaDeCompras /> },
            { path: 'produtos', element: <Produtos /> },
            { path: 'produtos/:id', element: <ProdutoAdm /> },
            { path: 'embalagens', element: <Embalagens /> },
            { path: 'veiculos', element: <Veiculos /> },
            { path: 'receitas', element: <Receitas /> },
            { path: 'receitas/:id', element: <Receita /> },
            { path: 'relatorio', element: <Relatorio /> },
            { path: 'pagamento', element: <PagamentoAdm /> },
            { path: '*', element: <Navigate to="/adm/pedidos" replace /> },
          ],
        },
      ],
    },
    {
      path: '/*',
      element: <LayoutCliente />,
      children: [
        { path: 'entrar', element: <Entrar /> },
        { path: 'criar-conta', element: <CriarConta /> },
        { path: 'recuperar-senha', element: <RecuperarSenha /> },
        // público: quem tem o link acompanha o pedido sem conta
        { path: 'acompanhar/:id', element: <Acompanhar /> },
        {
          element: <ExigeCliente />,
          children: [
            { path: 'finalizar', element: <Finalizar /> },
            { path: 'pedido/:id/recebido', element: <Confirmacao /> },
            { path: 'meus-pedidos', element: <MeusPedidos /> },
            { path: 'meus-pedidos/:id', element: <PedidoDoCliente /> },
          ],
        },
        { path: '*', element: <Loja /> },
      ],
    },
  ]);
}
