/**
 * PENDENTE: as notificações por e-mail estão desligadas pela chave `NOTIFICACOES_POR_EMAIL_LIGADAS`
 * (`src/dominio/notificacoes.ts`); enquanto ela for `false`, nada é guardado e este enviador nem é chamado.
 *
 * ONDE O SERVIÇO DE E-MAIL SE ENCAIXA. Hoje o envio está desligado por decisão da dona: esta função devolve sempre o
 * `enviadorDesligado`, e as notificações ficam guardadas como pendentes ("Serviço De E-mail Não Configurado").
 *
 * Para ligar o envio, quando a dona escolher e contratar um serviço:
 *  1. Escolher o provedor (por exemplo Resend, Brevo, Amazon SES ou o SMTP de um e-mail do buffet).
 *  2. Ter um endereço de remetente (ex.: pedidos@dominio-do-buffet.com.br) num domínio verificado no provedor (SPF e
 *     DKIM), para as mensagens não caírem no spam.
 *  3. Guardar a chave de API do provedor SÓ no servidor, em variáveis de ambiente (nunca nos arquivos de `dados/` nem
 *     nas telas). Nomes reservados: EMAIL_PROVEDOR, EMAIL_CHAVE_DA_API, EMAIL_REMETENTE, EMAIL_NOME_DO_REMETENTE.
 *  4. Escrever aqui uma implementação de `EnviadorDeEmail` (`ligado: true`; `enviar` chama a API do provedor e só
 *     devolve `{ enviado: true }` quando o provedor aceitar a mensagem) e devolvê-la quando as variáveis existirem.
 * Nada mais muda: os repositórios já chamam o enviador para cada notificação nova e guardam `enviado` ou `falhou`.
 * As notificações que ficaram pendentes enquanto o envio esteve desligado NÃO são enviadas sozinhas ao ligar (seriam
 * avisos atrasados): a dona decide o que fazer com elas.
 */
import { enviadorDesligado, type EnviadorDeEmail } from '@/dominio/notificacoes';

export function criarEnviadorDeEmail(): EnviadorDeEmail {
  return enviadorDesligado;
}
