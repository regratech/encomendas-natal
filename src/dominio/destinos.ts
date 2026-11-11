import { semPrefixoDaLoja } from './endereco-da-loja';

/**
 * Para onde cada pessoa vai (rodada 5, 15/10/2026): a página única de entrar leva cada papel ao início da própria tela,
 * e o logo de cada tela leva ao início da interface aberta (`inicioDaTela`, pelo caminho; correção de 16/10/2026). O mesmo arquivo vale para o servidor (que
 * decide o destino depois de entrar) e para as telas.
 *
 *   cliente (ou quem não entrou)  a loja, `/`
 *   adm                           o painel do administrador, `/adm/pedidos`
 *   cozinha                       `/cozinha`
 *   entregador                    `/entregador`
 *
 * `?voltar=` (o endereço que a pessoa tentava abrir antes de entrar) só vale quando é um caminho deste site e da área
 * do papel de quem entrou; senão, vale o início.
 */
export type PapelDeQuemUsa = 'adm' | 'entregador' | 'cozinha' | 'cliente';

export const INICIO_DO_PAPEL: Record<PapelDeQuemUsa, string> = {
  adm: '/adm/pedidos',
  cozinha: '/cozinha',
  entregador: '/entregador',
  cliente: '/',
};

/** A página única de entrar. */
export const PAGINA_DE_ENTRAR = '/entrar';

/** O início da tela de quem está usando (sem ninguém dentro, a loja). */
export const inicioDe = (papel: PapelDeQuemUsa | null | undefined): string => (papel ? INICIO_DO_PAPEL[papel] : INICIO_DO_PAPEL.cliente);

/** Um caminho deste mesmo site ("/adm/pedidos"), nunca outro endereço ("//outro.site", "https://…", "/\\outro"). */
export function caminhoInterno(v: unknown): string | undefined {
  if (typeof v !== 'string' || v.length > 500) return undefined;
  if (!v.startsWith('/') || v.startsWith('//') || v.startsWith('/\\') || /[\r\n\t]/.test(v)) return undefined;
  return v;
}

/** As páginas de acesso: depois de entrar, voltar para elas não faz sentido. */
const PAGINAS_DE_ACESSO = ['/entrar', '/criar-conta', '/recuperar-senha', '/criar-senha', '/completar-cadastro'];

const semConsulta = (caminho: string) => caminho.replace(/[?#].*$/, '').replace(/\/+$/, '') || '/';
const dentroDe = (caminho: string, raiz: string) => caminho === raiz || caminho.startsWith(`${raiz}/`);

/** O caminho é da área deste papel? */
export function caminhoDoPapel(papel: PapelDeQuemUsa, caminho: string): boolean {
  const limpo = semConsulta(caminho);
  if (PAGINAS_DE_ACESSO.some((p) => dentroDe(limpo, p))) return false;
  if (papel === 'adm') return dentroDe(limpo, '/adm');
  if (papel === 'cozinha') return dentroDe(limpo, '/cozinha');
  if (papel === 'entregador') return dentroDe(limpo, '/entregador');
  // o cliente: a loja e as páginas dele, nunca as telas da equipe
  return !dentroDe(limpo, '/adm') && !dentroDe(limpo, '/cozinha') && !dentroDe(limpo, '/entregador');
}

/**
 * A Administração geral (pedido da dona de 11/11/2026): o início da administradora da plataforma, dentro do ADM do
 * Regra 3 (`/regra3/adm/geral`). O servidor manda para lá depois de entrar; a loja de testes continua em `/adm/...`.
 */
export const INICIO_DA_ADMINISTRACAO_GERAL = '/adm/geral';

/**
 * Para onde ir depois de entrar: `voltar`, quando é deste site e da área do papel; senão, o início do papel (ou
 * `inicio`, quando quem chama diz outro: a Administração geral da administradora da plataforma).
 */
export function destinoDepoisDeEntrar(papel: PapelDeQuemUsa, voltar?: unknown, inicio?: string): string {
  const caminho = caminhoInterno(voltar);
  return caminho && caminhoDoPapel(papel, caminho) ? caminho : (inicio ?? INICIO_DO_PAPEL[papel]);
}

/**
 * As sessões de cada área convivem no mesmo navegador (16/10/2026). Cada pedido das telas ao servidor diz de que área
 * ele é, pelo caminho da página: o ADM (`adm`), o entregador (`entregador`), a cozinha (`cozinha`) ou a loja e as
 * páginas do cliente (`cliente`). O servidor usa só a sessão daquela área. Cada pedido diz também a vaga da aba
 * (`CABECALHO_DA_ABA`): várias contas da mesma área, uma por aba, no mesmo navegador. Na loja aberta pela barra
 * (03/11/2026), o nome da loja na frente não conta: `/fulano/adm` é o ADM.
 */
export const CABECALHO_DA_AREA = 'X-Area-Da-Tela';
export const CABECALHO_DA_ABA = 'X-Sessao-Da-Aba';
export type AreaDaTela = 'adm' | 'entregador' | 'cozinha' | 'cliente';
export function areaDoCaminho(caminho: string): AreaDaTela {
  const limpo = semConsulta(semPrefixoDaLoja(caminho));
  if (dentroDe(limpo, '/adm')) return 'adm';
  if (dentroDe(limpo, '/cozinha')) return 'cozinha';
  if (dentroDe(limpo, '/entregador')) return 'entregador';
  return 'cliente';
}

/**
 * O início da interface aberta, pelo caminho da tela (o logo de cada tela leva para lá): a loja na área do cliente, o
 * painel no ADM, `/cozinha` na cozinha e `/entregador` no entregador, seja qual for a sessão aberta no navegador.
 */
export const inicioDaTela = (caminho: string): string =>
  // dentro da Administração geral, o logo leva ao Início dela (11/11/2026)
  dentroDe(semConsulta(semPrefixoDaLoja(caminho)), INICIO_DA_ADMINISTRACAO_GERAL) ? INICIO_DA_ADMINISTRACAO_GERAL : INICIO_DO_PAPEL[areaDoCaminho(caminho)];

/** O endereço da página de entrar levando o destino ("/entrar?voltar=%2Fadm%2Fpedidos"). */
export function paginaDeEntrar(voltar?: string): string {
  const caminho = caminhoInterno(voltar);
  return caminho && caminho !== '/' ? `${PAGINA_DE_ENTRAR}?${new URLSearchParams({ voltar: caminho })}` : PAGINA_DE_ENTRAR;
}
