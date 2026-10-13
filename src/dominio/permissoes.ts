/**
 * O ponto único que diz quais áreas do sistema cada perfil acessa. O administrador abre todo o ADM; as contas da equipe
 * (etapa 2, cadastradas em Configurações › Acessos Da Equipe) têm o perfil `entregador` (só a tela própria de entregas, fora do ADM) ou `cozinha`
 * (só a área da cozinha). Um perfil novo é um nome a mais em `PERFIS` e a sua lista em `AREAS_DO_PERFIL`. O menu lateral
 * e as rotas devem perguntar a `podeAcessar`.
 */
export const PERFIS = ['adm', 'entregador', 'cozinha'] as const;
export type Perfil = (typeof PERFIS)[number];

/** As áreas do ADM, com o começo do caminho de cada uma. */
export const AREAS = {
  pedidos: '/adm/pedidos',
  entregas: '/adm/entregas',
  producao: '/adm/producao',
  compras: '/adm/compras',
  /** A cozinha (etapa 2): tarefas de produção e a equipe da cozinha. É a área do perfil da cozinha; o administrador também abre. */
  cozinha: '/adm/cozinha',
  produtos: '/adm/produtos',
  receitas: '/adm/receitas',
  embalagens: '/adm/embalagens',
  insumos: '/adm/insumos',
  preparos: '/adm/preparos',
  movimentacoes: '/adm/movimentacoes',
  relatorio: '/adm/relatorio',
  /**
   * Acessos Da Equipe: as contas de acesso dos departamentos (Cozinha e Entrega). Fica DENTRO de Configurações e só o
   * administrador abre. Vem antes de `configuracoes` para o caminho mais comprido ser reconhecido primeiro.
   */
  usuarios: '/adm/configuracoes/acessos',
  configuracoes: '/adm/configuracoes',
  /** A tela do entregador: fora do ADM, com acesso próprio; mostra só as entregas atribuídas a quem entrou. */
  'entregas-do-entregador': '/entregador',
} as const;
export type Area = keyof typeof AREAS;
const TODAS = Object.keys(AREAS) as Area[];
/** As áreas com estes nomes que já existem em `AREAS` (um nome ainda não cadastrado não abre nada). */
const areas = (...nomes: string[]) => TODAS.filter((a) => nomes.includes(a));

export const AREAS_DO_PERFIL: Record<Perfil, readonly Area[]> = {
  // o administrador abre todo o ADM; a tela do entregador é só de quem tem entregas atribuídas
  adm: TODAS.filter((a) => a !== 'entregas-do-entregador'),
  entregador: areas('entregas-do-entregador'),
  // a conta da cozinha só abre a área da cozinha (telas sem cliente, preço nem custo)
  cozinha: areas('cozinha'),
};

export const ehPerfil = (p: unknown): p is Perfil => typeof p === 'string' && (PERFIS as readonly string[]).includes(p);

/** O perfil pode abrir a área? Perfil desconhecido não abre nada. */
export function podeAcessar(perfil: string, area: Area): boolean {
  return ehPerfil(perfil) && AREAS_DO_PERFIL[perfil].includes(area);
}

/** A área de um caminho do ADM ("/adm/insumos/importar" → 'insumos'); `null` quando o caminho não é de área nenhuma. */
export function areaDoCaminho(caminho: string): Area | null {
  const limpo = caminho.replace(/[?#].*$/, '').replace(/\/+$/, '');
  return TODAS.find((a) => limpo === AREAS[a] || limpo.startsWith(`${AREAS[a]}/`)) ?? null;
}

/** O perfil pode abrir este caminho? Caminho fora das áreas (ex.: redirecionamentos antigos) fica a cargo da rota. */
export function podeAbrirCaminho(perfil: string, caminho: string): boolean {
  const area = areaDoCaminho(caminho);
  return area !== null && podeAcessar(perfil, area);
}
