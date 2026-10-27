/**
 * Vários buffets, F0: a migração `20261027120000_varios-buffets-f0.sql` conferida pelo TEXTO (não há Postgres local nos
 * testes): toda função nova recusa buffet vazio, toda instrução sobre uma tabela de dados filtra ou grava o buffet, toda
 * coleção do servidor ganhou `buffet_id`, toda função que o servidor chama tem a versão com `p_buffet`, e só o
 * service_role executa.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REGRA_3 } from './buffets';
import { COLECOES } from './tabelas';

const sql = readFileSync(new URL('../supabase/migrations/20261027120000_varios-buffets-f0.sql', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
/** Sem os comentários (o bloco de "desfazer" fica num comentário e não conta). */
const codigo = sql
  .split('\n')
  .filter((l) => !l.trimStart().startsWith('--'))
  .join('\n');

interface Funcao {
  nome: string;
  parametros: string;
  cabecalho: string;
  corpo: string;
}
const funcoes: Funcao[] = [...codigo.matchAll(/create function public\.(\w+)\(([\s\S]*?)\)\s*returns([\s\S]*?)as \$\$([\s\S]*?)\$\$;/g)].map((m) => ({
  nome: m[1],
  parametros: m[2].replace(/\s+/g, ' ').trim(),
  cabecalho: m[3],
  corpo: m[4],
}));

/** As tabelas com dados de um buffet. */
const TABELAS_DO_BUFFET = [
  ...new Set(Object.values(COLECOES).map((c) => c.tabela)),
  'colecao_de_teste',
  'configuracoes',
  'colecoes',
  'contadores',
  'versoes_das_chaves',
  'lembrancas',
  'cache_do_frete',
  'consultas_do_frete',
  'sessoes_das_abas',
  'documentos',
  'versoes_gerais',
];

/** As funções que o servidor novo chama (`banco-de-chaves.ts`, `sessoes.ts`, `frete.ts`), todas com `p_buffet`. */
const CHAMADAS_PELO_SERVIDOR = [
  'ler_chaves',
  'gravar_chaves',
  'versao_geral',
  'subir_versao_geral',
  'proximo_numero',
  'ler_sessoes_das_abas',
  'guardar_sessao_da_aba',
  'trocar_tokens_da_aba',
  'apagar_sessao_da_aba',
  'registrar_consulta_do_frete',
];

describe('a migração dos vários buffets (F0)', () => {
  it('só acrescenta: nada é apagado, trocado ou renomeado', () => {
    expect(codigo).not.toMatch(/\bdrop\s/i);
    expect(codigo).not.toMatch(/create or replace/i);
    expect(codigo).not.toMatch(/\brename\b/i);
    expect(codigo).not.toMatch(/alter column/i);
    // e o "desfazer" está escrito (num comentário)
    expect(sql).toMatch(/DESFAZER \(rollback\)/);
  });

  it('o Regra 3 entra com o id fixo do código, o subdomínio regra3 e o piso 5400', () => {
    expect(codigo).toContain(`values ('${REGRA_3}', 'Regra 3', 'ativo', 5400)`);
    expect(codigo).toContain(`values ('regra3', '${REGRA_3}', 'ativo')`);
    expect(codigo).toMatch(/insert into public\.versoes_gerais[\s\S]*?last_value from public\.versao_geral/);
  });

  it('toda coleção do servidor (e as outras tabelas de um buffet) ganha buffet_id com o Regra 3 de padrão e o único por buffet', () => {
    const listaDasColecoes = /foreach v_tabela in array array\[([\s\S]*?)\] loop\s*execute format\(\s*'alter table public\.%I add column buffet_id uuid not null default %L references public\.buffets \(id\)'[\s\S]*?_buffet_id_id_unico/.exec(codigo);
    expect(listaDasColecoes).not.toBeNull();
    for (const { tabela } of Object.values(COLECOES)) expect(listaDasColecoes![1], tabela).toContain(`'${tabela}'`);
    for (const tabela of ['configuracoes', 'colecoes', 'contadores', 'versoes_das_chaves', 'lembrancas', 'cache_do_frete', 'consultas_do_frete', 'sessoes_das_abas', 'documentos'])
      expect(codigo, tabela).toMatch(new RegExp(`'${tabela}'[\\s\\S]*?add column buffet_id uuid not null default`));
    for (const unico of [
      'configuracoes (buffet_id, chave)',
      'colecoes (buffet_id, chave)',
      'colecoes (buffet_id, tabela)',
      'contadores (buffet_id, nome)',
      'versoes_das_chaves (buffet_id, chave)',
      'lembrancas (buffet_id, nome)',
      'cache_do_frete (buffet_id, chave)',
      'sessoes_das_abas (buffet_id, chave)',
    ])
      expect(codigo, unico).toMatch(new RegExp(`create unique index \\w+ on public\\.${unico.replace(/[()]/g, (x) => `\\${x}`)}`));
    expect(codigo).toContain('unique (buffet_id, numero) deferrable initially deferred');
    expect(codigo).toContain('unique (buffet_id, chave_da_operacao) deferrable initially deferred');
  });

  it('cada função que o servidor chama tem a versão com p_buffet (e a lista de tabelas da gravar_chave tem todas as coleções)', () => {
    const comBuffet = funcoes.filter((f) => f.parametros.startsWith('p_buffet uuid'));
    for (const nome of CHAMADAS_PELO_SERVIDOR) expect(comBuffet.map((f) => f.nome), nome).toContain(nome);
    const gravar = comBuffet.find((f) => f.nome === 'gravar_chave')!;
    for (const { tabela } of Object.values(COLECOES)) expect(gravar.corpo, tabela).toContain(`'${tabela}'`);
  });

  it('toda função nova recusa o buffet vazio logo no começo, é security invoker com search_path vazio', () => {
    expect(funcoes.length).toBeGreaterThanOrEqual(12);
    for (const f of funcoes) {
      expect(f.parametros.startsWith('p_buffet uuid'), f.nome).toBe(true);
      expect(f.corpo, f.nome).toMatch(/^\s*(declare[\s\S]*?)?begin\s+if p_buffet is null then\s+raise exception '[^']*falta o buffet'/);
      expect(f.cabecalho, f.nome).toContain('security invoker');
      expect(f.cabecalho, f.nome).toContain("set search_path = ''");
    }
  });

  it('toda instrução dinâmica (execute format) filtra ou grava pelo buffet', () => {
    const dinamicas = funcoes.flatMap((f) => [...f.corpo.matchAll(/execute format\(([\s\S]*?);/g)].map((m) => ({ funcao: f.nome, texto: m[1] })));
    expect(dinamicas.length).toBeGreaterThanOrEqual(7);
    for (const d of dinamicas) {
      expect(d.texto, `${d.funcao}: ${d.texto}`).toMatch(/buffet_id/);
      expect(d.texto, `${d.funcao}: ${d.texto}`).toMatch(/using[\s\S]*p_buffet/);
    }
  });

  it('toda instrução sobre uma tabela de um buffet, dentro das funções novas, usa o buffet', () => {
    const tabelas = new RegExp(`public\\.(?:${TABELAS_DO_BUFFET.join('|')})\\b|public\\.%I`);
    let conferidas = 0;
    for (const f of funcoes)
      for (const instrucao of f.corpo.split(';')) {
        if (!tabelas.test(instrucao)) continue;
        conferidas++;
        expect(instrucao, `${f.nome}: ${instrucao.trim()}`).toMatch(/buffet_id|p_buffet/);
        // nos filtros, a coluna do buffet aparece junto do valor do buffet
        if (/\b(where|update|delete)\b/i.test(instrucao) && !/insert into/i.test(instrucao))
          expect(instrucao, `${f.nome}: ${instrucao.trim()}`).toMatch(/buffet_id = (?:p_buffet|\$\d)/);
      }
    expect(conferidas).toBeGreaterThan(25);
  });

  it('as gravações por buffet usam o único por buffet (on conflict com buffet_id)', () => {
    const conflitos = [...funcoes.map((f) => f.corpo).join('\n').matchAll(/on conflict \(([^)]*)\)/g)].map((m) => m[1]);
    expect(conflitos.length).toBeGreaterThan(5);
    for (const c of conflitos) expect(c.startsWith('buffet_id'), c).toBe(true);
  });

  it('RLS ligada nas tabelas novas e só o service_role executa as funções novas', () => {
    for (const tabela of ['buffets', 'enderecos_dos_buffets', 'acessos_da_plataforma', 'versoes_gerais']) expect(codigo).toContain(`'${tabela}'`);
    expect(codigo).toMatch(/alter table public\.%I enable row level security/);
    const permissoes = /foreach v_funcao in array array\[([\s\S]*?)\] loop\s*execute format\('revoke execute on function %s from public, anon, authenticated'/.exec(codigo);
    expect(permissoes).not.toBeNull();
    for (const f of funcoes) {
      const tipos = f.parametros
        .split(',')
        .map((p) => p.trim().split(/\s+/)[1])
        .join(', ');
      expect(permissoes![1], f.nome).toContain(`'public.${f.nome}(${tipos})'`);
    }
  });
});
