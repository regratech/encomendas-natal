import { LADO_DA_MINIATURA, LADO_MAXIMO_DA_FOTO } from '@/dominio/produtos';
import { lerComoDataUrl } from './ler-arquivo';

/** A qualidade das fotos reduzidas (WebP ou, no navegador que não gera WebP, JPEG). */
export const QUALIDADE_DA_FOTO = 0.82;

/** A foto pronta para enviar: a grande (até `LADO_MAXIMO_DA_FOTO` px) e, quando deu, a pequena da lista da loja. */
export interface FotoPronta {
  tipo: string;
  conteudo: string;
  tamanho: number;
  miniatura?: string;
}

/** O tamanho final (px) para caber em `lado` no lado maior, sem aumentar. */
export function medidasReduzidas(largura: number, altura: number, lado: number): { largura: number; altura: number } {
  const escala = Math.min(1, lado / Math.max(largura, altura));
  return { largura: Math.max(1, Math.round(largura * escala)), altura: Math.max(1, Math.round(altura * escala)) };
}

/** A largura máxima das fotos do banner da vitrine (10/11/2026): a faixa é larga, então o limite é pela largura. */
export const LARGURA_MAXIMA_DA_FOTO_DO_BANNER = 2400;

/** O tamanho final (px) para caber em `maxima` de largura, mantendo a proporção, sem aumentar. */
export function medidasPelaLargura(largura: number, altura: number, maxima: number): { largura: number; altura: number } {
  const escala = Math.min(1, maxima / largura);
  return { largura: Math.max(1, Math.round(largura * escala)), altura: Math.max(1, Math.round(altura * escala)) };
}

/** A imagem desenhada no tamanho pedido, em WebP (ou JPEG, se o navegador não gerar WebP); `null` se não der. */
async function redesenhar(imagem: ImageBitmap, lado: number, medir: typeof medidasReduzidas = medidasReduzidas): Promise<Blob | null> {
  const { largura, altura } = medir(imagem.width, imagem.height, lado);
  const tela = document.createElement('canvas');
  tela.width = largura;
  tela.height = altura;
  const ctx = tela.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(imagem, 0, 0, largura, altura);
  const gerar = (tipo: string) => new Promise<Blob | null>((resolver) => tela.toBlob(resolver, tipo, QUALIDADE_DA_FOTO));
  const webp = await gerar('image/webp');
  if (webp?.type === 'image/webp') return webp;
  // sem WebP (Safari antigo): JPEG, com fundo branco no lugar da transparência
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, largura, altura);
  const jpeg = await gerar('image/jpeg');
  return jpeg?.type === 'image/jpeg' ? jpeg : null;
}

/**
 * Prepara a foto escolhida no cadastro do produto (26/10/2026): reduz para no máximo `LADO_MAXIMO_DA_FOTO` px no lado
 * maior (WebP, qualidade 0,82) e faz a versão pequena da lista da loja. Fica com o arquivo original quando ele já é
 * menor que o reduzido, e sem versão pequena (só a grande, como antes) no navegador que não consegue desenhar a imagem.
 * O limite de 1 MB vale para o que vai ser enviado (quem confere é quem chama).
 */
export async function prepararFoto(arquivo: File): Promise<FotoPronta> {
  const original = async (): Promise<FotoPronta> => ({ tipo: arquivo.type, conteudo: await lerComoDataUrl(arquivo), tamanho: arquivo.size });
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return original();
  let imagem: ImageBitmap;
  try {
    imagem = await createImageBitmap(arquivo);
  } catch {
    return original();
  }
  try {
    const grande = await redesenhar(imagem, LADO_MAXIMO_DA_FOTO);
    const pequena = Math.max(imagem.width, imagem.height) > LADO_DA_MINIATURA ? await redesenhar(imagem, LADO_DA_MINIATURA) : null;
    const usarOriginal = !grande || (grande.size >= arquivo.size && Math.max(imagem.width, imagem.height) <= LADO_MAXIMO_DA_FOTO);
    const foto: FotoPronta = usarOriginal ? await original() : { tipo: grande.type, conteudo: await lerComoDataUrl(grande), tamanho: grande.size };
    return pequena ? { ...foto, miniatura: await lerComoDataUrl(pequena) } : foto;
  } catch {
    return original();
  } finally {
    imagem.close();
  }
}

/**
 * Prepara a foto escolhida para o banner da vitrine (10/11/2026), como as dos produtos: reduz para no máximo
 * `LARGURA_MAXIMA_DA_FOTO_DO_BANNER` px de largura (WebP, qualidade 0,82), sem versão pequena. Fica com o arquivo
 * original quando ele já é menor que o reduzido, ou no navegador que não consegue desenhar a imagem. O limite de 1 MB
 * vale para o que vai ser enviado (quem confere é quem chama). Vídeo não passa por aqui.
 */
export async function prepararFotoDoBanner(arquivo: File): Promise<FotoPronta> {
  const original = async (): Promise<FotoPronta> => ({ tipo: arquivo.type, conteudo: await lerComoDataUrl(arquivo), tamanho: arquivo.size });
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return original();
  let imagem: ImageBitmap;
  try {
    imagem = await createImageBitmap(arquivo);
  } catch {
    return original();
  }
  try {
    const reduzida = await redesenhar(imagem, LARGURA_MAXIMA_DA_FOTO_DO_BANNER, medidasPelaLargura);
    const usarOriginal = !reduzida || (reduzida.size >= arquivo.size && imagem.width <= LARGURA_MAXIMA_DA_FOTO_DO_BANNER);
    return usarOriginal ? await original() : { tipo: reduzida.type, conteudo: await lerComoDataUrl(reduzida), tamanho: reduzida.size };
  } catch {
    return original();
  } finally {
    imagem.close();
  }
}
