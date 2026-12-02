/**
 * Regra+ parte 5 (26/11/2026): as telas de receitas, insumos e preparos. O membro de leitura lê pela ponte o mesmo que
 * o administrador recebe (inclusive o estoque e os usos de um insumo) e não grava nada.
 */
import { describe, expect, it } from 'vitest';
import type { Repositorios } from '@/dados/repositorios';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { CHAVES_DE_QUEM_PEDE, chavesPrevistas } from './chaves-dos-metodos';
import { criarFonteSemEstado, type FonteDeDados } from './fonte-de-dados';
import { criarMembrosNaMemoria } from './membros';
import { criarConferidorNaMemoria, criarVinculosNaMemoria, type EntradaDoRegramais } from './regramais';

const LOJA_A = '00000000-0000-4000-8000-0000000000f1';
const LOJA_B = '00000000-0000-4000-8000-0000000000b2';
const BUFFETS = [
  { id: REGRA_3, subdominio: 'regra3', nome: 'Regra 3' },
  { id: LOJA_A, subdominio: 'fulano', nome: 'Loja A' },
  { id: LOJA_B, subdominio: 'outro', nome: 'Loja B' },
];
const API = 'https://menu.festasalva.com.br';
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

async function noBuffet<T>(fonte: FonteDeDados, buffet: string, chaves: string[], tarefa: (repos: Repositorios) => Promise<T>) {
  const exec = fonte.abrir(buffet);
  await exec.precarregar([...CHAVES_DE_QUEM_PEDE, ...chaves]);
  return exec.executar((repos) => tarefa(repos));
}

async function montar() {
  const bancos = criarBancosNaMemoria();
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: true });
  const falsa = criarAutenticacaoFalsa();
  const vinculos = criarVinculosNaMemoria({ lojas: BUFFETS.map((b) => b.id), administradoras: [] });
  await vinculos.ligar('d1', LOJA_A);
  const app = criarApp(fonte, {
    autenticacao: falsa.servico,
    membros: criarMembrosNaMemoria(),
    buffets: { catalogo: criarCatalogoNaMemoria(BUFFETS), configuracao: configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' }) },
    regramais: { conferidor: criarConferidorNaMemoria(TOKENS), vinculos, origens: [ORIGEM] },
  });
  const chamar = async (token: string, grupo: string, metodo: string, args: unknown[] = []) => {
    const r = await app.request(`${API}/api/repositorio`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ grupo, metodo, args }),
    });
    const texto = await r.text();
    return { status: r.status, corpo: (texto ? JSON.parse(texto) : null) as { resultado?: unknown } | null };
  };
  // quem não entrou, na loja A pelo endereço dela (a vitrine abre sem login)
  const chamarSemLogin = async (grupo: string, metodo: string, args: unknown[] = []) => {
    const r = await app.request('https://fulano.exemplo.test/api/repositorio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grupo, metodo, args }),
    });
    const texto = await r.text();
    return { status: r.status, corpo: (texto ? JSON.parse(texto) : null) as { resultado?: unknown } | null };
  };
  return { app, fonte, bancos, chamar, chamarSemLogin };
}

type Chamar = Awaited<ReturnType<typeof montar>>['chamar'];
type ComSaldo = { id: string; saldo: number };

/** Cadastra um insumo só na loja A (a ligada ao dono e ao membro de leitura) e devolve o id. */
async function primeiroInsumo(fonte: FonteDeDados) {
  const chaves = chavesPrevistas('insumos', 'salvar', []);
  const insumo = await noBuffet(fonte, LOJA_A, chaves, (r) =>
    r.insumos.salvar({ nome: 'Farinha de teste', categoria: '', unidade: 'kg', precoPorEmbalagem: 5, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir' }),
  );
  return { id: insumo.id };
}
async function saldoDe(chamar: Chamar, id: string) {
  return ((await chamar('tk-dono', 'insumos', 'listar')).corpo?.resultado as ComSaldo[]).find((i) => i.id === id)!.saldo;
}
const compra = (alvoId: string, quantidade: number, chaveDaOperacao: string) => [{ alvo: 'insumo', alvoId, tipo: 'compra', quantidade, chaveDaOperacao }];

describe('Receitas, insumos e preparos no Regra+: leitura', () => {
  it('leitura lê o estoque', async () => {
    const { fonte, chamar } = await montar();
    const insumo = await primeiroInsumo(fonte);
    // uma movimentação, para a lista não vir vazia nos dois lados
    expect((await chamar('tk-dono', 'estoque', 'lancar', compra(insumo.id, 5, 'ponte-1'))).status).toBe(200);
    const leituras: [string, string, unknown[]][] = [
      ['receitas', 'listar', []],
      ['insumos', 'listar', []],
      ['preparos', 'listar', []],
      ['categorias', 'listar', []],
      ['precos', 'obter', []],
      ['fornecedores', 'listar', []],
      ['estoque', 'movimentacoes', []],
      ['estoque', 'movimentacoes', [{ alvo: 'insumo', alvoId: insumo.id }]],
      ['insumos', 'usos', [insumo.id]],
    ];
    for (const [grupo, metodo, args] of leituras) {
      const adm = await chamar('tk-dono', grupo, metodo, args);
      const leitura = await chamar('tk-leitura', grupo, metodo, args);
      expect([`${grupo}.${metodo}`, leitura.status]).toEqual([`${grupo}.${metodo}`, 200]);
      expect(leitura.corpo?.resultado).toEqual(adm.corpo?.resultado);
    }
    const movs = (await chamar('tk-leitura', 'estoque', 'movimentacoes')).corpo?.resultado as { alvoId: string }[];
    expect(movs.map((m) => m.alvoId)).toEqual([insumo.id]);
  });

  it('leitura não grava', async () => {
    const { fonte, chamar } = await montar();
    const insumo = await primeiroInsumo(fonte);
    const antes = await saldoDe(chamar, insumo.id);
    const gravacoes: [string, string, unknown[]][] = [
      ['receitas', 'criar', [{}]],
      ['receitas', 'salvar', [{ id: 'x' }]],
      ['receitas', 'excluir', ['x']],
      ['insumos', 'salvar', [{ nome: 'X' }]],
      ['insumos', 'excluir', [insumo.id]],
      ['insumos', 'definirAtivo', [insumo.id, false]],
      ['preparos', 'salvar', [{ nome: 'X' }]],
      ['preparos', 'excluir', ['x']],
      ['preparos', 'definirAtivo', ['x', false]],
      ['preparos', 'produzir', ['x', 1]],
      ['estoque', 'lancar', compra(insumo.id, 9, 'leitura-1')],
      ['estoque', 'inventario', [[]]],
      ['compras', 'adicionarFaltasDaReceita', ['x']],
      ['importacao', 'aplicarInsumos', [[]]],
      ['importacao', 'aplicarEstoque', [[]]],
      ['importacao', 'aplicarReceitas', [[]]],
      ['importacao', 'aplicarProdutos', [[]]],
    ];
    for (const [grupo, metodo, args] of gravacoes) {
      expect([`${grupo}.${metodo}`, (await chamar('tk-leitura', grupo, metodo, args)).status]).toEqual([`${grupo}.${metodo}`, 403]);
    }
    // nada mudou
    expect(((await chamar('tk-dono', 'estoque', 'movimentacoes')).corpo?.resultado as unknown[]).length).toBe(0);
    expect(await saldoDe(chamar, insumo.id)).toBe(antes);
  });

  it('ADM pela ponte grava e o saldo muda', async () => {
    const { fonte, chamar } = await montar();
    const insumo = await primeiroInsumo(fonte);
    const antes = await saldoDe(chamar, insumo.id);
    expect((await chamar('tk-dono', 'estoque', 'lancar', compra(insumo.id, 7, 'adm-1'))).status).toBe(200);
    expect(await saldoDe(chamar, insumo.id)).toBe(antes + 7);
  });
});
