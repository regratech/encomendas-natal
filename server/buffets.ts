/**
 * Vários buffets, fase F0 (27/10/2026; plano `docs/superpowers/plans/2026-10-26-varios-buffets-e-subdominios.md`): o
 * servidor descobre de qual buffet é cada pedido PELO ENDEREÇO (o host), nunca pelo corpo do pedido nem por um cabeçalho
 * mandado pela tela. O middleware `resolverBuffet` roda antes de tudo em `/api/*` e guarda o buffet no contexto
 * (`c.get('buffet')`); toda leitura e gravação de dados abre a fonte com esse buffet (`fonte.abrir(buffet.id)`).
 *
 *  - Na Vercel vale o `x-forwarded-host` (o endereço que o navegador pediu); fora dela, só o `host`.
 *  - `HOSTS_LEGADOS` (ex.: `localhost=regra3`): endereços inteiros que levam a um subdomínio (escolha explícita; sem a
 *    variável, nenhum).
 *  - `HOSTS_PRINCIPAIS` (sem a variável, `HOSTS_PRINCIPAIS_PADRAO`): na raiz deles não há buffet (04/11/2026: só a
 *    página de entrar geral; o Regra 3 abre em `/regra3`, como qualquer buffet). O pedido fica com `c.get('raiz')`.
 *  - `DOMINIO_PRINCIPAL` (ainda sem valor): `<nome>.<dominio>` leva ao subdomínio `<nome>`.
 *  - Nenhum dos dois: 404 "Endereço não encontrado". Subdomínio desconhecido: o mesmo 404. Buffet suspenso ou em
 *    exclusão (F4): 423.
 *  - Só no desenvolvimento e nos testes, com `BUFFET_PELO_PEDIDO=1` e FORA de produção: `?buffet=<subdomínio>` ou o
 *    cabeçalho `X-Buffet` escolhem o buffet. Em produção são sempre ignorados.
 *  - Cada instância guarda o que achou por 30 s (`VALIDADE_DO_CACHE_DOS_BUFFETS`).
 *
 * F4 (painel "Outros buffets", só para a administradora da plataforma, dentro do Regra 3): entrar nos dados de outro
 * buffet de propósito vai trocar o buffet DOS DADOS deste pedido no servidor (depois de conferir a sessão de
 * administradora da plataforma e registrar em `acessos_da_plataforma`), e não por um cabeçalho da tela. Por isso as
 * rotas pegam o buffet só por `buffetDoPedido(c)`.
 */
import { MENSAGEM_ENDERECO_NAO_ENCONTRADO, NOME_DA_LOJA } from '@/dominio/endereco-da-loja';
import { CABECALHO_DA_LOJA } from './prefixo-da-loja';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Context, MiddlewareHandler } from 'hono';

/** O Regra 3, buffet nº 1: o mesmo id fixo da migração `20261027120000_varios-buffets-f0.sql`. */
export const REGRA_3 = '00000000-0000-4000-8000-000000000001';
export const SUBDOMINIO_DO_REGRA_3 = 'regra3';
/**
 * A biblioteca dos modelos (Modelos festa salva, pedido da dona de 12/11/2026): uma "loja escondida" da plataforma, com
 * o id fixo da migração `20261112120000_biblioteca-dos-modelos.sql`. Sem endereço, sem membros, sem vitrine: nunca abre
 * pelo endereço, nunca aparece nas listas de lojas, nunca é suspensa, apagada, renomeada nem varrida. Só a administradora
 * da plataforma mexe nela, pelas rotas `/api/plataforma/biblioteca/*` (o servidor força o buffet dos dados).
 */
export const BIBLIOTECA = '00000000-0000-4000-8000-000000000002';
/** O Regra 3 e a biblioteca: nenhum dos dois é suspenso, excluído, renomeado, apagado de vez nem varrido. */
export const ehBuffetProtegido = (id: string) => id === REGRA_3 || id === BIBLIOTECA;

/** A situação de um buffet (F4): só o ativo abre pelo endereço; os outros respondem 423. */
// padrão-dos-textos: manter (o valor guardado no banco, sem acento)
export const SITUACOES_DO_BUFFET = ['ativo', 'suspenso', 'em exclusao'] as const;
export type SituacaoDoBuffet = (typeof SITUACOES_DO_BUFFET)[number];

export interface Buffet {
  id: string;
  /** O endereço do buffet hoje (aberto por um endereço antigo, o novo). */
  subdominio: string;
  situacao: SituacaoDoBuffet;
  /**
   * O nome e o link (06/11/2026): o buffet foi aberto por um endereço antigo, ainda nos dias em que leva ao novo
   * (`PRAZO_DO_ENDERECO_ANTIGO_EM_DIAS`). É esse endereço antigo.
   */
  enderecoAntigo?: string;
}

/**
 * O nome e o link (pedido da dona de 06/11/2026): quando o nome do buffet muda e o link muda junto, o endereço antigo
 * continua levando ao novo por estes dias; depois fica livre para outro buffet.
 */
export const PRAZO_DO_ENDERECO_ANTIGO_EM_DIAS = 5;
const PRAZO_DO_ENDERECO_ANTIGO = PRAZO_DO_ENDERECO_ANTIGO_EM_DIAS * 24 * 60 * 60 * 1000;

declare module 'hono' {
  interface ContextVariableMap {
    buffet: Buffet;
    /** `''` ou `'/<nome>'`: a loja aberta pelo nome depois da barra (para os cookies e os links). */
    prefixoDaLoja: string;
    /** O pedido veio da raiz de um endereço principal (sem buffet: só as rotas de `ROTAS_DA_RAIZ_SEM_BUFFET`). */
    raiz: boolean;
    /** O nome e o link (06/11/2026): a loja com barra foi aberta por um endereço antigo; este é o nome de hoje. */
    enderecoNovo: string;
  }
}

/** O buffet deste pedido (o middleware já resolveu). Sem ele, erro: nenhum dado sai sem buffet. */
export function buffetDoPedido(c: Context): Buffet {
  const buffet = c.get('buffet');
  if (!buffet?.id) throw new Error('Pedido sem buffet.');
  return buffet;
}

/** Onde o servidor procura o buffet de um subdomínio. */
export interface CatalogoDeBuffets {
  porSubdominio(subdominio: string): Promise<Buffet | undefined>;
  /** Todos os buffets (só para a administradora da plataforma: "Outros buffets"). */
  listar?(): Promise<ResumoDoBuffet[]>;
  /** F4: um buffet pelo id (qualquer situação). */
  porId?(id: string): Promise<ResumoDoBuffet | undefined>;
  /**
   * F4: o subdomínio já é de algum buffet (em qualquer situação)? Desde 06/11/2026 conta também o endereço antigo ainda
   * nos dias dele (o vencido está livre); com `buffetId`, os endereços antigos deste buffet não contam (voltar ao nome
   * de antes pode).
   */
  subdominioEmUso?(subdominio: string, buffetId?: string): Promise<boolean>;
  /**
   * O nome e o link (06/11/2026): o buffet passa a abrir em `subdominio`; o endereço de antes fica antigo, levando ao
   * novo por `PRAZO_DO_ENDERECO_ANTIGO_EM_DIAS` dias. O Regra 3 e o endereço de outro buffet são recusados.
   */
  mudarEndereco?(id: string, subdominio: string): Promise<ResumoDoBuffet>;
  /** F4: cria o buffet (ativo), o endereço dele e a versão geral, numa transação só. */
  criar?(novo: { id: string; nome: string; subdominio: string }): Promise<void>;
  /** F4: suspende, reativa, marca para exclusão (apagar em 3 dias) ou desfaz. O Regra 3 é recusado. */
  mudarSituacao?(id: string, situacao: SituacaoDoBuffet): Promise<ResumoDoBuffet>;
  /**
   * Excluídos (05/11/2026): apaga de vez as linhas de um buffet em exclusão e por último a dele (o endereço fica livre).
   * Devolve quantas linhas saíram de cada tabela. O Regra 3 e quem não está em exclusão são recusados.
   */
  apagarDeVez?(id: string): Promise<Record<string, number>>;
  /** Ficha do buffet (28/10/2026): troca o nome. O Regra 3 é recusado. */
  renomear?(id: string, nome: string): Promise<ResumoDoBuffet>;
}

/** Um buffet na lista da plataforma. */
export interface ResumoDoBuffet {
  id: string;
  nome: string;
  situacao: SituacaoDoBuffet;
  subdominios: string[];
  /** Em exclusão: quando os dados serão apagados (ISO). */
  apagarEm?: string;
  /** Suspenso: desde quando (ISO). */
  suspensoEm?: string;
  /** Quando o buffet foi criado (ISO). */
  criadoEm?: string;
}

/** Quanto tempo um buffet "em exclusão" espera antes de ser apagado (dá para desfazer até lá). */
export const PRAZO_DA_EXCLUSAO_EM_DIAS = 3;
export const MENSAGEM_BUFFET_PROTEGIDO = 'O Regra 3 não pode ser suspenso nem excluído.';
/** A biblioteca dos modelos nunca muda pelas telas das lojas (nem aparece nelas). */
export const MENSAGEM_BIBLIOTECA_PROTEGIDA = 'A biblioteca dos modelos não muda por aqui.';
/** Recusa mexer no Regra 3 (com `doRegra3`) ou na biblioteca. */
function recusarProtegido(id: string, doRegra3: string) {
  if (id === REGRA_3) throw new Error(doRegra3);
  if (id === BIBLIOTECA) throw new Error(MENSAGEM_BIBLIOTECA_PROTEGIDA);
}
/** Ficha do buffet: o Regra 3 abre só para ver (os acessos dele ficam em Configurações › Acessos da equipe). */
// padrão-dos-textos: manter (caminho de tela, como no glossário)
export const MENSAGEM_REGRA_3_SO_PARA_VER = 'O Regra 3 não muda por aqui. Os acessos dele ficam em Configurações › Acessos da equipe.';
/** O endereço de um buffet suspenso ou em exclusão (423). */
export const MENSAGEM_BUFFET_INDISPONIVEL = 'Esta loja está indisponível no momento.';

const ehSituacao = (v: unknown): v is SituacaoDoBuffet => (SITUACOES_DO_BUFFET as readonly unknown[]).includes(v);
const situacaoLida = (v: unknown): SituacaoDoBuffet => (ehSituacao(v) ? v : 'suspenso');

/** O catálogo na memória (o computador sem Supabase e os testes): por padrão, só o Regra 3. */
export function criarCatalogoNaMemoria(
  buffets: readonly { id: string; subdominio: string; situacao?: SituacaoDoBuffet; nome?: string }[] = [{ id: REGRA_3, subdominio: SUBDOMINIO_DO_REGRA_3, nome: 'Regra 3' }],
  agora: () => number = Date.now,
  /** `aoApagarDeVez`: o papel da função do banco nos testes (tirar os dados do buffet apagado). */
  opcoes: { aoApagarDeVez?(id: string): void } = {},
): Required<CatalogoDeBuffets> {
  const lista: ResumoDoBuffet[] = buffets.map((b) => ({ id: b.id, nome: b.nome ?? b.subdominio, situacao: b.situacao ?? 'ativo', subdominios: [b.subdominio], criadoEm: new Date(agora()).toISOString() }));
  const copia = (b: ResumoDoBuffet): ResumoDoBuffet => ({ ...b, subdominios: [...b.subdominios] });
  /** Os endereços antigos (06/11/2026): o nome → o buffet e até quando leva ao novo (ms). */
  const antigos = new Map<string, { buffetId: string; ate: number }>();
  /** O endereço antigo ainda nos dias dele (o vencido sai: fica livre). */
  const antigoValido = (nome: string) => {
    const a = antigos.get(nome);
    if (!a) return undefined;
    if (a.ate > agora()) return a;
    antigos.delete(nome);
    return undefined;
  };
  return {
    async porSubdominio(nome) {
      const b = lista.find((x) => x.subdominios.includes(nome));
      if (b) return { id: b.id, subdominio: nome, situacao: b.situacao };
      const antigo = antigoValido(nome);
      const dono = antigo && lista.find((x) => x.id === antigo.buffetId);
      return dono?.subdominios[0] ? { id: dono.id, subdominio: dono.subdominios[0], situacao: dono.situacao, enderecoAntigo: nome } : undefined;
    },
    // a biblioteca nunca aparece (nem se alguém a pusesse na lista)
    listar: async () => lista.filter((b) => b.id !== BIBLIOTECA).map(copia),
    porId: async (id) => {
      const b = id === BIBLIOTECA ? undefined : lista.find((x) => x.id === id);
      return b && copia(b);
    },
    subdominioEmUso: async (nome, buffetId) => {
      if (lista.some((b) => b.subdominios.includes(nome))) return true;
      const antigo = antigoValido(nome);
      return !!antigo && antigo.buffetId !== buffetId;
    },
    async criar(novo) {
      if (lista.some((b) => b.id === novo.id || b.subdominios.includes(novo.subdominio)) || antigoValido(novo.subdominio)) {
        throw new Error('criar_buffet: o buffet ou o endereço já existe');
      }
      lista.push({ id: novo.id, nome: novo.nome, situacao: 'ativo', subdominios: [novo.subdominio], criadoEm: new Date(agora()).toISOString() });
    },
    async mudarSituacao(id, situacao) {
      recusarProtegido(id, MENSAGEM_BUFFET_PROTEGIDO);
      const b = lista.find((x) => x.id === id);
      if (!b) throw new Error('mudar_situacao_do_buffet: buffet desconhecido');
      const { apagarEm: _a, suspensoEm: _s, ...resto } = b;
      const novo: ResumoDoBuffet = {
        ...resto,
        situacao,
        ...(situacao === 'suspenso' && { suspensoEm: new Date(agora()).toISOString() }),
        // padrão-dos-textos: manter (o valor guardado no banco, sem acento)
        ...(situacao === 'em exclusao' && { apagarEm: new Date(agora() + PRAZO_DA_EXCLUSAO_EM_DIAS * 24 * 60 * 60 * 1000).toISOString() }),
      };
      lista.splice(lista.indexOf(b), 1, novo);
      return copia(novo);
    },
    async apagarDeVez(id) {
      recusarProtegido(id, MENSAGEM_BUFFET_PROTEGIDO);
      const b = lista.find((x) => x.id === id);
      // padrão-dos-textos: manter (o valor guardado no banco, sem acento)
      if (!b || b.situacao !== 'em exclusao') throw new Error('apagar_buffet_de_vez: o buffet não está em exclusão');
      lista.splice(lista.indexOf(b), 1);
      // os endereços antigos dele saem junto (ficam livres)
      for (const [nome, a] of antigos) if (a.buffetId === id) antigos.delete(nome);
      opcoes.aoApagarDeVez?.(id);
      return {};
    },
    async renomear(id, nome) {
      recusarProtegido(id, MENSAGEM_REGRA_3_SO_PARA_VER);
      const b = lista.find((x) => x.id === id);
      if (!b || !nome.trim()) throw new Error('renomear_buffet: buffet desconhecido ou nome vazio');
      b.nome = nome.trim();
      return copia(b);
    },
    async mudarEndereco(id, subdominio) {
      recusarProtegido(id, MENSAGEM_REGRA_3_SO_PARA_VER);
      const b = lista.find((x) => x.id === id);
      if (!b) throw new Error('mudar_endereco_do_buffet: buffet desconhecido');
      const atual = b.subdominios[0];
      if (atual === subdominio) return copia(b);
      const antigo = antigoValido(subdominio);
      if (lista.some((x) => x.subdominios.includes(subdominio)) || (antigo && antigo.buffetId !== id)) throw new Error('mudar_endereco_do_buffet: endereço em uso');
      // o nome de antes deste buffet volta a ser o endereço dele (deixa de ser antigo)
      antigos.delete(subdominio);
      // o nome de antes fica livre na hora e para de abrir (09/11/2026, decisão da dona: não espera os 5 dias)
      for (const [nome, x] of antigos) if (x.buffetId === id) antigos.delete(nome);
      b.subdominios = [subdominio];
      return copia(b);
    },
  };
}

/** O catálogo no banco: `enderecos_dos_buffets` (só endereço ativo) com a situação do buffet. */
export function criarCatalogoSupabase(cliente: SupabaseClient): CatalogoDeBuffets {
  return {
    async porSubdominio(nome) {
      const { data, error } = await cliente
        .from('enderecos_dos_buffets')
        // padrão-dos-textos: manter (nomes das colunas do banco)
        .select('subdominio, situacao, buffet_id, buffets(situacao)')
        .eq('subdominio', nome)
        .eq('situacao', 'ativo')
        .maybeSingle();
      if (error) throw new Error(`Endereço do buffet: ${error.message}`);
      type ComBuffet = { buffets?: { situacao?: string } | { situacao?: string }[] | null };
      const situacaoDe = (l: ComBuffet) => situacaoLida((Array.isArray(l.buffets) ? l.buffets[0] : l.buffets)?.situacao);
      if (data) {
        const linha = data as unknown as LinhaDoEndereco & ComBuffet;
        return { id: linha.buffet_id, subdominio: linha.subdominio, situacao: situacaoDe(linha) };
      }
      // o endereço antigo (06/11/2026): só nos dias dele, levando ao endereço de hoje do buffet
      const antigo = await cliente
        .from('enderecos_dos_buffets')
        // padrão-dos-textos: manter (nomes das colunas do banco)
        .select('subdominio, situacao, valido_ate, buffet_id, buffets(situacao)')
        .eq('subdominio', nome)
        .eq('situacao', 'antigo')
        .maybeSingle();
      if (antigo.error) throw new Error(`Endereço do buffet: ${antigo.error.message}`);
      const linha = antigo.data as unknown as (LinhaDoEndereco & ComBuffet) | null;
      if (!linha || !enderecoAntigoValido(linha)) return undefined;
      const atual = await cliente.from('enderecos_dos_buffets').select('subdominio').eq('buffet_id', linha.buffet_id).eq('situacao', 'ativo').maybeSingle();
      if (atual.error) throw new Error(`Endereço do buffet: ${atual.error.message}`);
      const novo = (atual.data as { subdominio?: string } | null)?.subdominio;
      return novo ? { id: linha.buffet_id, subdominio: novo, situacao: situacaoDe(linha), enderecoAntigo: linha.subdominio } : undefined;
    },
    async listar() {
      const { data, error } = await cliente.from('buffets').select(COLUNAS_DO_RESUMO).order('criado_em');
      if (error) throw new Error(`Lista dos buffets: ${error.message}`);
      // a biblioteca dos modelos tem linha em `buffets`, mas nunca aparece (Lojas, destinatários, Avisar, cron)
      return ((data ?? []) as unknown as LinhaDoBuffet[]).filter((l) => l.id !== BIBLIOTECA).map(resumoDaLinha);
    },
    async porId(id) {
      if (id === BIBLIOTECA) return undefined;
      const { data, error } = await cliente.from('buffets').select(COLUNAS_DO_RESUMO).eq('id', id).maybeSingle();
      if (error) throw new Error(`Buffet: ${error.message}`);
      return data ? resumoDaLinha(data as unknown as LinhaDoBuffet) : undefined;
    },
    async subdominioEmUso(nome, buffetId) {
      // padrão-dos-textos: manter (nomes das colunas do banco)
      const { data, error } = await cliente.from('enderecos_dos_buffets').select('subdominio, situacao, valido_ate, buffet_id').eq('subdominio', nome).maybeSingle();
      if (error) throw new Error(`Endereço do buffet: ${error.message}`);
      if (!data) return false;
      const linha = data as unknown as LinhaDoEndereco;
      if (linha.situacao === 'ativo') return true;
      // o antigo vencido está livre; o antigo deste mesmo buffet também (voltar ao nome de antes)
      return enderecoAntigoValido(linha) && linha.buffet_id !== buffetId;
    },
    async mudarEndereco(id, subdominio) {
      recusarProtegido(id, MENSAGEM_REGRA_3_SO_PARA_VER);
      const { error } = await cliente.rpc('mudar_endereco_do_buffet', { p_buffet: id, p_subdominio: subdominio });
      if (error) throw new Error(`mudar_endereco_do_buffet: ${error.message}`);
      // o nome de antes fica livre na hora e para de abrir (09/11/2026, decisão da dona: não espera os 5 dias)
      const livre = await cliente.from('enderecos_dos_buffets').delete().eq('buffet_id', id).eq('situacao', 'antigo');
      if (livre.error) throw new Error(`mudar_endereco_do_buffet: ${livre.error.message}`);
      const lido = await this.porId!(id);
      if (!lido) throw new Error('mudar_endereco_do_buffet: buffet desconhecido');
      return lido;
    },
    async criar(novo) {
      const { error } = await cliente.rpc('criar_buffet', { p_buffet: novo.id, p_nome: novo.nome, p_subdominio: novo.subdominio });
      if (error) throw new Error(`criar_buffet: ${error.message}`);
    },
    async mudarSituacao(id, situacao) {
      // o banco também recusa (a migração da biblioteca); aqui, antes de ir até ele
      if (id === BIBLIOTECA) throw new Error(MENSAGEM_BIBLIOTECA_PROTEGIDA);
      const { error } = await cliente.rpc('mudar_situacao_do_buffet', { p_buffet: id, p_situacao: situacao });
      if (error) throw new Error(`mudar_situacao_do_buffet: ${error.message}`);
      const lido = await this.porId!(id);
      if (!lido) throw new Error('mudar_situacao_do_buffet: buffet desconhecido');
      return lido;
    },
    async apagarDeVez(id) {
      if (id === BIBLIOTECA) throw new Error(MENSAGEM_BIBLIOTECA_PROTEGIDA);
      const { data, error } = await cliente.rpc('apagar_buffet_de_vez', { p_buffet: id });
      if (error) throw new Error(`apagar_buffet_de_vez: ${error.message}`);
      return Object.fromEntries(Object.entries((data ?? {}) as Record<string, unknown>).map(([tabela, n]) => [tabela, Number(n)]));
    },
    async renomear(id, nome) {
      recusarProtegido(id, MENSAGEM_REGRA_3_SO_PARA_VER);
      // o service_role atualiza a tabela (a regra do banco recusa o nome vazio)
      const { data, error } = await cliente.from('buffets').update({ nome: nome.trim() }).eq('id', id).select(COLUNAS_DO_RESUMO).maybeSingle();
      if (error) throw new Error(`Renomear o buffet: ${error.message}`);
      if (!data) throw new Error('Renomear o buffet: buffet desconhecido');
      return resumoDaLinha(data as unknown as LinhaDoBuffet);
    },
  };
}

interface LinhaDoEndereco {
  subdominio: string;
  situacao: string;
  valido_ate?: string | null;
  buffet_id: string;
}
/** O endereço antigo ainda leva ao novo (a data do banco ainda não passou). */
const enderecoAntigoValido = (l: LinhaDoEndereco) => l.situacao === 'antigo' && !!l.valido_ate && Date.parse(l.valido_ate) > Date.now();

// padrão-dos-textos: manter (nomes das colunas do banco)
const COLUNAS_DO_RESUMO = 'id, nome, situacao, suspenso_em, apagar_em, criado_em, enderecos_dos_buffets(subdominio, situacao)';
interface LinhaDoBuffet {
  id: string;
  nome: string;
  situacao: string;
  suspenso_em?: string | null;
  apagar_em?: string | null;
  criado_em?: string | null;
  enderecos_dos_buffets?: { subdominio: string; situacao: string }[] | null;
}
function resumoDaLinha(b: LinhaDoBuffet): ResumoDoBuffet {
  return {
    id: b.id,
    nome: b.nome,
    situacao: situacaoLida(b.situacao),
    subdominios: (b.enderecos_dos_buffets ?? []).filter((e) => e.situacao === 'ativo').map((e) => e.subdominio),
    ...(b.suspenso_em && { suspensoEm: b.suspenso_em }),
    ...(b.apagar_em && { apagarEm: b.apagar_em }),
    ...(b.criado_em && { criadoEm: b.criado_em }),
  };
}

/**
 * O endereço próprio `menu.festasalva.com.br`, o endereço de hoje na Vercel e o computador (`npm run dev`, `npm start`):
 * desde 04/11/2026 a raiz deles é só a página de entrar geral (sem buffet), e cada buffet, o Regra 3 também, abre com o
 * nome depois da barra.
 */
export const HOSTS_PRINCIPAIS_PADRAO = 'encomendas-natal.vercel.app,menu.festasalva.com.br,localhost,127.0.0.1,[::1]';

/**
 * As rotas que respondem na raiz de um endereço principal, sem buffet: a sessão, a versão e a página de entrar geral.
 * Todo o resto pede para entrar (401).
 */
export const ROTAS_DA_RAIZ_SEM_BUFFET: readonly string[] = [
  'GET /api/sessao',
  'GET /api/versao',
  'POST /api/sessao/entrar',
  'POST /api/sessao/esqueci',
  'POST /api/sessao/criar-senha',
  'POST /api/sessao/sair',
];

export interface ConfiguracaoDosEnderecos {
  /** `<nome>.<dominioPrincipal>` → subdomínio `<nome>` (sem valor: nenhum). */
  dominioPrincipal?: string;
  /** Endereço inteiro (minúsculo, sem porta) → subdomínio. */
  hostsLegados: ReadonlyMap<string, string>;
  /** Endereços inteiros (minúsculos, sem porta) cuja raiz não tem buffet (só a página de entrar geral). */
  hostsPrincipais: ReadonlySet<string>;
  /** Na Vercel: vale o `x-forwarded-host`. */
  naVercel: boolean;
  /** Só fora de produção, com `BUFFET_PELO_PEDIDO=1`: `?buffet=` e `X-Buffet` escolhem o buffet. */
  buffetPeloPedido: boolean;
  /**
   * Só o servidor do computador (`local.ts`, nunca a Vercel): qualquer endereço que não é subdomínio de um buffet é
   * principal (o celular no mesmo Wi-Fi abre pelo endereço de rede do computador, que muda).
   */
  qualquerEnderecoEhPrincipal?: boolean;
}

/** Produção: a Vercel (qualquer ambiente dela) ou `NODE_ENV=production`. */
export const emProducao = (ambiente: NodeJS.ProcessEnv) => ambiente.NODE_ENV === 'production' || ambiente.VERCEL === '1' || !!ambiente.VERCEL_ENV;

export function lerHostsLegados(texto: string): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const par of texto.split(',')) {
    const igual = par.lastIndexOf('=');
    if (igual <= 0) continue;
    const host = semPorta(par.slice(0, igual).trim().toLowerCase());
    const subdominio = par.slice(igual + 1).trim().toLowerCase();
    if (host && subdominio) mapa.set(host, subdominio);
  }
  return mapa;
}

export function lerHostsPrincipais(texto: string): Set<string> {
  const hosts = new Set<string>();
  for (const parte of texto.split(',')) {
    const host = semPorta(parte.trim().toLowerCase());
    if (host) hosts.add(host);
  }
  return hosts;
}

export function configuracaoDosEnderecos(ambiente: NodeJS.ProcessEnv = process.env): ConfiguracaoDosEnderecos {
  const dominio = ambiente.DOMINIO_PRINCIPAL?.trim().toLowerCase().replace(/^\.+|\.+$/g, '');
  const principais = ambiente.HOSTS_PRINCIPAIS?.trim();
  return {
    ...(dominio && { dominioPrincipal: dominio }),
    hostsLegados: lerHostsLegados(ambiente.HOSTS_LEGADOS?.trim() ?? ''),
    hostsPrincipais: lerHostsPrincipais(principais || HOSTS_PRINCIPAIS_PADRAO),
    naVercel: ambiente.VERCEL === '1',
    buffetPeloPedido: ambiente.BUFFET_PELO_PEDIDO?.trim() === '1' && !emProducao(ambiente),
  };
}

/** `exemplo.com:4330` → `exemplo.com`; `[::1]:4330` → `[::1]`. */
export function semPorta(host: string): string {
  if (host.startsWith('[')) {
    const fim = host.indexOf(']');
    return fim > 0 ? host.slice(0, fim + 1) : host;
  }
  const doisPontos = host.indexOf(':');
  return doisPontos >= 0 ? host.slice(0, doisPontos) : host;
}

/** O endereço que o navegador pediu (minúsculo, sem porta). */
export function hostDoPedido(c: Context, config: Pick<ConfiguracaoDosEnderecos, 'naVercel'>): string {
  const encaminhado = config.naVercel ? c.req.header('x-forwarded-host')?.split(',')[0]?.trim() : undefined;
  const bruto = encaminhado || c.req.header('host') || new URL(c.req.url).host;
  return semPorta(bruto.trim().toLowerCase());
}

const NOME_DO_SUBDOMINIO = NOME_DA_LOJA; // a mesma regra do nome da loja no caminho

/** O subdomínio de um endereço (`undefined`: o endereço não é de nenhum buffet). */
export function subdominioDoHost(host: string, config: Pick<ConfiguracaoDosEnderecos, 'dominioPrincipal' | 'hostsLegados'>): string | undefined {
  const legado = config.hostsLegados.get(host);
  if (legado) return legado;
  const dominio = config.dominioPrincipal;
  if (dominio && host.endsWith(`.${dominio}`)) {
    const nome = host.slice(0, -dominio.length - 1);
    return NOME_DO_SUBDOMINIO.test(nome) ? nome : undefined;
  }
  return undefined;
}

/**
 * Um endereço principal (04/11/2026): a raiz dele não tem buffet. É um dos `hostsPrincipais`, o próprio domínio
 * principal ou, só no computador, qualquer endereço que não é subdomínio de um buffet. Um host legado nunca é (a raiz
 * dele é o buffet escolhido).
 */
export function ehHostPrincipal(
  host: string,
  config: Pick<ConfiguracaoDosEnderecos, 'dominioPrincipal' | 'hostsLegados' | 'hostsPrincipais' | 'qualquerEnderecoEhPrincipal'>,
): boolean {
  if (config.hostsLegados.has(host)) return false;
  if (config.hostsPrincipais.has(host)) return true;
  const dominio = config.dominioPrincipal;
  if (dominio && host === dominio) return true;
  if (dominio && host.endsWith(`.${dominio}`)) return false;
  return !!config.qualquerEnderecoEhPrincipal;
}

/**
 * A loja com barra (03/11/2026): o nome depois da barra só vale num host legado ou num endereço principal (nunca no
 * subdomínio de um buffet).
 */
export function aceitaLojaNoCaminho(
  host: string,
  config: Pick<ConfiguracaoDosEnderecos, 'dominioPrincipal' | 'hostsLegados' | 'hostsPrincipais' | 'qualquerEnderecoEhPrincipal'>,
): boolean {
  return config.hostsLegados.has(host) || ehHostPrincipal(host, config);
}

export const VALIDADE_DO_CACHE_DOS_BUFFETS = 30_000;
// a mensagem mora no domínio: a tela mostra a mesma quando a loja do endereço não existe
export { MENSAGEM_ENDERECO_NAO_ENCONTRADO };

export interface OpcoesDoResolvedor {
  configuracao?: ConfiguracaoDosEnderecos;
  agora?: () => number;
  /** O que já foi achado (o app esvazia quando a plataforma muda um buffet: a mudança vale na hora nesta instância). */
  cache?: Map<string, { buffet: Buffet | undefined; ate: number }>;
  /**
   * Na raiz de um endereço principal: o buffet do cookie assinado da raiz (`ens_raiz`, `raiz.ts`), que escolhe o
   * cofre da sessão do ADM em `/adm`. Só vale um buffet ativo e diferente do Regra 3; senão, a raiz segue sem buffet.
   */
  buffetDaRaiz?: (c: Context) => string | undefined;
  /**
   * Um buffet suspenso ou em exclusão aberto pelo endereço com barra (`/<nome>/api`): o pedido passa do 423 só quando
   * isto diz que sim (a entrada da administradora da plataforma nesta aba, conferida para este buffet). Chamado com o
   * buffet e o prefixo já no contexto; qualquer falha conta como não.
   */
  liberarIndisponivel?: (c: Context) => Promise<boolean>;
}

/** O middleware de `/api/*`: acha o buffet do endereço e guarda em `c.set('buffet', …)`. */
export function resolverBuffet(catalogo: CatalogoDeBuffets, opcoes: OpcoesDoResolvedor = {}): MiddlewareHandler {
  const config = opcoes.configuracao ?? configuracaoDosEnderecos();
  const agora = opcoes.agora ?? Date.now;
  const cache = opcoes.cache ?? new Map<string, { buffet: Buffet | undefined; ate: number }>();
  async function procurar(subdominio: string): Promise<Buffet | undefined> {
    const guardado = cache.get(subdominio);
    if (guardado && guardado.ate > agora()) return guardado.buffet;
    const buffet = await catalogo.porSubdominio(subdominio);
    cache.set(subdominio, { buffet, ate: agora() + VALIDADE_DO_CACHE_DOS_BUFFETS });
    return buffet;
  }
  /** O buffet do cookie da raiz pelo id (o mesmo cache, com a chave `#<id>`). */
  async function procurarPorId(id: string): Promise<Buffet | undefined> {
    const chave = `#${id}`;
    const guardado = cache.get(chave);
    if (guardado && guardado.ate > agora()) return guardado.buffet;
    const resumo = await catalogo.porId?.(id);
    const buffet = resumo && { id: resumo.id, subdominio: resumo.subdominios[0] ?? '', situacao: resumo.situacao };
    cache.set(chave, { buffet, ate: agora() + VALIDADE_DO_CACHE_DOS_BUFFETS });
    return buffet;
  }
  return async (c, next) => {
    const pedido = config.buffetPeloPedido ? (c.req.query('buffet') ?? c.req.header('x-buffet'))?.trim().toLowerCase() : undefined;
    // o nome depois da barra (posto só pela entrada do servidor, `prefixo-da-loja.ts`); fora do endereço do Regra 3, 404
    const loja = c.req.header(CABECALHO_DA_LOJA)?.trim().toLowerCase();
    const host = hostDoPedido(c, config);
    const lojaNoEndereco = loja ? (aceitaLojaNoCaminho(host, config) && NOME_DA_LOJA.test(loja) ? loja : undefined) : undefined;
    // a raiz de um endereço principal (04/11/2026): sem buffet; o app só deixa passar `ROTAS_DA_RAIZ_SEM_BUFFET`
    if (!pedido && !loja && ehHostPrincipal(host, config)) {
      c.set('raiz', true);
      c.set('prefixoDaLoja', '');
      // o cookie da raiz escolhe o buffet da sessão do ADM; inventado, vencido, do Regra 3 ou parado: sem buffet (nunca 423)
      const daRaiz = opcoes.buffetDaRaiz?.(c);
      if (daRaiz && daRaiz !== REGRA_3) {
        try {
          const buffet = await procurarPorId(daRaiz);
          if (buffet?.situacao === 'ativo') c.set('buffet', buffet);
        } catch (erro) {
          console.error('Não foi possível achar o buffet do cookie da raiz.', erro instanceof Error ? erro.message : erro);
        }
      }
      return next();
    }
    const subdominio = pedido || (loja ? lojaNoEndereco : subdominioDoHost(host, config));
    let buffet: Buffet | undefined;
    if (subdominio) {
      try {
        buffet = await procurar(subdominio);
      } catch (erro) {
        console.error('Não foi possível achar o buffet do endereço.', erro instanceof Error ? erro.message : erro);
        return c.json({ erro: 'Não foi possível abrir os dados do sistema.' }, 503);
      }
    }
    if (!buffet) return c.json({ erro: MENSAGEM_ENDERECO_NAO_ENCONTRADO }, 404);
    const prefixo = !pedido && lojaNoEndereco ? `/${lojaNoEndereco}` : '';
    // F4: suspenso ou em exclusão, o endereço responde 423 (e nenhuma sessão dele vale: nada passa daqui). Pelo endereço
    // com barra, só a entrada da plataforma nesta aba, conferida para este buffet, passa (04/11/2026, como na troca)
    if (buffet.situacao !== 'ativo') {
      let liberado = false;
      if (prefixo && opcoes.liberarIndisponivel) {
        c.set('buffet', buffet);
        c.set('prefixoDaLoja', prefixo);
        liberado = await opcoes.liberarIndisponivel(c).catch((erro: unknown) => {
          console.error('Não foi possível conferir a entrada no buffet indisponível.', erro instanceof Error ? erro.message : erro);
          return false;
        });
      }
      if (!liberado) return c.json({ erro: MENSAGEM_BUFFET_INDISPONIVEL, indisponivel: true }, 423);
    }
    c.set('buffet', buffet);
    c.set('prefixoDaLoja', prefixo);
    // aberto pelo endereço antigo com barra: a API segue (é o mesmo buffet) e as telas sabem o endereço novo
    if (prefixo && buffet.enderecoAntigo === lojaNoEndereco) c.set('enderecoNovo', buffet.subdominio);
    await next();
  };
}
