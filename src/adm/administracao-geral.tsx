/**
 * A Administração geral (pedido da dona de 11/11/2026, proposta `home-regra3-analise.md`): a área da administradora da
 * plataforma, em `/regra3/adm/geral`, com topo e menu próprios (Início, Lojas, Avisos, Novidades, Modelos e, no fim, a
 * Loja de Testes — Regra 3). Ela usa a mesma sessão do ADM do Regra 3; só a administradora da plataforma entra (o
 * servidor diz, `outrosBuffets`); qualquer outro administrador vai para o ADM da loja. As telas de Lojas, Avisos,
 * Novidades e Modelos são as de antes, só mudadas de lugar; o Início junta o que já existe nas rotas da plataforma.
 * Os textos são os da seção 6 da proposta, aprovados pela dona em 11/11/2026.
 */
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Building2, FlaskConical, House, LibraryBig, LogOut, Megaphone, Plus, Sparkles, type LucideIcon } from 'lucide-react';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useSessao, useSessaoAdm, useSessaoCliente } from '@/autenticacao/sessao';
import { useGuardaDoPapel } from '@/cliente/area-de-acesso';
import { irParaEntrarGeral, IrParaEntrarGeral } from '@/cliente/entrar-geral';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Topo } from '@/componentes/topo';
import { Button } from '@/componentes/ui/button';
import { criarNossosModelos } from '@/dados/nossos-modelos';
import { INICIO_DA_ADMINISTRACAO_GERAL } from '@/dominio/destinos';
import { prefixoDaLoja } from '@/dominio/endereco-da-loja';
import { novidadesRecentes } from '@/dominio/novidades-do-regra3';
import { relogio } from '@/lib/relogio';
import { cn } from '@/lib/utils';
import { caixaPadrao, CHAVE_DAS_NOVIDADES, CHAVE_DOS_ENVIADOS, NovidadesDoRegra3, NovoAviso, paraQuem, quando } from './caixa-de-entrada';
import { NOME_DA_LOJA_DE_TESTES, useAlturaDoAviso } from './indicador-da-entrada';
import { BotaoImportarPlanilha } from './botao-importar-planilha';
import { NossosModelos } from './nossos-modelos';
import { CAMINHO_DA_NOVA_LOJA, CAMINHO_DAS_LOJAS, CHAVE_DOS_BUFFETS, plataformaPadrao } from './outros-buffets';
import { ProvedorDaGuardaDeSaida, useSairComGuarda } from './rascunho-do-produto';

/** Os textos (aprovados pela dona em 11/11/2026). */
export const TITULO_DA_ADMINISTRACAO_GERAL = 'Administração geral';
// padrão-dos-textos: manter (texto aprovado pela dona em 11/11/2026: os nomes da Loja de Testes e da Administração geral)
export const SOBRE_A_LOJA_DE_TESTES =
  'O ADM da loja Regra 3, para testar. O que você muda aqui não vai para as outras lojas sem você compartilhar. Os produtos da vitrine com receita aparecem nos modelos das lojas.';

const G = INICIO_DA_ADMINISTRACAO_GERAL;
const CAMINHO_DOS_AVISOS = `${G}/avisos`;
const CAMINHO_DAS_NOVIDADES = `${G}/novidades`;
const CAMINHO_DOS_MODELOS = `${G}/modelos`;
/** A Loja de Testes — Regra 3: o ADM de sempre do Regra 3 (mesma aba, mesma sessão). */
const CAMINHO_DA_LOJA_DE_TESTES = '/adm/pedidos';

const comeca = (raiz: string) => (caminho: string) => caminho === raiz || caminho.startsWith(`${raiz}/`);
const MENU: { nome: string; para: string; icone: LucideIcon; ativo(caminho: string): boolean }[] = [
  { nome: 'Início', para: G, icone: House, ativo: (c) => c === G },
  { nome: 'Lojas', para: CAMINHO_DAS_LOJAS, icone: Building2, ativo: comeca(CAMINHO_DAS_LOJAS) },
  { nome: 'Avisos', para: CAMINHO_DOS_AVISOS, icone: Megaphone, ativo: comeca(CAMINHO_DOS_AVISOS) },
  { nome: 'Novidades', para: CAMINHO_DAS_NOVIDADES, icone: Sparkles, ativo: comeca(CAMINHO_DAS_NOVIDADES) },
  { nome: 'Modelos', para: CAMINHO_DOS_MODELOS, icone: LibraryBig, ativo: comeca(CAMINHO_DOS_MODELOS) },
];

const ITEM =
  'inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * O menu da Administração geral (pedido da dona de 11/11/2026): no alto, numa barra embaixo do topo (nunca à esquerda,
 * como o da loja), na cor dela; a Loja de Testes no fim. No celular, a barra rola para o lado. A altura dela fica em
 * `--altura-do-aviso`, para as barras que acompanham a rolagem ficarem logo abaixo.
 */
function MenuDaGeral() {
  const caminho = useLocation().pathname.replace(/\/+$/, '');
  const ref = useAlturaDoAviso();
  return (
    <div ref={ref} className="sticky top-16 z-20 border-b border-border/80 bg-geral-suave/95 backdrop-blur print:hidden">
      <nav aria-label="Administração geral" className="mx-auto flex max-w-5xl items-center gap-1 overflow-x-auto px-4 py-2 [scrollbar-width:none] sm:px-6">
        {MENU.map((i) => {
          const ativo = i.ativo(caminho);
          const Icone = i.icone;
          return (
            <Link key={i.nome} to={i.para} aria-current={ativo ? 'page' : undefined} className={cn(ITEM, ativo ? 'bg-geral text-geral-foreground shadow-botao' : 'text-muted-foreground hover:bg-card hover:text-foreground')}>
              <Icone className="size-4 shrink-0" aria-hidden />
              {i.nome}
            </Link>
          );
        })}
        <Link to={CAMINHO_DA_LOJA_DE_TESTES} className={cn(ITEM, 'ml-auto border border-dashed border-geral/50 pl-3 text-foreground hover:bg-card')}>
          <FlaskConical className="size-4 shrink-0 text-geral-forte" aria-hidden />
          {NOME_DA_LOJA_DE_TESTES}
        </Link>
      </nav>
    </div>
  );
}

/** O rótulo do topo da Administração geral. */
export function SeloDaGeral() {
  return <span className="shrink-0 truncate rounded-full bg-geral px-2.5 py-0.5 text-[12px] font-semibold text-geral-foreground">{TITULO_DA_ADMINISTRACAO_GERAL}</span>;
}

function BotaoSair({ sair }: { sair(): void }) {
  const sairComGuarda = useSairComGuarda();
  return (
    <Button variant="ghost" size="sm" onClick={() => sairComGuarda(sair)} aria-label="Sair">
      <LogOut aria-hidden />
      <span className="hidden sm:inline">Sair</span>
    </Button>
  );
}

/**
 * `/adm/geral`: sem sessão, a página de entrar geral (como no ADM); com sessão sem ser a administradora da plataforma,
 * o ADM da loja; com ela, o topo com o rótulo, o menu próprio e a página.
 */
export function LayoutGeral() {
  const { logado, sair, outrosBuffets, carregando, dentroDoBuffet } = useSessaoAdm();
  // esta aba está dentro de outra loja (pedido da dona de 11/11/2026): sai dela primeiro e abre de novo a página, já
  // como a administradora da plataforma (nunca o ADM da loja em que tinha entrado)
  const [erroAoSair, setErroAoSair] = useState('');
  const saiuDaLoja = useRef(false);
  useEffect(() => {
    if (!dentroDoBuffet || saiuDaLoja.current) return;
    saiuDaLoja.current = true;
    plataformaPadrao
      .sair()
      .then(() => window.location.reload())
      .catch((e: unknown) => setErroAoSair(e instanceof Error ? e.message : String(e)));
  }, [dentroDoBuffet]);
  const { raiz } = useSessao();
  const { conta } = useSessaoCliente();
  const [saindo, setSaindo] = useState(false);
  const guarda = useGuardaDoPapel(logado, (voltar) => {
    if (conta) return null;
    if (prefixoDaLoja(window.location.pathname)) return <IrParaEntrarGeral />;
    return raiz ? <IrParaEntrarGeral voltar={voltar} /> : null;
  });
  if (dentroDoBuffet) return erroAoSair ? <Alerta className="mx-4 mt-8">{erroAoSair}</Alerta> : <Carregando />;
  if (logado && !carregando && !outrosBuffets) return <Navigate to="/adm/pedidos" replace />;
  async function sairDaGeral() {
    setSaindo(true);
    await sair();
    irParaEntrarGeral();
  }
  const dentro = logado && outrosBuffets;
  return (
    <ProvedorDaGuardaDeSaida>
      <Topo
        area="adm"
        destaque
        selo={dentro ? <SeloDaGeral /> : undefined}
        direita={dentro ? <BotaoSair sair={() => void sairDaGeral()} /> : undefined}
      />
      {dentro && <MenuDaGeral />}
      <div>
        <div className="min-w-0">
          <main className="mx-auto max-w-5xl px-4 pb-28 sm:px-6">
            {saindo || (logado && carregando) ? (
              <Carregando />
            ) : dentro ? (
              <Suspense fallback={<Carregando />}>
                <Outlet />
              </Suspense>
            ) : (
              guarda
            )}
          </main>
        </div>
      </div>
    </ProvedorDaGuardaDeSaida>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// O Início

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Um cartão do Início: o ícone na cor da Administração geral, o título (link para a página) e o conteúdo. */
function Cartao({ titulo, icone: Icone, para, children, className }: { titulo: string; icone: LucideIcon; para: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={titulo} className={cn('cartao flex flex-col gap-4 p-5', className)}>
      <Link to={para} className="group flex items-center gap-3 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="grid size-9 shrink-0 place-items-center rounded-md bg-geral-suave text-geral-forte">
          <Icone className="size-[18px]" aria-hidden />
        </span>
        <h2 className="flex-1 font-titulo text-[17px] font-semibold leading-snug">{titulo}</h2>
        <ArrowRight className="size-4 shrink-0 text-fraca transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
      {children}
    </section>
  );
}

/** Um número grande com o nome embaixo (os cartões das lojas e dos modelos). */
function Numero({ valor, nome }: { valor: number | undefined; nome: string }) {
  return (
    <div className="min-w-0">
      <p className="numeros font-titulo text-[28px] font-semibold leading-none">{valor ?? '…'}</p>
      <p className="mt-1.5 text-[13px] text-muted-foreground">{nome}</p>
    </div>
  );
}

const erroDe = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível carregar.');

function CartaoDasLojas() {
  const consulta = useQuery({ queryKey: CHAVE_DOS_BUFFETS, queryFn: () => plataformaPadrao.listar() });
  // o Regra 3 não conta: ele é a Loja de Testes
  const lojas = (consulta.data?.buffets ?? []).filter((b) => !b.protegido);
  const quantas = (s: string) => (consulta.data ? lojas.filter((b) => b.situacao === s).length : undefined);
  return (
    <Cartao titulo="Lojas" icone={Building2} para={CAMINHO_DAS_LOJAS}>
      {consulta.isError ? (
        <Alerta className="mb-0">{erroDe(consulta.error)}</Alerta>
      ) : (
        <div className="grid grid-cols-3 gap-3">
          <Numero valor={quantas('ativo')} nome="Ativas" />
          <Numero valor={quantas('suspenso')} nome="Suspensas" />
          {/* padrão-dos-textos: manter (o valor guardado no banco, sem acento) */}
          <Numero valor={quantas('em exclusao')} nome="Em exclusão" />
        </div>
      )}
      <div className="mt-auto flex flex-wrap gap-2">
        <Button asChild size="sm" variant="outline">
          <Link to={CAMINHO_DAS_LOJAS}>Ver lojas</Link>
        </Button>
        <Button asChild size="sm" className="bg-geral text-geral-foreground hover:bg-geral/90">
          <Link to={CAMINHO_DA_NOVA_LOJA}>
            <Plus aria-hidden />
            Nova loja
          </Link>
        </Button>
      </div>
    </Cartao>
  );
}

function CartaoDosAvisos() {
  const consulta = useQuery({ queryKey: CHAVE_DOS_ENVIADOS, queryFn: () => caixaPadrao.avisosEnviados() });
  const ultimos = (consulta.data ?? []).slice(0, 3);
  return (
    <Cartao titulo="Últimos avisos enviados" icone={Megaphone} para={CAMINHO_DOS_AVISOS}>
      {consulta.isLoading ? (
        <Carregando />
      ) : consulta.isError ? (
        <Alerta className="mb-0">{erroDe(consulta.error)}</Alerta>
      ) : ultimos.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum aviso enviado.</p>
      ) : (
        <ul className="grid gap-2.5">
          {ultimos.map((a) => (
            <li key={a.id} className="min-w-0 border-l-2 border-geral/40 pl-3">
              <p className="truncate text-sm font-medium">{a.titulo}</p>
              <p className="numeros truncate text-[12px] text-muted-foreground">
                {quando(a.em)} · {paraQuem(a)}
              </p>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-auto">
        <Button asChild size="sm" variant="outline">
          <Link to={CAMINHO_DOS_AVISOS}>
            <Plus aria-hidden />
            Novo aviso
          </Link>
        </Button>
      </div>
    </Cartao>
  );
}

function CartaoDasNovidades() {
  const consulta = useQuery({ queryKey: CHAVE_DAS_NOVIDADES, queryFn: () => caixaPadrao.novidades() });
  // as mesmas da lista de Novidades (11/11/2026): as do sistema dos últimos 30 dias, ainda não compartilhadas
  const faltam = consulta.data ? novidadesRecentes(consulta.data, relogio.agora().toISOString()).sistema.filter((n) => !n.compartilhado).length : undefined;
  return (
    <Cartao titulo="Novidades para compartilhar" icone={Sparkles} para={CAMINHO_DAS_NOVIDADES}>
      {consulta.isLoading ? (
        <Carregando />
      ) : consulta.isError ? (
        <Alerta className="mb-0">{erroDe(consulta.error)}</Alerta>
      ) : faltam === 0 ? (
        <p className="text-sm text-muted-foreground">Tudo compartilhado.</p>
      ) : (
        <p className="flex items-baseline gap-2">
          <span className="numeros font-titulo text-[28px] font-semibold leading-none">{faltam}</span>
          <span className="text-[13px] text-muted-foreground">{faltam === 1 ? 'ainda não compartilhada' : 'ainda não compartilhadas'}</span>
        </p>
      )}
    </Cartao>
  );
}

function CartaoDosModelos() {
  const consulta = useQuery({ queryKey: ['nossos-modelos'], queryFn: () => criarNossosModelos().listar() });
  const d = consulta.data;
  return (
    <Cartao titulo="Modelos" icone={LibraryBig} para={CAMINHO_DOS_MODELOS}>
      {consulta.isError ? (
        <Alerta className="mb-0">{erroDe(consulta.error)}</Alerta>
      ) : (
        <div className="grid grid-cols-3 gap-3">
          <Numero valor={d?.produtos.length} nome={d?.produtos.length === 1 ? 'produto' : 'produtos'} />
          <Numero valor={d?.receitas.filter((r) => r.oferecida).length} nome={d?.receitas.filter((r) => r.oferecida).length === 1 ? 'receita oferecida' : 'receitas oferecidas'} />
          <Numero valor={d?.eventos.length} nome={d?.eventos.length === 1 ? 'evento' : 'eventos'} />
        </div>
      )}
    </Cartao>
  );
}

function CartaoDaLojaDeTestes() {
  return (
    <section aria-label={NOME_DA_LOJA_DE_TESTES} className="flex flex-col gap-4 rounded-lg border border-dashed border-geral/50 bg-geral-suave p-5 sm:flex-row sm:items-center sm:gap-6">
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-card text-geral-forte ring-1 ring-geral/25">
        <FlaskConical className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="font-titulo text-[17px] font-semibold leading-snug">{NOME_DA_LOJA_DE_TESTES}</h2>
        <p className="mt-1 max-w-[62ch] text-sm leading-snug text-muted-foreground">{SOBRE_A_LOJA_DE_TESTES}</p>
      </div>
      <Button asChild className="bg-geral text-geral-foreground hover:bg-geral/90">
        <Link to={CAMINHO_DA_LOJA_DE_TESTES}>
          Abrir a loja de testes
          <ArrowRight aria-hidden />
        </Link>
      </Button>
    </section>
  );
}

/** `/adm/geral`: o Início. */
export function InicioDaGeral() {
  return (
    <>
      <Cabecalho titulo={TITULO_DA_ADMINISTRACAO_GERAL} />
      <div className="grid gap-4 md:grid-cols-2">
        <CartaoDasLojas />
        <CartaoDosModelos />
        <CartaoDosAvisos />
        <CartaoDasNovidades />
        <div className="md:col-span-2">
          <CartaoDaLojaDeTestes />
        </div>
      </div>
    </>
  );
}

/** `/adm/geral/avisos`: o Novo aviso e os enviados (antes na caixa de entrada do Regra 3). */
export function AvisosDaGeral() {
  return (
    <>
      <Cabecalho titulo="Avisos" />
      <div className="grid gap-6">
        <NovoAviso caixa={caixaPadrao} />
      </div>
    </>
  );
}

/** `/adm/geral/novidades`: Novidades Festa salva e Compartilhar (antes na caixa de entrada do Regra 3). */
export function NovidadesDaGeral() {
  return (
    <>
      <Cabecalho titulo="Novidades" />
      <NovidadesDoRegra3 caixa={caixaPadrao} />
    </>
  );
}

/**
 * `/adm/geral/modelos`: a gestão dos modelos (antes em Cardápio › Modelos festa salva do Regra 3). É aqui que os
 * produtos e as receitas são criados ou importados (pedido da dona de 11/11/2026), sempre no catálogo da Loja de Testes
 * (os dados do Regra 3): "Novo produto" e "Nova receita" abrem as telas de sempre do ADM do Regra 3 (como a Loja de
 * Testes) e "Importar planilha" abre a mesma janela de Produtos e Receitas.
 */
export function ModelosDaGeral() {
  return (
    <NossosModelos
      gestao
      acoes={
        <div className="flex flex-wrap gap-2">
          <BotaoImportarPlanilha tipos={['produtos', 'receitas']} />
          <Button asChild variant="outline">
            <Link to="/adm/receitas/nova">
              <Plus aria-hidden />
              Nova receita
            </Link>
          </Button>
          <Button asChild>
            <Link to="/adm/produtos?novo=1">
              <Plus aria-hidden />
              Novo produto
            </Link>
          </Button>
        </div>
      }
    />
  );
}
