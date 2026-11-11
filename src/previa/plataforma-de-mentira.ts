/**
 * As respostas de mentira das rotas da plataforma para a prévia local da Administração geral (11/11/2026): a lista das
 * lojas (o Regra 3 protegido, algumas ativas, uma suspensa e uma em exclusão), as novidades para compartilhar e o
 * "Voltar à administração geral". Só na prévia: nada é gravado e nada vai para o build.
 */
import type { BuffetDaLista } from '@/dados/plataforma';
import type { NovidadeDoRegra3 } from '@/dominio/novidades-do-regra3';
import { NOVIDADES_DO_SISTEMA } from '@/dominio/novidades-do-sistema';

const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'Content-Type': 'application/json' } });

const LOJAS: BuffetDaLista[] = [
  { id: 'regra3', nome: 'Regra 3', situacao: 'ativo', subdominios: ['regra3'], protegido: true },
  { id: 'b1', nome: 'Doces finos', situacao: 'ativo', subdominios: ['doces-finos'] },
  { id: 'b2', nome: 'Buffet alegria', situacao: 'ativo', subdominios: ['buffet-alegria'] },
  { id: 'b3', nome: 'Casa do bolo', situacao: 'ativo', subdominios: ['casa-do-bolo'] },
  { id: 'b4', nome: 'Sabor de casa', situacao: 'suspenso', subdominios: ['sabor-de-casa'] },
  // padrão-dos-textos: manter (o valor guardado no banco, sem acento)
  { id: 'b5', nome: 'Festa boa', situacao: 'em exclusao', subdominios: ['festa-boa'], apagarEm: '2026-11-14T17:00:00.000Z' },
];

const ENTRADAS: NovidadeDoRegra3[] = [
  { id: 'n1', tipo: 'produto-novo', item: 'produto', itemId: 'p1', nome: 'Torta de nozes', dia: '2026-11-11', em: '2026-11-11T12:00:00.000Z' },
  { id: 'n2', tipo: 'receita-alterada', item: 'receita', itemId: 'r1', nome: 'Panetone trufado', dia: '2026-11-10', em: '2026-11-10T15:00:00.000Z', mudou: ['passos'] },
  {
    id: 'n3',
    tipo: 'evento-novo',
    item: 'evento',
    itemId: 'pascoa',
    nome: 'Páscoa',
    dia: '2026-11-09',
    em: '2026-11-09T10:00:00.000Z',
    compartilhado: { em: '2026-11-09T11:00:00.000Z', buffets: 3, avisoId: 'x' },
  },
];

/** Troca o `fetch` da página: as rotas da plataforma respondem com os dados de exemplo; o resto segue como antes. */
export function plataformaDeMentira() {
  const original = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (entrada: RequestInfo | URL, opcoes: RequestInit = {}) => {
    const endereco = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.pathname + entrada.search : entrada.url;
    const caminho = endereco.split('?')[0];
    if (caminho === '/api/plataforma/buffets' && opcoes.method !== 'POST') return json({ buffets: LOJAS, dominio: null });
    if (caminho === '/api/plataforma/novidades') return json({ entradas: ENTRADAS, sistema: NOVIDADES_DO_SISTEMA.slice(0, 2) });
    // a volta fica na prévia (com as mesmas escolhas de cor e de forma, na Administração geral)
    if (caminho === '/api/plataforma/sair') {
      const busca = new URLSearchParams(window.location.search);
      busca.set('previa', 'geral');
      return json({ saiu: true, voltar: `/adm/geral/lojas?${busca}` });
    }
    if (caminho === '/api/plataforma/subdominio') return json({ disponivel: true });
    return original(entrada, opcoes);
  };
}
