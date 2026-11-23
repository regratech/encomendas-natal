/**
 * Regra+ parte 4 (23/11/2026): as telas de produtos e embalagens. O membro de leitura lê pela ponte o mesmo que
 * o administrador recebe e não grava nada; a vitrine pública não muda.
 */
import { describe, expect, it } from 'vitest';
import type { Repositorios } from '@/dados/repositorios';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import type { Produto } from '@/dominio/produtos';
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

/** A loja A com dois produtos da planilha (custo e receita): um à venda e um fora da loja. */
function comProdutos(bancos: ReturnType<typeof criarBancosNaMemoria>) {
  const [aVenda, oculto] = PRODUTOS_DA_PLANILHA;
  const produtos: Produto[] = [aVenda, { ...oculto, disponibilidade: 'oculto' }];
  bancos.armazenamentoDe(LOJA_A).setItem('encomendas:produtos', JSON.stringify(produtos));
  return { aVenda, oculto };
}

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

/** A loja A com uma embalagem que tem imagem e fornecedor. */
async function comEmbalagem(fonte: FonteDeDados) {
  await noBuffet(fonte, LOJA_A, [...chavesPrevistas('embalagens', 'salvar', []), ...chavesPrevistas('fornecedores', 'garantir', [])], async (r) => {
    const f = await r.fornecedores.garantir('Casa das Caixas');
    await r.embalagens.salvar({ id: 'emb-teste', nome: 'Caixa teste', custo: 3.5, tamanho: '20 cm', imagem: PNG, fornecedorId: f.id });
  });
}

describe('Produtos e embalagens no Regra+: leitura', () => {
  it('leitura lê produtos e embalagens', async () => {
    const { fonte, bancos, chamar } = await montar();
    comProdutos(bancos);
    await comEmbalagem(fonte);
    const leituras: [string, string][] = [
      ['produtos', 'listar'],
      ['embalagens', 'listar'],
      ['fornecedores', 'listar'],
      ['categorias', 'listar'],
      ['categorias', 'icones'],
      ['configuracao', 'obter'],
    ];
    for (const [grupo, metodo] of leituras) {
      const adm = await chamar('tk-dono', grupo, metodo);
      const leitura = await chamar('tk-leitura', grupo, metodo);
      expect([`${grupo}.${metodo}`, leitura.status]).toEqual([`${grupo}.${metodo}`, 200]);
      expect(leitura.corpo?.resultado).toEqual(adm.corpo?.resultado);
    }
    const embalagens = (await chamar('tk-leitura', 'embalagens', 'listar')).corpo?.resultado as { id: string; custo: number }[];
    expect(embalagens.find((e) => e.id === 'emb-teste')?.custo).toBe(3.5);
    const fornecedores = (await chamar('tk-leitura', 'fornecedores', 'listar')).corpo?.resultado as { nome: string }[];
    expect(fornecedores.map((f) => f.nome)).toEqual(['Casa das Caixas']);
  });

  it('leitura não grava', async () => {
    const { app, fonte, chamar } = await montar();
    await comEmbalagem(fonte);
    const gravacoes: [string, string, unknown[]][] = [
      ['produtos', 'salvar', [{ id: 'x', nome: 'X' }]],
      ['produtos', 'criar', [{ nome: 'Novo' }]],
      ['embalagens', 'salvar', [{ id: 'x', nome: 'X', custo: 1 }]],
      ['embalagens', 'excluir', ['emb-teste']],
      ['fornecedores', 'garantir', ['Outro']],
      ['categorias', 'criar', ['Nova']],
      ['categorias', 'renomear', ['a', 'b']],
      ['categorias', 'excluir', ['a']],
      ['categorias', 'mover', ['a', 1]],
      ['categorias', 'definirIcone', ['a', 'bolo']],
      ['configuracao', 'salvar', [{}]],
    ];
    for (const [grupo, metodo, args] of gravacoes) {
      expect([`${grupo}.${metodo}`, (await chamar('tk-leitura', grupo, metodo, args)).status]).toEqual([`${grupo}.${metodo}`, 403]);
    }
    const envio = await app.request(`${API}/api/envios`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tk-leitura', 'Content-Type': 'application/json' },
      body: JSON.stringify({ tipo: 'image/png', tamanho: 10 }),
    });
    expect(envio.status).toBe(403);
    // nada mudou
    const embalagens = (await chamar('tk-dono', 'embalagens', 'listar')).corpo?.resultado as unknown[];
    expect(embalagens.length).toBe(1);
  });

  it('ADM pela ponte grava', async () => {
    const { chamar } = await montar();
    expect((await chamar('tk-dono', 'categorias', 'criar', ['Nova'])).status).not.toBe(403);
    expect((await chamar('tk-dono', 'fornecedores', 'garantir', ['Outro'])).status).not.toBe(403);
  });

  it('imagem da embalagem pela ponte', async () => {
    const { app, fonte } = await montar();
    await comEmbalagem(fonte);
    const pedir = (token?: string, base = API) =>
      app.request(`${base}/api/midia/embalagem/emb-teste`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    for (const token of ['tk-dono', 'tk-leitura']) {
      const r = await pedir(token);
      expect([token, [200, 302].includes(r.status)]).toEqual([token, true]);
    }
    // quem não entrou, pelo endereço da loja, continua recusado
    const anonimo = await pedir(undefined, 'https://fulano.exemplo.test');
    expect([401, 403]).toContain(anonimo.status);
  });
});

describe('Produtos e embalagens no Regra+: a vitrine não muda', () => {
  it('a leitura chama primeiro; quem não entrou recebe a forma da vitrine', async () => {
    const { fonte, bancos, chamar, chamarSemLogin } = await montar();
    comProdutos(bancos);
    await comEmbalagem(fonte);
    expect((await chamar('tk-dono', 'produtos', 'listar')).status).toBe(200);
    const emb = (await chamar('tk-leitura', 'embalagens', 'listar')).corpo?.resultado as { imagem?: string; custo: number }[];
    expect(emb[0]).toMatchObject({ custo: 3.5, imagem: '/api/midia/embalagem/emb-teste' });
    expect((await chamar('tk-leitura', 'produtos', 'listar')).status).toBe(200);
    const publicas = (await chamarSemLogin('embalagens', 'listar')).corpo?.resultado as { id: string; imagem?: string; custo: number }[];
    expect(publicas.length).toBe(1);
    for (const e of publicas) {
      expect(e.custo).toBe(0);
      expect(e).not.toHaveProperty('imagem');
    }
    const produtos = (await chamarSemLogin('produtos', 'listar')).corpo?.resultado as Produto[];
    expect(produtos.length).toBeGreaterThan(0);
    for (const p of produtos) {
      expect(p.custo).toBe(0);
      expect(p).not.toHaveProperty('receitaId');
    }
  });
});
