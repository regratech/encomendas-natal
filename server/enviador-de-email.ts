/**
 * Os avisos do pedido ao cliente por e-mail (ligados em 29/10/2026, a pedido da dona: "quero e-mail de cliente também
 * para quando o pedido é atualizado"). Os textos e as regras dos avisos estão em `src/dominio/notificacoes.ts`; aqui só
 * o envio, pelo Resend (`carteiro-de-senha.ts`), com o nome do buffet no remetente.
 *
 *  - Sem `EMAIL_CHAVE_DA_API`, o `enviadorDesligado`: os avisos ficam guardados como pendentes ("Serviço de e-mail não
 *    configurado") e nada é tentado. O servidor do computador (`criarEnviadorDeEmail()`) nunca manda e-mail de verdade.
 *  - Um enviador por buffet (`criarEnviadoresResend`): o nome do buffet vem do catálogo dos buffets.
 */
import { REGRA_3 } from './buffets';
import { criarResend, htmlDoTexto } from './carteiro-de-senha';
import { enviadorDesligado, type EnviadorDeEmail } from '@/dominio/notificacoes';

/** O servidor do computador: nada sai. */
export function criarEnviadorDeEmail(): EnviadorDeEmail {
  return enviadorDesligado;
}

/** Um enviador do Resend para cada buffet, se a chave existir; senão, `undefined` (fica o desligado). */
export function criarEnviadoresResend(
  nomeDoBuffet: (buffetId: string) => Promise<string | undefined>,
  ambiente: NodeJS.ProcessEnv = process.env,
  buscar?: typeof fetch,
): ((buffetId: string) => EnviadorDeEmail) | undefined {
  const mandar = criarResend(ambiente, buscar);
  if (!mandar) return undefined;
  return (buffetId) => ({
    ligado: true,
    async enviar(mensagem) {
      if (!mensagem.para) return { enviado: false, motivo: 'Pedido sem e-mail do cliente' };
      const nome = (await nomeDoBuffet(buffetId).catch(() => undefined)) || (buffetId === REGRA_3 ? 'Regra 3' : 'Encomendas');
      await mandar({ nomeDoBuffet: nome, para: mensagem.para, assunto: mensagem.assunto, html: htmlDoTexto(nome, mensagem.texto), texto: mensagem.texto });
      return { enviado: true };
    },
  });
}
