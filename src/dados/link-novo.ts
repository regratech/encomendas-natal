import { nomeDaLojaNoCaminho, semPrefixoDaLoja } from '@/dominio/endereco-da-loja';

/**
 * O nome e o link (pedido da dona de 06/11/2026): quando o nome do buffet muda, o link muda junto e o antigo continua
 * levando ao novo por 5 dias. Quem abre o link antigo vai para a mesma página no link novo (`/velho/sacola` vira
 * `/novo/sacola`), com o que o navegador guardou só daquela loja (a sacola, as últimas cores) levado junto. As sessões
 * o servidor já levou (os cookies).
 */

/** A confirmação antes de salvar um nome que muda o link (`endereco`: o link novo; mostrado sem o `https://`). */
export const textoDoLinkNovo = (endereco: string) =>
  `O link da vitrine vai mudar para ${endereco.replace(/^https?:\/\//, '')}. O link antigo continua levando para o novo por 5 dias.`;

/** A mesma página no link novo (`novo`: `/<nome>`), com a busca e o `#` de agora. */
export function caminhoNoLinkNovo(novo: string, onde: Pick<Location, 'pathname' | 'search' | 'hash'>): string {
  const resto = semPrefixoDaLoja(onde.pathname);
  return `${novo}${resto === '/' ? '' : resto}${onde.search}${onde.hash}`;
}

/**
 * As chaves só da loja antiga (`<chave>@<antigo>`) passam para a nova (o que a nova já tem fica) e saem da antiga: o
 * endereço antigo fica livre para outro buffet depois dos 5 dias, e a sacola dele não pode aparecer lá.
 */
export function levarChavesDaLoja(antigo: string, novo: string, guardado: Storage) {
  const fim = `@${antigo}`;
  const chaves: string[] = [];
  for (let i = 0; i < guardado.length; i++) {
    const k = guardado.key(i);
    if (k?.endsWith(fim)) chaves.push(k);
  }
  for (const k of chaves) {
    const nova = `${k.slice(0, -fim.length)}@${novo}`;
    const valor = guardado.getItem(k);
    if (valor !== null && guardado.getItem(nova) === null) guardado.setItem(nova, valor);
    guardado.removeItem(k);
  }
}

/**
 * Leva esta aba para o link novo (`novo`: `/<nome>`): as chaves da loja vão junto e a página abre de novo lá. `trocar`:
 * sem deixar o link antigo no "voltar" do navegador (quem abriu o link antigo); senão, como uma navegação comum.
 */
export function irParaOLinkNovo(novo: string, trocar = true) {
  const antigo = nomeDaLojaNoCaminho(location.pathname);
  if (`/${antigo}` === novo) return;
  try {
    if (antigo) levarChavesDaLoja(antigo, novo.slice(1), localStorage);
  } catch {
    // sem armazenamento: só a sacola e as cores guardadas ficam para trás
  }
  const destino = caminhoNoLinkNovo(novo, location);
  if (trocar) location.replace(destino);
  else location.assign(destino);
}
