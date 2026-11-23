/**
 * Regra+ parte 3 (19/11/2026): as telas de produção, compras e cozinha. O membro de leitura lê pela ponte o mesmo que
 * o administrador recebe (11 métodos) e não grava nada; o administrador grava como sempre.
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
  return { fonte, bancos, chamar, chamarSemLogin };
}

/** A loja A com dois produtos da planilha (custo e receita): um à venda e um fora da loja. */
function comProdutos(bancos: ReturnType<typeof criarBancosNaMemoria>) {
  const [aVenda, oculto] = PRODUTOS_DA_PLANILHA;
  const produtos: Produto[] = [aVenda, { ...oculto, disponibilidade: 'oculto' }];
  bancos.armazenamentoDe(LOJA_A).setItem('encomendas:produtos', JSON.stringify(produtos));
  return { aVenda, oculto };
}

describe('Produção no Regra+: leitura', () => {
  it('leitura lê a produção', async () => {
    const { fonte, chamar } = await montar();
    // um item de compra só na loja A, para provar que é a loja ligada
    await noBuffet(fonte, LOJA_A, chavesPrevistas('compras', 'adicionarManual', []), (r) => r.compras.adicionarManual({ nome: 'Farinha', unidade: 'kg', quantidade: 2 }));
    const leituras: [string, string][] = [
      ['produtos', 'listar'],
      ['receitas', 'listar'],
      ['precos', 'obter'],
      ['insumos', 'listar'],
      ['preparos', 'listar'],
      ['compras', 'listar'],
      ['compras', 'faltas'],
      ['tarefas', 'listar'],
      ['tarefas', 'comandas'],
      ['equipeDaCozinha', 'listar'],
      ['planosDeEvento', 'listar'],
    ];
    for (const [grupo, metodo] of leituras) {
      const adm = await chamar('tk-dono', grupo, metodo);
      const leitura = await chamar('tk-leitura', grupo, metodo);
      expect([`${grupo}.${metodo}`, leitura.status]).toEqual([`${grupo}.${metodo}`, 200]);
      // o mesmo que o administrador recebe
      expect(leitura.corpo?.resultado).toEqual(adm.corpo?.resultado);
    }
    const compras = (await chamar('tk-leitura', 'compras', 'listar')).corpo?.resultado as { nome: string }[];
    expect(compras.map((c) => c.nome)).toEqual(['Farinha']);
  });

  it('leitura não grava', async () => {
    const { chamar } = await montar();
    const gravacoes: [string, string, unknown[]][] = [
      ['compras', 'adicionar', []],
      ['compras', 'adicionarManual', [{ nome: 'X', unidade: 'kg', quantidade: 1 }]],
      ['compras', 'comprar', ['x']],
      ['compras', 'registrarEntrada', ['x']],
      ['compras', 'limparComprados', []],
      ['tarefas', 'comecarEtapa', ['c', 'e']],
      ['tarefas', 'concluirEtapa', ['c', 'e']],
      ['tarefas', 'cancelar', ['c']],
      ['tarefas', 'concluirComanda', ['c']],
      ['tarefas', 'atribuirEtapa', ['c', 'e', 'm']],
      ['equipeDaCozinha', 'salvar', [{ id: 'm1', nome: 'Ana', funcao: 'cozinheira', ativo: true }]],
      ['estoque', 'lancar', []],
    ];
    for (const [grupo, metodo, args] of gravacoes) {
      expect([`${grupo}.${metodo}`, (await chamar('tk-leitura', grupo, metodo, args)).status]).toEqual([`${grupo}.${metodo}`, 403]);
    }
    // nada mudou
    expect(((await chamar('tk-dono', 'compras', 'listar')).corpo?.resultado as unknown[]).length).toBe(0);
  });

  it('ADM pela ponte grava', async () => {
    const { chamar } = await montar();
    expect((await chamar('tk-dono', 'compras', 'adicionarManual', [{ nome: 'Ovos', unidade: 'un', quantidade: 12 }])).status).not.toBe(403);
    expect((await chamar('tk-dono', 'tarefas', 'atribuirEtapa', ['c', 'e', 'm'])).status).not.toBe(403);
  });
});

describe('Produção no Regra+: os produtos da leitura e o guardado da vitrine', () => {
  it('leitura primeiro, depois quem não entrou: a vitrine não recebe a lista do administrador', async () => {
    const { bancos, chamar, chamarSemLogin } = await montar();
    const { aVenda } = comProdutos(bancos);
    // o administrador abre primeiro (o que a loja semeia na primeira leitura já fica gravado, e o guardado não envelhece)
    expect((await chamar('tk-dono', 'produtos', 'listar')).status).toBe(200);
    const leitura = (await chamar('tk-leitura', 'produtos', 'listar')).corpo?.resultado as Produto[];
    expect(leitura.find((p) => p.id === aVenda.id)).toMatchObject({ custo: aVenda.custo, receitaId: aVenda.receitaId });
    const semLogin = await chamarSemLogin('produtos', 'listar');
    expect(semLogin.status).toBe(200);
    const vitrine = semLogin.corpo?.resultado as Produto[];
    expect(vitrine.length).toBeGreaterThan(0);
    // o formato da vitrine: sem o custo e sem a receita de nenhum produto
    for (const p of vitrine) {
      expect(p.custo).toBe(0);
      expect(p).not.toHaveProperty('receitaId');
    }
  });

  it('quem não entrou primeiro, depois a leitura: a leitura recebe o mesmo que o administrador', async () => {
    const { bancos, chamar, chamarSemLogin } = await montar();
    const { aVenda } = comProdutos(bancos);
    expect((await chamarSemLogin('produtos', 'listar')).status).toBe(200);
    const leitura = (await chamar('tk-leitura', 'produtos', 'listar')).corpo?.resultado as Produto[];
    const adm = (await chamar('tk-dono', 'produtos', 'listar')).corpo?.resultado as Produto[];
    expect(leitura).toEqual(adm);
    expect(leitura.find((p) => p.id === aVenda.id)).toMatchObject({ custo: aVenda.custo, receitaId: aVenda.receitaId });
  });
});
