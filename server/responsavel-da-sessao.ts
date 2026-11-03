/**
 * O responsável pelos lançamentos do estoque vem da sessão (pedido da dona de 16/10/2026): quando o administrador está
 * dentro, quem ele é (pelo token conferido do Supabase) vale no lugar do que a tela digitou. Sem isso, fica o digitado
 * (o reserva). Só os métodos daqui recebem o nome; o resto segue como veio.
 */
import type { Declaracoes } from './autenticacao';

/**
 * Quem entrou, como fica no histórico: o `app_metadata.nome` (gravado só pelo servidor), senão o e-mail do token.
 * O `user_metadata` NÃO vale: a própria pessoa pode mudá-lo no Supabase.
 */
export function nomeDasDeclaracoes(d: Pick<Declaracoes, 'email' | 'app_metadata'> | undefined): string {
  const nome = d?.app_metadata?.nome;
  if (typeof nome === 'string' && nome.trim()) return nome.trim();
  return typeof d?.email === 'string' ? d.email.trim() : '';
}

/** Em que argumento (posição) cada método leva o responsável. */
const ONDE_VAI_O_RESPONSAVEL: Record<string, number> = {
  'estoque.lancar': 0,
  'preparos.produzir': 0,
  'compras.registrarEntrada': 1,
  'importacao.aplicarEstoque': 0,
  'estoque.inventario': 0,
};

/** Os argumentos com o responsável da sessão, nos métodos que levam responsável; os outros voltam como vieram. */
export function comResponsavelDaSessao(grupo: string, metodo: string, args: unknown[], nome: string): unknown[] {
  const posicao = ONDE_VAI_O_RESPONSAVEL[`${grupo}.${metodo}`];
  if (posicao === undefined || !nome) return args;
  const novos = [...args];
  const atual = novos[posicao];
  novos[posicao] = { ...(atual && typeof atual === 'object' ? atual : {}), responsavel: nome };
  return novos;
}
