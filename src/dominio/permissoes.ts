/**
 * O ponto único que diz quais áreas do sistema cada perfil acessa. Hoje só existe o administrador (decisão da dona em
 * 13/10/2026); os perfis da etapa 2 (funcionário, cozinha, entregador) entram aqui: um nome a mais em `PERFIS` e a sua
 * lista em `AREAS_DO_PERFIL`. O menu lateral e as rotas devem perguntar a `podeAcessar`.
 * REGRA PENDENTE: quais áreas cada perfil da etapa 2 vai acessar.
 */
export const PERFIS = ['adm'] as const;
export type Perfil = (typeof PERFIS)[number];

/** As áreas do ADM, com o começo do caminho de cada uma. */
export const AREAS = {
  pedidos: '/adm/pedidos',
  entregas: '/adm/entregas',
  producao: '/adm/producao',
  compras: '/adm/compras',
  /** A cozinha (etapa 2): tarefas de produção e equipe. É a área do perfil da cozinha; o administrador também abre. */
  cozinha: '/adm/cozinha',
  produtos: '/adm/produtos',
  receitas: '/adm/receitas',
  embalagens: '/adm/embalagens',
  insumos: '/adm/insumos',
  preparos: '/adm/preparos',
  movimentacoes: '/adm/movimentacoes',
  relatorio: '/adm/relatorio',
  configuracoes: '/adm/configuracoes',
} as const;
export type Area = keyof typeof AREAS;
const TODAS = Object.keys(AREAS) as Area[];

export const AREAS_DO_PERFIL: Record<Perfil, readonly Area[]> = {
  adm: TODAS,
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
