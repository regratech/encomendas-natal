/**
 * Vários buffets, passo M2 (28/10/2026): a migração `20261028120000_varios-buffets-m2.sql` conferida pelo TEXTO (não há
 * Postgres nos testes; o ensaio é no Supabase local). Depois dela, as chaves por buffet são as de verdade: nenhuma chave
 * primária nem único antigo (sem o buffet) sobra nas tabelas da F0, `buffet_id` fica sem padrão em todas, as funções
 * antigas que ninguém chama saem e as três que o caminho antigo ainda chama passam a ser só do Regra 3. E o primeiro
 * número de pedido de cada buffet vem de `buffets.primeiro_numero_do_pedido` (não do 5400 de todos).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REGRA_3 } from './buffets';

const pasta = new URL('../supabase/migrations/', import.meta.url);
const ler = (nome: string) => readFileSync(new URL(nome, pasta), 'utf8').replace(/\r\n/g, '\n');
const semComentarios = (sql: string) =>
  sql
    .split('\n')
    .filter((l) => !l.trimStart().startsWith('--'))
    .join('\n');
const sql = ler('20261028120000_varios-buffets-m2.sql');
const codigo = semComentarios(sql);
const f0Bruto = ler('20261027120000_varios-buffets-f0.sql');
const f0 = semComentarios(f0Bruto);

/** Os itens de um `array[...]` logo depois de `marca` (procurado no texto com os comentários, que marcam os laços). */
function lista(texto: string, marca: RegExp): string[] {
  const achado = new RegExp(`${marca.source}[\\s\\S]*?array\\[([\\s\\S]*?)\\]`).exec(texto);
  return [...(achado?.[1] ?? '').matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
}

/** As tabelas que ganharam `buffet_id` na F0 (as coleções e as outras). */
const COLECOES_DA_F0 = lista(f0Bruto, /-- as coleções \(uma linha por registro; `id` é a chave de hoje\)\s*foreach v_tabela in/);
const OUTRAS_DA_F0 = lista(f0Bruto, /-- as outras tabelas com dados de um buffet \(cada uma com a sua chave de hoje\)\s*foreach v_tabela in/);
const TODAS_DA_F0 = [...COLECOES_DA_F0, ...OUTRAS_DA_F0];

describe('o passo M2 dos vários buffets', () => {
  it('as listas da F0 foram lidas (20 coleções e 9 outras tabelas)', () => {
    expect(COLECOES_DA_F0).toHaveLength(20);
    expect(OUTRAS_DA_F0).toEqual(['configuracoes', 'colecoes', 'contadores', 'versoes_das_chaves', 'lembrancas', 'cache_do_frete', 'consultas_do_frete', 'sessoes_das_abas', 'documentos']);
  });

  it('toda coleção troca a chave primária antiga por (buffet_id, id), usando o único da F0', () => {
    const daColecao = lista(sql, /-- as coleções \(uma linha por registro\): `\(buffet_id, id\)`\s*foreach v_tabela in/);
    expect([...daColecao].sort()).toEqual([...COLECOES_DA_F0].sort());
    expect(codigo).toContain("execute format('alter table public.%I drop constraint %I', v_tabela, v_tabela || '_pkey');");
    expect(codigo).toContain(
      "execute format('alter table public.%I add constraint %I primary key using index %I', v_tabela, v_tabela || '_pkey', v_tabela || '_buffet_id_id_unico');",
    );
    // os índices que viram chave primária existem na F0 com estes nomes
    expect(f0).toContain("execute format('create unique index %I on public.%I (buffet_id, id)', v_tabela || '_buffet_id_id_unico', v_tabela);");
  });

  it('as outras tabelas: (buffet_id, chave) e (buffet_id, nome), com os únicos que a F0 criou', () => {
    const porChave = lista(sql, /-- as tabelas de chave\/valor: `\(buffet_id, chave\)`\s*foreach v_tabela in/);
    const porNome = lista(sql, /-- as tabelas com nome: `\(buffet_id, nome\)`\s*foreach v_tabela in/);
    expect(porChave).toEqual(['configuracoes', 'colecoes', 'versoes_das_chaves', 'cache_do_frete', 'sessoes_das_abas', 'documentos']);
    expect(porNome).toEqual(['contadores', 'lembrancas']);
    for (const t of porChave) expect(f0, t).toContain(`create unique index ${t}_buffet_id_chave_unico on public.${t} (buffet_id, chave);`);
    for (const t of porNome) expect(f0, t).toContain(`create unique index ${t}_buffet_id_nome_unico on public.${t} (buffet_id, nome);`);
    expect(codigo).toContain("v_tabela || '_buffet_id_chave_unico'");
    expect(codigo).toContain("v_tabela || '_buffet_id_nome_unico'");
    // só `consultas_do_frete` fica com a chave dela (o número sorteado pelo banco), e a conferência sabe disso
    const comChaveNova = [...COLECOES_DA_F0, ...porChave, ...porNome];
    expect(TODAS_DA_F0.filter((t) => !comChaveNova.includes(t))).toEqual(['consultas_do_frete']);
    expect(codigo).toContain("<> 'consultas_do_frete_pkey'");
  });

  it('os únicos antigos saem; os por buffet da F0 ficam', () => {
    expect(codigo).toContain('alter table public.colecoes drop constraint colecoes_tabela_key;');
    expect(codigo).toContain('alter table public.pedidos drop constraint pedidos_numero_unico;');
    expect(codigo).toContain('alter table public.movimentacoes drop constraint movimentacoes_chave_da_operacao_unica;');
    expect(f0).toContain('create unique index colecoes_buffet_id_tabela_unico on public.colecoes (buffet_id, tabela);');
    expect(f0).toContain('unique (buffet_id, numero) deferrable initially deferred');
    expect(f0).toContain('unique (buffet_id, chave_da_operacao) deferrable initially deferred');
    // nada apaga um único por buffet
    expect(codigo).not.toMatch(/drop (constraint|index) [a-z_]*buffet/);
  });

  it('buffet_id fica sem padrão em TODAS as tabelas da F0 (uma gravação sem o buffet é recusada)', () => {
    const semPadrao = lista(sql, /-- 3\. Sem padrão para o buffet[^\n]*\n[\s\S]*?foreach v_tabela in/);
    expect([...semPadrao].sort()).toEqual([...TODAS_DA_F0].sort());
    expect(codigo).toContain("execute format('alter table public.%I alter column buffet_id drop default', v_tabela);");
    expect(codigo).not.toMatch(/set default/i);
  });

  it('a conferência no fim volta tudo atrás se sobrar chave ou único sem o buffet, tabela sem chave ou padrão no buffet', () => {
    const conferidas = lista(sql, /v_tabelas constant text\[\] :=/);
    expect([...conferidas].sort()).toEqual([...TODAS_DA_F0].sort());
    expect(codigo).toMatch(/\(i\.indisprimary or i\.indisunique\)\s*and a\.attname <> 'buffet_id'/);
    expect(codigo).toContain("raise exception 'M2: sobrou chave ou único sem o buffet: %'");
    expect(codigo).toContain("raise exception 'M2: tabela sem chave primária: %'");
    expect(codigo).toContain("raise exception 'M2: buffet_id ainda com padrão em: %'");
  });

  it('não mexe em nenhuma linha', () => {
    expect(codigo).not.toMatch(/^\s*(insert into|update|delete from)\s/im);
    expect(codigo).not.toMatch(/\btruncate\b/i);
  });

  it('as funções antigas: saem as que ninguém chama; as três do caminho antigo ficam só do Regra 3', () => {
    const apagadas = [...codigo.matchAll(/^drop function public\.(\w+)\(([^)]*)\);/gm)].map((m) => `${m[1]}(${m[2]})`);
    expect(apagadas).toEqual([
      'ler_chaves(text[])',
      'gravar_chaves(json, json)',
      'subir_versao_geral()',
      'versao_geral()',
      'ler_sessoes_das_abas(text[])',
      'guardar_sessao_da_aba(text, text, text, text, boolean, timestamptz)',
      'trocar_tokens_da_aba(text, integer, text, text)',
      'apagar_sessao_da_aba(text)',
      'registrar_consulta_do_frete(text, integer, integer)',
    ]);
    // nada apaga uma função com o buffet
    expect(codigo).not.toMatch(/drop function[^;]*uuid/);
    for (const [nome, chamada] of [
      ['gravar_chave(p_mudanca json)', `perform public.gravar_chave('${REGRA_3}'::uuid, p_mudanca);`],
      ['proximo_numero(p_contador text, p_minimo integer)', `return public.proximo_numero('${REGRA_3}'::uuid, p_contador, p_minimo);`],
      ['garantir_ultimo_numero(p_contador text, p_ultimo integer)', `return public.garantir_ultimo_numero('${REGRA_3}'::uuid, p_contador, p_ultimo);`],
    ]) {
      expect(codigo, nome).toContain(`create or replace function public.${nome}`);
      expect(codigo, nome).toContain(chamada);
    }
    expect(codigo).toMatch(/revoke execute on function %s from public, anon, authenticated/);
  });

  it('o código só chama sem o buffet as três que ficaram (e só no caminho antigo, do Regra 3)', () => {
    const servidor = join(process.cwd(), 'server');
    const semBuffet: string[] = [];
    for (const nome of readdirSync(servidor).filter((n) => n.endsWith('.ts') && !n.includes('.test.'))) {
      const texto = readFileSync(join(servidor, nome), 'utf8');
      for (const m of texto.matchAll(/\.rpc\('(\w+)', \{([^}]*)\}/g)) if (!m[2].includes('p_buffet')) semBuffet.push(`${nome}:${m[1]}`);
    }
    expect(semBuffet.sort()).toEqual(['armazenamento-em-tabelas.ts:garantir_ultimo_numero', 'armazenamento-em-tabelas.ts:gravar_chave', 'armazenamento-em-tabelas.ts:proximo_numero']);
  });

  it('o primeiro número de pedido é o de cada buffet: vem de buffets.primeiro_numero_do_pedido, nunca de um 5400 fixo', () => {
    // a definição mais nova de cada função de número (as com o buffet vêm da F0; as sem o buffet, da M2)
    const nomes = readdirSync(pasta).filter((n) => n.endsWith('.sql')).sort();
    const corpos = nomes.flatMap((n) =>
      [...semComentarios(ler(n)).matchAll(/function public\.(proximo_numero|garantir_ultimo_numero)\(([^)]*)\)[\s\S]*?as \$\$([\s\S]*?)\$\$;/g)].map((m) => ({
        chave: `${m[1]}(${m[2].replace(/\s+/g, ' ')})`,
        corpo: m[3],
      })),
    );
    const maisNovas = new Map(corpos.map((c) => [c.chave, c.corpo]));
    const comBuffet = maisNovas.get('proximo_numero(p_buffet uuid, p_contador text, p_minimo integer)')!;
    expect(comBuffet).toContain('select b.primeiro_numero_do_pedido into v_piso from public.buffets b where b.id = p_buffet;');
    expect(comBuffet).toMatch(/greatest\(coalesce\(p_minimo, 0\), v_piso\)/);
    for (const [chave, corpo] of maisNovas) expect(corpo, chave).not.toMatch(/5400/);
    // o 5400 é só o primeiro número do Regra 3 (a linha dele na F0)
    expect(f0).toContain(`values ('${REGRA_3}', 'Regra 3', 'ativo', 5400)`);
  });
});
