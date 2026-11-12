/**
 * A caixa de entrada do ADM (pedido da dona de 09/11/2026): o sino no topo, junto do sol/lua, com quantas faltam ler, e
 * a página `/adm/caixa-de-entrada` com duas abas: "Festa salva" (os avisos da plataforma) e "Minha loja" (encomenda
 * nova, encomenda cancelada pelo cliente, produto que esgotou). Abrir um item marca como lido; "Marcar todas como
 * lidas" marca as duas abas. A marca de lido é do buffet (os administradores dele dividem a mesma caixa).
 * Só o administrador do buffet (o servidor confere). No Regra 3, a administradora da plataforma escreve o "Novo aviso"
 * para todos os buffets na aba "Festa salva". O aviso "modelo atualizado" (desenho de 09/11/2026, item 4) traz
 * "Atualizar com a versão do Festa salva": troca a cópia do buffet (o servidor confere) e depois mostra "Atualizado".
 *
 * A central de avisos (desenho `2026-11-09-central-de-avisos`): no Regra 3, a aba "Novidades do Regra 3" (o registro do
 * que muda nele e as novidades do sistema, cada uma com "Compartilhar"); o "Novo aviso" escolhe os buffets; os enviados
 * mostram para quais. No buffet, o aviso com um produto ou uma receita que ele ainda não tem traz "Ver em Nossos modelos"
 * e "Copiar para a minha loja"; o que ele já tem, "Atualizar com a versão do Festa salva". Nada entra sem o clique.
 *
 * Não confundir com Configurações › Notificações (`notificacoes.tsx`, o registro dos e-mails mandados aos clientes).
 */
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Bell, Megaphone, Paperclip, Store } from 'lucide-react';
import { AnexosDoAviso, anexosParaEnviar, EscolhaDosAnexos, type AnexoEscolhido } from '@/adm/anexos-do-aviso';
import { anexosDoAviso } from '@/dominio/anexos-do-aviso';
import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { EscolhaDosBuffets, escolhaPronta, JanelaDeCompartilhar, paraDaEscolha, resultadoDoEnvio, CHAVE_DOS_DESTINATARIOS, type Escolha } from '@/adm/janela-de-compartilhar';
import { AbrirModelo } from '@/adm/modelo-do-festa-salva';
import { AbasDasSecoes } from '@/adm/secao-de-configuracao';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Label } from '@/componentes/ui/label';
import { criarCaixaDeEntrada, type AvisoEnviado, type ClienteDaCaixa, type OrigemDoCompartilhar } from '@/dados/caixa-de-entrada';
import { criarNossosModelos } from '@/dados/nossos-modelos';
import {
  ehAcaoDeAtualizarModelo,
  linkDoItem,
  type CaixaDeEntrada as DadosDaCaixa,
  MAXIMO_DO_TEXTO_DO_AVISO,
  MAXIMO_DO_TITULO_DO_AVISO,
  tituloDoItem,
  type AvisoDaPlataforma,
  type ComLida,
  type ItemDoBuffet,
} from '@/dominio/caixa-de-entrada';
import { NOME_DOS_MODELOS } from '@/dominio/nome-dos-modelos';
import { DIAS_DAS_NOVIDADES_RECENTES, novidadesRecentes, textoSugerido, tituloDaNovidade } from '@/dominio/novidades-do-regra3';
import { relogio } from '@/lib/relogio';
import { cn } from '@/lib/utils';

export const caixaPadrao = criarCaixaDeEntrada();
export const CHAVE_DA_CAIXA = ['caixa-de-entrada'];
export const CHAVE_DOS_ENVIADOS = ['avisos-enviados'];
export const CHAVE_DAS_NOVIDADES = ['novidades-do-regra3'];
/** Administração geral (texto aprovado pela dona em 11/11/2026): na loja de testes, os avisos ficam na Administração geral. */
// padrão-dos-textos: manter (texto aprovado pela dona em 11/11/2026: os nomes da Loja de Testes e da Administração geral)
export const AVISOS_NA_ADMINISTRACAO_GERAL = 'Os avisos para as lojas ficam na Administração geral.';
/** De quanto em quanto tempo o sino pergunta de novo (além de reler a cada mudança dos dados do buffet). */
const INTERVALO_DO_SINO = 60_000;

export const NENHUMA_NOVIDADE = 'Nenhuma mensagem no momento.';
/** Quantos anexos o aviso tem (na linha do aviso fechado). */
export const comAnexos = (n: number) => (n === 1 ? '1 anexo' : `${n} anexos`);

/** Só o administrador do buffet tem caixa de entrada (a conta da equipe, não). */
function useEhAdministrador() {
  const { logado, perfil } = useSessaoAdm();
  return logado && perfil === 'adm';
}

/**
 * O que foi aberto nesta aba e ainda não foi gravado como lido. Gravar a marca sobe a versão dos dados do buffet e faz
 * as outras abas relerem tudo (revisão de 09/11/2026), então as marcas abertas juntas vão numa gravação só. Desde
 * 10/11/2026 (uma vez lido, nunca volta a não lido, nem fechando a aba), a gravação sai pouco depois de abrir
 * (`ESPERA_PARA_GRAVAR_AS_LIDAS`, junto com as abertas nesse meio tempo), ao sair da caixa e quando a aba fecha ou vai
 * para o fundo. Até lá (e até a releitura depois de gravar), a caixa e o sino já as mostram como lidas.
 */
const lidasAGravar = new Set<string>();
/** As mandadas ao servidor, à espera da resposta e da releitura (continuam lidas na tela). */
const lidasEmGravacao = new Set<string>();
let relogioDasLidas: ReturnType<typeof setTimeout> | undefined;
/** Quanto a gravação espera, depois de abrir um item, pelos outros abertos logo em seguida. */
export const ESPERA_PARA_GRAVAR_AS_LIDAS = 2_000;

const marcadaNestaAba = (id: string) => lidasAGravar.has(id) || lidasEmGravacao.has(id);

/** Manda as marcas desta aba numa gravação só; `aoSair`: a aba está fechando ou indo para o fundo. Falhou: ficam para a próxima. */
function gravarLidas(caixa: ClienteDaCaixa, cliente: QueryClient, aoSair = false) {
  clearTimeout(relogioDasLidas);
  relogioDasLidas = undefined;
  if (!lidasAGravar.size) return;
  const ids = [...lidasAGravar];
  for (const id of ids) {
    lidasAGravar.delete(id);
    lidasEmGravacao.add(id);
  }
  void caixa.marcarComoLidas(ids, { aoSair }).then(
    async () => {
      await cliente.invalidateQueries({ queryKey: CHAVE_DA_CAIXA }).catch(() => undefined);
      ids.forEach((id) => lidasEmGravacao.delete(id));
    },
    () => {
      for (const id of ids) {
        lidasEmGravacao.delete(id);
        lidasAGravar.add(id);
      }
    },
  );
}

/** Abriu um item: a gravação sai daqui a pouco (com as outras abertas até lá). */
function agendarLidas(caixa: ClienteDaCaixa, cliente: QueryClient) {
  relogioDasLidas ??= setTimeout(() => gravarLidas(caixa, cliente), ESPERA_PARA_GRAVAR_AS_LIDAS);
}

/** A caixa com as marcas ainda não gravadas desta aba. */
function comAsDestaAba(dados: DadosDaCaixa): DadosDaCaixa {
  if (!lidasAGravar.size && !lidasEmGravacao.size) return dados;
  const marcar = <T extends { id: string; lida: boolean }>(x: T): T => (!x.lida && marcadaNestaAba(x.id) ? { ...x, lida: true } : x);
  const festaSalva = dados.festaSalva.map(marcar);
  const meuBuffet = dados.meuBuffet.map(marcar);
  return { ...dados, festaSalva, meuBuffet, naoLidas: [...festaSalva, ...meuBuffet].filter((x) => !x.lida).length };
}

function useCaixa(caixa: ClienteDaCaixa, ligada: boolean) {
  return useQuery({ queryKey: CHAVE_DA_CAIXA, queryFn: () => caixa.ler(), enabled: ligada, refetchInterval: INTERVALO_DO_SINO, select: comAsDestaAba });
}

export const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** O sino do topo do ADM: leva à caixa; com o número das não lidas. */
export function SinoDaCaixa({ caixa = caixaPadrao }: { caixa?: ClienteDaCaixa }) {
  const ligado = useEhAdministrador();
  const consulta = useCaixa(caixa, ligado);
  if (!ligado) return null;
  const naoLidas = consulta.data?.naoLidas ?? 0;
  return (
    <Link
      to="/adm/caixa-de-entrada"
      aria-label={naoLidas > 0 ? `Caixa de entrada, ${naoLidas} não ${naoLidas === 1 ? 'lida' : 'lidas'}` : 'Caixa de entrada'}
      title="Caixa de entrada"
      className="relative grid h-10 w-10 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring print:hidden"
    >
      <Bell className="h-5 w-5" aria-hidden />
      {naoLidas > 0 && (
        <span
          aria-hidden
          className="numeros absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-foreground"
        >
          {naoLidas > 99 ? '99+' : naoLidas}
        </span>
      )}
    </Link>
  );
}

type Aba = 'festa-salva' | 'meu-buffet';

/** `/adm/caixa-de-entrada`. */
export function CaixaDeEntrada({ caixa = caixaPadrao }: { caixa?: ClienteDaCaixa }) {
  const { carregando, outrosBuffets } = useSessaoAdm();
  const ligado = useEhAdministrador();
  const consulta = useCaixa(caixa, ligado);
  const cliente = useQueryClient();
  const [escolhida, setEscolhida] = useState<Aba | null>(null);
  const marcar = useMutation({
    mutationFn: (ids: string[] | 'todas') => (ids === 'todas' ? caixa.marcarTodas() : caixa.marcarComoLidas(ids)),
    onSettled: () => cliente.invalidateQueries({ queryKey: CHAVE_DA_CAIXA }),
  });
  // as marcas abertas aqui vão numa gravação só: ao sair da caixa e quando a aba fecha ou vai para o fundo (o pedido
  // termina mesmo com a página fechada)
  useEffect(() => {
    const aoSair = () => gravarLidas(caixa, cliente, true);
    const aoEsconder = () => {
      if (document.visibilityState === 'hidden') aoSair();
    };
    window.addEventListener('pagehide', aoSair);
    document.addEventListener('visibilitychange', aoEsconder);
    return () => {
      window.removeEventListener('pagehide', aoSair);
      document.removeEventListener('visibilitychange', aoEsconder);
      gravarLidas(caixa, cliente);
    };
  }, [caixa, cliente]);
  // abre na primeira aba com novidade (sem novidade, em "Festa salva"), escolhida uma vez ao chegar a caixa: ler um
  // item depois não troca a aba
  const dados = consulta.data;
  useEffect(() => {
    if (!dados || escolhida) return;
    const temNovidade = (lista: { lida: boolean }[]) => lista.some((x) => !x.lida);
    setEscolhida(!temNovidade(dados.festaSalva) && temNovidade(dados.meuBuffet) ? 'meu-buffet' : 'festa-salva');
  }, [dados, escolhida]);

  if (!ligado) return carregando ? <Carregando /> : <Navigate to="/adm" replace />;
  if (consulta.isLoading) return <Carregando />;
  if (consulta.isError || !consulta.data) return <Alerta className="mt-8">Não foi possível carregar a caixa de entrada.</Alerta>;

  const { festaSalva, meuBuffet, naoLidas } = consulta.data;
  const naoLidasDe = (lista: { lida: boolean }[]) => lista.filter((x) => !x.lida).length;
  const aba: Aba = escolhida ?? (naoLidasDe(festaSalva) === 0 && naoLidasDe(meuBuffet) > 0 ? 'meu-buffet' : 'festa-salva');
  const comNumero = (titulo: string, lista: { lida: boolean }[]) => (naoLidasDe(lista) > 0 ? `${titulo} (${naoLidasDe(lista)})` : titulo);
  const lerItem = (x: { id: string; lida: boolean }) => {
    if (x.lida || marcadaNestaAba(x.id)) return;
    lidasAGravar.add(x.id);
    agendarLidas(caixa, cliente);
    // a caixa e o sino releem a marca desta aba (sem pedir ao servidor)
    cliente.setQueryData(CHAVE_DA_CAIXA, (atual: DadosDaCaixa | undefined) => (atual ? comAsDestaAba(atual) : atual));
  };
  const marcarTodas = () => {
    // as desta aba ficam marcadas até a gravação de todas terminar
    marcar.mutate('todas', {
      onSettled: () => {
        clearTimeout(relogioDasLidas);
        relogioDasLidas = undefined;
        lidasAGravar.clear();
      },
    });
  };

  return (
    <>
      <Cabecalho
        titulo="Caixa de entrada"
        acao={
          <Button variant="outline" disabled={naoLidas === 0 || marcar.isPending} onClick={marcarTodas}>
            Marcar todas como lidas
          </Button>
        }
      />
      <AbasDasSecoes
        rotulo="Caixa de entrada"
        deitadas
        ativa={aba}
        aoEscolher={(id) => setEscolhida(id as Aba)}
        partes={[
          { id: 'festa-salva', titulo: comNumero('Festa salva', festaSalva), icone: Megaphone },
          { id: 'meu-buffet', titulo: comNumero('Minha loja', meuBuffet), icone: Store },
        ]}
      />
      <div role="tabpanel" id={`painel-${aba}`} aria-labelledby={`aba-${aba}`} className="mt-5 grid gap-6">
        {aba === 'festa-salva' ? (
          <>
            {/* a administradora da plataforma escreve os avisos na Administração geral › Avisos (11/11/2026) */}
            {outrosBuffets ? <AvisosNaAdministracaoGeral /> : <ListaDeAvisos avisos={festaSalva} rotulo="Festa salva" aoAbrir={lerItem} caixa={caixa} />}
          </>
        ) : (
          <ListaDoBuffet itens={meuBuffet} aoAbrir={lerItem} />
        )}
      </div>
    </>
  );
}

const CARTAO = 'rounded-lg border border-border bg-card';
const PONTO_DE_NAO_LIDA = 'mt-1.5 h-2 w-2 shrink-0 rounded-full';

/** Na loja de testes (a administradora da plataforma): a dica com o link para Avisos (texto 13 da proposta). */
function AvisosNaAdministracaoGeral() {
  return (
    <p className="py-8 text-center text-muted-foreground">
      {AVISOS_NA_ADMINISTRACAO_GERAL}{' '}
      <Link to="/adm/geral/avisos" className="font-medium text-geral-forte underline-offset-4 hover:underline">
        {/* padrão-dos-textos: manter (texto aprovado pela dona em 11/11/2026: Avisos é o nome da página) */}
        Ir para Avisos
      </Link>
    </p>
  );
}

function Vazia() {
  return <p className="py-8 text-center text-muted-foreground">{NENHUMA_NOVIDADE}</p>;
}

/** Os avisos (de "Festa salva" ou os enviados pelo Regra 3): o título; abrir mostra o texto. */
export function ListaDeAvisos({
  avisos,
  rotulo,
  aoAbrir,
  caixa,
  comDestinatarios,
}: {
  avisos: (AvisoEnviado & Partial<ComLida<object>> & { atualizado?: boolean })[];
  rotulo: string;
  aoAbrir?(a: { id: string; lida: boolean }): void;
  /** Na caixa do buffet: o aviso com um produto ou uma receita ganha "Copiar para a minha loja" ou "Atualizar com a versão do Festa salva". */
  caixa?: ClienteDaCaixa;
  /** Nos enviados (só no Regra 3): para quais buffets. */
  comDestinatarios?: boolean;
}) {
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  if (avisos.length === 0) return <Vazia />;
  return (
    <ul aria-label={rotulo} className="grid gap-2">
      {avisos.map((a) => {
        const aberto = abertos.has(a.id);
        const naoLida = a.lida === false;
        return (
          <li key={a.id} className={CARTAO}>
            <button
              type="button"
              aria-expanded={aberto}
              onClick={() => {
                setAbertos((atual) => {
                  const novo = new Set(atual);
                  if (aberto) novo.delete(a.id);
                  else novo.add(a.id);
                  return novo;
                });
                if (!aberto) aoAbrir?.({ id: a.id, lida: a.lida !== false });
              }}
              className="flex w-full items-start gap-3 rounded-lg px-4 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span aria-hidden className={cn(PONTO_DE_NAO_LIDA, naoLida ? 'bg-primary' : 'bg-transparent')} />
              <span className="min-w-0 flex-1">
                {/* proposta 10c: na caixa da loja, o aviso com produto ou receita (copiar, atualizar) e o só de texto */}
                {caixa && <MarcaDoAviso conteudo={ehAcaoDeAtualizarModelo(a.acao)} />}
                <span className={cn('block break-words', naoLida ? 'font-semibold' : 'font-medium')}>{a.titulo}</span>
                <span className="numeros block text-[13px] text-muted-foreground">{quando(a.em)}</span>
                {comDestinatarios && <span className="block text-[13px] text-muted-foreground">{paraQuem(a)}</span>}
                {anexosDoAviso(a).length > 0 && (
                  <span className="flex items-center gap-1 text-[13px] text-muted-foreground">
                    <Paperclip className="size-3.5" aria-hidden />
                    {comAnexos(anexosDoAviso(a).length)}
                  </span>
                )}
              </span>
            </button>
            {aberto && <p className="whitespace-pre-line break-words px-4 pb-4 pl-9 text-[15px] leading-snug">{a.texto}</p>}
            {/* os anexos (11/11/2026): fotos, vídeos, links e PDF */}
            {aberto && <AnexosDoAviso avisoId={a.id} anexos={anexosDoAviso(a)} className="px-4 pb-4 pl-9" />}
            {aberto && caixa && ehAcaoDeAtualizarModelo(a.acao) && <AcaoDoModelo caixa={caixa} aviso={a} acao={a.acao} />}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * A marca do aviso na caixa da loja (proposta 10c, 10/11/2026): "Conteúdo" (traz um produto ou uma receita, para copiar
 * ou atualizar) ou "Aviso" (só a mensagem).
 */
function MarcaDoAviso({ conteudo }: { conteudo: boolean }) {
  return (
    <span
      className={cn(
        'mb-1 inline-block rounded-full px-2 py-px text-[11px] font-semibold leading-4',
        conteudo ? 'bg-accent text-primary-forte' : 'bg-muted text-muted-foreground',
      )}
    >
      {conteudo ? 'Conteúdo' : 'Aviso'}
    </span>
  );
}

/** Para quais buffets foi (nos enviados do Regra 3). */
export function paraQuem(a: AvisoEnviado) {
  if (!a.para || a.paraTodos) return 'Para todas as lojas';
  return `Para: ${(a.destinatarios ?? []).join(', ')}`;
}

/**
 * O aviso com um produto ou uma receita do Regra 3, na caixa do buffet: o que ele ainda não tem traz "Ver em Nossos
 * modelos" e "Copiar para a minha loja" (as regras de Nossos modelos, o servidor confere o aviso); o que ele já tem,
 * "Atualizar com a versão do Festa salva". Quem sabe se o buffet tem é a lista de Nossos modelos; sem ela (fora da lista, ou
 * sem carregar), o aviso "modelo atualizado" fica com o "Atualizar" de antes e os outros, só com o texto.
 */
function AcaoDoModelo({ caixa, aviso, acao }: { caixa: ClienteDaCaixa; aviso: AvisoDaPlataforma & { atualizado?: boolean }; acao: { item: 'produto' | 'receita'; id: string } }) {
  const modelos = useMemo(() => criarNossosModelos(), []);
  const cliente = useQueryClient();
  const lista = useQuery({ queryKey: ['nossos-modelos'], queryFn: () => modelos.listar(), retry: false });
  const [aberto, setAberto] = useState(false);
  const copiar = useMutation({
    mutationFn: () => caixa.copiarModelo(aviso.id),
    // os produtos, as receitas e os insumos mudaram: tudo é lido de novo
    onSuccess: () => cliente.invalidateQueries(),
  });
  if (copiar.isSuccess)
    return (
      <p role="status" className="px-4 pb-4 pl-9 text-[13px] font-medium text-success">
        Já está na sua loja
      </p>
    );
  const doItem = acao.item === 'produto' ? lista.data?.produtos.find((p) => p.id === acao.id) : lista.data?.receitas.find((r) => r.id === acao.id);
  // abrir ao clicar (11/11/2026): o item do aviso, inteiro (a cópia da loja ou a janela só de leitura do Festa salva)
  const ver = doItem && (
    <>
      <Button variant="outline" size="sm" onClick={() => setAberto(true)}>
        {acao.item === 'produto' ? 'Ver produto' : 'Ver receita'}
      </Button>
      {aberto && <AbrirModelo aberto={{ item: acao.item, id: acao.id, noBuffet: doItem.noBuffet }} regra3={lista.data?.regra3 === true} aoFechar={() => setAberto(false)} />}
    </>
  );
  if (aviso.atualizado || doItem?.noBuffet || (!doItem && aviso.tipo === TIPO_DO_AVISO_DE_MODELO))
    return (
      <>
        <AtualizarModelo caixa={caixa} avisoId={aviso.id} atualizado={aviso.atualizado === true} />
        {ver && <div className="-mt-2 px-4 pb-4 pl-9">{ver}</div>}
      </>
    );
  if (!doItem) return null;
  return (
    <div className="grid gap-2 px-4 pb-4 pl-9">
      {copiar.isError && <Alerta className="mb-0">{copiar.error instanceof Error ? copiar.error.message : 'Não foi possível copiar.'}</Alerta>}
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <Link to={`/adm/nossos-modelos?aba=${acao.item === 'produto' ? 'produtos' : 'receitas'}`}>
            Ver em {NOME_DOS_MODELOS}
          </Link>
        </Button>
        {ver}
        <Button size="sm" disabled={copiar.isPending} onClick={() => copiar.mutate()}>
          Copiar para a minha loja
        </Button>
      </div>
    </div>
  );
}

/** O tipo do aviso "modelo atualizado" (o "Avisar os buffets" de Nossos modelos). */
const TIPO_DO_AVISO_DE_MODELO = 'modelo-atualizado';

/**
 * "Atualizar com a versão do Festa salva" no aviso "modelo atualizado": o servidor troca a cópia do buffet (e marca o aviso);
 * depois, "Atualizado". O erro (o buffet não tem mais a cópia, por exemplo) aparece no lugar.
 */
function AtualizarModelo({ caixa, avisoId, atualizado }: { caixa: ClienteDaCaixa; avisoId: string; atualizado: boolean }) {
  const cliente = useQueryClient();
  const atualizar = useMutation({
    mutationFn: () => caixa.atualizarModelo(avisoId),
    // os produtos, as receitas e os insumos mudaram: tudo é lido de novo (a caixa também)
    onSuccess: () => cliente.invalidateQueries(),
  });
  if (atualizado || atualizar.isSuccess)
    return (
      <p role="status" className="px-4 pb-4 pl-9 text-[13px] font-medium text-success">
        Atualizado
      </p>
    );
  return (
    <div className="grid gap-2 px-4 pb-4 pl-9">
      {atualizar.isError && <Alerta className="mb-0">{atualizar.error instanceof Error ? atualizar.error.message : 'Não foi possível atualizar.'}</Alerta>}
      <div>
        <Button size="sm" disabled={atualizar.isPending} onClick={() => atualizar.mutate()}>
          Atualizar com a versão do Festa salva
        </Button>
      </div>
    </div>
  );
}

/** "Minha loja": cada item leva à encomenda ou ao produto no ADM. */
function ListaDoBuffet({ itens, aoAbrir }: { itens: ComLida<ItemDoBuffet>[]; aoAbrir(i: ComLida<ItemDoBuffet>): void }) {
  if (itens.length === 0) return <Vazia />;
  return (
    <ul aria-label="Minha loja" className="grid gap-2">
      {itens.map((i) => {
        const conteudo = (
          <>
            <span aria-hidden className={cn(PONTO_DE_NAO_LIDA, !i.lida ? 'bg-primary' : 'bg-transparent')} />
            <span className="min-w-0 flex-1">
              <span className={cn('block break-words', !i.lida ? 'font-semibold' : 'font-medium')}>{tituloDoItem(i)}</span>
              <span className="numeros block text-[13px] text-muted-foreground">{quando(i.em)}</span>
            </span>
          </>
        );
        const classe = 'flex w-full items-start gap-3 rounded-lg px-4 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
        const link = linkDoItem(i);
        return (
          <li key={i.id} className={CARTAO}>
            {link ? (
              <Link to={link} onClick={() => aoAbrir(i)} className={classe}>
                {conteudo}
              </Link>
            ) : (
              <button type="button" onClick={() => aoAbrir(i)} className={classe}>
                {conteudo}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * O Regra 3 (a administradora da plataforma): escrever um aviso para todos os buffets ou só para os escolhidos e ver os
 * enviados (com para quais buffets).
 */
export function NovoAviso({ caixa }: { caixa: ClienteDaCaixa }) {
  const id = useId();
  const cliente = useQueryClient();
  const enviados = useQuery({ queryKey: CHAVE_DOS_ENVIADOS, queryFn: () => caixa.avisosEnviados() });
  const [titulo, setTitulo] = useState('');
  const [texto, setTexto] = useState('');
  const [escolha, setEscolha] = useState<Escolha>({ todos: true, escolhidos: new Set() });
  const [anexos, setAnexos] = useState<AnexoEscolhido[]>([]);
  // a lista dos buffets só quando vai escolher
  const buffets = useQuery({ queryKey: [...CHAVE_DOS_DESTINATARIOS, ''], queryFn: () => caixa.destinatarios(), enabled: !escolha.todos });
  const enviar = useMutation({
    mutationFn: () => caixa.enviarAviso(titulo.trim(), texto.trim(), paraDaEscolha(escolha), anexosParaEnviar(anexos)),
    onSuccess: () => {
      setTitulo('');
      setTexto('');
      setAnexos([]);
      setEscolha({ todos: true, escolhidos: new Set() });
      void cliente.invalidateQueries({ queryKey: CHAVE_DOS_ENVIADOS });
    },
  });
  const pronto = titulo.trim() !== '' && texto.trim() !== '' && escolhaPronta(escolha);
  function aoEnviar(e: FormEvent) {
    e.preventDefault();
    if (pronto && !enviar.isPending) enviar.mutate();
  }
  return (
    <>
      <form onSubmit={aoEnviar} className={cn(CARTAO, 'grid gap-4 p-4 sm:p-5')} aria-labelledby={`${id}-titulo-do-form`}>
        <h2 id={`${id}-titulo-do-form`} className="text-lg font-semibold">
          Novo aviso
        </h2>
        <Campo rotulo="Título" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={MAXIMO_DO_TITULO_DO_AVISO} />
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-texto`}>Texto</Label>
          <textarea
            id={`${id}-texto`}
            className="campo-caixa h-auto min-h-[7rem] resize-y py-2.5 text-[15px] leading-snug"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            maxLength={MAXIMO_DO_TEXTO_DO_AVISO}
          />
        </div>
        <EscolhaDosAnexos anexos={anexos} aoMudar={setAnexos} desligada={enviar.isPending} />
        <EscolhaDosBuffets buffets={buffets.data ?? []} escolha={escolha} aoMudar={setEscolha} desligada={enviar.isPending} />
        {!escolha.todos && buffets.isError && <Alerta className="mb-0">{buffets.error instanceof Error ? buffets.error.message : 'Não foi possível carregar.'}</Alerta>}
        {enviar.isError && <Alerta>{enviar.error instanceof Error ? enviar.error.message : 'Não foi possível enviar o aviso.'}</Alerta>}
        <div>
          <Button type="submit" disabled={!pronto || enviar.isPending}>
            {escolha.todos ? 'Enviar para todas as lojas' : 'Enviar para as lojas escolhidas'}
          </Button>
        </div>
      </form>
      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">Avisos enviados</h2>
        {enviados.isLoading ? <Carregando /> : <ListaDeAvisos avisos={enviados.data ?? []} rotulo="Avisos enviados" comDestinatarios />}
      </section>
    </>
  );
}

/** Uma linha da aba "Novidades do Regra 3": uma entrada do registro ou uma novidade do sistema. */
interface LinhaDaNovidade {
  chave: string;
  origem: OrigemDoCompartilhar;
  titulo: string;
  /** O texto que já vem escrito ao compartilhar. */
  texto: string;
  /** Para ordenar (a mais nova primeiro) e mostrar. */
  em: string;
  quando: string;
  sistema?: boolean;
  compartilhado?: { em: string; buffets: number };
}

const dia = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');
const compartilhadoEm = (c: { em: string; buffets: number }) => `Compartilhado em ${dia(c.em)} com ${c.buffets} ${c.buffets === 1 ? 'loja' : 'lojas'}`;

/**
 * A aba "Novidades do Regra 3" (só no Regra 3): o que mudou nele (uma entrada por item por dia) e as novidades do sistema,
 * a mais nova primeiro; cada uma com "Compartilhar" (a janela) e, depois, quando e com quantos buffets foi.
 */
/** TEXTOS PARA A DONA APROVAR (Novidades, 11/11/2026). */
export const NENHUMA_NOVIDADE_RECENTE = `Nenhuma novidade nos últimos ${DIAS_DAS_NOVIDADES_RECENTES} dias.`;
export const avisoDeExcluirANovidade = (titulo: string) => `Excluir a novidade "${titulo}" da lista? Ela não volta a aparecer.`;

/**
 * As Novidades da Administração geral (decisão da dona de 11/11/2026): só as do sistema e as já compartilhadas, dos
 * últimos 30 dias (`novidadesRecentes`), cada uma com "Compartilhar" e "Excluir" (com a confirmação).
 */
export function NovidadesDoRegra3({ caixa }: { caixa: ClienteDaCaixa }) {
  const cliente = useQueryClient();
  const consulta = useQuery({ queryKey: CHAVE_DAS_NOVIDADES, queryFn: () => caixa.novidades() });
  const [compartilhando, setCompartilhando] = useState<LinhaDaNovidade | null>(null);
  const [enviado, setEnviado] = useState<{ chave: string; buffets: number } | null>(null);
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const excluir = useMutation({
    mutationFn: (id: string) => caixa.excluirNovidade(id),
    onSuccess: async () => {
      setExcluindo(null);
      await cliente.invalidateQueries({ queryKey: CHAVE_DAS_NOVIDADES });
    },
  });
  if (consulta.isLoading) return <Carregando />;
  if (consulta.isError || !consulta.data) return <Alerta>{consulta.error instanceof Error ? consulta.error.message : 'Não foi possível carregar.'}</Alerta>;
  const recentes = novidadesRecentes(consulta.data, relogio.agora().toISOString());
  const linhas: LinhaDaNovidade[] = [
    ...recentes.sistema.map((n) => ({
      chave: `sistema:${n.id}`,
      origem: { tipo: 'sistema' as const, id: n.id },
      titulo: n.titulo,
      texto: n.texto,
      em: n.data,
      quando: dia(`${n.data}T12:00:00`),
      sistema: true,
      ...(n.compartilhado && { compartilhado: n.compartilhado }),
    })),
    ...recentes.entradas.map((e) => ({
      chave: e.id,
      origem: { tipo: 'registro' as const, id: e.id },
      titulo: tituloDaNovidade(e),
      texto: textoSugerido(e),
      em: e.compartilhado?.em ?? e.em,
      quando: quando(e.em),
      ...(e.compartilhado && { compartilhado: e.compartilhado }),
    })),
  ].sort((a, b) => b.em.localeCompare(a.em));
  if (linhas.length === 0) return <p className="py-8 text-center text-muted-foreground">{NENHUMA_NOVIDADE_RECENTE}</p>;
  return (
    <>
      <ul aria-label="Novidades Festa salva" className="grid gap-2">
        {linhas.map((l) => (
          <li key={l.chave} className={cn(CARTAO, 'flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-4 py-3')}>
            <span className="min-w-0 flex-1">
              {l.sistema && <span className="block text-[12px] font-semibold text-primary">Novidade do sistema</span>}
              <span className="block break-words font-medium">{l.titulo}</span>
              <span className="numeros block text-[13px] text-muted-foreground">{l.quando}</span>
              {l.compartilhado && <span className="block text-[13px] text-success">{compartilhadoEm(l.compartilhado)}</span>}
              {enviado?.chave === l.chave && (
                <span role="status" className="block text-[13px] text-muted-foreground">
                  {resultadoDoEnvio(enviado.buffets)}
                </span>
              )}
            </span>
            <span className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setCompartilhando(l)}>
                Compartilhar
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive"
                onClick={() => {
                  excluir.reset();
                  setExcluindo(l.origem.id);
                }}
              >
                Excluir
              </Button>
            </span>
            {excluindo === l.origem.id && (
              <div role="alertdialog" aria-label="Excluir novidade" className="grid basis-full gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-3">
                <p className="text-sm">{avisoDeExcluirANovidade(l.titulo)}</p>
                {excluir.isError && <Alerta className="mb-0">{excluir.error instanceof Error ? excluir.error.message : 'Não foi possível excluir.'}</Alerta>}
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="outline" size="sm" disabled={excluir.isPending} onClick={() => setExcluindo(null)}>
                    Cancelar
                  </Button>
                  <Button variant="destructive" size="sm" disabled={excluir.isPending} onClick={() => excluir.mutate(l.origem.id)}>
                    Excluir novidade
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {compartilhando && (
        <JanelaDeCompartilhar
          caixa={caixa}
          origem={compartilhando.origem}
          tituloInicial={compartilhando.titulo}
          textoInicial={compartilhando.texto}
          aoFechar={() => setCompartilhando(null)}
          aoEnviar={(buffets) => {
            setEnviado({ chave: compartilhando.chave, buffets });
            setCompartilhando(null);
            void cliente.invalidateQueries({ queryKey: CHAVE_DAS_NOVIDADES });
            void cliente.invalidateQueries({ queryKey: CHAVE_DOS_ENVIADOS });
          }}
        />
      )}
    </>
  );
}
