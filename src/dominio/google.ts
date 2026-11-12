/**
 * Entrar com Google (rodada 5, 15/10/2026): os avisos que a tela mostra quando o servidor volta do Google. O servidor
 * manda só o código no endereço (`?google=cancelado`), nunca o e-mail nem outro dado da pessoa; a tela escolhe o texto.
 */
import { MENSAGEM_LOJA_DE_TESTES } from './usuarios';

export const AVISOS_DO_GOOGLE = {
  cancelado: 'Você cancelou a entrada pelo Google.',
  erro: 'Não foi possível entrar pelo Google agora. Tente novamente.',
  expirou: 'O tempo para entrar pelo Google expirou. Tente novamente.',
  indisponivel: 'Entrar com Google ainda não está disponível. Entre com o e-mail e a senha.',
  'cadastro-fechado': 'Ainda não é possível criar conta pelo Google. Crie a conta com e-mail e senha.',
  'nao-conectado': 'Este e-mail já tem conta. Entre com o e-mail e a senha.',
  'ja-tem-conta': 'Já existe uma conta com esse e-mail. Entre com o e-mail e a senha.',
  desativada: 'Esta conta está desativada. Fale com o responsável pela loja.',
  // a Loja de Testes só da administradora da plataforma (11/11/2026; o mesmo texto da entrada com senha)
  'loja-de-testes': MENSAGEM_LOJA_DE_TESTES,
  'sem-conta': 'Não encontramos uma conta ligada a este acesso. Crie sua conta de cliente.',
  'nao-verificado': 'O Google não confirmou este e-mail. Entre com o e-mail e a senha.',
} as const;

export type AvisoDoGoogle = keyof typeof AVISOS_DO_GOOGLE;

export const ehAvisoDoGoogle = (v: unknown): v is AvisoDoGoogle => typeof v === 'string' && Object.hasOwn(AVISOS_DO_GOOGLE, v);

/** A página onde quem entrou pelo Google pela primeira vez confirma o nome e o telefone (vira cliente). */
export const PAGINA_COMPLETAR_CADASTRO = '/completar-cadastro';
