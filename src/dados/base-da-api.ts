import { nomeDaLojaNoCaminho, prefixoDaLoja } from '@/dominio/endereco-da-loja';

/**
 * A API da loja aberta nesta aba (pedido da dona de 03/11/2026): cada buffet abre em `<endereço principal>/<nome>`, e as
 * telas dele pedem tudo em `/<nome>/api/...` (o servidor acha o buffet pelo nome). No Regra 3, nas páginas do sistema e
 * fora do navegador (o servidor), a de sempre: `/api`. Toda tela pede a API por aqui, nunca por um `/api` fixo.
 */
const caminhoDaAba = (): string => globalThis.location?.pathname ?? '';

/** `'/api'` ou `'/<nome>/api'`, pelo endereço desta aba. */
export function baseDaApi(): string {
  return `${prefixoDaLoja(caminhoDaAba())}/api`;
}

/** Um caminho da API na loja desta aba: `enderecoDaApi('/midia/x')` → `'/fulano/api/midia/x'`. */
export function enderecoDaApi(caminho: string): string {
  return `${baseDaApi()}${caminho}`;
}

/**
 * Um endereço `/api/...` que o servidor mandou (foto, comprovante, envio de arquivo: ele não sabe por qual endereço a
 * tela abriu) passa a ser o da API da loja desta aba. Os outros endereços ficam como estão.
 */
export function naApiDestaLoja(endereco: string): string {
  return endereco.startsWith('/api/') ? enderecoDaApi(endereco.slice('/api'.length)) : endereco;
}

/**
 * Uma chave do navegador (sacola, últimas cores) só desta loja: dentro de uma loja, com `@<nome>` no fim; no Regra 3, a
 * chave de hoje (nada guardado antes se perde). Assim a sacola e as cores de uma loja não aparecem em outra.
 */
export function chaveDaLoja(chave: string): string {
  const nome = nomeDaLojaNoCaminho(caminhoDaAba());
  return nome ? `${chave}@${nome}` : chave;
}
