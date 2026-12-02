/**
 * Regra+ parte 6 (02/12/2026): Modelos festa salva e a Caixa de entrada. O membro de leitura lê pela ponte o mesmo que o
 * administrador recebe (a lista, o produto, a receita, as fotos, os avisos e os anexos) e não copia, não atualiza nem
 * marca nada como lido. As duas rotas de arquivo dizem o endereço assinado (`?endereco=1`), depois das mesmas conferências.
 */
import { describe, expect, it } from 'vitest';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { PREFIXO_DOS_ANEXOS, type AnexoDoAviso } from '@/dominio/anexos-do-aviso';
import { CHAVE_DOS_AVISOS_DA_PLATAFORMA, type AvisoDaPlataforma, type CaixaDeEntrada } from '@/dominio/caixa-de-entrada';
import type { Produto } from '@/dominio/produtos';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { BIBLIOTECA, configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { criarFonteSemEstado, type FonteDeDados } from './fonte-de-dados';
import { criarMembrosNaMemoria } from './membros';
import { CHAVE_RECEITAS_OFERECIDAS } from './plataforma';
import { criarConferidorNaMemoria, criarVinculosNaMemoria, type EntradaDoRegramais } from './regramais';

const LOJA_A = '00000000-0000-4000-8000-0000000000f1';
const LOJA_B = '00000000-0000-4000-8000-0000000000b2';
const BUFFETS = [
  { id: REGRA_3, subdominio: 'regra3', nome: 'Regra 3' },
  { id: LOJA_A, subdominio: 'fulano', nome: 'Loja A' },
  { id: LOJA_B, subdominio: 'outro', nome: 'Loja B' },
];
const API = 'https://menu.festasalva.com.br';
const DA_LOJA_A = 'https://fulano.exemplo.test';
const DA_LOJA_B = 'https://outro.exemplo.test';
const ORIGEM = 'https://regramais.exemplo.test';

const entrada = (e: Partial<EntradaDoRegramais> = {}): EntradaDoRegramais => ({
  usuarioId: 'u1',
  email: 'dona@a.test',
  donoId: 'd1',
  papel: 'dono',
  admin: false,
  temAba: true,
  bloqueado: null,
  ...e,
});
const TOKENS: Record<string, EntradaDoRegramais> = {
  'tk-dono': entrada(),
  'tk-leitura': entrada({ usuarioId: 'u2', papel: 'leitura' }),
};

const [P1, P2, P3] = PRODUTOS_DA_PLANILHA;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const PDF = new TextEncoder().encode('%PDF-1.4 arquivo de teste');
const emTexto = (mime: string, bytes: Uint8Array) => JSON.stringify(`data:${mime};base64,${Buffer.from(bytes).toString('base64')}`);

const aviso = (id: string, resto: Partial<AvisoDaPlataforma> = {}): AvisoDaPlataforma => ({
  id,
  tipo: 'aviso',
  titulo: `Aviso ${id}`,
  texto: 'Texto',
  em: '2026-12-01T12:00:00.000Z',
  ...resto,
});
const anexo = (id: string, tipo: 'foto' | 'arquivo'): AnexoDoAviso =>
  tipo === 'foto' ? { id, tipo, mime: 'image/png', tamanho: PNG.length } : { id, tipo, mime: 'application/pdf', tamanho: PDF.length, nome: 'Catálogo.pdf' };
const AVISOS: AvisoDaPlataforma[] = [
  aviso('para-todos', { anexos: [anexo('anexo-foto', 'foto'), anexo('anexo-pdf', 'arquivo'), { id: 'anexo-link', tipo: 'link', url: 'https://exemplo.com/' }] }),
  aviso('so-da-a', { para: [LOJA_A], acao: { tipo: 'atualizar-modelo', item: 'produto', id: P1.id, nome: P1.nome } }),
  aviso('so-da-b', { para: [LOJA_B], anexos: [anexo('anexo-da-b', 'foto')] }),
];

/** `assinado`: a fonte dá o endereço assinado do arquivo (como na Vercel); sem ele, o arquivo sai pela própria API. */
async function montar(assinado?: (buffetId: string, chave: string) => string | undefined) {
  const bancos = criarBancosNaMemoria();
  const biblioteca = bancos.armazenamentoDe(BIBLIOTECA);
  // P1 com uma foto; P2 fora da vitrine (não é oferecido)
  const produtos: Produto[] = PRODUTOS_DA_PLANILHA.map((p) =>
    p.id === P1.id
      ? { ...p, fotos: [{ id: 'foto-p1', tipo: 'image/png' }] }
      : p.id === P2.id
        ? { ...p, disponibilidade: 'oculto', fotos: [{ id: 'foto-p2', tipo: 'image/png' }] }
        : p,
  );
  biblioteca.setItem('encomendas:produtos', JSON.stringify(produtos));
  biblioteca.setItem('encomendas:descricoes-semeadas', 'true');
  biblioteca.setItem('encomendas:produto-midia:foto-p1', emTexto('image/png', PNG));
  biblioteca.setItem('encomendas:produto-midia:foto-p2', emTexto('image/png', PNG));
  biblioteca.setItem(CHAVE_RECEITAS_OFERECIDAS, JSON.stringify([P3.receitaId]));
  const regra3 = bancos.armazenamentoDe(REGRA_3);
  regra3.setItem(CHAVE_DOS_AVISOS_DA_PLATAFORMA, JSON.stringify(AVISOS));
  regra3.setItem(`${PREFIXO_DOS_ANEXOS}anexo-foto`, emTexto('image/png', PNG));
  regra3.setItem(`${PREFIXO_DOS_ANEXOS}anexo-pdf`, emTexto('application/pdf', PDF));
  regra3.setItem(`${PREFIXO_DOS_ANEXOS}anexo-da-b`, emTexto('image/png', PNG));

  const naMemoria = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  const assinados: [string, string][] = [];
  const fonte: FonteDeDados = assinado
    ? {
        ...naMemoria,
        enderecoDoArquivo: async (buffetId, chave) => {
          assinados.push([buffetId, chave]);
          return assinado(buffetId, chave);
        },
      }
    : naMemoria;
  const vinculos = criarVinculosNaMemoria({ lojas: BUFFETS.map((b) => b.id), administradoras: [] });
  await vinculos.ligar('d1', LOJA_A);
  const app = criarApp(fonte, {
    autenticacao: criarAutenticacaoFalsa().servico,
    membros: criarMembrosNaMemoria(),
    buffets: { catalogo: criarCatalogoNaMemoria(BUFFETS), configuracao: configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' }) },
    regramais: { conferidor: criarConferidorNaMemoria(TOKENS), vinculos, origens: [ORIGEM] },
  });
  const ler = async (token: string | undefined, caminho: string, base = API) =>
    app.request(`${base}${caminho}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const postar = async (token: string, caminho: string, corpo: unknown, base = API) =>
    app.request(`${base}${caminho}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  /** Tudo o que está guardado numa loja (para conferir que nada mudou). */
  const guardado = (buffet: string) => {
    const arm = bancos.armazenamentoDe(buffet);
    const chaves = Array.from({ length: arm.length }, (_, i) => arm.key(i) ?? '').sort();
    return chaves.map((chave) => [chave, arm.getItem(chave)]);
  };
  return { ler, postar, guardado, assinados };
}

const json = async <T>(r: Response | Promise<Response>) => (await (await r).json()) as T;
type Modelos = { produtos: { id: string; noBuffet: boolean }[]; receitas: { id: string; noBuffet: boolean }[] };
const FOTO = `/api/nossos-modelos/midia/${encodeURIComponent(P1.id)}/foto-p1`;
const ANEXO = '/api/caixa-de-entrada/anexos/para-todos/anexo-foto';
const ANEXO_DA_B = '/api/caixa-de-entrada/anexos/so-da-b/anexo-da-b';
const LEITURAS = [
  '/api/nossos-modelos',
  `/api/nossos-modelos/produtos/${encodeURIComponent(P1.id)}`,
  `/api/nossos-modelos/receitas/${encodeURIComponent(P3.receitaId!)}`,
  FOTO,
  '/api/caixa-de-entrada',
  ANEXO,
];

describe('Modelos festa salva e Caixa de entrada no Regra+: leitura', () => {
  it('leitura lê os seis iguais ao ADM, sem gravar nada', async () => {
    const { ler, guardado } = await montar();
    const antes = [LOJA_A, LOJA_B, REGRA_3, BIBLIOTECA].map(guardado);
    expect(antes[3].length).toBeGreaterThan(0);
    for (const caminho of [...LEITURAS, '/api/caixa-de-entrada/anexos/para-todos/anexo-pdf']) {
      const adm = await ler('tk-dono', caminho);
      const leitura = await ler('tk-leitura', caminho);
      expect([caminho, adm.status, leitura.status]).toEqual([caminho, 200, 200]);
      for (const cabecalho of ['Content-Type', 'Cache-Control', 'Content-Disposition']) expect(leitura.headers.get(cabecalho)).toBe(adm.headers.get(cabecalho));
      const bytes = new Uint8Array(await leitura.arrayBuffer());
      expect(bytes.length).toBeGreaterThan(0);
      expect(bytes).toEqual(new Uint8Array(await adm.arrayBuffer()));
    }
    expect([LOJA_A, LOJA_B, REGRA_3, BIBLIOTECA].map(guardado)).toEqual(antes);
    // as listas não vieram vazias, e só com o que é da loja do vínculo
    const modelos = await json<Modelos>(ler('tk-leitura', '/api/nossos-modelos'));
    expect(modelos.produtos.length).toBeGreaterThan(0);
    expect(modelos.receitas.map((r) => r.id)).toEqual([P3.receitaId]);
    const caixa = await json<CaixaDeEntrada>(ler('tk-leitura', '/api/caixa-de-entrada'));
    expect(caixa.festaSalva.map((a) => a.id).sort()).toEqual(['para-todos', 'so-da-a']);
    expect(caixa.naoLidas).toBe(2);
  });

  it('o endereço de outra loja não muda a loja da leitura: vale a do vínculo', async () => {
    const { ler } = await montar();
    const caixa = await json<CaixaDeEntrada>(ler('tk-leitura', '/api/caixa-de-entrada', DA_LOJA_B));
    expect(caixa.festaSalva.map((a) => a.id).sort()).toEqual(['para-todos', 'so-da-a']);
    expect((await ler('tk-leitura', ANEXO_DA_B, DA_LOJA_B)).status).toBe(404);
  });

  it('leitura não copia, não exclui, não atualiza e não marca como lido', async () => {
    const { ler, postar, guardado } = await montar();
    // a loja já tem um produto copiado: excluir e atualizar teriam o que fazer
    expect((await postar('tk-dono', '/api/produtos-festasalva/importar', { ids: [P1.id] })).status).toBe(200);
    const antes = [LOJA_A, LOJA_B, REGRA_3, BIBLIOTECA].map(guardado);
    const gravacoes: [string, unknown][] = [
      ['/api/produtos-festasalva/importar', { ids: [P3.id] }],
      ['/api/produtos-festasalva/excluir', { ids: [P1.id] }],
      ['/api/nossos-modelos/receitas/copiar', { ids: [P3.receitaId] }],
      ['/api/caixa-de-entrada/lidas', { todas: true }],
      ['/api/caixa-de-entrada/lidas', { ids: ['para-todos'] }],
      ['/api/caixa-de-entrada/atualizar', { id: 'so-da-a' }],
      ['/api/caixa-de-entrada/copiar', { id: 'so-da-a' }],
      // a gestão dos modelos continua só da plataforma
      ['/api/nossos-modelos/receitas/oferecer', { id: P3.receitaId, oferecida: false }],
      ['/api/nossos-modelos/natal', { id: P1.id, natal: false }],
      ['/api/nossos-modelos/eventos', { nome: 'Páscoa' }],
    ];
    for (const [caminho, corpo] of gravacoes) {
      const r = await postar('tk-leitura', caminho, corpo);
      expect([caminho, r.status]).toEqual([caminho, 403]);
      expect(await json<{ acesso?: boolean }>(r)).toMatchObject({ acesso: true });
    }
    expect([LOJA_A, LOJA_B, REGRA_3, BIBLIOTECA].map(guardado)).toEqual(antes);
    // a lista antiga de "Produtos Festa salva" não é destas telas: segue só do administrador
    expect((await ler('tk-leitura', '/api/produtos-festasalva')).status).toBe(403);
  });

  it('quem não entrou continua recusado, também com ?endereco=1', async () => {
    const { ler, assinados } = await montar(() => 'https://assinado.test/arquivo');
    for (const caminho of [...LEITURAS, `${FOTO}?endereco=1`, `${ANEXO}?endereco=1`]) {
      expect([caminho, (await ler(undefined, caminho, DA_LOJA_A)).status]).toEqual([caminho, 401]);
    }
    expect(assinados).toEqual([]);
  });
});

describe('Modelos festa salva e Caixa de entrada no Regra+: o ADM pela ponte', () => {
  it('copia um produto e marca como lido na loja do vínculo, nunca em outra', async () => {
    const { ler, postar, guardado } = await montar();
    const outras = [LOJA_B, REGRA_3, BIBLIOTECA].map(guardado);
    // pelo endereço da outra loja, de propósito
    expect((await postar('tk-dono', '/api/produtos-festasalva/importar', { ids: [P1.id] }, DA_LOJA_B)).status).toBe(200);
    expect((await postar('tk-dono', '/api/caixa-de-entrada/lidas', { ids: ['para-todos', 'so-da-b'] }, DA_LOJA_B)).status).toBe(200);
    const modelos = await json<Modelos>(ler('tk-dono', '/api/nossos-modelos'));
    expect(modelos.produtos.filter((p) => p.noBuffet).map((p) => p.id)).toEqual([P1.id]);
    const caixa = await json<CaixaDeEntrada>(ler('tk-dono', '/api/caixa-de-entrada'));
    expect(caixa.festaSalva.filter((a) => a.lida).map((a) => a.id)).toEqual(['para-todos']);
    expect([LOJA_B, REGRA_3, BIBLIOTECA].map(guardado)).toEqual(outras);
  });
});

describe('o endereço assinado dos arquivos (?endereco=1)', () => {
  it('com endereço assinado: responde a url, sem guardar; sem o parâmetro, redireciona como antes', async () => {
    const { ler, assinados } = await montar((buffetId, chave) => `https://assinado.test/${buffetId}/${chave}`);
    const casos = [
      { caminho: FOTO, dono: BIBLIOTECA, chave: 'encomendas:produto-midia:foto-p1' },
      { caminho: ANEXO, dono: REGRA_3, chave: `${PREFIXO_DOS_ANEXOS}anexo-foto` },
    ];
    for (const { caminho, dono, chave } of casos) {
      const url = `https://assinado.test/${dono}/${chave}`;
      for (const token of ['tk-dono', 'tk-leitura']) {
        const r = await ler(token, `${caminho}?endereco=1`);
        expect(r.status).toBe(200);
        expect(r.headers.get('Cache-Control')).toBe('private, no-store');
        expect(await json(r)).toEqual({ url });
        const antes = await ler(token, caminho);
        expect([antes.status, antes.headers.get('Location'), antes.headers.get('Cache-Control')]).toEqual([302, url, 'private, max-age=300']);
      }
    }
    expect(assinados).toHaveLength(8);
  });

  it('sem endereço assinado: url null; outro valor do parâmetro não muda nada', async () => {
    const { ler } = await montar();
    for (const caminho of [FOTO, ANEXO]) {
      const r = await ler('tk-leitura', `${caminho}?endereco=1`);
      expect(r.status).toBe(200);
      expect(r.headers.get('Cache-Control')).toBe('private, no-store');
      expect(await json(r)).toEqual({ url: null });
      const outro = await ler('tk-leitura', `${caminho}?endereco=0`);
      expect([outro.status, outro.headers.get('Content-Type')]).toEqual([200, 'image/png']);
    }
  });

  it('aviso para outra loja, link, foto de outro produto e produto não oferecido: 404, e nenhum endereço é assinado', async () => {
    const recusados = [
      ANEXO_DA_B,
      '/api/caixa-de-entrada/anexos/para-todos/anexo-da-b',
      '/api/caixa-de-entrada/anexos/para-todos/anexo-link',
      `/api/nossos-modelos/midia/${encodeURIComponent(P1.id)}/foto-p2`,
      `/api/nossos-modelos/midia/${encodeURIComponent(P2.id)}/foto-p2`,
    ];
    for (const assinado of [undefined, () => 'https://assinado.test/arquivo']) {
      const { ler, assinados } = await montar(assinado);
      for (const token of ['tk-dono', 'tk-leitura'])
        for (const caminho of recusados)
          for (const sufixo of ['', '?endereco=1']) expect([caminho + sufixo, (await ler(token, caminho + sufixo)).status]).toEqual([caminho + sufixo, 404]);
      expect(assinados).toEqual([]);
    }
  });

  it('o arquivo que não está mais no Storage: 404 também com ?endereco=1', async () => {
    const { ler } = await montar(() => undefined);
    for (const caminho of [FOTO, ANEXO]) for (const sufixo of ['', '?endereco=1']) expect((await ler('tk-leitura', caminho + sufixo)).status).toBe(404);
  });
});
