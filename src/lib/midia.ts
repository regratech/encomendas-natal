import type { Midia } from '@/dominio/produtos';

/**
 * De onde a tela carrega a foto ou o vídeo: o arquivo recém-escolhido (ainda no rascunho) vem do próprio conteúdo; o
 * guardado vem do servidor, um arquivo por pedido (`/api/midia/:id`), para a lista de produtos continuar leve.
 */
export function enderecoDaMidia(m: Midia): string {
  return m.conteudo ?? `/api/midia/${encodeURIComponent(m.id)}`;
}
