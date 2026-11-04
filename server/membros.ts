/**
 * Vários buffets, fase F1 (27/10/2026; plano `docs/superpowers/plans/2026-10-26-varios-buffets-e-subdominios.md`):
 * as contas de acesso são DO BUFFET. Resposta 2 da dona: buffets totalmente separados, o mesmo e-mail em dois buffets
 * são DUAS contas sem ligação, cada uma com a sua senha.
 *
 * O Supabase Auth aceita um usuário por e-mail no projeto inteiro, então:
 *  - a participação (`membros_dos_buffets`) liga cada usuário do Auth a UM buffet, com o e-mail de verdade, o papel e o
 *    cadastro (`conta_id`). O papel e o cadastro de quem entrou vêm daqui, não mais de `app_metadata`;
 *  - o e-mail do usuário no Auth (a "identidade") é o e-mail de verdade no Regra 3 (nada muda para quem já usa: os
 *    mesmos logins, as mesmas senhas, o e-mail de "Esqueci minha senha" e o Google) e, em qualquer OUTRO buffet, um
 *    e-mail interno que nunca recebe nada (`<resumo>@contas.encomendas.invalid`; `.invalid` é reservado e nunca entrega)
 *    e nunca aparece nas telas nem nas respostas da API;
 *  - entrar = achar a participação pelo e-mail digitado DENTRO do buffet do endereço e entrar no Auth com a identidade;
 *  - a sessão só vale no buffet da participação (e com ela ativa).
 *
 * As contas do Regra 3 de antes da migração da F1 (sem participação) continuam valendo pelo `app_metadata` de sempre,
 * SÓ no Regra 3 e só quando o usuário não é de outro buffet (sem `app_metadata.buffet_id` de outro buffet e sem e-mail
 * interno). A migração cria as participações de todos os usuários de hoje; este caminho é só a rede de segurança.
 *
 * A administradora da plataforma (a dona) fica na tabela `administradores_da_plataforma` (nunca em `app_metadata` nem
 * numa tabela que o usuário grava): `ehAdministradorDaPlataforma` = sessão de administrador do Regra 3 + usuário na tabela.
 */
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ehPapel, normalizarEmail, type Declaracoes, type PapelDoUsuario, type ServicoDeAutenticacao, type UsuarioDoSupabase } from './autenticacao';
import { exigirBuffet } from './banco-de-chaves';
import { REGRA_3 } from './buffets';

/** O domínio dos e-mails internos (TLD `.invalid`, RFC 2606: nenhum e-mail é entregue lá). */
export const DOMINIO_DAS_IDENTIDADES = 'contas.encomendas.invalid';

/** O e-mail é uma identidade interna (nunca um e-mail de verdade de alguém)? */
export const ehEmailInterno = (email: string) => normalizarEmail(email).endsWith(`@${DOMINIO_DAS_IDENTIDADES}`);

/**
 * O e-mail do usuário no Supabase Auth para o e-mail de verdade `email` no buffet `buffetId`: no Regra 3, o próprio
 * e-mail; nos outros, um resumo do buffet e do e-mail (sempre o mesmo para o mesmo par, diferente entre buffets).
 */
export function identidadeDoEmail(buffetId: string, email: string): string {
  const real = normalizarEmail(email);
  if (exigirBuffet(buffetId) === REGRA_3) return real;
  const resumo = createHash('sha256').update(`${buffetId}:${real}`).digest('hex').slice(0, 40);
  return `${resumo}@${DOMINIO_DAS_IDENTIDADES}`;
}

/** Uma participação: um usuário do Auth em um buffet. */
export interface Membro {
  buffetId: string;
  usuarioId: string;
  /** O e-mail de verdade (normalizado). */
  email: string;
  papel: PapelDoUsuario;
  /** O cadastro: a conta do cliente ou a conta da equipe (o administrador não tem). */
  contaId?: string;
  ativo: boolean;
}

/** Onde ficam as participações (na memória: o computador sem banco e os testes; no banco: `membros_dos_buffets`). */
export interface MembrosDosBuffets {
  /** A participação do usuário (um usuário é de um buffet só). */
  doUsuario(usuarioId: string): Promise<Membro | undefined>;
  /** A participação pelo e-mail de verdade, DENTRO do buffet. */
  porEmail(buffetId: string, email: string): Promise<Membro | undefined>;
  /** Todas as participações do buffet. */
  doBuffet(buffetId: string): Promise<Membro[]>;
  /**
   * Entrar geral na raiz (04/11/2026): as participações de ADMINISTRADOR com este e-mail de verdade em TODOS os
   * buffets (ativas ou não). Quem chama decide (nenhuma, uma, mais de uma).
   */
  administradoresPorEmail(email: string): Promise<Membro[]>;
  /** Cria ou atualiza; recusa levar o usuário para outro buffet. */
  gravar(membro: Membro): Promise<void>;
  apagar(usuarioId: string): Promise<void>;
}

/** Quem é administrador da plataforma (a tabela `administradores_da_plataforma`). */
export interface AdministradoresDaPlataforma {
  eh(usuarioId: string): Promise<boolean>;
}

export function criarMembrosNaMemoria(iniciais: readonly Membro[] = []): MembrosDosBuffets & { todos(): Membro[] } {
  const porUsuario = new Map<string, Membro>(iniciais.map((m) => [m.usuarioId, { ...m, email: normalizarEmail(m.email) }]));
  return {
    async doUsuario(usuarioId) {
      const m = porUsuario.get(usuarioId);
      return m && { ...m };
    },
    async porEmail(buffetId, email) {
      const real = normalizarEmail(email);
      const m = [...porUsuario.values()].find((x) => x.buffetId === buffetId && x.email === real);
      return m && { ...m };
    },
    async doBuffet(buffetId) {
      return [...porUsuario.values()].filter((m) => m.buffetId === buffetId).map((m) => ({ ...m }));
    },
    async administradoresPorEmail(email) {
      const real = normalizarEmail(email);
      return [...porUsuario.values()].filter((m) => m.papel === 'adm' && m.email === real).map((m) => ({ ...m }));
    },
    async gravar(membro) {
      exigirBuffet(membro.buffetId);
      const atual = porUsuario.get(membro.usuarioId);
      if (atual && atual.buffetId !== membro.buffetId) throw new Error('gravar_membro_do_buffet: o usuário é de outro buffet');
      const email = normalizarEmail(membro.email);
      const repetido = [...porUsuario.values()].find((m) => m.usuarioId !== membro.usuarioId && m.buffetId === membro.buffetId && m.email === email);
      if (repetido) throw new Error('membros_dos_buffets: e-mail repetido no buffet');
      porUsuario.set(membro.usuarioId, { ...membro, email, ...(membro.contaId ? { contaId: membro.contaId } : { contaId: undefined }) });
    },
    async apagar(usuarioId) {
      porUsuario.delete(usuarioId);
    },
    todos: () => [...porUsuario.values()].map((m) => ({ ...m })),
  };
}

export function criarAdministradoresNaMemoria(usuarios: Iterable<string> = []): AdministradoresDaPlataforma & { incluir(usuarioId: string): void } {
  const ids = new Set(usuarios);
  return { eh: async (id) => ids.has(id), incluir: (id) => void ids.add(id) };
}

interface LinhaDoMembro {
  buffet_id: string;
  usuario_id: string;
  email: string;
  papel: string;
  conta_id: string | null;
  ativo: boolean;
}
const COLUNAS_DO_MEMBRO = 'buffet_id, usuario_id, email, papel, conta_id, ativo';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function membroDaLinha(l: LinhaDoMembro | null | undefined): Membro | undefined {
  if (!l || !ehPapel(l.papel)) return undefined;
  return { buffetId: l.buffet_id, usuarioId: l.usuario_id, email: l.email, papel: l.papel, ...(l.conta_id && { contaId: l.conta_id }), ativo: l.ativo !== false };
}

/** As participações no banco (migração `20261027180000_varios-buffets-f1.sql`; só o service_role). */
export function criarMembrosSupabase(cliente: SupabaseClient): MembrosDosBuffets {
  const tabela = () => cliente.from('membros_dos_buffets');
  const falha = (acao: string, erro: { message?: string }) => new Error(`${acao}: ${erro.message ?? 'erro desconhecido'}`);
  return {
    async doUsuario(usuarioId) {
      // um id que não é do Auth (uuid) não tem participação (e não vai ao banco)
      if (!UUID.test(usuarioId)) return undefined;
      const { data, error } = await tabela().select(COLUNAS_DO_MEMBRO).eq('usuario_id', usuarioId).maybeSingle();
      if (error) throw falha('Participação do usuário', error);
      return membroDaLinha(data as LinhaDoMembro | null);
    },
    async porEmail(buffetId, email) {
      const { data, error } = await tabela().select(COLUNAS_DO_MEMBRO).eq('buffet_id', exigirBuffet(buffetId)).eq('email', normalizarEmail(email)).maybeSingle();
      if (error) throw falha('Participação pelo e-mail', error);
      return membroDaLinha(data as LinhaDoMembro | null);
    },
    async doBuffet(buffetId) {
      const lista: Membro[] = [];
      // de 1000 em 1000 (o limite de linhas por resposta do Supabase)
      for (let inicio = 0; ; inicio += 1000) {
        const { data, error } = await tabela().select(COLUNAS_DO_MEMBRO).eq('buffet_id', exigirBuffet(buffetId)).order('usuario_id').range(inicio, inicio + 999);
        if (error) throw falha('Participações do buffet', error);
        const linhas = (data ?? []) as LinhaDoMembro[];
        for (const l of linhas) {
          const m = membroDaLinha(l);
          if (m) lista.push(m);
        }
        if (linhas.length < 1000) return lista;
      }
    },
    async administradoresPorEmail(email) {
      // sem filtro de buffet: o e-mail de administrador em qualquer buffet (no máximo um por buffet)
      const { data, error } = await tabela().select(COLUNAS_DO_MEMBRO).eq('email', normalizarEmail(email)).eq('papel', 'adm');
      if (error) throw falha('Administradores pelo e-mail', error);
      return ((data ?? []) as LinhaDoMembro[]).map(membroDaLinha).filter((m): m is Membro => !!m);
    },
    async gravar(m) {
      const { error } = await cliente.rpc('gravar_membro_do_buffet', {
        p_buffet: exigirBuffet(m.buffetId),
        p_usuario: m.usuarioId,
        p_email: normalizarEmail(m.email),
        p_papel: m.papel,
        p_conta: m.contaId ?? null,
        p_ativo: m.ativo,
      });
      if (error) throw falha('gravar_membro_do_buffet', error);
    },
    async apagar(usuarioId) {
      if (!UUID.test(usuarioId)) return;
      const { error } = await tabela().delete().eq('usuario_id', usuarioId);
      if (error) throw falha('Apagar a participação', error);
    },
  };
}

export function criarAdministradoresSupabase(cliente: SupabaseClient): AdministradoresDaPlataforma {
  return {
    async eh(usuarioId) {
      if (!UUID.test(usuarioId)) return false;
      const { data, error } = await cliente.from('administradores_da_plataforma').select('usuario_id').eq('usuario_id', usuarioId).maybeSingle();
      if (error) throw new Error(`Administradores da plataforma: ${error.message ?? 'erro desconhecido'}`);
      return !!data;
    },
  };
}

/** O papel, o cadastro e o e-mail de verdade de quem entrou, NESTE buffet. */
export interface IdentidadeNoBuffet {
  papel: PapelDoUsuario;
  contaId?: string;
  /** O e-mail de verdade (nunca a identidade interna). */
  email: string;
  ativo: boolean;
  /** Veio do `app_metadata` (conta do Regra 3 sem participação, de antes da migração da F1). */
  legado: boolean;
}

/** O usuário do Auth é de outro buffet pelo que o servidor gravou nele (e-mail interno ou `app_metadata.buffet_id`)? */
function marcadoComOutroBuffet(email: string | undefined, app: Record<string, unknown> | undefined): boolean {
  if (email && ehEmailInterno(email)) return true;
  const buffet = app?.buffet_id;
  return buffet !== undefined && buffet !== REGRA_3;
}

/**
 * Quem é este usuário NESTE buffet: pela participação (precisa ser deste buffet); sem participação, só no Regra 3 e só
 * para o usuário que não é de outro buffet, pelo `app_metadata` de sempre. `undefined`: não tem acesso aqui.
 */
export async function identidadeNoBuffet(membros: MembrosDosBuffets, buffetId: string, d: Pick<Declaracoes, 'sub' | 'email' | 'app_metadata'>): Promise<IdentidadeNoBuffet | undefined> {
  const m = await membros.doUsuario(d.sub);
  if (m) return m.buffetId === buffetId ? { papel: m.papel, ...(m.contaId && { contaId: m.contaId }), email: m.email, ativo: m.ativo, legado: false } : undefined;
  if (buffetId !== REGRA_3) return undefined;
  const app = d.app_metadata ?? {};
  const email = typeof d.email === 'string' ? normalizarEmail(d.email) : '';
  if (marcadoComOutroBuffet(email, app) || !ehPapel(app.papel)) return undefined;
  return { papel: app.papel, ...(typeof app.conta_id === 'string' && app.conta_id && { contaId: app.conta_id }), email, ativo: true, legado: true };
}

/**
 * A identidade (o e-mail no Auth) para entrar com o e-mail digitado neste buffet: pela participação; sem ela, no Regra
 * 3, o próprio e-mail (as contas de antes da migração). `undefined`: não há conta com este e-mail aqui (a mesma
 * resposta de senha errada). Um e-mail interno digitado nunca entra.
 */
export async function identidadeParaEntrar(membros: MembrosDosBuffets, buffetId: string, email: string): Promise<string | undefined> {
  const real = normalizarEmail(email);
  if (!real || ehEmailInterno(real)) return undefined;
  if (await membros.porEmail(buffetId, real)) return identidadeDoEmail(buffetId, real);
  return buffetId === REGRA_3 ? real : undefined;
}

/**
 * Entrar geral na raiz (04/11/2026): um e-mail administra um buffet só. O e-mail já é administrador de OUTRO buffet
 * (`foraDe`: o buffet que está sendo mudado, que não conta)? Cliente e equipe em outro buffet não contam.
 */
export async function administradorEmOutroBuffet(membros: MembrosDosBuffets, email: string, foraDe?: string): Promise<boolean> {
  return (await membros.administradoresPorEmail(email)).some((m) => m.buffetId !== foraDe);
}

/**
 * Os e-mails que já são administradores de mais de um buffet (os de antes da regra), para conferir à mão: só os
 * administradores; e-mails normalizados e em ordem; os buffets sem repetição e em ordem.
 */
export function administradoresEmVariosBuffets(membros: readonly Membro[]): { email: string; buffets: string[] }[] {
  const porEmail = new Map<string, Set<string>>();
  for (const m of membros) {
    if (m.papel !== 'adm') continue;
    const email = normalizarEmail(m.email);
    porEmail.set(email, (porEmail.get(email) ?? new Set<string>()).add(m.buffetId));
  }
  return [...porEmail]
    .filter(([, buffets]) => buffets.size > 1)
    .map(([email, buffets]) => ({ email, buffets: [...buffets].sort() }))
    .sort((a, b) => (a.email < b.email ? -1 : a.email > b.email ? 1 : 0));
}

/**
 * Os usuários do Auth DESTE buffet, com o e-mail de verdade no lugar da identidade: os que têm participação aqui e, no
 * Regra 3, também os de antes da migração (sem participação e sem marca de outro buffet). `todos`: a lista inteira do
 * Auth (para achar um usuário deste buffet que ficou sem participação por uma falha no meio).
 */
export async function usuariosDoBuffet(
  auth: ServicoDeAutenticacao,
  membros: MembrosDosBuffets,
  buffetId: string,
): Promise<{ usuarios: UsuarioDoSupabase[]; todos: UsuarioDoSupabase[] }> {
  const [todos, doBuffet] = await Promise.all([auth.admin.listar(), membros.doBuffet(buffetId)]);
  const participacoes = new Map(doBuffet.map((m) => [m.usuarioId, m]));
  const usuarios: UsuarioDoSupabase[] = [];
  for (const u of todos) {
    const m = participacoes.get(u.id);
    if (m) usuarios.push({ ...u, email: m.email });
    else if (buffetId === REGRA_3 && !marcadoComOutroBuffet(u.email, u.appMetadata as Record<string, unknown>) && !(await membros.doUsuario(u.id))) usuarios.push(u);
  }
  return { usuarios, todos };
}
