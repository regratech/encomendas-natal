/**
 * Teste com o projeto de verdade do Supabase (o do `.env`). Só roda com `SUPABASE_TESTE=1`:
 *
 *   SUPABASE_TESTE=1 npx vitest run server/armazenamento-supabase.integracao.test.ts
 *
 * Usa chaves temporárias (`teste-integracao:<id>`), que não são dados do sistema, e apaga tudo no fim.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import {
  abrirArmazenamentoSupabase,
  arquivoDoValor,
  configuracaoDoSupabase,
  criarClienteDoServidor,
  criarPersistenciaSupabase,
  lerArquivoDeAmbiente,
  type Persistencia,
} from './armazenamento-supabase';

const ligado = process.env.SUPABASE_TESTE === '1';
if (ligado) lerArquivoDeAmbiente(fileURLToPath(new URL('../', import.meta.url)));
const config = ligado ? configuracaoDoSupabase() : undefined;

describe.skipIf(!ligado)('Supabase de verdade', () => {
  const id = globalThis.crypto.randomUUID();
  const chave = `teste-integracao:${id}`;
  const chaveDoArquivo = `teste-integracao:${id}:arquivo`;
  let persistencia: Persistencia;

  afterAll(async () => {
    if (!persistencia) return;
    await persistencia.apagarDocumentos([chave]);
    await persistencia.apagarArquivos([chaveDoArquivo]);
  });

  it('grava, lê de volta igual (com a ordem das propriedades) e apaga', async () => {
    expect(config, 'Faltam SUPABASE_URL e SUPABASE_SECRET_KEY no .env.').toBeDefined();
    persistencia = criarPersistenciaSupabase(criarClienteDoServidor(config!.url, config!.chaveSecreta));

    const valor = '{"z":1,"a":[1.5,"ç",null],"m":{"y":true,"b":"x"}}';
    await persistencia.gravarDocumentos([{ chave, valor }]);
    expect((await persistencia.lerDocumentos()).find((d) => d.chave === chave)?.valor).toBe(valor);

    const png = JSON.stringify(`data:image/png;base64,${Buffer.from([137, 80, 78, 71, 0, 255]).toString('base64')}`);
    await persistencia.enviarArquivo(chaveDoArquivo, arquivoDoValor(png));
    expect(await persistencia.listarArquivos()).toContain(chaveDoArquivo);
    const baixado = await persistencia.baixarArquivo(chaveDoArquivo);
    expect(baixado?.tipo).toBe('image/png');
    expect([...(baixado?.bytes ?? [])]).toEqual([137, 80, 78, 71, 0, 255]);

    // pelo armazenamento: a mudança vai pela fila e aparece ao abrir de novo
    const arm = await abrirArmazenamentoSupabase(persistencia);
    expect(arm.getItem(chave)).toBe(valor);
    arm.setItem(chave, 'null');
    expect(await arm.esvaziar()).toBe(true);
    expect((await abrirArmazenamentoSupabase(persistencia)).getItem(chave)).toBe('null');
    arm.removeItem(chave);
    expect(await arm.esvaziar()).toBe(true);
    expect((await persistencia.lerDocumentos()).some((d) => d.chave === chave)).toBe(false);
  });

  it('a chave publicável não lê a tabela', async () => {
    const url = config!.url;
    const publicavel = process.env.SUPABASE_PUBLISHABLE_KEY;
    expect(publicavel).toBeTruthy();
    const resposta = await fetch(`${url}/rest/v1/documentos?select=chave&limit=1`, { headers: { apikey: publicavel! } });
    // sem permissão (401/403/404) ou, no máximo, nenhuma linha
    if (resposta.ok) expect(await resposta.json()).toEqual([]);
    else expect([401, 403, 404]).toContain(resposta.status);
  });
});
