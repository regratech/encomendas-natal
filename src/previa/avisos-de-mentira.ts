/**
 * As respostas de mentira da caixa de entrada para a prévia local dos anexos dos avisos (11/11/2026): a loja com um
 * aviso que traz foto, vídeo, link e PDF; a administradora da plataforma com o "Novo aviso" (os envios de arquivo só
 * fingem subir) e os avisos enviados. As fotos saem de `src/previa/amostras/` (o `vite.previa.config.ts` serve
 * `/api/caixa-de-entrada/anexos/<aviso>/<arquivo>.svg`). Só na prévia: nada é gravado e nada vai para o build.
 */
import type { AvisoDaPlataforma } from '@/dominio/caixa-de-entrada';

const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'Content-Type': 'application/json' } });

const COM_ANEXOS: AvisoDaPlataforma = {
  id: 'aviso-1',
  tipo: 'aviso',
  titulo: 'Fotos novas para o Natal',
  texto: 'Separamos fotos das mesas de Natal, um vídeo curto da montagem e o catálogo em PDF. Use à vontade na sua vitrine.',
  em: '2026-11-11T13:00:00.000Z',
  anexos: [
    { id: 'foto-1.svg', tipo: 'foto', mime: 'image/svg+xml', tamanho: 1, nome: 'Mesa de Natal' },
    { id: 'foto-2.svg', tipo: 'foto', mime: 'image/svg+xml', tamanho: 1, nome: 'Panetones' },
    { id: 'foto-3.svg', tipo: 'foto', mime: 'image/svg+xml', tamanho: 1, nome: 'Ceia' },
    { id: 'video-1', tipo: 'video', mime: 'video/mp4', tamanho: 1, nome: 'Montagem da mesa' },
    { id: 'link-1', tipo: 'link', url: 'https://festasalva.com.br/natal', nome: 'Ver o catálogo no site' },
    { id: 'catalogo-1', tipo: 'arquivo', mime: 'application/pdf', tamanho: 1, nome: 'Catálogo de Natal.pdf' },
  ],
};
const SEM_ANEXOS: AvisoDaPlataforma = { id: 'aviso-2', tipo: 'aviso', titulo: 'Horário de atendimento no feriado', texto: 'No dia 15 o suporte atende das 9h às 13h.', em: '2026-11-10T12:00:00.000Z' };

/** Troca o `fetch` da página: a caixa, os avisos da plataforma e o envio de arquivos respondem com os dados de exemplo. */
export function avisosDeMentira(regra3: boolean) {
  const enviados = [{ ...COM_ANEXOS, para: ['b1', 'b2'], destinatarios: ['Doces da Ana', 'Buffet Alegria'] }, { ...SEM_ANEXOS, paraTodos: true }];
  const original = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (entrada: RequestInfo | URL, opcoes: RequestInit = {}) => {
    const endereco = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.pathname + entrada.search : entrada.url;
    const caminho = endereco.split('?')[0];
    const corpo = typeof opcoes.body === 'string' ? JSON.parse(opcoes.body) : {};
    if (caminho === '/api/caixa-de-entrada')
      return json({ festaSalva: regra3 ? [] : [COM_ANEXOS, SEM_ANEXOS].map((a, i) => ({ ...a, lida: i > 0 })), meuBuffet: [], naoLidas: regra3 ? 0 : 1, ...(regra3 && { regra3: true }) });
    if (caminho === '/api/caixa-de-entrada/lidas') return json({ ok: true });
    if (caminho === '/api/plataforma/novidades') return json({ entradas: [], sistema: [] });
    if (caminho === '/api/plataforma/destinatarios')
      return json({ buffets: [{ id: 'b1', nome: 'Doces da Ana' }, { id: 'b2', nome: 'Buffet Alegria' }, { id: 'b3', nome: 'Casa do Bolo' }] });
    if (caminho === '/api/plataforma/avisos') {
      if (opcoes.method !== 'POST') return json({ avisos: enviados });
      const aviso = { id: globalThis.crypto.randomUUID(), tipo: 'aviso', titulo: corpo.titulo, texto: corpo.texto, em: new Date().toISOString(), paraTodos: !corpo.para, anexos: [] };
      enviados.unshift(aviso);
      return json({ aviso });
    }
    // o envio de arquivos: finge que subiu
    if (caminho === '/api/envios') return json({ referencia: `envio:${globalThis.crypto.randomUUID()}`, metodo: 'PUT', url: '/api/envios/previa' });
    if (caminho.startsWith('/api/envios/')) return new Response(null, { status: 204 });
    return original(entrada, opcoes);
  };
}
