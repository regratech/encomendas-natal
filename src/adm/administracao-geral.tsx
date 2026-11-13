/**
 * A Administração geral (pedido da dona de 11/11/2026, proposta `home-regra3-analise.md`): a área da administradora da
 * plataforma, em `/regra3/adm/geral`, com topo e menu próprios (Início, Lojas, Avisos, Modelos e, no fim, a loja Regra 3,
 * que até 12/11/2026 se chamava "Loja de Testes — Regra 3" e tinha também um cartão no Início). Ela usa a mesma sessão do
 * ADM do Regra 3; só a administradora da plataforma entra (o servidor diz, `outrosBuffets`); qualquer outro administrador
 * vai para o ADM da loja. As telas de Lojas, Avisos e Modelos são as de antes, só mudadas de lugar (desde 13/11/2026 as
 * Novidades ficam dentro de Avisos); o Início junta o que já existe nas rotas da plataforma.
 * Os textos são os da seção 6 da proposta, aprovados pela dona em 11/11/2026.
 */
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Building2, FlaskConical, House, LibraryBig, LogOut, Megaphone, Plus, Sparkles, type LucideIcon } from 'lucide-react';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation, useSearchParams } from 'react-router-dom';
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
import { NOME_DA_LOJA_DE_TESTES } from './indicador-da-entrada';
import { CAMINHO_DA_NOVA_LOJA, CAMINHO_DAS_LOJAS, CHAVE_DOS_BUFFETS, plataformaPadrao } from './outros-buffets';
import { ProvedorDaGuardaDeSaida, useSairComGuarda } from './rascunho-do-produto';
import { AbasDasSecoes } from './secao-de-configuracao';

/** Os textos (aprovados pela dona em 11/11/2026). */
export const TITULO_DA_ADMINISTRACAO_GERAL = 'Administração geral';

const G = INICIO_DA_ADMINISTRACAO_GERAL;
const CAMINHO_DOS_AVISOS = `${G}/avisos`;
/** As Novidades (13/11/2026): uma parte da página Avisos; o endereço antigo `/adm/geral/novidades` leva para cá. */
export const CAMINHO_DAS_NOVIDADES = `${CAMINHO_DOS_AVISOS}?aba=novidades`;
const CAMINHO_DOS_MODELOS = `${G}/modelos`;
/** A Loja de Testes — Regra 3: o ADM de sempre do Regra 3 (mesma aba, mesma sessão). */
const CAMINHO_DA_LOJA_DE_TESTES = '/adm/pedidos';

const comeca = (raiz: string) => (caminho: string) => caminho === raiz || caminho.startsWith(`${raiz}/`);
const MENU: { nome: string; para: string; icone: LucideIcon; ativo(caminho: string): boolean }[] = [
  { nome: 'Início', para: G, icone: House, ativo: (c) => c === G },
  { nome: 'Lojas', para: CAMINHO_DAS_LOJAS, icone: Building2, ativo: comeca(CAMINHO_DAS_LOJAS) },
  // as Novidades (13/11/2026) ficam dentro de Avisos: sem item próprio no menu
  { nome: 'Avisos', para: CAMINHO_DOS_AVISOS, icone: Megaphone, ativo: comeca(CAMINHO_DOS_AVISOS) },
  { nome: 'Modelos', para: CAMINHO_DOS_MODELOS, icone: LibraryBig, ativo: comeca(CAMINHO_DOS_MODELOS) },
];

const ITEM =
  'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-2.5 sm:text-sm lg:gap-2 lg:px-3.5';
/** O nome do item: do tablet ao computador pequeno, só o ícone (o nome fica para o leitor de tela e na dica). */
const NOME_DO_ITEM = 'sm:max-lg:sr-only';

/**
 * O menu da Administração geral (pedido da dona de 11/11/2026; desde 13/11/2026 na mesma linha do logo, dentro do topo):
 * nunca à esquerda, como o da loja; na cor dela; a loja Regra 3 no fim, junto das ações. Do tablet ao computador
 * pequeno, só os ícones; no celular, ele desce para uma segunda linha do topo, com os nomes, e rola para o lado quando não
 * cabe (a página nunca rola para o lado).
 */
function MenuDaGeral() {
  const caminho = useLocation().pathname.replace(/\/+$/, '');
  return (
    <nav
      aria-label="Administração geral"
      className="relative order-last flex min-w-0 basis-full items-center gap-0.5 overflow-x-auto py-1 [scrollbar-width:none] sm:order-none sm:flex-1 sm:basis-auto sm:gap-0.5 lg:gap-1 xl:static print:hidden"
    >
      {/*
       * os itens no meio (13/11/2026): do tablet ao computador pequeno, no meio do espaço entre o logo e a loja Regra 3;
       * do computador largo em diante, no meio do topo (onde há lugar dos dois lados); no celular, como antes
       */}
      <span aria-hidden className="hidden flex-1 sm:block" />
      <span className="contents xl:absolute xl:left-1/2 xl:top-1/2 xl:flex xl:-translate-x-1/2 xl:-translate-y-1/2 xl:items-center xl:gap-1">
      {MENU.map((i) => {
        const ativo = i.ativo(caminho);
        const Icone = i.icone;
        return (
          <Link
            key={i.nome}
            to={i.para}
            title={i.nome}
            aria-current={ativo ? 'page' : undefined}
            className={cn(ITEM, ativo ? 'bg-geral text-geral-foreground shadow-botao' : 'text-muted-foreground hover:bg-geral-suave hover:text-foreground')}
          >
            <Icone className="size-4 shrink-0" aria-hidden />
            <span className={NOME_DO_ITEM}>{i.nome}</span>
          </Link>
        );
      })}
      </span>
      <span className="ml-auto flex shrink-0 justify-end sm:ml-0 sm:flex-1">
        <Link to={CAMINHO_DA_LOJA_DE_TESTES} title={NOME_DA_LOJA_DE_TESTES} className={cn(ITEM, 'border border-dashed border-geral/50 text-foreground hover:bg-geral-suave')}>
          <FlaskConical className="size-4 shrink-0 text-geral-forte" aria-hidden />
          {/* a loja Regra 3: o nome só no computador (no celular, o ícone basta para a linha caber) */}
          <span className="max-lg:sr-only">{NOME_DA_LOJA_DE_TESTES}</span>
        </Link>
      </span>
    </nav>
  );
}

/** O rótulo do topo da Administração geral (com o menu na mesma linha, só no computador, onde há lugar). */
export function SeloDaGeral() {
  return (
    <span className="hidden shrink-0 truncate rounded-full bg-geral px-2.5 py-0.5 text-[12px] font-semibold text-geral-foreground lg:inline-block">{TITULO_DA_ADMINISTRACAO_GERAL}</span>
  );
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
        // o menu na mesma linha do logo (pedido da dona de 13/11/2026), não mais numa faixa embaixo do topo
        menu={dentro ? <MenuDaGeral /> : undefined}
        direita={dentro ? <BotaoSair sair={() => void sairDaGeral()} /> : undefined}
      />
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
  // da biblioteca dos modelos (12/11/2026), não mais da loja Regra 3
  const consulta = useQuery({ queryKey: ['nossos-modelos-gestao'], queryFn: () => criarNossosModelos(undefined, { gestao: true }).listar() });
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

/** `/adm/geral`: o Início. */
export function InicioDaGeral() {
  return (
    <>
      <Cabecalho titulo={TITULO_DA_ADMINISTRACAO_GERAL} />
      {/* o mesmo espaço entre os cartões que entre as partes das outras páginas (pedido da dona de 13/11/2026) */}
      <div className="grid gap-6 md:grid-cols-2">
        <CartaoDasLojas />
        <CartaoDosModelos />
        <CartaoDosAvisos />
        <CartaoDasNovidades />
      </div>
    </>
  );
}

type ParteDosAvisos = 'avisos' | 'novidades';
const PARTES_DOS_AVISOS: { id: ParteDosAvisos; titulo: string; icone: LucideIcon }[] = [
  { id: 'avisos', titulo: 'Avisos', icone: Megaphone },
  { id: 'novidades', titulo: 'Novidades', icone: Sparkles },
];

/**
 * `/adm/geral/avisos` (pedido da dona de 13/11/2026: Avisos e Novidades numa aba só): duas partes, "Avisos" (o Novo aviso
 * e os enviados) e "Novidades" (Novidades Festa salva e Compartilhar); a escolhida fica no endereço (`?aba=novidades`).
 */
export function AvisosDaGeral() {
  const [busca, setBusca] = useSearchParams();
  const parte: ParteDosAvisos = busca.get('aba') === 'novidades' ? 'novidades' : 'avisos';
  return (
    <>
      <Cabecalho titulo="Avisos" />
      <AbasDasSecoes
        rotulo="Avisos"
        deitadas
        ativa={parte}
        aoEscolher={(id) => setBusca(id === 'novidades' ? { aba: 'novidades' } : {}, { replace: true })}
        partes={PARTES_DOS_AVISOS}
      />
      <div role="tabpanel" id={`painel-${parte}`} aria-labelledby={`aba-${parte}`} className="mt-5 grid gap-6">
        {parte === 'avisos' ? <NovoAviso caixa={caixaPadrao} /> : <NovidadesDoRegra3 caixa={caixaPadrao} />}
      </div>
    </>
  );
}

/** `/adm/geral/novidades` (o endereço de antes de 13/11/2026): leva à parte Novidades de Avisos. */
export function NovidadesDaGeral() {
  return <Navigate to={CAMINHO_DAS_NOVIDADES} replace />;
}

/**
 * `/adm/geral/modelos`: desde 12/11/2026 a biblioteca dos modelos (`modelos-festa-salva.tsx`), com páginas próprias; os
 * botões que levavam para dentro da loja Regra 3 ("Novo produto", "Nova receita") saíram.
 */
export { InicioDosModelos as ModelosDaGeral } from './modelos-festa-salva';
