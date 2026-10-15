/**
 * Entrar com Google (rodada 5, 15/10/2026): os avisos que a tela mostra quando o servidor volta do Google. O servidor
 * manda só o código no endereço (`?google=cancelado`), nunca o e-mail nem outro dado da pessoa; a tela escolhe o texto.
 */
export const AVISOS_DO_GOOGLE = {
  cancelado: 'Você Cancelou a Entrada pelo Google.',
  erro: 'Não Foi Possível Entrar pelo Google Agora. Tente de Novo.',
  expirou: 'O Tempo para Entrar pelo Google Acabou. Tente de Novo.',
  indisponivel: 'Entrar com Google Ainda Não Está Disponível. Entre com o E-mail e a Senha.',
  'cadastro-fechado': 'Ainda Não Dá para Criar Conta pelo Google. Crie a Conta com E-mail e Senha.',
  'nao-conectado': 'Este E-mail Já Tem Conta. Entre com a Senha e Use "Conectar Conta Google" para Entrar pelo Google nas Próximas Vezes.',
  'ja-tem-conta': 'Já Existe uma Conta com Esse E-mail. Entre com a Senha Primeiro e Depois Conecte a Conta Google.',
  desativada: 'Esta Conta Está Desativada. Fale com o Responsável pelo Buffet.',
  'sem-conta': 'Não Encontramos uma Conta Ligada a Este Acesso. Crie Sua Conta de Cliente.',
  conectado: 'Conta Google Conectada. Nas Próximas Vezes, Você Pode Entrar pelo Google.',
  'ja-ligado': 'Esta Conta Google Já Está Ligada a Outro Acesso.',
  'outra-conta': 'A Conta Google Não Foi Conectada: o Acesso Mudou no Meio do Caminho. Tente de Novo.',
} as const;

export type AvisoDoGoogle = keyof typeof AVISOS_DO_GOOGLE;

export const ehAvisoDoGoogle = (v: unknown): v is AvisoDoGoogle => typeof v === 'string' && Object.hasOwn(AVISOS_DO_GOOGLE, v);

/** Os avisos que são de sucesso (os outros são recusas ou erros). */
export const AVISOS_DE_SUCESSO: readonly AvisoDoGoogle[] = ['conectado'];

/** A página onde quem entrou pelo Google pela primeira vez confirma o nome e o telefone (vira cliente). */
export const PAGINA_COMPLETAR_CADASTRO = '/completar-cadastro';
