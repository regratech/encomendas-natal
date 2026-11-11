/**
 * Os e-mails de senha pelo Resend (pedido da dona de 29/10/2026): "Esqueci minha senha" em qualquer buffet e o link que
 * a dona manda, na ficha do buffet, para o administrador criar a própria senha. O Supabase só gera o link (sem mandar
 * nada); quem manda é o servidor, com o nome do buffet no remetente.
 *
 *  - O remetente é `nao-responda@mail.regra3.com.br` (o domínio verificado no Resend da dona); `EMAIL_REMETENTE` troca.
 *  - A chave fica SÓ na variável `EMAIL_CHAVE_DA_API` (Vercel). Sem ela, nada muda: no Regra 3 o e-mail continua saindo
 *    pelo Supabase e nos outros buffets fica o aviso para falar com o administrador.
 */
import { buscarMedido } from './medicao';

export const REMETENTE_PADRAO = 'nao-responda@mail.regra3.com.br';

/** `troca`: a pessoa pediu ("Esqueci minha senha") ou a dona mandou para quem já entrou; `convite`: a primeira senha. */
export type TipoDoEmailDeSenha = 'troca' | 'convite';

export interface EmailDeSenha {
  para: string;
  nomeDoBuffet: string;
  link: string;
  tipo: TipoDoEmailDeSenha;
}

export interface CarteiroDeSenha {
  enviar(email: EmailDeSenha): Promise<void>;
}

// padrão-dos-textos: manter (nomes das fontes no estilo do e-mail)
const FONTES = 'Arial,Helvetica,sans-serif';
const SAUDACAO = 'Olá,';

const escapar = (v: string) => v.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** O assunto e as frases de cada e-mail (os textos que a dona aprovou). */
export function textosDoEmail({ nomeDoBuffet, tipo }: Pick<EmailDeSenha, 'nomeDoBuffet' | 'tipo'>) {
  if (tipo === 'convite')
    return {
      assunto: `Seu acesso à loja ${nomeDoBuffet}`,
      frase: `Seu acesso de administrador da loja ${nomeDoBuffet} está pronto. Para entrar, crie a sua senha.`,
      botao: 'Criar minha senha',
      rodape: 'O link pode ser usado uma única vez. Se ele expirar, use "Esqueci minha senha" na página de entrar.',
    };
  return {
    assunto: `Crie sua nova senha na loja ${nomeDoBuffet}`,
    frase: `Recebemos um pedido para trocar a senha da sua conta na loja ${nomeDoBuffet}.`,
    botao: 'Criar nova senha',
    rodape: 'O link pode ser usado uma única vez. Se você não pediu a troca, ignore este e-mail: sua senha continua a mesma.',
  };
}

export function montarEmail(email: EmailDeSenha): { assunto: string; html: string; texto: string } {
  const t = textosDoEmail(email);
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:24px;background:#f5f5f4;font-family:${FONTES};color:#1c1917">
<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px">
<p style="margin:0 0 8px;font-size:18px;font-weight:bold">${escapar(email.nomeDoBuffet)}</p>
<p style="margin:0 0 24px;font-size:15px;line-height:1.5">${SAUDACAO}<br><br>${escapar(t.frase)}</p>
<p style="margin:0 0 24px"><a href="${escapar(email.link)}" style="display:inline-block;background:#1c1917;color:#ffffff;text-decoration:none;font-size:15px;font-weight:bold;padding:12px 20px;border-radius:8px">${escapar(t.botao)}</a></p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#57534e">${escapar(t.rodape)}</p>
</div></body></html>`;
  const texto = `${SAUDACAO}\n\n${t.frase}\n\n${t.botao}: ${email.link}\n\n${t.rodape}\n`;
  return { assunto: t.assunto, html, texto };
}

/** Um e-mail pronto para o Resend (o de senha e os avisos do pedido ao cliente). */
export interface EmailParaOResend {
  nomeDoBuffet: string;
  para: string;
  assunto: string;
  html: string;
  texto: string;
}

/** Quem manda pelo Resend, se a chave existir: o remetente leva o nome do buffet. */
export function criarResend(ambiente: NodeJS.ProcessEnv = process.env, buscar: typeof fetch = buscarMedido): ((email: EmailParaOResend) => Promise<void>) | undefined {
  const chave = ambiente.EMAIL_CHAVE_DA_API?.trim();
  if (!chave) return undefined;
  const remetente = ambiente.EMAIL_REMETENTE?.trim() || REMETENTE_PADRAO;
  return async (email) => {
    // o nome do buffet no remetente, sem os caracteres que quebram o endereço
    const nome = email.nomeDoBuffet.replace(/["<>\r\n]/g, '').trim() || 'Encomendas';
    const resposta = await buscar('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: `${nome} <${remetente}>`, to: [email.para], subject: email.assunto, html: email.html, text: email.texto }),
    });
    if (!resposta.ok) throw new Error(`Resend recusou o e-mail (${resposta.status}): ${(await resposta.text().catch(() => '')).slice(0, 200)}`);
  };
}

/** O carteiro do Resend, se a chave existir. */
export function criarCarteiroResend(ambiente: NodeJS.ProcessEnv = process.env, buscar: typeof fetch = buscarMedido): CarteiroDeSenha | undefined {
  const mandar = criarResend(ambiente, buscar);
  return mandar && { enviar: async (email) => mandar({ nomeDoBuffet: email.nomeDoBuffet, para: email.para, ...montarEmail(email) }) };
}

/**
 * O texto de um aviso (parágrafos separados por linha em branco) no mesmo cartão do e-mail de senha. `botao`: um link
 * com o mesmo botão do e-mail de senha, no fim (o "Abrir pedido" do e-mail de pedido novo ao administrador).
 */
export function htmlDoTexto(nomeDoBuffet: string, texto: string, botao?: { rotulo: string; link: string }): string {
  const paragrafos = texto
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.5">${escapar(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
  const comBotao = botao
    ? `<p style="margin:8px 0 0"><a href="${escapar(botao.link)}" style="display:inline-block;background:#1c1917;color:#ffffff;text-decoration:none;font-size:15px;font-weight:bold;padding:12px 20px;border-radius:8px">${escapar(botao.rotulo)}</a></p>`
    : '';
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:24px;background:#f5f5f4;font-family:${FONTES};color:#1c1917">
<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px">
<p style="margin:0 0 16px;font-size:18px;font-weight:bold">${escapar(nomeDoBuffet)}</p>
${paragrafos}${comBotao}</div></body></html>`;
}
