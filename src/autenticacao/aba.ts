/**
 * A vaga desta aba (16/10/2026): cada aba do navegador tem a sua, guardada no `sessionStorage` da aba, e manda em todo
 * pedido ao servidor (`CABECALHO_DA_ABA`). As sessões são da vaga: a dona abre várias contas (de entregador, da
 * cozinha…) no mesmo navegador, uma por aba, e entrar ou sair numa aba não mexe nas outras.
 *
 * A aba duplicada pelo navegador ("Duplicar") copia o `sessionStorage` e nasceria com a MESMA vaga da original: ao
 * abrir, a aba pergunta pelo `BroadcastChannel` se outra aba já usa a vaga dela; se sim, ela ganha uma vaga nova (e
 * passa a usar as mesmas sessões da original, `prepararAba`), e entrar com outra conta nela não mexe na original.
 */
import { baseDaApi } from '@/dados/base-da-api';

const CHAVE = 'encomendas:aba';
const CANAL = 'encomendas:abas';
const VAGA_VALIDA = /^[A-Za-z0-9_-]{8,24}$/;

let vaga: string | undefined;

function sortear(): string {
  const bytes = new Uint8Array(9);
  globalThis.crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function guardada(): Storage | undefined {
  try {
    return globalThis.sessionStorage ?? undefined;
  } catch {
    return undefined;
  }
}

function guardar(v: string): boolean {
  try {
    const s = guardada();
    s?.setItem(CHAVE, v);
    return !!s;
  } catch {
    return false; // sem sessionStorage (modo privado bloqueado): a vaga vale enquanto a página estiver aberta
  }
}

/** A vaga desta aba; `undefined` fora do navegador (o servidor e os testes dele usam a vaga padrão). */
export function abaAtual(): string | undefined {
  const s = guardada();
  if (!s) return undefined;
  let lida: string | null = null;
  try {
    lida = s.getItem(CHAVE);
  } catch {
    lida = null;
  }
  if (lida && VAGA_VALIDA.test(lida)) return (vaga = lida);
  // sem vaga guardada: uma nova (com o sessionStorage bloqueado, a mesma enquanto a página estiver aberta)
  const nova = sortear();
  if (guardar(nova)) return (vaga = nova);
  return (vaga ??= nova);
}

let preparo: Promise<string | undefined> | undefined;

/**
 * Confere uma vez, ao abrir, se outra aba aberta usa a mesma vaga (a aba duplicada). Se usa, esta aba ganha uma vaga
 * nova e a promessa devolve a vaga antiga (para usar as sessões dela); senão, `undefined`. Espera a resposta por pouco
 * tempo (`espera`, ms).
 */
export function prepararAba(espera = 150): Promise<string | undefined> {
  preparo ??= new Promise((resolver) => {
    const minha = abaAtual();
    let canal: BroadcastChannel | undefined;
    try {
      canal = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CANAL) : undefined;
    } catch {
      canal = undefined;
    }
    if (!minha || !canal) return resolver(undefined);
    // no Node (os testes), o canal não segura o processo aberto
    (canal as unknown as { unref?: () => void }).unref?.();
    const eu = sortear();
    let esperando = true;
    canal.onmessage = (evento: MessageEvent) => {
      const m = evento.data as { tipo?: string; aba?: string; de?: string; para?: string } | null;
      // outra aba perguntando pela vaga desta: "eu uso"
      if (m?.tipo === 'quem' && m.de !== eu && m.aba === vaga) canal!.postMessage({ tipo: 'eu', aba: m.aba, para: m.de });
      else if (m?.tipo === 'eu' && esperando && m.para === eu && m.aba === minha) {
        esperando = false;
        vaga = sortear();
        guardar(vaga);
        resolver(minha);
      }
    };
    canal.postMessage({ tipo: 'quem', aba: minha, de: eu });
    setTimeout(() => {
      if (!esperando) return;
      esperando = false;
      resolver(undefined);
    }, espera);
  });
  return preparo;
}

/**
 * "Sua vitrine › Abrir" dentro de outro buffet (09/11/2026): o endereço da vitrine leva a vaga da aba de origem neste
 * parâmetro, e a aba nova pede ao servidor para levar a entrada de lá (`entradaDaAbaDeOrigem`).
 */
export const PARAMETRO_DA_ENTRADA = 'entrada';

/** A vaga de origem no endereço desta aba, uma vez só: o parâmetro sai do endereço ao ser lido. */
export function entradaDaAbaDeOrigem(): string | undefined {
  try {
    const url = new URL(globalThis.location.href);
    const de = url.searchParams.get(PARAMETRO_DA_ENTRADA);
    if (de === null) return undefined;
    url.searchParams.delete(PARAMETRO_DA_ENTRADA);
    globalThis.history.replaceState(globalThis.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    return VAGA_VALIDA.test(de) ? de : undefined;
  } catch {
    return undefined;
  }
}

const CHAVE_DENTRO = 'encomendas:dentro-de-outro-buffet';

/**
 * Vários buffets, F4: esta aba entrou em outro buffet pela aba "Outros buffets" (a administradora da plataforma). Quem
 * decide é o servidor (o cookie da entrada é da vaga da aba); a tela só guarda, no `sessionStorage` desta aba, que está
 * dentro, para pôr a vaga nos endereços das fotos, dos vídeos e dos logos (o navegador os pede sem o cabeçalho da aba).
 */
export function marcarDentroDeOutroBuffet(dentro: boolean): void {
  try {
    const s = guardada();
    if (dentro) s?.setItem(CHAVE_DENTRO, '1');
    else s?.removeItem(CHAVE_DENTRO);
  } catch {
    // sem sessionStorage: os arquivos vêm sem a vaga (só as fotos ficam as do Regra 3)
  }
}

function dentroDeOutroBuffet(): boolean {
  try {
    return guardada()?.getItem(CHAVE_DENTRO) === '1';
  } catch {
    return false;
  }
}

/** Um endereço da API pedido pelo navegador (foto, vídeo, logo) com a vaga desta aba, quando ela está em outro buffet. */
export function comAbaNoEndereco(endereco: string): string {
  if (!endereco.startsWith(`${baseDaApi()}/`) || !dentroDeOutroBuffet()) return endereco;
  const aba = abaAtual();
  if (!aba) return endereco;
  return `${endereco}${endereco.includes('?') ? '&' : '?'}aba=${encodeURIComponent(aba)}`;
}
