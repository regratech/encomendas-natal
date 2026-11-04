/**
 * Entrar geral na raiz (pedido da dona de 04/11/2026): a raiz do endereço principal não tem buffet, mas o ADM entra
 * nela (`/adm`) sem o nome depois da barra. O cookie `ens_raiz`, assinado pelo servidor, diz de qual buffet é a sessão do
 * ADM nos pedidos da raiz. Ele só escolhe o cofre: a sessão do ADM (`ens_adm_<vaga>`) ainda precisa valer NESTE buffet.
 *
 *  - Inventado, vencido, do Regra 3 (que abre em `/regra3`) ou de buffet que não está ativo: a raiz segue sem buffet.
 *  - Vai só para `/api` (os cookies da raiz nunca chegam às lojas com barra, que têm `/<nome>/api`).
 *  - Sair NÃO apaga o `ens_raiz` (as outras abas mantêm a sessão); ele vence junto com a sessão do ADM.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { setCookie } from 'hono/cookie';
import type { Context } from 'hono';
import { pedidoEmHttps } from './sessoes';

export const COOKIE_DA_RAIZ = 'ens_raiz';

export interface BuffetDaRaiz {
  /** O buffet da sessão do ADM na raiz. */
  buffetId: string;
  /** Até quando vale (ms). */
  ate: number;
}

const assinatura = (segredo: Uint8Array, dados: string) => createHmac('sha256', segredo).update(`raiz:${dados}`).digest('base64url');

export function assinarBuffetDaRaiz(segredo: Uint8Array, b: BuffetDaRaiz): string {
  const dados = Buffer.from(JSON.stringify([b.buffetId, b.ate]), 'utf8').toString('base64url');
  return `${dados}.${assinatura(segredo, dados)}`;
}

/** O cookie lido e conferido (assinatura e validade); `undefined`: não vale. */
export function lerBuffetDaRaiz(segredo: Uint8Array, valor: string | undefined, agora: number): BuffetDaRaiz | undefined {
  if (!valor || valor.length > 300) return undefined;
  const ponto = valor.lastIndexOf('.');
  if (ponto <= 0) return undefined;
  const dados = valor.slice(0, ponto);
  const recebida = Buffer.from(valor.slice(ponto + 1));
  const esperada = Buffer.from(assinatura(segredo, dados));
  if (recebida.length !== esperada.length || !timingSafeEqual(recebida, esperada)) return undefined;
  try {
    const [buffetId, ate] = JSON.parse(Buffer.from(dados, 'base64url').toString('utf8')) as unknown[];
    if (typeof buffetId !== 'string' || !buffetId || typeof ate !== 'number') return undefined;
    if (ate <= agora) return undefined;
    return { buffetId, ate };
  } catch {
    return undefined;
  }
}

/**
 * Grava o `ens_raiz` (só em `/api`); com "lembrar", fica até `ate` mesmo fechando o navegador. `agora`: o relógio do app
 * (o mesmo das sessões).
 */
export function gravarCookieDaRaiz(c: Context, segredo: Uint8Array, buffetId: string, ate: number, lembrar: boolean, agora: number): void {
  setCookie(c, COOKIE_DA_RAIZ, assinarBuffetDaRaiz(segredo, { buffetId, ate }), {
    httpOnly: true,
    sameSite: 'Strict',
    path: '/api',
    secure: pedidoEmHttps(c),
    ...(lembrar && { maxAge: Math.max(1, Math.ceil((ate - agora) / 1000)) }),
  });
}
