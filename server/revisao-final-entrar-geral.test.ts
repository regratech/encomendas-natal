/**
 * Correções da revisão final de "entrar geral e Regra 3 com barra" (04/11/2026):
 *  - a entrada da plataforma pelo endereço com barra não volta a valer horas depois de a dona sair do Regra 3;
 *  - num buffet suspenso, as fotos pedidas com a aba no endereço (`?aba=`) também passam para a dona;
 *  - o Criar senha na raiz que não consegue abrir a sessão não deixa a sessão nova do Supabase aberta.
 */
import { describe, expect, it } from 'vitest';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { CABECALHO_DA_ABA, CABECALHO_DA_AREA } from '@/dominio/destinos';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegadorComCaminhos } from '../testes/navegador';
import { criarApp } from './app';
import type { ServicoDeAutenticacao } from './autenticacao';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3, type SituacaoDoBuffet } from './buffets';
import { garantirUsuario } from './contas-de-acesso';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria, identidadeDoEmail, type MembrosDosBuffets } from './membros';
import { criarRegistroDaPlataformaNaMemoria } from './plataforma';

const HOST = 'http://menu.festasalva.com.br';
const A = '00000000-0000-4000-8000-0000000000a6';
const B = '00000000-0000-4000-8000-0000000000b6';
const SEGREDO = new Uint8Array(32).fill(4);
const DONA = { email: 'dona@regra3.com', senha: 'senha-dona1' };
const ANA = { email: 'ana@a.com', senha: 'senha-ana1' };
const HORA = 60 * 60 * 1000;
const FOTO = `data:image/png;base64,${Buffer.from([137, 80, 78, 71, 1]).toString('base64')}`;
type Nav = ReturnType<typeof navegadorComCaminhos>;

async function montar(situacao: SituacaoDoBuffet = 'ativo', ajustar: { membros?: (m: MembrosDosBuffets) => MembrosDosBuffets; sair?: (token: string) => void } = {}) {
  let relogio = Date.now();
  const agora = () => relogio;
  const falsa = criarAutenticacaoFalsa({ agora });
  const doTeste = criarMembrosNaMemoria();
  const membros = ajustar.membros ? ajustar.membros(doTeste) : doTeste;
  const administradores = criarAdministradoresNaMemoria();
  const bancos = criarBancosNaMemoria();
  const doB = bancos.armazenamentoDe(B);
  doB.setItem('encomendas:produtos', JSON.stringify([{ ...PRODUTOS_DA_PLANILHA[0], id: 'torta-do-b', nome: 'Torta do B' }]));
  doB.setItem('encomendas:descricoes-semeadas', 'true');
  doB.setItem('encomendas:produto-midia:f1', JSON.stringify(FOTO));
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  const catalogo = criarCatalogoNaMemoria([
    { id: REGRA_3, subdominio: 'regra3', nome: 'Regra 3' },
    { id: A, subdominio: 'buffet-a', nome: 'Buffet A' },
    { id: B, subdominio: 'buffet-b', nome: 'Buffet B', situacao },
  ]);
  const autenticacao: ServicoDeAutenticacao = ajustar.sair
    ? {
        ...falsa.servico,
        sair: async (token) => {
          ajustar.sair!(token);
          return falsa.servico.sair(token);
        },
      }
    : falsa.servico;
  const app = criarApp(fonte, {
    autenticacao,
    membros,
    administradoresDaPlataforma: administradores,
    agora,
    buffets: { catalogo, configuracao: configuracaoDosEnderecos({ NODE_ENV: 'production' }) },
    registroDaPlataforma: criarRegistroDaPlataformaNaMemoria(),
    segredoDosCookies: SEGREDO,
  });
  const dona = await garantirUsuario(falsa.servico, { email: DONA.email, papel: 'adm', ativo: true, nome: 'Dona' }, { senha: DONA.senha, buffet: { id: REGRA_3, membros: doTeste } });
  administradores.incluir(dona.usuario.id);
  await garantirUsuario(falsa.servico, { email: ANA.email, papel: 'adm', ativo: true, nome: 'Ana' }, { senha: ANA.senha, buffet: { id: A, membros: doTeste } });
  const novo = () => navegadorComCaminhos({ request: (e: string, o?: RequestInit) => app.request(e.startsWith('/') ? `${HOST}${e}` : e, o) });
  return { novo, falsa, avancar: (ms: number) => void (relogio += ms) };
}

const naAba = (extra: Record<string, string> = {}) => ({ [CABECALHO_DA_ABA]: 'aba-1', [CABECALHO_DA_AREA]: 'adm', ...extra });
const postar = (n: Nav, endereco: string, dados: unknown = {}) =>
  n.buscar(endereco, { method: 'POST', headers: naAba({ 'Content-Type': 'application/json' }), body: JSON.stringify(dados) });
const sessaoEmB = (n: Nav) => n.buscar('/buffet-b/api/sessao', { headers: naAba() });

async function donaDentroDeB(novo: () => Nav) {
  const n = novo();
  expect((await postar(n, '/regra3/api/sessao/adm', DONA)).status).toBe(200);
  expect((await postar(n, `/regra3/api/plataforma/buffets/${B}/entrar`)).status).toBe(200);
  return n;
}

describe('a entrada pelo caminho depois de a dona sair do Regra 3', () => {
  it('sem sair, a entrada ainda vale 3 horas depois (o teste mede o que deve)', async () => {
    const { novo, avancar } = await montar();
    const n = await donaDentroDeB(novo);
    avancar(3 * HORA);
    expect(await (await sessaoEmB(n)).json()).toMatchObject({ adm: true });
  });

  for (const horas of [3, 11]) {
    it(`saiu do Regra 3: ${horas} horas depois, o cookie antigo da entrada não vale (buffet ativo)`, async () => {
      const { novo, avancar } = await montar();
      const n = await donaDentroDeB(novo);
      expect((await postar(n, '/regra3/api/sessao/sair', { tipo: 'adm' })).status).toBe(200);
      avancar(horas * HORA);
      const r = await sessaoEmB(n);
      expect(r.status).toBe(200);
      expect(await r.json()).toMatchObject({ adm: false });
      expect((await postar(n, '/buffet-b/api/repositorio', { grupo: 'insumos', metodo: 'listar', args: [] })).status).toBe(401);
    });

    it(`saiu do Regra 3: ${horas} horas depois, o buffet suspenso responde 423`, async () => {
      const { novo, avancar } = await montar('suspenso');
      const n = await donaDentroDeB(novo);
      expect((await sessaoEmB(n)).status).toBe(200);
      expect((await postar(n, '/regra3/api/sessao/sair', { tipo: 'adm' })).status).toBe(200);
      avancar(horas * HORA);
      expect((await sessaoEmB(n)).status).toBe(423);
    });
  }
});

describe('buffet suspenso: fotos com a aba no endereço', () => {
  it('a dona vê a foto com ?aba=; sem a aba, 423', async () => {
    const { novo } = await montar('suspenso');
    const n = await donaDentroDeB(novo);
    const comAba = await n.buscar('/buffet-b/api/midia/f1?aba=aba-1');
    expect(comAba.status).toBe(200);
    expect(comAba.headers.get('Content-Type')).toBe('image/png');
    expect((await n.buscar('/buffet-b/api/midia/f1')).status).toBe(423);
    expect((await n.buscar('/buffet-b/api/midia/f1?aba=aba-2')).status).toBe(423);
  });
});

describe('Criar senha na raiz sem conseguir abrir a sessão', () => {
  it('responde o aviso e encerra a sessão nova do Supabase', async () => {
    const saidas: string[] = [];
    let primeira = true;
    // a participação some entre a conferência da raiz e a abertura da sessão (a sessão não abre)
    const { novo, falsa } = await montar('ativo', {
      sair: (token) => void saidas.push(token),
      membros: (m) => ({
        ...m,
        doUsuario: async (id) => {
          const achado = await m.doUsuario(id);
          if (achado?.email !== ANA.email) return achado;
          if (primeira) {
            primeira = false;
            return achado;
          }
          return undefined;
        },
      }),
    });
    const tokenHash = (await falsa.servico.admin.gerarLinkDeSenha(identidadeDoEmail(A, ANA.email)))!;
    const r = await novo().postar('/api/sessao/criar-senha', { tokenHash, tipo: 'recovery', senha: 'senha-nova-1' });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ papel: 'adm', erro: expect.any(String) });
    expect(r.headers.getSetCookie().filter((l) => l.startsWith('ens_') && !/max-age=0/i.test(l))).toEqual([]);
    // a sessão nova saiu do Supabase (a mesma, uma ou mais vezes: sair de novo não faz mal)
    expect(saidas.length).toBeGreaterThan(0);
    expect(new Set(saidas).size).toBe(1);
  });
});
