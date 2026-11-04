/**
 * As contas de sempre (clientes em `encomendas:contas`, equipe em `encomendas:equipe`) ligadas aos usuários do Supabase
 * Auth (fase B1). Um usuário por e-mail; o papel e o id do cadastro ficam em `app_metadata` (`papel`, `conta_id`).
 *
 * Usado pelo servidor (quando a dona salva uma conta da equipe) e pelo script da troca (`npm run login:supabase`), que
 * cria de uma vez os usuários de todas as contas que já existem. Nunca duplica: o usuário é achado pelo cadastro
 * (`conta_id`) ou pelo e-mail e atualizado.
 *
 * Vários buffets (F1): o servidor passa o buffet do endereço (`buffet`) e tudo fica DENTRO dele: a lista de usuários é a
 * do buffet (com o e-mail de verdade), o usuário criado leva a identidade do buffet (`membros.ts`) e a participação é
 * gravada. O mesmo e-mail em outro buffet é outra conta. Sem `buffet` (só o script da troca de 15/10/2026), como antes.
 */
import type { Conta } from '@/dados/repositorios';
import type { ContaGuardada, ContaDaEquipe } from '@/dominio/usuarios';
import { ErroDeAutenticacao, normalizarEmail, pareceEmail, type MetadadosDoApp, type PapelDoUsuario, type ServicoDeAutenticacao, type UsuarioDoSupabase } from './autenticacao';
import { REGRA_3 } from './buffets';
import { ehEmailInterno, identidadeDoEmail, usuariosDoBuffet, type MembrosDosBuffets } from './membros';

/** O e-mail da dona, a conta do administrador (era o do acesso de teste do ADM, que saiu na fase B1). */
export const EMAIL_DO_ADM = 'regratech@gmail.com';

export const MENSAGEM_LOGIN_SEM_EMAIL = 'Use o e-mail da pessoa no acesso: é por ele que ela entra e recebe o link da senha.';
export const MENSAGEM_EMAIL_DE_OUTRA_CONTA = 'Este e-mail já é usado por outra conta do sistema.';
/** Entrar geral na raiz (04/11/2026): um e-mail administra um buffet só. */
export const MENSAGEM_EMAIL_ADMINISTRADOR_DE_OUTRO_BUFFET = 'Este e-mail já é administrador de outro buffet.';

/** Uma conta que precisa existir no Supabase. */
export interface ContaDeAcesso {
  email: string;
  papel: PapelDoUsuario;
  /** O cadastro (o administrador não tem). */
  contaId?: string;
  /** Desativada: o usuário fica bloqueado no Supabase. */
  ativo: boolean;
  nome: string;
}

/** O usuário do Supabase desta conta: pelo cadastro (mesmo papel) ou, se não houver, pelo e-mail. */
export function usuarioDaConta(usuarios: readonly UsuarioDoSupabase[], conta: Pick<ContaDeAcesso, 'email' | 'papel' | 'contaId'>): UsuarioDoSupabase | undefined {
  const mesmoCadastro = (u: UsuarioDoSupabase) =>
    conta.papel === 'adm' ? u.appMetadata.papel === 'adm' && u.email === conta.email : !!conta.contaId && u.appMetadata.conta_id === conta.contaId && u.appMetadata.papel === conta.papel;
  return usuarios.find(mesmoCadastro) ?? usuarios.find((u) => u.email === normalizarEmail(conta.email));
}

/** O usuário achado pertence a OUTRO cadastro (outro papel ou outra conta)? */
export function ehDeOutraConta(u: UsuarioDoSupabase, conta: Pick<ContaDeAcesso, 'papel' | 'contaId'>): boolean {
  const { papel, conta_id } = u.appMetadata;
  if (!papel) return false; // usuário sem papel (criado à mão): fica com esta conta
  if (papel !== conta.papel) return true;
  return conta.papel !== 'adm' && !!conta_id && conta_id !== conta.contaId;
}

export type AcaoNaConta = 'criar' | 'atualizar' | 'igual';

/** O que muda no usuário para ficar igual à conta (vazio: já está igual). */
export function diferencas(u: UsuarioDoSupabase | undefined, conta: ContaDeAcesso): { acao: AcaoNaConta; appMetadata: MetadadosDoApp } {
  const appMetadata: MetadadosDoApp = { ...u?.appMetadata, papel: conta.papel, ...(conta.contaId ? { conta_id: conta.contaId } : { conta_id: undefined }) };
  if (!u) return { acao: 'criar', appMetadata };
  const igual = u.email === normalizarEmail(conta.email) && u.appMetadata.papel === conta.papel && (u.appMetadata.conta_id ?? undefined) === conta.contaId && u.bloqueado === !conta.ativo;
  return { acao: igual ? 'igual' : 'atualizar', appMetadata };
}

/**
 * O e-mail serve para esta conta? Recusa (com a mensagem) quando ele já é de OUTRO cadastro no Supabase: outra conta da
 * equipe, uma cliente ou o administrador. Conferido ANTES de gravar o cadastro, para nunca ficar um cadastro com um
 * acesso que não existe (rodada 5).
 */
export function recusaDoEmail(usuarios: readonly UsuarioDoSupabase[], conta: Pick<ContaDeAcesso, 'email' | 'papel' | 'contaId'>): string | undefined {
  const email = normalizarEmail(conta.email);
  if (!pareceEmail(email)) return MENSAGEM_LOGIN_SEM_EMAIL;
  const atual = usuarioDaConta(usuarios, { ...conta, email });
  if (atual && ehDeOutraConta(atual, conta)) return MENSAGEM_EMAIL_DE_OUTRA_CONTA;
  if (atual && atual.email !== email && usuarios.some((u) => u.id !== atual.id && u.email === email)) return MENSAGEM_EMAIL_DE_OUTRA_CONTA;
  return undefined;
}

/**
 * Deixa o usuário do Supabase igual à conta: cria ou atualiza (e-mail, papel, cadastro, bloqueio). Com `senha`, grava
 * também a senha (pela API de administrador do Supabase; a senha nunca é guardada nem mostrada aqui) e marca
 * `valido_desde`: as sessões abertas antes deixam de valer. `usuarios`: a lista já lida.
 *
 * `valido_desde` sai do relógio do SUPABASE (a hora da troca da senha lá), não do relógio deste computador: com o
 * relógio do computador adiantado, quem entrava logo depois da senha nova era recusado como "senha errada" (rodada 5,
 * a senha redefinida do entregador que "não funcionava").
 */
export async function garantirUsuario(
  auth: ServicoDeAutenticacao,
  conta: ContaDeAcesso,
  opcoes: { senha?: string; usuarios?: UsuarioDoSupabase[]; agora?: () => number; buffet?: BuffetDaConta; nome?: string } = {},
): Promise<{ usuario: UsuarioDoSupabase; acao: AcaoNaConta; validoDesde?: number }> {
  const email = normalizarEmail(conta.email);
  const { buffet } = opcoes;
  if (buffet && ehEmailInterno(email)) throw new ErroDeAutenticacao('outro', MENSAGEM_LOGIN_SEM_EMAIL);
  let usuarios = opcoes.usuarios;
  let todos: UsuarioDoSupabase[] | undefined;
  if (!usuarios) {
    if (buffet) ({ usuarios, todos } = await usuariosDoBuffet(auth, buffet.membros, buffet.id));
    else usuarios = await auth.admin.listar();
  }
  const recusa = recusaDoEmail(usuarios, { ...conta, email });
  if (recusa) throw new ErroDeAutenticacao(recusa === MENSAGEM_LOGIN_SEM_EMAIL ? 'outro' : 'ja-existe', recusa);
  // F1: o e-mail no Auth é a identidade do buffet (no Regra 3, o próprio e-mail; nos outros, o e-mail interno)
  const identidade = buffet ? identidadeDoEmail(buffet.id, email) : email;
  // um usuário deste buffet que ficou sem participação (uma falha entre criar e gravar): achado pela identidade
  const semParticipacao = buffet && buffet.id !== REGRA_3 ? todos?.find((u) => u.email === identidade && u.appMetadata.buffet_id === buffet.id) : undefined;
  const atual = usuarioDaConta(usuarios, { ...conta, email }) ?? (semParticipacao && { ...semParticipacao, email });
  const { acao, appMetadata: semBuffet } = diferencas(atual, { ...conta, email });
  // `nome`: o nome do administrador de um buffet, gravado pela plataforma (ficha do buffet); sem ele, o que já estava
  const appMetadata: MetadadosDoApp = { ...(buffet ? { ...semBuffet, buffet_id: buffet.id } : semBuffet), ...(opcoes.nome !== undefined && { nome: opcoes.nome }) };
  /** A participação no buffet (com o e-mail de verdade); sem `buffet` (o script da troca de 15/10), nada. */
  const participar = async (u: UsuarioDoSupabase) => {
    if (buffet) await buffet.membros.gravar({ buffetId: buffet.id, usuarioId: u.id, email, papel: conta.papel, ...(conta.contaId && { contaId: conta.contaId }), ativo: conta.ativo });
    return { ...u, email };
  };
  if (!atual) return { usuario: await participar(await auth.admin.criar({ email: identidade, senha: opcoes.senha, appMetadata, bloqueado: !conta.ativo })), acao: 'criar' };
  if (acao === 'igual' && !opcoes.senha && (opcoes.nome === undefined || atual.appMetadata.nome === opcoes.nome)) return { usuario: await participar(atual), acao };
  const usuario = await auth.admin.atualizar(atual.id, {
    ...(atual.email !== email && { email: identidade }),
    ...(opcoes.senha && { senha: opcoes.senha }),
    appMetadata,
    ...(atual.bloqueado !== !conta.ativo && { bloqueado: !conta.ativo }),
  });
  if (!opcoes.senha) return { usuario: await participar(usuario), acao: 'atualizar' };
  // a hora da senha nova pelo Supabase (sem ela, a deste computador)
  const validoDesde = usuario.atualizadoEm ?? Math.floor((opcoes.agora ?? Date.now)() / 1000);
  const marcado = await auth.admin.atualizar(atual.id, { appMetadata: { ...appMetadata, valido_desde: validoDesde } });
  return { usuario: await participar(marcado), acao: 'atualizar', validoDesde };
}

/** Vários buffets (F1): o buffet da conta e onde ficam as participações. */
export interface BuffetDaConta {
  id: string;
  membros: MembrosDosBuffets;
}

/** A conta da equipe como conta de acesso. */
export const contaDoMembro = (m: ContaDaEquipe): ContaDeAcesso => ({ email: m.login, papel: m.perfil, contaId: m.id, ativo: m.ativo, nome: m.nome });

// ---------------------------------------------------------------------------------------------------------------------
// A troca (script `npm run login:supabase`)

export interface ItemDoPlano {
  conta: ContaDeAcesso;
  acao: AcaoNaConta;
  /** Recebe o link para criar a senha com `--enviar` (equipe ativa que ainda não entrou). */
  recebeLink: boolean;
}

export interface PlanoDaTroca {
  itens: ItemDoPlano[];
  /** Contas que ficam de fora, com o motivo (sem e-mail, e-mail repetido). */
  foraDaTroca: { nome: string; login: string; papel: PapelDoUsuario; motivo: string }[];
}

/**
 * O que a troca faz, a partir dos cadastros de sempre e dos usuários que já existem no Supabase. O administrador vem
 * primeiro, depois a equipe, depois os clientes; um e-mail repetido fica com o primeiro (os outros saem da troca).
 */
export function planejarTroca(dados: { contas: readonly Conta[]; equipe: readonly ContaGuardada[]; emailDoAdm: string }, usuarios: readonly UsuarioDoSupabase[]): PlanoDaTroca {
  const candidatas: ContaDeAcesso[] = [
    { email: dados.emailDoAdm, papel: 'adm', ativo: true, nome: 'Administrador' },
    ...dados.equipe.map((m) => contaDoMembro(m)),
    ...dados.contas.map((c): ContaDeAcesso => ({ email: c.email, papel: 'cliente', contaId: c.id, ativo: true, nome: [c.nome, c.sobrenome].filter(Boolean).join(' ') })),
  ];
  const itens: ItemDoPlano[] = [];
  const foraDaTroca: PlanoDaTroca['foraDaTroca'] = [];
  const usados = new Set<string>();
  for (const candidata of candidatas) {
    const email = normalizarEmail(candidata.email);
    const conta = { ...candidata, email };
    const fora = (motivo: string) => foraDaTroca.push({ nome: conta.nome, login: candidata.email, papel: conta.papel, motivo });
    if (!pareceEmail(email)) {
      fora('O acesso não é um e-mail.');
      continue;
    }
    if (usados.has(email)) {
      fora('E-mail repetido: fica com a conta anterior da lista.');
      continue;
    }
    const atual = usuarioDaConta(usuarios, conta);
    if (atual && ehDeOutraConta(atual, conta)) {
      fora('O e-mail já é de outro usuário no Supabase.');
      continue;
    }
    usados.add(email);
    const { acao } = diferencas(atual, conta);
    const recebeLink = conta.papel !== 'cliente' && conta.ativo && !atual?.jaEntrou;
    itens.push({ conta, acao, recebeLink });
  }
  return { itens, foraDaTroca };
}

/** O e-mail com o meio escondido, para os relatórios ("re*****h@gmail.com"). */
export function emailMascarado(email: string): string {
  const [nome, dominio] = email.split('@');
  if (!dominio) return '***';
  const visivel = nome.length <= 2 ? nome[0] + '*' : nome[0] + '*'.repeat(Math.min(5, nome.length - 2)) + nome[nome.length - 1];
  return `${visivel}@${dominio}`;
}
