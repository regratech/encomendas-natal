/**
 * Regra+ parte 2 (18/11/2026): as telas de Pedidos do Regra+. O membro de leitura lê pela ponte o mesmo que o
 * administrador recebe (7 métodos), não grava nada, e o comprovante abre pela ponte para o administrador e a leitura.
 */
import { describe, expect, it } from 'vitest';
import type { Repositorios } from '@/dados/repositorios';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { COMPROVANTE_DE_TESTE } from '../testes/comprovante';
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
  // um produto à venda com preço, em cada loja (o pedido só nasce de produto à venda)
  const criarPedido = (loja: string, conta: string) =>
    noBuffet(fonte, loja, [...chavesPrevistas('pedidos', 'criar', []), 'encomendas:produtos', 'encomendas:categorias'], async (r) => {
      const categoria = (await r.categorias.listar())[0];
      const produto = await r.produtos.criar({ nome: 'Torta de teste', categoria, disponibilidade: 'a-venda', embalagemId: '', modoDePreco: 'informado', precoInformado: 10 } as never);
      const item = { produtoId: produto.id, nome: produto.nome, modo: 'unidades' as const, quantidade: 1, precoAplicado: 10, valor: 10 };
      return r.pedidos.criar({ contaId: conta, itens: [item], subtotal: 10, total: 10, formaDePagamento: 'pix', comprovante: COMPROVANTE_DE_TESTE } as never);
    });
  const pedidoA = await criarPedido(LOJA_A, 'conta-a');
  const pedidoB = await criarPedido(LOJA_B, 'conta-b');
  await noBuffet(fonte, LOJA_A, ['encomendas:veiculos'], (r) => r.veiculos.salvar({ id: 'va', nome: 'Carro da A', placa: 'AAA1A11' } as never));
  const pedir = (endereco: string, token?: string, init: RequestInit = {}) =>
    app.request(endereco, { ...init, headers: { ...(token !== undefined && { Authorization: `Bearer ${token}` }), ...(init.body ? { 'Content-Type': 'application/json' } : {}) } });
  const chamar = async (token: string, grupo: string, metodo: string, args: unknown[] = []) => {
    const r = await pedir(`${API}/api/repositorio`, token, { method: 'POST', body: JSON.stringify({ grupo, metodo, args }) });
    const texto = await r.text();
    return { status: r.status, corpo: (texto ? JSON.parse(texto) : null) as { resultado?: unknown } | null };
  };
  return { fonte, pedidoA, pedidoB, pedir, chamar };
}

describe('Pedidos no Regra+: leitura', () => {
  it('leitura lê os pedidos', async () => {
    const { pedidoA, chamar } = await montar();
    const leituras: [string, string, unknown[]][] = [
      ['pedidos', 'listar', []],
      ['pedidos', 'obter', [pedidoA.id]],
      ['configuracao', 'obter', []],
      ['veiculos', 'listar', []],
      ['entregadores', 'listar', []],
      ['avaliacoes', 'listar', []],
      ['notificacoes', 'doPedido', [pedidoA.id]],
    ];
    for (const [grupo, metodo, args] of leituras) {
      const adm = await chamar('tk-dono', grupo, metodo, args);
      const leitura = await chamar('tk-leitura', grupo, metodo, args);
      expect([`${grupo}.${metodo}`, leitura.status]).toEqual([`${grupo}.${metodo}`, 200]);
      // o mesmo que o administrador recebe
      expect(leitura.corpo?.resultado).toEqual(adm.corpo?.resultado);
    }
    // e são os dados da loja ligada (a A), não da B
    const lista = (await chamar('tk-leitura', 'pedidos', 'listar')).corpo?.resultado as { id: string }[];
    expect(lista.map((p) => p.id)).toEqual([pedidoA.id]);
    expect(((await chamar('tk-leitura', 'veiculos', 'listar')).corpo?.resultado as { nome: string }[]).map((v) => v.nome)).toEqual(['Carro da A']);
    // a configuração completa (não o recorte público) e sem a marca de "outro buffet"
    const config = (await chamar('tk-leitura', 'configuracao', 'obter')).corpo?.resultado as Record<string, unknown>;
    expect(config.nomeOficial).toBe('Loja A');
    expect(config.outroBuffet).toBeUndefined();
  });

  it('leitura não grava', async () => {
    const { pedidoA, chamar } = await montar();
    const gravacoes: [string, string, unknown[]][] = [
      ['pedidos', 'salvar', [pedidoA]],
      ['pedidos', 'cancelar', [pedidoA.id]],
      ['pedidos', 'reabrir', [pedidoA.id]],
      ['pedidos', 'excluir', [pedidoA.id]],
      ['pedidos', 'restaurar', [pedidoA.id]],
      ['pedidos', 'apagar', [pedidoA.id]],
      ['pedidos', 'mudarEmLote', [{}]],
      ['pedidos', 'atribuirEntrega', [pedidoA.id, {}]],
      ['avaliacoes', 'responder', [pedidoA.id, 'Obrigada']],
      ['avaliacoes', 'esconder', [pedidoA.id]],
      ['veiculos', 'salvar', [{ id: 'v2', nome: 'Outro', placa: 'CCC3C33' }]],
      ['veiculos', 'remover', ['v1']],
    ];
    for (const [grupo, metodo, args] of gravacoes) {
      expect([`${grupo}.${metodo}`, (await chamar('tk-leitura', grupo, metodo, args)).status]).toEqual([`${grupo}.${metodo}`, 403]);
    }
    // nada mudou
    expect(((await chamar('tk-dono', 'veiculos', 'listar')).corpo?.resultado as unknown[]).length).toBe(1);
  });

  it('comprovante pela ponte', async () => {
    const { pedidoA, pedidoB, pedir } = await montar();
    const endereco = (id: string) => `${API}/api/midia/comprovante/${id}`;
    for (const token of ['tk-dono', 'tk-leitura']) {
      const r = await pedir(endereco(pedidoA.id), token);
      expect([token, r.status]).toEqual([token, 200]);
      expect(r.headers.get('Content-Type')).toBe('image/png');
      // pedido da loja B: não é da loja ligada
      expect((await pedir(endereco(pedidoB.id), token)).status).toBe(404);
    }
    // sem token: como hoje (recusado)
    const sem = await pedir(endereco(pedidoA.id));
    expect([401, 403]).toContain(sem.status);
  });
});
