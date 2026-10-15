/**
 * Teste com o projeto de verdade do Supabase (fase B2, tabelas por coleção). Só roda com `SUPABASE_TESTE=1`:
 *
 *   SUPABASE_TESTE=1 npx vitest run server/armazenamento-em-tabelas.integracao.test.ts
 *   SUPABASE_AMBIENTE=.env.supabase   (opcional) o arquivo com SUPABASE_URL, SUPABASE_SECRET_KEY e SUPABASE_PUBLISHABLE_KEY
 *
 * Nunca toca numa linha de verdade: grava só na tabela `colecao_de_teste` (feita para isso), com chaves temporárias
 * (`teste-integracao:<id>`) e um contador próprio, e apaga tudo no fim.
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { configuracaoDoSupabase, criarClienteDoServidor, criarPersistenciaSupabase } from './armazenamento-supabase';
import { criarPersistenciaEmTabelas, ErroDeContagem, type PersistenciaEmTabelas } from './armazenamento-em-tabelas';
import { estadoDoValor, linhasDaLista, mudancaDaChave, textoDaLista } from './tabelas';

const ligado = process.env.SUPABASE_TESTE === '1';
if (ligado) {
  try {
    process.loadEnvFile(resolve(fileURLToPath(new URL('../', import.meta.url)), process.env.SUPABASE_AMBIENTE ?? '.env'));
  } catch {
    // sem o arquivo: usa só o ambiente
  }
}
const config = ligado ? configuracaoDoSupabase() : undefined;

describe.skipIf(!ligado)('tabelas por coleção no Supabase de verdade', () => {
  const id = globalThis.crypto.randomUUID();
  const chave = `teste-integracao:${id}`;
  const chaveDoValor = `teste-integracao:${id}:valor`;
  const contador = `teste-integracao:${id}`;
  const TABELA = 'colecao_de_teste';
  const cliente = config ? criarClienteDoServidor(config.url, config.chaveSecreta) : undefined;
  const persistencia: PersistenciaEmTabelas | undefined = cliente ? criarPersistenciaEmTabelas(cliente, criarPersistenciaSupabase(cliente)) : undefined;

  afterAll(async () => {
    if (!persistencia || !cliente) return;
    await persistencia.gravarChave({ operacao: 'apagar', chave });
    await persistencia.gravarChave({ operacao: 'apagar', chave: chaveDoValor });
    await cliente.from('contadores').delete().eq('nome', contador);
  });

  /** A mudança para a tabela de teste (a chave temporária não é uma das coleções do sistema). */
  function colecao(anterior: string | null, novo: string, completa = false) {
    const comoLista = (texto: string | null) => {
      if (texto === null) return undefined;
      const linhas = linhasDaLista(texto, 'id')!;
      return { tipo: 'colecao' as const, tabela: TABELA, linhas: new Map(linhas.map((l) => [l.id, { ordem: l.ordem, texto: l.texto }])) };
    };
    return mudancaDaChave(chave, comoLista(anterior), comoLista(novo), completa)!;
  }

  it('grava as linhas, lê de volta igual (ordem das propriedades, acentos) e muda só o que mudou', async () => {
    expect(config, 'Faltam SUPABASE_URL e SUPABASE_SECRET_KEY.').toBeDefined();
    const p = persistencia!;
    const v1 = JSON.stringify([
      { z: 1, id: 'b', a: 'ç', n: [1.5, null, 1e-7], m: { y: true, b: 'x' } },
      { id: 'a', texto: 'aspas " e \\ barra', vazio: {} },
    ]);
    await p.gravarChave(colecao(null, v1));
    expect(textoDaLista(await p.lerLinhas(TABELA))).toBe(v1);
    expect((await p.lerColecoes()).find((c) => c.chave === chave)).toEqual({ chave, tabela: TABELA, total: 2 });

    const v2 = JSON.stringify([{ id: 'c' }, { id: 'a', texto: 'outro' }]);
    await p.gravarChave(colecao(v1, v2));
    expect(textoDaLista(await p.lerLinhas(TABELA))).toBe(v2);

    // a contagem não bate (o servidor achava que havia uma linha a menos): desfaz tudo e avisa
    const errada = colecao(JSON.stringify([{ id: 'c' }]), JSON.stringify([{ id: 'c' }, { id: 'd' }]));
    await expect(p.gravarChave(errada)).rejects.toBeInstanceOf(ErroDeContagem);
    expect(textoDaLista(await p.lerLinhas(TABELA))).toBe(v2);
    // completa conserta
    const v3 = JSON.stringify([{ id: 'c' }, { id: 'd' }]);
    await p.gravarChave(colecao(null, v3, true));
    expect(textoDaLista(await p.lerLinhas(TABELA))).toBe(v3);
  });

  it('uma lista grande (do tamanho dos insumos, ~2.000 registros e ~1 MB) vai numa gravação só e volta igual', async () => {
    const p = persistencia!;
    const grande = JSON.stringify(
      Array.from({ length: 2000 }, (_, i) => ({ id: `i${i}`, nome: `Insumo ${i} com um nome comprido de verdade`, categoria: 'Mercearia', precoPorEmbalagem: i * 1.25, notas: 'x'.repeat(380) })),
    );
    expect(grande.length).toBeGreaterThan(900_000);
    await p.gravarChave(colecao(null, grande, true));
    expect(textoDaLista(await p.lerLinhas(TABELA))).toBe(grande);
  }, 60_000);

  it('valor avulso: o texto volta igual, inclusive o JSON null', async () => {
    const p = persistencia!;
    for (const valor of ['{"b":1,"a":[2,"ç"]}', 'null', '5400', '"texto"']) {
      await p.gravarChave(mudancaDaChave(chaveDoValor, undefined, estadoDoValor(chaveDoValor, valor))!);
      expect((await p.lerConfiguracoes()).find((d) => d.chave === chaveDoValor)?.valor).toBe(valor);
    }
  });

  it('o contador: nunca repete, nunca abaixo de 5400 nem do mínimo, e não volta atrás', async () => {
    const p = persistencia!;
    expect(await p.proximoNumero(contador, 0)).toBe(5400);
    const juntos = await Promise.all(Array.from({ length: 5 }, () => p.proximoNumero(contador, 0)));
    expect(new Set(juntos).size).toBe(5);
    expect(Math.min(...juntos)).toBe(5401);
    expect(await p.proximoNumero(contador, 6000)).toBe(6000);
    expect(await p.garantirUltimoNumero(contador, 10)).toBe(6000);
    expect(await p.proximoNumero(contador, 0)).toBe(6001);
  });

  it('a chave publicável não lê as tabelas nem chama as funções', async () => {
    const publicavel = process.env.SUPABASE_PUBLISHABLE_KEY;
    expect(publicavel).toBeTruthy();
    const cabecalhos = { apikey: publicavel!, 'Content-Type': 'application/json' };
    for (const tabela of ['pedidos', 'configuracoes', 'colecoes', 'contadores', TABELA]) {
      const resposta = await fetch(`${config!.url}/rest/v1/${tabela}?select=*&limit=1`, { headers: cabecalhos });
      if (resposta.ok) expect(await resposta.json()).toEqual([]);
      else expect([401, 403, 404]).toContain(resposta.status);
    }
    const rpc = await fetch(`${config!.url}/rest/v1/rpc/proximo_numero`, { method: 'POST', headers: cabecalhos, body: JSON.stringify({ p_contador: contador, p_minimo: 0 }) });
    expect([401, 403, 404]).toContain(rpc.status);
    const gravar = await fetch(`${config!.url}/rest/v1/rpc/gravar_chave`, { method: 'POST', headers: cabecalhos, body: JSON.stringify({ p_mudanca: { operacao: 'apagar', chave } }) });
    expect([401, 403, 404]).toContain(gravar.status);
  });
});
