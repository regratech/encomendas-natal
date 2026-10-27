/**
 * A API sem estado contra um Supabase LOCAL (o `npx supabase start`, com as migrações do projeto). Só roda com
 * `SUPABASE_LOCAL=1` e um arquivo de ambiente com o endereço local (padrão `.env.local-teste`):
 *
 *   SUPABASE_LOCAL=1 npx vitest run --project nucleo server/sem-estado.integracao.test.ts
 *
 * Recusa qualquer endereço que não seja deste computador (127.0.0.1 ou localhost): nunca toca no projeto de verdade.
 * Confere as funções da migração (`ler_chaves`, `gravar_chaves` com conflito, sessões, frete), a API inteira por HTTP
 * (entrar, ler, gravar, criar pedidos ao mesmo tempo em "instâncias" diferentes) e mede o tempo de cada chamada.
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { configuracaoDoSupabase, criarClienteDoServidor } from './armazenamento-supabase';
import { criarBancoSupabase } from './banco-de-chaves';
import { REGRA_3 } from './buffets';
import { CHAVES_DE_QUEM_PEDE } from './chaves-dos-metodos';
import { criarFonteSemEstado } from './fonte-de-dados';
import { cacheDoFreteNoBanco, limiteDoFreteNoBanco } from './frete';
import { criarAppSemEstado } from './sem-estado';
import { criarRegistroSupabase } from './sessoes';
import { navegador, resultado } from '../testes/navegador';

const ligado = process.env.SUPABASE_LOCAL === '1';
if (ligado) {
  try {
    process.loadEnvFile(resolve(fileURLToPath(new URL('../', import.meta.url)), process.env.SUPABASE_AMBIENTE ?? '.env.local-teste'));
  } catch {
    // sem o arquivo: usa só o ambiente
  }
}
const config = ligado ? configuracaoDoSupabase() : undefined;
const local = !!config && ['127.0.0.1', 'localhost'].includes(new URL(config.url).hostname);

/** Mede uma chamada (ms). */
async function medir<T>(fazer: () => Promise<T>): Promise<[T, number]> {
  const inicio = performance.now();
  const r = await fazer();
  return [r, Math.round(performance.now() - inicio)];
}

describe.skipIf(!ligado)('API sem estado num Supabase local', () => {
  it('o endereço é deste computador (nunca o projeto de verdade)', () => {
    expect(local).toBe(true);
  });

  const cliente = local ? criarClienteDoServidor(config!.url, config!.chaveSecreta) : undefined;
  const banco = cliente ? criarBancoSupabase(cliente).doBuffet(REGRA_3) : undefined;
  const opcoes = { avisar: () => undefined };

  it.runIf(local)('ler_chaves e gravar_chaves: versões, conflito sem gravar nada, contagem e texto como veio', async () => {
    const id = globalThis.crypto.randomUUID();
    const valor = `teste:${id}:valor`;
    const lidas = await banco!.ler([valor]);
    expect(lidas.get(valor)).toEqual({ estado: undefined, versao: 0, divergente: false });
    const r1 = await banco!.gravar([{ operacao: 'valor', chave: valor, valor: '{"b": 1,"a":2}' }], { [valor]: 0 });
    expect(r1).toMatchObject({ versoes: { [valor]: 1 } });
    // a versão lida (0) ficou velha: nada é gravado
    expect(await banco!.gravar([{ operacao: 'valor', chave: valor, valor: '3' }], { [valor]: 0 })).toEqual({ conflito: [valor] });
    const depois = (await banco!.ler([valor])).get(valor)!;
    expect(depois).toEqual({ estado: { tipo: 'valor', texto: '{"b": 1,"a":2}' }, versao: 1, divergente: false });
    // coleção (na tabela de teste) com contagem errada: desfaz tudo, inclusive a outra chave da mesma transação
    const colecao = `teste:${id}:colecao`;
    await expect(
      banco!.gravar(
        [
          { operacao: 'valor', chave: valor, valor: '4' },
          { operacao: 'colecao', chave: colecao, tabela: 'colecao_de_teste', total: 5, completa: false, apagar: [], gravar: [{ id: `${id}-1`, ordem: 0, dados: '{"id":"x"}' }], ordens: [] },
        ],
        { [valor]: 1, [colecao]: 0 },
      ),
    ).rejects.toThrow(/contagem/);
    expect((await banco!.ler([valor])).get(valor)!.versao).toBe(1);
    await banco!.gravar([{ operacao: 'apagar', chave: valor }], { [valor]: 1 });
  });

  it.runIf(local)('sessões encerradas, marcas dos usuários e o frete (cache e limite) no banco', async () => {
    const r = criarRegistroSupabase(cliente!);
    const s = globalThis.crypto.randomUUID();
    const u = globalThis.crypto.randomUUID();
    await r.encerrar(s, Date.now() + 60_000);
    await r.encerrarDoUsuario(u, 1234);
    await r.marcarGoogle(u, Date.now() + 60_000);
    const c = await r.conferir([s], [u]);
    expect(c.encerradas.has(s)).toBe(true);
    expect(c.validoDesde.get(u)).toBe(1234);
    expect(c.google.has(u)).toBe(true);
    const cache = cacheDoFreteNoBanco(cliente!, REGRA_3);
    await cache.gravar(`teste:${s}`, { km: 4.2 }, 60_000);
    expect(await cache.ler(`teste:${s}`)).toEqual({ km: 4.2 });
    const limite = limiteDoFreteNoBanco(cliente!, REGRA_3);
    const respostas = await Promise.all(Array.from({ length: 20 }, () => limite.cabe(`teste:${u}`)));
    expect(respostas.filter(Boolean)).toHaveLength(15); // LIMITE_DE_CONSULTAS, mesmo com 20 ao mesmo tempo
    await cliente!.from('cache_do_frete').delete().eq('chave', `teste:${s}`);
    await cliente!.from('consultas_do_frete').delete().eq('conta', `teste:${u}`);
  });

  it.runIf(local)('a mídia sai por um endereço assinado do Storage (GET /api/midia/:id redireciona)', async () => {
    const id = `teste-${globalThis.crypto.randomUUID()}`;
    const chave = `encomendas:produto-midia:${id}`;
    await banco!.enviarArquivo(chave, { bytes: new Uint8Array([137, 80, 78, 71]), tipo: 'image/png' });
    const app = criarAppSemEstado()!;
    const resposta = await app.request(`/api/midia/${id}`);
    expect(resposta.status).toBe(302);
    const arquivo = await fetch(resposta.headers.get('Location')!);
    expect(arquivo.headers.get('content-type')).toBe('image/png');
    expect([...new Uint8Array(await arquivo.arrayBuffer())]).toEqual([137, 80, 78, 71]);
    expect((await app.request('/api/midia/nao-existe')).status).toBe(404);
    await banco!.apagarArquivos([chave]);
  });

  it.runIf(local)('envio direto ao Storage pelo endereço assinado; a gravação usa a referência e apaga o envio', async () => {
    const email = `adm-${globalThis.crypto.randomUUID().slice(0, 8)}@local.test`;
    await cliente!.auth.admin.createUser({ email, password: 'senha-local-123', email_confirm: true, app_metadata: { papel: 'adm' } });
    const app = criarAppSemEstado()!;
    const n = navegador(app);
    expect((await n.postar('/api/sessao/adm', { email, senha: 'senha-local-123' })).status).toBe(200);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    const destino = (await (await n.postar('/api/envios', { tipo: 'image/png', tamanho: png.length })).json()) as { referencia: string; url: string; cabecalhos: Record<string, string> };
    expect(destino.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/storage\/v1\/object\/upload\/sign\//);
    const enviado = await fetch(destino.url, { method: 'PUT', headers: destino.cabecalhos, body: png });
    expect(enviado.status).toBe(200);
    const id = `teste-${globalThis.crypto.randomUUID().slice(0, 8)}`;
    expect((await n.chamar('embalagens', 'salvar', { id, nome: 'Caixa de Teste', custo: 1, imagem: destino.referencia })).status).toBe(200);
    const lista = await resultado<{ id: string; imagem?: string }[]>(n.chamar('embalagens', 'listar'));
    expect(lista.find((e) => e.id === id)?.imagem).toBe(`/api/midia/embalagem/${id}`);
    const imagem = await n.buscar(`/api/midia/embalagem/${id}`);
    expect(imagem.status).toBe(302);
    expect(Buffer.from(await (await fetch(imagem.headers.get('Location')!)).arrayBuffer())).toEqual(png);
    // o envio saiu do Storage
    expect(await banco!.baixarArquivo(`encomendas:envio:${destino.referencia.slice(6)}`)).toBeNull();
    await n.chamar('embalagens', 'salvar', { id, nome: 'Caixa de Teste' }); // sem imagem: a imagem sai
  });

  it.runIf(local)('três "instâncias" criando pedidos ao mesmo tempo: todos gravados, nenhum número repete', async () => {
    const instancias = [0, 1, 2].map(() => criarFonteSemEstado(criarBancoSupabase(criarClienteDoServidor(config!.url, config!.chaveSecreta)), opcoes));
    const novo = { contaId: 'teste-integracao', itens: [], subtotal: 0, total: 0, formaDePagamento: 'dinheiro' } as never;
    const antes = (await banco!.ler(['encomendas:pedidos'])).get('encomendas:pedidos')!;
    const criados = await Promise.all(
      Array.from({ length: 9 }, async (_, i) => {
        const exec = instancias[i % 3].abrir(REGRA_3);
        await exec.precarregar([...CHAVES_DE_QUEM_PEDE, 'encomendas:pedidos', 'encomendas:ultimo-numero']);
        return exec.executar((repos) => repos.pedidos.criar(novo));
      }),
    );
    expect(new Set(criados.map((p) => p.numero)).size).toBe(9);
    const depois = (await banco!.ler(['encomendas:pedidos'])).get('encomendas:pedidos')!;
    const total = (e: typeof depois) => (e.estado?.tipo === 'colecao' ? e.estado.linhas.size : 0);
    expect(total(depois)).toBe(total(antes) + 9);
  });

  it.runIf(local)('a API inteira por HTTP, e o tempo de cada chamada (primeira = instância nova)', async () => {
    process.env.SUPABASE_TABELAS = '1';
    const tempos: Record<string, number[]> = {};
    const anotar = (nome: string, ms: number) => (tempos[nome] ??= []).push(ms);
    for (let rodada = 0; rodada < 4; rodada++) {
      // rodada 0: a instância acabou de nascer (como a Vercel depois de um tempo parada); depois, a mesma instância
      const [app, criar] = rodada === 0 ? await medir(async () => criarAppSemEstado()!) : [aplicativo!, 0];
      if (rodada === 0) {
        aplicativo = app;
        anotar('montar o app', criar);
      }
      const [versao, tVersao] = await medir(async () => app.request('/api/versao'));
      expect(versao.status).toBe(200);
      anotar('GET /api/versao', tVersao);
      const n = navegador(app);
      // a vitrine pede a conta do cliente (26/10/2026): sem entrar, 401, sem calcular nada
      const [lista, tLista] = await medir(async () => n.chamar('produtos', 'listar'));
      expect(lista.status).toBe(401);
      anotar('produtos.listar (sem entrar, recusado)', tLista);
      const [sessao, tSessao] = await medir(() => n.buscar('/api/sessao'));
      expect(sessao.status).toBe(200);
      anotar('GET /api/sessao', tSessao);
    }
    console.log('Tempos (ms) no Supabase local:', JSON.stringify(tempos));
  });
});

let aplicativo: ReturnType<typeof criarAppSemEstado>;
