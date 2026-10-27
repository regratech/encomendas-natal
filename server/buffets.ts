/**
 * Vários buffets, fase F0 (27/10/2026; plano `docs/superpowers/plans/2026-10-26-varios-buffets-e-subdominios.md`): o
 * servidor descobre de qual buffet é cada pedido PELO ENDEREÇO (o host), nunca pelo corpo do pedido nem por um cabeçalho
 * mandado pela tela. O middleware `resolverBuffet` roda antes de tudo em `/api/*` e guarda o buffet no contexto
 * (`c.get('buffet')`); toda leitura e gravação de dados abre a fonte com esse buffet (`fonte.abrir(buffet.id)`).
 *
 *  - Na Vercel vale o `x-forwarded-host` (o endereço que o navegador pediu); fora dela, só o `host`.
 *  - `HOSTS_LEGADOS` (ex.: `encomendas-natal.vercel.app=regra3,localhost=regra3`): endereços inteiros que levam a um
 *    subdomínio. Sem a variável, `HOSTS_LEGADOS_PADRAO` (o endereço de hoje na Vercel e o computador = Regra 3).
 *  - `DOMINIO_PRINCIPAL` (ainda sem valor): `<nome>.<dominio>` leva ao subdomínio `<nome>`.
 *  - Nenhum dos dois: 404 "Endereço não encontrado". Subdomínio desconhecido ou buffet suspenso: o mesmo 404.
 *  - Só no desenvolvimento e nos testes, com `BUFFET_PELO_PEDIDO=1` e FORA de produção: `?buffet=<subdomínio>` ou o
 *    cabeçalho `X-Buffet` escolhem o buffet. Em produção são sempre ignorados.
 *  - Cada instância guarda o que achou por 30 s (`VALIDADE_DO_CACHE_DOS_BUFFETS`).
 *
 * F4 (painel "Outros buffets", só para a administradora da plataforma, dentro do Regra 3): entrar nos dados de outro
 * buffet de propósito vai trocar o buffet DOS DADOS deste pedido no servidor (depois de conferir a sessão de
 * administradora da plataforma e registrar em `acessos_da_plataforma`), e não por um cabeçalho da tela. Por isso as
 * rotas pegam o buffet só por `buffetDoPedido(c)`.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Context, MiddlewareHandler } from 'hono';

/** O Regra 3, buffet nº 1: o mesmo id fixo da migração `20261027120000_varios-buffets-f0.sql`. */
export const REGRA_3 = '00000000-0000-4000-8000-000000000001';
export const SUBDOMINIO_DO_REGRA_3 = 'regra3';

export interface Buffet {
  id: string;
  subdominio: string;
  situacao: 'ativo' | 'suspenso';
}

declare module 'hono' {
  interface ContextVariableMap {
    buffet: Buffet;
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
  /** Todos os buffets (só para a administradora da plataforma; F1: o esqueleto de "Outros buffets"). */
  listar?(): Promise<ResumoDoBuffet[]>;
}

/** Um buffet na lista da plataforma. */
export interface ResumoDoBuffet {
  id: string;
  nome: string;
  situacao: Buffet['situacao'];
  subdominios: string[];
}

/** O catálogo na memória (o computador sem Supabase e os testes): por padrão, só o Regra 3. */
export function criarCatalogoNaMemoria(
  buffets: readonly { id: string; subdominio: string; situacao?: Buffet['situacao']; nome?: string }[] = [{ id: REGRA_3, subdominio: SUBDOMINIO_DO_REGRA_3, nome: 'Regra 3' }],
): CatalogoDeBuffets {
  const porNome = new Map(buffets.map((b) => [b.subdominio, { id: b.id, subdominio: b.subdominio, situacao: b.situacao ?? 'ativo' } as Buffet]));
  return {
    porSubdominio: async (nome) => porNome.get(nome),
    listar: async () => buffets.map((b) => ({ id: b.id, nome: b.nome ?? b.subdominio, situacao: b.situacao ?? 'ativo', subdominios: [b.subdominio] })),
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
      if (!data) return undefined;
      const linha = data as unknown as { subdominio: string; buffet_id: string; buffets?: { situacao?: string } | { situacao?: string }[] | null };
      const doBuffet = Array.isArray(linha.buffets) ? linha.buffets[0] : linha.buffets;
      return { id: linha.buffet_id, subdominio: linha.subdominio, situacao: doBuffet?.situacao === 'ativo' ? 'ativo' : 'suspenso' };
    },
    async listar() {
      const { data, error } = await cliente
        .from('buffets')
        // padrão-dos-textos: manter (nomes das colunas do banco)
        .select('id, nome, situacao, enderecos_dos_buffets(subdominio, situacao)')
        .order('criado_em');
      if (error) throw new Error(`Lista dos buffets: ${error.message}`);
      return ((data ?? []) as unknown as { id: string; nome: string; situacao: string; enderecos_dos_buffets?: { subdominio: string; situacao: string }[] | null }[]).map((b) => ({
        id: b.id,
        nome: b.nome,
        situacao: b.situacao === 'ativo' ? 'ativo' : 'suspenso',
        subdominios: (b.enderecos_dos_buffets ?? []).filter((e) => e.situacao === 'ativo').map((e) => e.subdominio),
      }));
    },
  };
}

/** O endereço de hoje na Vercel e o computador (`npm run dev`, `npm start`): todos são o Regra 3. */
export const HOSTS_LEGADOS_PADRAO = 'encomendas-natal.vercel.app=regra3,localhost=regra3,127.0.0.1=regra3,[::1]=regra3';

export interface ConfiguracaoDosEnderecos {
  /** `<nome>.<dominioPrincipal>` → subdomínio `<nome>` (sem valor: nenhum). */
  dominioPrincipal?: string;
  /** Endereço inteiro (minúsculo, sem porta) → subdomínio. */
  hostsLegados: ReadonlyMap<string, string>;
  /** Na Vercel: vale o `x-forwarded-host`. */
  naVercel: boolean;
  /** Só fora de produção, com `BUFFET_PELO_PEDIDO=1`: `?buffet=` e `X-Buffet` escolhem o buffet. */
  buffetPeloPedido: boolean;
  /**
   * Só o servidor do computador (`local.ts`, nunca a Vercel): o subdomínio de qualquer endereço que não bateu (o celular
   * no mesmo Wi-Fi abre pelo endereço de rede do computador, que muda).
   */
  subdominioDeQualquerEndereco?: string;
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

export function configuracaoDosEnderecos(ambiente: NodeJS.ProcessEnv = process.env): ConfiguracaoDosEnderecos {
  const dominio = ambiente.DOMINIO_PRINCIPAL?.trim().toLowerCase().replace(/^\.+|\.+$/g, '');
  const legados = ambiente.HOSTS_LEGADOS?.trim();
  return {
    ...(dominio && { dominioPrincipal: dominio }),
    hostsLegados: lerHostsLegados(legados || HOSTS_LEGADOS_PADRAO),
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

const NOME_DO_SUBDOMINIO = /^[a-z0-9]([a-z0-9-]{1,38})[a-z0-9]$/;

/** O subdomínio de um endereço (`undefined`: o endereço não é de nenhum buffet). */
export function subdominioDoHost(
  host: string,
  config: Pick<ConfiguracaoDosEnderecos, 'dominioPrincipal' | 'hostsLegados' | 'subdominioDeQualquerEndereco'>,
): string | undefined {
  const legado = config.hostsLegados.get(host);
  if (legado) return legado;
  const dominio = config.dominioPrincipal;
  if (dominio && host.endsWith(`.${dominio}`)) {
    const nome = host.slice(0, -dominio.length - 1);
    return NOME_DO_SUBDOMINIO.test(nome) ? nome : undefined;
  }
  return config.subdominioDeQualquerEndereco;
}

export const VALIDADE_DO_CACHE_DOS_BUFFETS = 30_000;
export const MENSAGEM_ENDERECO_NAO_ENCONTRADO = 'Endereço não encontrado';

export interface OpcoesDoResolvedor {
  configuracao?: ConfiguracaoDosEnderecos;
  agora?: () => number;
}

/** O middleware de `/api/*`: acha o buffet do endereço e guarda em `c.set('buffet', …)`. */
export function resolverBuffet(catalogo: CatalogoDeBuffets, opcoes: OpcoesDoResolvedor = {}): MiddlewareHandler {
  const config = opcoes.configuracao ?? configuracaoDosEnderecos();
  const agora = opcoes.agora ?? Date.now;
  const cache = new Map<string, { buffet: Buffet | undefined; ate: number }>();
  async function procurar(subdominio: string): Promise<Buffet | undefined> {
    const guardado = cache.get(subdominio);
    if (guardado && guardado.ate > agora()) return guardado.buffet;
    const buffet = await catalogo.porSubdominio(subdominio);
    cache.set(subdominio, { buffet, ate: agora() + VALIDADE_DO_CACHE_DOS_BUFFETS });
    return buffet;
  }
  return async (c, next) => {
    const pedido = config.buffetPeloPedido ? (c.req.query('buffet') ?? c.req.header('x-buffet'))?.trim().toLowerCase() : undefined;
    const subdominio = pedido || subdominioDoHost(hostDoPedido(c, config), config);
    let buffet: Buffet | undefined;
    if (subdominio) {
      try {
        buffet = await procurar(subdominio);
      } catch (erro) {
        console.error('Não foi possível achar o buffet do endereço.', erro instanceof Error ? erro.message : erro);
        return c.json({ erro: 'Não foi possível abrir os dados do sistema.' }, 503);
      }
    }
    if (!buffet || buffet.situacao !== 'ativo') return c.json({ erro: MENSAGEM_ENDERECO_NAO_ENCONTRADO }, 404);
    c.set('buffet', buffet);
    await next();
  };
}
