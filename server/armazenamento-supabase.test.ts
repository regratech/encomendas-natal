import type { SupabaseClient } from '@supabase/supabase-js';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { criarAppDeTeste as criarApp } from '../testes/autenticacao-falsa';
import {
  abrirArmazenamentoSupabase,
  arquivoDoValor,
  caminhoDaChave,
  CHAVES_DE_ARQUIVO,
  chaveDoCaminho,
  configuracaoDoSupabase,
  criarPersistenciaSupabase,
  ehChaveDeArquivo,
  TIPO_DO_VALOR_EM_TEXTO,
  valorDoArquivo,
  type Arquivo,
  type Persistencia,
} from './armazenamento-supabase';
import { CHAVE_DA_CAPA_DO_BUFFET } from '@/dados/repositorios';
import { migrarParaSupabase } from './migrar-para-supabase';
import { REGRA_3 } from './buffets';

const PNG = `data:image/png;base64,${Buffer.from([137, 80, 78, 71, 1, 2, 3]).toString('base64')}`;
const MIDIA = 'encomendas:produto-midia:m1';
const COMPROVANTE = 'encomendas:comprovante:p1';

/** Uma persistência na memória que anota cada chamada e pode falhar nas próximas `falhar` chamadas de gravação. */
function persistenciaFalsa(inicial: { documentos?: Record<string, string>; arquivos?: Record<string, Arquivo> } = {}) {
  const documentos = new Map(Object.entries(inicial.documentos ?? {}));
  const arquivos = new Map(Object.entries(inicial.arquivos ?? {}));
  const chamadas: string[] = [];
  const estado = { falhar: 0 };
  const talvezFalhe = (nome: string) => {
    chamadas.push(nome);
    if (estado.falhar > 0) {
      estado.falhar--;
      throw new Error(`falha simulada em ${nome}`);
    }
  };
  const persistencia: Persistencia = {
    lerDocumentos: async () => [...documentos].map(([chave, valor]) => ({ chave, valor })),
    gravarDocumentos: async (lista) => {
      talvezFalhe(`documentos:${lista.map((d) => d.chave).join(',')}`);
      for (const d of lista) documentos.set(d.chave, d.valor);
    },
    apagarDocumentos: async (chaves) => {
      talvezFalhe(`apagar-documentos:${chaves.join(',')}`);
      for (const c of chaves) documentos.delete(c);
    },
    listarArquivos: async () => [...arquivos.keys()],
    baixarArquivo: async (chave) => arquivos.get(chave) ?? null,
    enviarArquivo: async (chave, arquivo) => {
      talvezFalhe(`arquivo:${chave}`);
      arquivos.set(chave, arquivo);
    },
    apagarArquivos: async (chaves) => {
      talvezFalhe(`apagar-arquivos:${chaves.join(',')}`);
      for (const c of chaves) arquivos.delete(c);
    },
  };
  return { persistencia, documentos, arquivos, chamadas, estado };
}

const semEspera = { esperar: async () => undefined, avisar: () => undefined };

describe('arquivo e valor', () => {
  it('a data URL vira bytes com o tipo e volta exatamente igual', () => {
    const texto = JSON.stringify(PNG);
    const arquivo = arquivoDoValor(texto);
    expect(arquivo.tipo).toBe('image/png');
    expect([...arquivo.bytes]).toEqual([137, 80, 78, 71, 1, 2, 3]);
    expect(valorDoArquivo(arquivo)).toBe(texto);
  });

  it('o que não é data URL comum vai como texto e volta igual', () => {
    for (const texto of ['""', '"data:text/plain;charset=utf-8;base64,QQ=="', '"data:image/png;base64,QQ"', '{"a":1}', 'não é JSON']) {
      const arquivo = arquivoDoValor(texto);
      expect(arquivo.tipo).toBe(TIPO_DO_VALOR_EM_TEXTO);
      expect(valorDoArquivo(arquivo)).toBe(texto);
    }
  });

  it('separa as chaves de arquivo das de dados', () => {
    expect(ehChaveDeArquivo(MIDIA)).toBe(true);
    expect(ehChaveDeArquivo(COMPROVANTE)).toBe(true);
    expect(ehChaveDeArquivo('encomendas:embalagem-imagem:caixa-1')).toBe(true);
    // os anexos dos avisos (11/11/2026): no Storage, como as fotos dos produtos
    expect(ehChaveDeArquivo('encomendas:aviso-anexo:0b8a4f7e-1d2c-4b5a-9e8f-7a6b5c4d3e2f')).toBe(true);
    expect(ehChaveDeArquivo('encomendas:logo-do-buffet')).toBe(true);
    expect(ehChaveDeArquivo('encomendas:logo-escuro-do-buffet')).toBe(true);
    expect(ehChaveDeArquivo('encomendas:capa-do-buffet')).toBe(true);
    expect((CHAVES_DE_ARQUIVO as readonly string[]).includes(CHAVE_DA_CAPA_DO_BUFFET)).toBe(true);
    expect(ehChaveDeArquivo('encomendas:pedidos')).toBe(false);
    expect(ehChaveDeArquivo('encomendas:embalagens')).toBe(false);
  });

  it('a chave vira um caminho do bucket e volta igual', () => {
    expect(caminhoDaChave(COMPROVANTE)).toBe('encomendas/comprovante/p1');
    for (const chave of [COMPROVANTE, 'encomendas:logo-do-buffet', 'encomendas:embalagem-imagem:caixa ção/..', 'a::b']) {
      expect(chaveDoCaminho(caminhoDaChave(chave))).toBe(chave);
    }
    expect(caminhoDaChave('x:ção')).toMatch(/^x\/![0-9a-f]+$/);
  });

  it('só usa o Supabase com a URL e a chave secreta', () => {
    expect(configuracaoDoSupabase({ SUPABASE_URL: 'https://x.supabase.co' })).toBeUndefined();
    expect(configuracaoDoSupabase({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SECRET_KEY: 's' })).toEqual({ url: 'https://x.supabase.co', chaveSecreta: 's' });
  });
});

describe('armazenamento no Supabase', () => {
  it('carrega documentos e arquivos ao abrir e lê da memória', async () => {
    const falsa = persistenciaFalsa({ documentos: { 'encomendas:pedidos': '[{"b":1,"a":2}]' }, arquivos: { [MIDIA]: arquivoDoValor(JSON.stringify(PNG)) } });
    const arm = await abrirArmazenamentoSupabase(falsa.persistencia, semEspera);
    expect(arm.getItem('encomendas:pedidos')).toBe('[{"b":1,"a":2}]');
    expect(arm.getItem(MIDIA)).toBe(JSON.stringify(PNG));
    expect(arm.getItem('nada')).toBeNull();
    expect(arm.length).toBe(2);
    expect([arm.key(0), arm.key(1)].sort()).toEqual(['encomendas:pedidos', MIDIA].sort());
    expect(falsa.chamadas).toEqual([]);
  });

  it('manda arquivos ao bucket e dados à tabela, arquivos primeiro, e a última mudança de cada chave vale', async () => {
    const falsa = persistenciaFalsa();
    const arm = await abrirArmazenamentoSupabase(falsa.persistencia, semEspera);
    const antes = arm.versao();
    arm.setItem('encomendas:pedidos', '[1]');
    arm.setItem(COMPROVANTE, JSON.stringify(PNG));
    arm.setItem('encomendas:pedidos', '[1,2]');
    arm.setItem('encomendas:ultimo-numero', '2');
    expect(arm.versao()).toBe(antes + 4);
    expect(arm.getItem('encomendas:pedidos')).toBe('[1,2]'); // a leitura não espera a rede
    expect(await arm.esvaziar()).toBe(true);
    // a primeira gravação saiu sozinha; as outras foram juntas, com o arquivo antes dos documentos
    expect(falsa.chamadas).toEqual(['documentos:encomendas:pedidos', `arquivo:${COMPROVANTE}`, 'documentos:encomendas:pedidos,encomendas:ultimo-numero']);
    expect(falsa.documentos.get('encomendas:pedidos')).toBe('[1,2]');
    expect(falsa.arquivos.get(COMPROVANTE)?.tipo).toBe('image/png');
    expect(falsa.documentos.has(COMPROVANTE)).toBe(false);
  });

  it('remove da tabela e do bucket, depois das gravações', async () => {
    const falsa = persistenciaFalsa({ documentos: { 'encomendas:a': '1' }, arquivos: { [MIDIA]: arquivoDoValor(JSON.stringify(PNG)) } });
    const arm = await abrirArmazenamentoSupabase(falsa.persistencia, semEspera);
    arm.setItem('encomendas:b', '2'); // sai sozinha
    arm.removeItem(MIDIA);
    arm.removeItem('encomendas:a');
    arm.setItem('encomendas:c', '3');
    arm.removeItem('nada'); // não existe: nada a fazer
    await arm.esvaziar();
    expect(falsa.chamadas).toEqual(['documentos:encomendas:b', 'documentos:encomendas:c', 'apagar-documentos:encomendas:a', `apagar-arquivos:${MIDIA}`]);
    expect(arm.getItem(MIDIA)).toBeNull();
    expect([...falsa.documentos.keys()].sort()).toEqual(['encomendas:b', 'encomendas:c']);
    expect(falsa.arquivos.size).toBe(0);
  });

  it('tenta de novo quando falha, com espera crescente, e não perde a mudança mais nova', async () => {
    const falsa = persistenciaFalsa();
    const esperas: number[] = [];
    const avisos: string[] = [];
    let arm: Awaited<ReturnType<typeof abrirArmazenamentoSupabase>> | undefined;
    arm = await abrirArmazenamentoSupabase(falsa.persistencia, {
      esperaInicial: 100,
      esperaMaxima: 250,
      avisar: (m) => avisos.push(m),
      esperar: async (ms) => {
        esperas.push(ms);
        // enquanto espera, chega uma mudança nova da mesma chave
        if (esperas.length === 1) arm!.setItem('encomendas:x', '"novo"');
      },
    });
    falsa.estado.falhar = 3;
    arm.setItem('encomendas:x', '"velho"');
    arm.setItem(MIDIA, JSON.stringify(PNG));
    expect(await arm.esvaziar()).toBe(true);
    expect(esperas).toEqual([100, 200, 250]);
    expect(avisos).toHaveLength(3);
    expect(avisos[0]).toMatch(/tentativa 1/);
    expect(falsa.documentos.get('encomendas:x')).toBe('"novo"');
    expect(falsa.arquivos.has(MIDIA)).toBe(true);
    expect(arm.pendentes()).toBe(0);
  });

  it('o arquivo que já foi não é enviado de novo quando a etapa seguinte falha', async () => {
    const falsa = persistenciaFalsa();
    const arm = await abrirArmazenamentoSupabase(falsa.persistencia, semEspera);
    arm.setItem('encomendas:primeira', '0'); // ocupa a fila
    arm.setItem(COMPROVANTE, JSON.stringify(PNG));
    arm.setItem('encomendas:pedidos', '[]');
    falsa.estado.falhar = 0;
    // a primeira já saiu; no próximo lote, o arquivo vai e os documentos falham uma vez
    const original = falsa.persistencia.gravarDocumentos;
    let vezes = 0;
    falsa.persistencia.gravarDocumentos = async (lista) => {
      if (lista.some((d) => d.chave === 'encomendas:pedidos') && vezes++ === 0) throw new Error('falha simulada');
      return original(lista);
    };
    await arm.esvaziar();
    expect(falsa.chamadas.filter((c) => c === `arquivo:${COMPROVANTE}`)).toHaveLength(1);
    expect(falsa.documentos.get('encomendas:pedidos')).toBe('[]');
  });

  it('esvaziar devolve falso quando o Supabase não volta a tempo', async () => {
    const falsa = persistenciaFalsa();
    let liberar = () => undefined as void;
    const arm = await abrirArmazenamentoSupabase(falsa.persistencia, { ...semEspera, esperar: () => new Promise<void>((pronto) => (liberar = pronto)) });
    falsa.estado.falhar = 1;
    arm.setItem('encomendas:x', '1');
    expect(await arm.esvaziar(20)).toBe(false);
    expect(arm.pendentes()).toBe(1);
    liberar();
    expect(await arm.esvaziar()).toBe(true);
    expect(falsa.documentos.get('encomendas:x')).toBe('1');
  });

  it('recusa valor que não é JSON numa chave de dados, sem mudar nada', async () => {
    const arm = await abrirArmazenamentoSupabase(persistenciaFalsa().persistencia, semEspera);
    expect(() => arm.setItem('encomendas:x', 'não é JSON')).toThrow();
    expect(arm.getItem('encomendas:x')).toBeNull();
    expect(arm.pendentes()).toBe(0);
  });

  it('a API serve a foto do produto e o logo a partir da memória', async () => {
    const falsa = persistenciaFalsa({
      arquivos: { [MIDIA]: arquivoDoValor(JSON.stringify(PNG)), 'encomendas:logo-do-buffet': arquivoDoValor(JSON.stringify(PNG)) },
    });
    const app = criarApp(await abrirArmazenamentoSupabase(falsa.persistencia, semEspera));
    const foto = await app.request('/api/midia/m1');
    expect(foto.status).toBe(200);
    expect(foto.headers.get('Content-Type')).toBe('image/png');
    expect([...new Uint8Array(await foto.arrayBuffer())]).toEqual([137, 80, 78, 71, 1, 2, 3]);
    expect((await app.request('/api/logo-do-buffet')).status).toBe(200);
  });
});

/** Um cliente do Supabase falso, só com o que a persistência usa. */
function clienteFalso() {
  const linhas = Array.from({ length: 1001 }, (_, i) => ({ chave: `k${String(i).padStart(4, '0')}`, valor: { n: i } }));
  const pedidos: string[] = [];
  const pastas: Record<string, { name: string; id: string | null }[]> = {
    '': [{ name: 'encomendas', id: null }],
    encomendas: [
      { name: 'comprovante', id: null },
      { name: 'logo-do-buffet', id: 'id-logo' },
    ],
    'encomendas/comprovante': [{ name: 'p1', id: 'id-p1' }],
  };
  const cliente = {
    from: () => ({
      // M2: o caminho antigo (fase A) é só do Regra 3: toda leitura, gravação e remoção vai com o buffet
      select: () => ({
        eq: (coluna: string, buffet: string) => {
          pedidos.push(`eq:${coluna}=${buffet}`);
          return {
            order: () => ({
              range: async (de: number, ate: number) => {
                pedidos.push(`range:${de}-${ate}`);
                return { data: linhas.slice(de, ate + 1), error: null };
              },
            }),
          };
        },
      }),
      upsert: async (novas: { buffet_id: string; chave: string; valor: unknown }[], opcoes: { onConflict: string }) => {
        pedidos.push(`upsert:${novas.map((l) => `${l.buffet_id}/${l.chave}=${JSON.stringify(l.valor)}`).join(',')}:${opcoes.onConflict}`);
        return { error: null };
      },
      delete: () => ({
        eq: (_coluna: string, buffet: string) => ({
          in: async (_c: string, chaves: string[]) => {
            pedidos.push(`delete:${buffet}:${chaves.join(',')}`);
            return { error: null };
          },
        }),
      }),
    }),
    storage: {
      from: () => ({
        list: async (pasta: string, opcoes: { offset: number }) => ({ data: opcoes.offset === 0 ? (pastas[pasta] ?? []) : [], error: null }),
        upload: async (caminho: string, _bytes: Uint8Array, opcoes: { contentType: string; upsert: boolean }) => {
          pedidos.push(`upload:${caminho}:${opcoes.contentType}:${opcoes.upsert}`);
          return { error: null };
        },
        download: async (caminho: string) =>
          caminho === 'encomendas/comprovante/p1'
            ? { data: new Blob([new Uint8Array([1, 2])], { type: 'image/png' }), error: null }
            : { data: null, error: { message: 'Object not found', status: 400 } },
        remove: async (caminhos: string[]) => {
          pedidos.push(`remove:${caminhos.join(',')}`);
          return { error: null };
        },
      }),
    },
  };
  return { cliente: cliente as unknown as SupabaseClient, pedidos };
}

describe('persistência sobre o cliente do Supabase', () => {
  it('lê a tabela em páginas e devolve o valor em texto JSON', async () => {
    const { cliente, pedidos } = clienteFalso();
    const documentos = await criarPersistenciaSupabase(cliente).lerDocumentos();
    expect(documentos).toHaveLength(1001);
    expect(documentos[1000]).toEqual({ chave: 'k1000', valor: '{"n":1000}' });
    expect(pedidos).toEqual([`eq:buffet_id=${REGRA_3}`, 'range:0-999', `eq:buffet_id=${REGRA_3}`, 'range:1000-1999']);
  });

  it('lista os arquivos entrando nas pastas, baixa, envia e remove pelo caminho', async () => {
    const { cliente, pedidos } = clienteFalso();
    const p = criarPersistenciaSupabase(cliente);
    expect((await p.listarArquivos()).sort()).toEqual([COMPROVANTE, 'encomendas:logo-do-buffet']);
    expect(await p.baixarArquivo(COMPROVANTE)).toEqual({ bytes: new Uint8Array([1, 2]), tipo: 'image/png' });
    expect(await p.baixarArquivo('encomendas:comprovante:nada')).toBeNull();
    await p.enviarArquivo(COMPROVANTE, { bytes: new Uint8Array([1]), tipo: 'image/png' });
    await p.gravarDocumentos([{ chave: 'a', valor: '{"b":1,"a":null}' }, { chave: 'n', valor: 'null' }]);
    await p.apagarDocumentos(['a']);
    await p.apagarArquivos([COMPROVANTE]);
    expect(pedidos).toEqual([
      'upload:encomendas/comprovante/p1:image/png:true',
      `upsert:${REGRA_3}/a={"b":1,"a":null},${REGRA_3}/n=null:buffet_id,chave`,
      `delete:${REGRA_3}:a`,
      'remove:encomendas/comprovante/p1',
    ]);
  });
});

describe('cópia de uma pasta dados/ para o Supabase', () => {
  const pastas: string[] = [];
  afterEach(() => {
    for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true });
  });
  const pastaCom = (arquivos: Record<string, string>) => {
    const pasta = mkdtempSync(join(tmpdir(), 'migrar-'));
    pastas.push(pasta);
    for (const [chave, texto] of Object.entries(arquivos)) writeFileSync(join(pasta, encodeURIComponent(chave) + '.json'), texto);
    writeFileSync(join(pasta, 'meio.json.123.tmp'), 'x');
    return pasta;
  };

  it('o ensaio só conta; a cópia envia o que falta; repetir não envia nada', async () => {
    const pasta = pastaCom({ 'encomendas:pedidos': '[ 1 ]', 'encomendas:contas': '[]', [COMPROVANTE]: JSON.stringify(PNG), 'encomendas:quebrado': '{' });
    const falsa = persistenciaFalsa({ documentos: { 'encomendas:contas': '[]', 'encomendas:pedidos': '[0]' } });

    const ensaio = await migrarParaSupabase(pasta, falsa.persistencia, { ensaio: true });
    expect(ensaio.documentos).toMatchObject({ novos: 0, diferentes: 1, iguais: 1 });
    expect(ensaio.arquivos).toMatchObject({ novos: 1, diferentes: 0, iguais: 0, bytes: 7 });
    expect(ensaio.invalidas).toEqual(['encomendas:quebrado']);
    expect(falsa.chamadas).toEqual([]);

    await migrarParaSupabase(pasta, falsa.persistencia, { ensaio: false });
    expect(falsa.chamadas).toEqual([`arquivo:${COMPROVANTE}`, 'documentos:encomendas:pedidos']);
    expect(falsa.documentos.get('encomendas:pedidos')).toBe('[ 1 ]');

    falsa.chamadas.length = 0;
    const repetida = await migrarParaSupabase(pasta, falsa.persistencia, { ensaio: false });
    expect(repetida.enviadas).toEqual([]);
    expect(repetida.documentos.iguais).toBe(2);
    expect(repetida.arquivos.iguais).toBe(1);
    expect(falsa.chamadas).toEqual([]);
  });
});
