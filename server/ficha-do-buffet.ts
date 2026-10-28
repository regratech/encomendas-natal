/**
 * A ficha de um buffet na aba "Outros buffets" (pedido da dona de 28/10/2026: "quando eu clico no buffet preciso ver as
 * informações do cadastro que fiz dele, para poder editar a senha etc."). Só a administradora da plataforma chega aqui
 * (as rotas `/api/plataforma/buffets/:id...` em `app.ts` conferem); tudo o que muda fica em `acessos_da_plataforma`.
 *
 *  - O que a ficha mostra: o nome, os endereços, a situação com as datas e os administradores do buffet (nome, e-mail
 *    de VERDADE, ativo, criado em). A identidade interna do Auth (`membros.ts`) nunca sai daqui.
 *  - O nome do administrador fica no `app_metadata.nome` do usuário (só o servidor grava; não precisa de migração).
 *  - Trocar o e-mail de um administrador de outro buffet troca a identidade no Auth (ela sai do buffet e do e-mail) e a
 *    participação. Se a participação falhar, a identidade volta à antiga: a entrada com o e-mail antigo continua valendo.
 *  - A senha nova e desativar ou reativar usam o caminho de sempre das contas (`garantirUsuario`): a senha nova derruba
 *    as sessões abertas antes; desativar bloqueia no Auth e marca a participação.
 *  - O Regra 3 abre só para ver (os acessos dele ficam em Configurações › Acessos da equipe).
 */
import { ErroDeAutenticacao, normalizarEmail, type ServicoDeAutenticacao } from './autenticacao';
import { REGRA_3, type ResumoDoBuffet } from './buffets';
import { garantirUsuario, MENSAGEM_EMAIL_DE_OUTRA_CONTA } from './contas-de-acesso';
import { ehEmailInterno, identidadeDoEmail, usuariosDoBuffet, type Membro, type MembrosDosBuffets } from './membros';

/** Um administrador do buffet, como a ficha mostra. */
export interface AdministradorDaFicha {
  /** O usuário do Auth (para as ações da ficha). */
  id: string;
  nome: string;
  /** O e-mail de verdade (nunca a identidade interna). */
  email: string;
  ativo: boolean;
  /** Quando a conta foi criada (ISO). */
  criadoEm?: string;
}

export interface FichaDoBuffet extends ResumoDoBuffet {
  /** O Regra 3: só para ver. */
  protegido?: true;
  administradores: AdministradorDaFicha[];
}

export const MENSAGEM_ADMINISTRADOR_DESCONHECIDO = 'Administrador não encontrado.';

/** Os administradores do buffet, com o e-mail de verdade. */
export async function administradoresDoBuffet(auth: ServicoDeAutenticacao, membros: MembrosDosBuffets, buffetId: string): Promise<AdministradorDaFicha[]> {
  const [{ usuarios }, participacoes] = await Promise.all([usuariosDoBuffet(auth, membros, buffetId), membros.doBuffet(buffetId)]);
  const doUsuario = new Map(participacoes.map((m) => [m.usuarioId, m]));
  return usuarios
    .filter((u) => (doUsuario.get(u.id)?.papel ?? u.appMetadata.papel) === 'adm' && !ehEmailInterno(u.email))
    .map((u) => {
      const m = doUsuario.get(u.id);
      const nome = typeof u.appMetadata.nome === 'string' ? u.appMetadata.nome : '';
      return { id: u.id, nome, email: u.email, ativo: (m ? m.ativo : true) && !u.bloqueado, ...(u.criadoEm && { criadoEm: u.criadoEm }) };
    })
    .sort((a, b) => (a.criadoEm ?? '').localeCompare(b.criadoEm ?? '') || a.email.localeCompare(b.email));
}

export async function fichaDoBuffet(auth: ServicoDeAutenticacao, membros: MembrosDosBuffets, buffet: ResumoDoBuffet): Promise<FichaDoBuffet> {
  return { ...buffet, ...(buffet.id === REGRA_3 && { protegido: true as const }), administradores: await administradoresDoBuffet(auth, membros, buffet.id) };
}

/** A participação de administrador deste usuário NESTE buffet (outro buffet ou outro papel: não é daqui). */
export async function administradorDoBuffet(membros: MembrosDosBuffets, buffetId: string, usuarioId: string): Promise<Membro | undefined> {
  const m = await membros.doUsuario(usuarioId);
  return m && m.buffetId === buffetId && m.papel === 'adm' ? m : undefined;
}

/** O nome do administrador (no `app_metadata`, só o servidor grava). */
export async function gravarNomeDoAdministrador(auth: ServicoDeAutenticacao, m: Membro, nome: string): Promise<void> {
  const atual = await auth.admin.obter(m.usuarioId);
  if (!atual) throw new ErroDeAutenticacao('outro', 'o usuário do administrador não existe mais');
  if (atual.appMetadata.nome === nome) return;
  await auth.admin.atualizar(m.usuarioId, { appMetadata: { ...atual.appMetadata, nome } });
}

/**
 * Troca o e-mail do administrador: confere que ninguém do buffet usa o e-mail novo, troca a identidade no Auth e depois
 * a participação. Se a participação falhar, a identidade volta (a entrada com o e-mail antigo continua valendo).
 */
export async function trocarEmailDoAdministrador(auth: ServicoDeAutenticacao, membros: MembrosDosBuffets, m: Membro, email: string): Promise<void> {
  const novo = normalizarEmail(email);
  if (novo === m.email) return;
  const outro = await membros.porEmail(m.buffetId, novo);
  if (outro && outro.usuarioId !== m.usuarioId) throw new ErroDeAutenticacao('ja-existe', MENSAGEM_EMAIL_DE_OUTRA_CONTA);
  const antiga = identidadeDoEmail(m.buffetId, m.email);
  await auth.admin.atualizar(m.usuarioId, { email: identidadeDoEmail(m.buffetId, novo) });
  try {
    await membros.gravar({ ...m, email: novo });
  } catch (erro) {
    await auth.admin.atualizar(m.usuarioId, { email: antiga }).catch((falha: unknown) => {
      console.error('A identidade do administrador não voltou à antiga.', falha instanceof Error ? falha.message : falha);
    });
    throw erro;
  }
}

/** A senha nova (a dona passa ao administrador) ou ativo/desativado, pelo caminho de sempre das contas. */
export async function atualizarAcessoDoAdministrador(
  auth: ServicoDeAutenticacao,
  membros: MembrosDosBuffets,
  m: Membro,
  mudanca: { senha?: string; ativo?: boolean },
  agora?: () => number,
): Promise<{ validoDesde?: number }> {
  const { usuario, validoDesde } = await garantirUsuario(
    auth,
    { email: m.email, papel: 'adm', ativo: mudanca.ativo ?? m.ativo, nome: '' },
    { ...(mudanca.senha && { senha: mudanca.senha }), ...(agora && { agora }), buffet: { id: m.buffetId, membros } },
  );
  // a conta achada pelo e-mail é sempre a deste administrador (o e-mail é único no buffet)
  if (usuario.id !== m.usuarioId) throw new Error('A conta achada não é a do administrador.');
  return validoDesde === undefined ? {} : { validoDesde };
}
