/**
 * A prévia da vitrine viva (11/11/2026): os produtos da semente com as fotos de exemplo (`src/previa/amostras/`), três
 * em destaque e um ícone em cada categoria. Só na memória da prévia; nada vai para `dados/` nem para o Supabase.
 */
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import type { IconesDasCategorias } from '@/dominio/icones-das-categorias';
import type { ModoDeExibicao } from '@/dominio/vitrine-publica';

const FOTOS = ['foto-1.svg', 'foto-2.svg', 'foto-3.svg'];
const ICONES: IconesDasCategorias = { Tortas: 'fatia-de-bolo', Saladas: 'salada', 'Pratos Principais': 'carne', Acompanhamentos: 'sopa', Sobremesas: 'sorvete' };

export function vitrineVivaDeMentira(guardado: Storage, modo: ModoDeExibicao) {
  const produtos = PRODUTOS_DA_PLANILHA.map((p, i) => ({
    ...p,
    // quase todos com foto; um sem, para ver o espaço neutro
    ...(i !== 4 && { fotos: [{ id: FOTOS[i % FOTOS.length], tipo: 'image/svg+xml' }] }),
    ...([1, 6, 10].includes(i) && { destaqueNaVitrine: true }),
  }));
  guardado.setItem('encomendas:produtos', JSON.stringify(produtos));
  guardado.setItem('encomendas:icones-das-categorias', JSON.stringify(ICONES));
  const configuracao = JSON.parse(guardado.getItem('encomendas:configuracao') ?? '{}') as Record<string, unknown>;
  guardado.setItem('encomendas:configuracao', JSON.stringify({ ...configuracao, modoDaVitrine: { computador: modo, celular: modo } }));
}
