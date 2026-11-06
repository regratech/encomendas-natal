/**
 * Excluídos (05/11/2026): apagar um buffet de vez, no servidor. Some tudo do buffet (dados, arquivos, membros, os
 * usuários do Auth e a linha; o endereço fica livre) e nada do Regra 3 muda. Uma falha nos usuários deixa o buffet nos
 * Excluídos (a próxima rodada tenta de novo); os arquivos que ficaram saem na varredura da próxima rodada.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { criarAcessoNoBuffet, criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { apagarBuffetDeVez, apagarVencidos, QUEM_APAGA_SOZINHO, type DependenciasDoApagar } from './apagar-buffet';
import { criarBancoSupabase, criarBancosNaMemoria } from './banco-de-chaves';
import { criarCatalogoNaMemoria, criarCatalogoSupabase, PRAZO_DA_EXCLUSAO_EM_DIAS, REGRA_3, SUBDOMINIO_DO_REGRA_3 } from './buffets';
import { criarMembrosNaMemoria, identidadeDoEmail } from './membros';
import { criarRegistroDaPlataformaNaMemoria } from './plataforma';

const B = '00000000-0000-4000-8000-0000000000b2';
const C = '00000000-0000-4000-8000-0000000000c3';
const D = '00000000-0000-4000-8000-0000000000d4';
const OUTRO = '00000000-0000-4000-8000-0000000000e5';
const DIA = 24 * 60 * 60 * 1000;
const QUEM = { usuarioId: 'u-dona', email: 'dona@regra3.test' };
const FOTO = JSON.stringify('data:image/png;base64,AAAA');

/** Todas as chaves de um `Storage`, ordenadas, com os valores. */
function fotografia(armazenamento: Storage): [string, string | null][] {
  const tudo: [string, string | null][] = [];
  for (let i = 0; i < armazenamento.length; i++) {
    const chave = armazenamento.key(i)!;
    tudo.push([chave, armazenamento.getItem(chave)]);
  }
  return tudo.sort(([a], [b]) => a.localeCompare(b));
}

async function montar() {
  let relogio = Date.parse('2026-11-05T12:00:00.000Z');
  const agora = () => relogio;
  const bancos = criarBancosNaMemoria();
  const catalogo = criarCatalogoNaMemoria(
    [
      { id: REGRA_3, subdominio: SUBDOMINIO_DO_REGRA_3, nome: 'Regra 3' },
      { id: B, subdominio: 'buffet-b', nome: 'Buffet B' },
      { id: OUTRO, subdominio: 'outro', nome: 'Outro' },
    ],
    agora,
    { aoApagarDeVez: (id) => bancos.esquecerDados(id) },
  );
  const falsa = criarAutenticacaoFalsa({ agora });
  const membros = criarMembrosNaMemoria();
  const registro = criarRegistroDaPlataformaNaMemoria(agora);
  const d: DependenciasDoApagar = { catalogo, bancos, membros, autenticacao: falsa.servico, registro };

  // o Regra 3: um produto, uma foto e o administrador dele
  bancos.armazenamentoDe(REGRA_3).setItem('encomendas:produtos', JSON.stringify([{ id: 'p1', nome: 'Panetone' }]));
  bancos.armazenamentoDe(REGRA_3).setItem('encomendas:produto-midia:f1', FOTO);
  await criarAcessoNoBuffet(falsa, membros, REGRA_3, { email: 'adm@regra3.test', senha: 'segredo-1' });
  // o buffet B: um produto, uma foto, o administrador e um cliente
  bancos.armazenamentoDe(B).setItem('encomendas:produtos', JSON.stringify([{ id: 'p1', nome: 'Panetone' }]));
  bancos.armazenamentoDe(B).setItem('encomendas:produto-midia:f1', FOTO);
  await criarAcessoNoBuffet(falsa, membros, B, { email: 'adm@buffet-b.test', senha: 'segredo-1' });
  await criarAcessoNoBuffet(falsa, membros, B, { email: 'cliente@buffet-b.test', senha: 'segredo-1', papel: 'cliente', contaId: 'c1' });
  // um usuário do Auth só com o buffet B em `app_metadata` (sem participação)
  await falsa.servico.admin.criar({ email: 'solto@buffet-b.test', appMetadata: { buffet_id: B } });
  // um usuário com o buffet B em `app_metadata` mas com participação em OUTRO buffet: fica
  const deOutro = await criarAcessoNoBuffet(falsa, membros, OUTRO, { email: 'adm@outro.test', senha: 'segredo-1' });
  await falsa.servico.admin.atualizar(deOutro.id, { appMetadata: { buffet_id: B } });

  await catalogo.mudarSituacao(B, 'em exclusao');
  return { d, bancos, catalogo, falsa, membros, registro, deOutro, avancar: (ms: number) => void (relogio += ms), agora };
}

describe('apagar um buffet de vez', () => {
  it('apagar B tira os dados, os arquivos, os membros, os usuários do Auth e a linha; o Regra 3 fica igual', async () => {
    const { d, bancos, catalogo, falsa, membros, registro, deOutro } = await montar();
    const antesDoRegra3 = fotografia(bancos.armazenamentoDe(REGRA_3));
    const membrosDoRegra3 = await membros.doBuffet(REGRA_3);

    expect(await apagarBuffetDeVez(d, B, QUEM)).toEqual({ nome: 'Buffet B', linhas: {} });

    expect(bancos.armazenamentoDe(B).length).toBe(0);
    expect(await membros.doBuffet(B)).toEqual([]);
    const usuarios = await falsa.servico.admin.listar();
    expect(usuarios.filter((u) => u.appMetadata.buffet_id === B).map((u) => u.id)).toEqual([deOutro.id]);
    for (const email of ['adm@buffet-b.test', 'cliente@buffet-b.test']) expect(usuarios.some((u) => u.email === identidadeDoEmail(B, email))).toBe(false);
    expect(await membros.doUsuario(deOutro.id)).toMatchObject({ buffetId: OUTRO });
    expect(await catalogo.porId(B)).toBeUndefined();
    expect(await catalogo.subdominioEmUso('buffet-b')).toBe(false);
    expect(fotografia(bancos.armazenamentoDe(REGRA_3))).toEqual(antesDoRegra3);
    expect(await membros.doBuffet(REGRA_3)).toEqual(membrosDoRegra3);
    expect(registro.todos().at(-1)).toMatchObject({ acao: 'apagar definitivamente', buffetId: B, usuarioId: 'u-dona', detalhes: { nome: 'Buffet B', linhas: {} } });
  });

  it('recusa o Regra 3, o buffet ativo e o desconhecido', async () => {
    const { d, bancos, catalogo, membros, registro } = await montar();
    const antes = { regra3: fotografia(bancos.armazenamentoDe(REGRA_3)), outro: fotografia(bancos.armazenamentoDe(OUTRO)), membros: membros.todos() };

    await expect(apagarBuffetDeVez(d, REGRA_3, QUEM)).rejects.toMatchObject({ motivo: 'protegido' });
    await expect(apagarBuffetDeVez(d, OUTRO, QUEM)).rejects.toMatchObject({ motivo: 'situacao' });
    await expect(apagarBuffetDeVez(d, D, QUEM)).rejects.toMatchObject({ motivo: 'desconhecido' });

    expect(fotografia(bancos.armazenamentoDe(REGRA_3))).toEqual(antes.regra3);
    expect(fotografia(bancos.armazenamentoDe(OUTRO))).toEqual(antes.outro);
    expect(membros.todos()).toEqual(antes.membros);
    expect((await catalogo.listar()).map((b) => b.id)).toEqual([REGRA_3, B, OUTRO]);
    expect(registro.todos()).toEqual([]);
  });

  it('a falha nos usuários deixa o buffet nos Excluídos (a próxima rodada tenta de novo)', async () => {
    const { d, falsa, catalogo, bancos } = await montar();
    const apagar = falsa.servico.admin.apagar;
    const falhaUmaVez = vi.fn(apagar).mockRejectedValueOnce(new Error('Auth fora do ar'));
    falsa.servico.admin.apagar = falhaUmaVez;

    await expect(apagarBuffetDeVez(d, B, QUEM)).rejects.toThrow('Auth fora do ar');
    expect(await catalogo.porId(B)).toMatchObject({ situacao: 'em exclusao' });
    expect(bancos.armazenamentoDe(B).getItem('encomendas:produtos')).not.toBeNull();

    await apagarBuffetDeVez(d, B, QUEM);
    expect(await catalogo.porId(B)).toBeUndefined();
  });

  it('a falha na auditoria depois de apagar não devolve erro nem deixa os arquivos para trás', async () => {
    const { d, bancos, catalogo, registro } = await montar();
    vi.spyOn(registro, 'registrar').mockRejectedValueOnce(new Error('Banco fora do ar'));
    const apagarArquivos = vi.spyOn(bancos, 'apagarArquivosDoBuffet');
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(apagarBuffetDeVez(d, B, QUEM)).resolves.toMatchObject({ nome: 'Buffet B' });
    expect(erro).toHaveBeenCalled();
    erro.mockRestore();
    expect(await catalogo.porId(B)).toBeUndefined();
    expect(apagarArquivos).toHaveBeenCalledWith(B);
    expect(bancos.armazenamentoDe(B).length).toBe(0);
  });

  it('os arquivos que ficaram saem na próxima rodada', async () => {
    const { d, bancos, catalogo, agora } = await montar();
    const apagarArquivos = vi.spyOn(bancos, 'apagarArquivosDoBuffet').mockRejectedValueOnce(new Error('Storage fora do ar'));
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(apagarBuffetDeVez(d, B, QUEM)).resolves.toMatchObject({ nome: 'Buffet B' });
    expect(erro).toHaveBeenCalled();
    erro.mockRestore();
    expect(await catalogo.porId(B)).toBeUndefined();
    expect(bancos.armazenamentoDe(B).getItem('encomendas:produto-midia:f1')).toBe(FOTO);
    expect(await bancos.buffetsComArquivos()).toEqual(expect.arrayContaining([REGRA_3, B]));

    expect(await apagarVencidos(d, agora())).toEqual({ apagados: [], falharam: [] });
    expect(bancos.armazenamentoDe(B).length).toBe(0);
    expect(await bancos.buffetsComArquivos()).toEqual([REGRA_3]);
    expect(apagarArquivos).not.toHaveBeenCalledWith(REGRA_3);
    expect(bancos.armazenamentoDe(REGRA_3).getItem('encomendas:produto-midia:f1')).toBe(FOTO);
  });

  it('a varredura não apaga os arquivos de um buffet criado durante a rodada (fora da lista do começo)', async () => {
    const { d, bancos, catalogo, agora } = await montar();
    // a lista do começo da rodada, sem o buffet C; ele é criado logo depois e já tem uma foto
    const doComeco = await catalogo.listar();
    vi.spyOn(catalogo, 'listar').mockResolvedValueOnce(doComeco);
    await catalogo.criar({ id: C, nome: 'Buffet C', subdominio: 'buffet-c' });
    bancos.armazenamentoDe(C).setItem('encomendas:produto-midia:f1', FOTO);
    const apagarArquivos = vi.spyOn(bancos, 'apagarArquivosDoBuffet');

    expect(await apagarVencidos(d, agora())).toEqual({ apagados: [], falharam: [] });
    expect(bancos.armazenamentoDe(C).getItem('encomendas:produto-midia:f1')).toBe(FOTO);
    expect(apagarArquivos).not.toHaveBeenCalled();
  });

  it('sozinho: só os vencidos', async () => {
    const { d, catalogo, registro, avancar, agora, falsa } = await montar();
    await catalogo.criar({ id: C, nome: 'Buffet C', subdominio: 'buffet-c' });
    await catalogo.criar({ id: D, nome: 'Buffet D', subdominio: 'buffet-d' });
    avancar(PRAZO_DA_EXCLUSAO_EM_DIAS * DIA + 1);
    // B venceu; C entrou nos Excluídos agora (vence no futuro); D e OUTRO estão ativos
    await catalogo.mudarSituacao(C, 'em exclusao');

    expect(await apagarVencidos(d, agora())).toEqual({ apagados: [B], falharam: [] });
    expect((await catalogo.listar()).map((b) => [b.id, b.situacao])).toEqual([
      [REGRA_3, 'ativo'],
      [OUTRO, 'ativo'],
      [C, 'em exclusao'],
      [D, 'ativo'],
    ]);
    expect(registro.todos().at(-1)).toMatchObject({ ...QUEM_APAGA_SOZINHO, buffetId: B, acao: 'apagar definitivamente' });

    // um que falha vai para `falharam` sem parar os outros
    await catalogo.mudarSituacao(D, 'em exclusao');
    avancar(PRAZO_DA_EXCLUSAO_EM_DIAS * DIA + 1);
    await criarAcessoNoBuffet(falsa, d.membros as ReturnType<typeof criarMembrosNaMemoria>, C, { email: 'adm@buffet-c.test', senha: 'segredo-1' });
    const apagar = falsa.servico.admin.apagar;
    falsa.servico.admin.apagar = vi.fn(apagar).mockRejectedValueOnce(new Error('Auth fora do ar'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const resultado = await apagarVencidos(d, agora());
    vi.mocked(console.error).mockRestore();
    expect(resultado).toEqual({ apagados: [D], falharam: [C] });
    expect(await catalogo.porId(C)).toMatchObject({ situacao: 'em exclusao' });
  });

  it('o prazo é de 3 dias', async () => {
    expect(PRAZO_DA_EXCLUSAO_EM_DIAS).toBe(3);
    const { catalogo, agora } = await montar();
    const b = await catalogo.mudarSituacao(B, 'em exclusao');
    expect(Date.parse(b.apagarEm!) - agora()).toBe(3 * 24 * 60 * 60 * 1000);
  });

  it('o catálogo do Supabase chama a função com o nome do parâmetro', async () => {
    const chamadas: [string, unknown][] = [];
    const cliente = {
      rpc: async (nome: string, args: unknown) => {
        chamadas.push([nome, args]);
        return { data: { produtos: 2 }, error: null };
      },
    } as unknown as SupabaseClient;
    expect(await criarCatalogoSupabase(cliente).apagarDeVez!(B)).toEqual({ produtos: 2 });
    expect(chamadas).toEqual([['apagar_buffet_de_vez', { p_buffet: B }]]);
  });

  it('no Supabase, os arquivos saem só de b/<buffet>/ (todas as subpastas) e o Regra 3 é recusado', async () => {
    // o bucket de mentira: pastas sem `id`, arquivos com `id`; só responde à pasta pedida com `/` no fim
    const arvore: Record<string, { name: string; id: string | null }[]> = {
      'b/': [
        { name: B, id: null },
        { name: REGRA_3, id: null },
        { name: 'nao-e-buffet', id: null },
      ],
      [`b/${B}/`]: [
        { name: 'encomendas', id: null },
        { name: 'solto.png', id: 'a1' },
      ],
      [`b/${B}/encomendas/`]: [{ name: 'produto-midia', id: null }],
      [`b/${B}/encomendas/produto-midia/`]: [
        { name: 'f1', id: 'a2' },
        { name: 'f2', id: 'a3' },
      ],
      // um nome que sairia da pasta: nada é apagado
      [`b/${D}/`]: [
        { name: 'f1', id: 'a4' },
        { name: '..', id: null },
      ],
    };
    const removidos: string[][] = [];
    const cliente = {
      storage: {
        from: () => ({
          list: async (pasta: string, o: { limit: number; offset: number }) => ({ data: (arvore[pasta] ?? []).slice(o.offset, o.offset + o.limit), error: null }),
          remove: async (caminhos: string[]) => {
            removidos.push(caminhos);
            return { data: [], error: null };
          },
        }),
      },
    } as unknown as SupabaseClient;
    const bancos = criarBancoSupabase(cliente);

    expect(await bancos.buffetsComArquivos!()).toEqual([B, REGRA_3]);
    expect(await bancos.apagarArquivosDoBuffet!(B)).toBe(3);
    expect(removidos.flat().sort()).toEqual([`b/${B}/encomendas/produto-midia/f1`, `b/${B}/encomendas/produto-midia/f2`, `b/${B}/solto.png`]);
    removidos.length = 0;
    await expect(bancos.apagarArquivosDoBuffet!(REGRA_3)).rejects.toThrow();
    await expect(bancos.apagarArquivosDoBuffet!(D)).rejects.toThrow('nome inesperado');
    expect(removidos).toEqual([]);
  });
});
