import type { Midia } from '@/dominio/produtos';
import { enderecoDaApi } from '@/dados/base-da-api';

/**
 * De onde a tela carrega a foto ou o vídeo: o arquivo recém-escolhido (ainda no rascunho) vem do próprio conteúdo; o
 * guardado vem do servidor, um arquivo por pedido (`/api/midia/:id`; na loja aberta pela barra, `/<nome>/api/midia/:id`),
 * para a lista de produtos continuar leve.
 */
export function enderecoDaMidia(m: Midia): string {
  return m.conteudo ?? enderecoDaApi(`/midia/${encodeURIComponent(m.id)}`);
}

/**
 * A versão pequena da foto, para a lista e os cartões da loja (26/10/2026): a miniatura guardada ou, nas fotos antigas
 * (sem ela), a própria foto.
 */
export function enderecoDaMiniatura(m: Midia): string {
  if (m.conteudoDaMiniatura) return m.conteudoDaMiniatura;
  return m.miniatura && !m.conteudo ? enderecoDaApi(`/midia/${encodeURIComponent(m.miniatura)}`) : enderecoDaMidia(m);
}
