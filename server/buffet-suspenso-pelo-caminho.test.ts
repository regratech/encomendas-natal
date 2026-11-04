/**
 * "Entrar no buffet" pelo endereço com barra num buffet SUSPENSO (revisão da Tarefa 4, 04/11/2026): como na troca, a
 * dona ainda entra pela plataforma (para arrumar o que precisar). Só passa do 423 o pedido com a entrada desta aba
 * conferida para AQUELE buffet (as mesmas conferências de sempre); o administrador do próprio buffet, o cliente e quem
 * não entrou continuam recebendo 423. Dentro do buffet, o responsável dos lançamentos é o NOME dela (não o e-mail).
 */
import { describe, expect, it } from 'vitest';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { CABECALHO_DA_ABA, CABECALHO_DA_AREA } from '@/dominio/destinos';
import type { Produto } from '@/dominio/produtos';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegadorComCaminhos, resultado } from '../testes/navegador';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3, type SituacaoDoBuffet } from './buffets';
import { garantirUsuario } from './contas-de-acesso';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria } from './membros';
import { cookieDaEntrada, criarRegistroDaPlataformaNaMemoria } from './plataforma';

const HOST = 'http://menu.festasalva.com.br';
const B = '00000000-0000-4000-8000-0000000000b5';
const SEGREDO = new Uint8Array(32).fill(3);
const DONA = { email: 'dona@regra3.com', senha: 'senha-dona1' };
const BIA = { email: 'bia@b.com', senha: 'senha-bia1' };
const COOKIE = cookieDaEntrada('aba-1');
type Nav = ReturnType<typeof navegadorComCaminhos>;

async function montar(situacao: SituacaoDoBuffet = 'suspenso', nomeDaDona: string | null = 'Dona Regra') {
  const falsa = criarAutenticacaoFalsa();
  const membros = criarMembrosNaMemoria();
  const administradores = criarAdministradoresNaMemoria();
  const bancos = criarBancosNaMemoria();
  const doB = bancos.armazenamentoDe(B);
  doB.setItem('encomendas:produtos', JSON.stringify([{ ...PRODUTOS_DA_PLANILHA[0], id: 'torta-do-b', nome: 'Torta do B' }]));
  doB.setItem('encomendas:descricoes-semeadas', 'true');
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  const catalogo = criarCatalogoNaMemoria([
    { id: REGRA_3, subdominio: 'regra3', nome: 'Regra 3' },
    { id: B, subdominio: 'buffet-b', nome: 'Buffet B', situacao },
  ]);
  const app = criarApp(fonte, {
    autenticacao: falsa.servico,
    membros,
    administradoresDaPlataforma: administradores,
    buffets: { catalogo, configuracao: configuracaoDosEnderecos({ NODE_ENV: 'production' }) },
    registroDaPlataforma: criarRegistroDaPlataformaNaMemoria(),
    segredoDosCookies: SEGREDO,
  });
  const dona = await garantirUsuario(falsa.servico, { email: DONA.email, papel: 'adm', ativo: true, nome: 'Dona' }, { senha: DONA.senha, buffet: { id: REGRA_3, membros }, ...(nomeDaDona !== null && { nome: nomeDaDona }) });
  administradores.incluir(dona.usuario.id);
  await garantirUsuario(falsa.servico, { email: BIA.email, papel: 'adm', ativo: true, nome: 'Bia' }, { senha: BIA.senha, buffet: { id: B, membros }, nome: 'Bia' });
  const novo = () => navegadorComCaminhos({ request: (e: string, o?: RequestInit) => app.request(e.startsWith('/') ? `${HOST}${e}` : e, o) });
  return { novo };
}

const naAba = (aba: string, extra: Record<string, string> = {}) => ({ [CABECALHO_DA_ABA]: aba, [CABECALHO_DA_AREA]: 'adm', ...extra });
const postar = (n: Nav, endereco: string, dados: unknown = {}, aba = 'aba-1') =>
  n.buscar(endereco, { method: 'POST', headers: naAba(aba, { 'Content-Type': 'application/json' }), body: JSON.stringify(dados) });
const sessaoEm = (n: Nav, base: string, aba = 'aba-1') => n.buscar(`${base}/sessao`, { headers: naAba(aba) });
const produtosEm = (n: Nav, aba = 'aba-1') => postar(n, '/buffet-b/api/repositorio', { grupo: 'produtos', metodo: 'listar', args: [] }, aba);

/** A dona no Regra 3 (aba-1), dentro de B pelo caminho. */
async function donaDentroDeB(novo: () => Nav) {
  const n = novo();
  expect((await postar(n, '/regra3/api/sessao/adm', DONA)).status).toBe(200);
  const r = await postar(n, `/regra3/api/plataforma/buffets/${B}/entrar`);
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({ buffet: { id: B, nome: 'Buffet B' }, endereco: '/buffet-b/adm/pedidos' });
  return n;
}

describe('buffet suspenso pelo endereço com barra', () => {
  it('a dona entra pela plataforma e vê os dados de B', async () => {
    const { novo } = await montar();
    const n = await donaDentroDeB(novo);
    const sessao = await sessaoEm(n, '/buffet-b/api');
    expect(sessao.status).toBe(200);
    expect(await sessao.json()).toMatchObject({ adm: true, dentroDoBuffet: { id: B, nome: 'Buffet B' } });
    const produtos = await resultado<Produto[]>(produtosEm(n));
    expect(produtos.map((p) => p.nome)).toEqual(['Torta do B']);
  });

  it('o administrador do próprio buffet e quem não entrou continuam com 423', async () => {
    const { novo } = await montar();
    const bia = novo();
    expect((await bia.postar('/buffet-b/api/sessao/entrar', BIA)).status).toBe(423);
    expect((await bia.buscar('/buffet-b/api/sessao')).status).toBe(423);
    expect((await novo().buscar('/buffet-b/api/versao')).status).toBe(423);
  });

  it('o cookie de outra aba ou mexido continua com 423', async () => {
    const { novo } = await montar();
    const n = await donaDentroDeB(novo);
    const valor = n.cookieEm('/buffet-b/api', COOKIE)!;
    // a outra aba do mesmo navegador (sem entrada): 423
    expect((await produtosEm(n, 'aba-2')).status).toBe(423);
    // copiado para outra aba: 423
    n.definir('/buffet-b/api', cookieDaEntrada('aba-2'), valor);
    expect((await produtosEm(n, 'aba-2')).status).toBe(423);
    // a assinatura mexida: 423 (e o cookie sai)
    n.definir('/buffet-b/api', COOKIE, valor.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')));
    expect((await produtosEm(n)).status).toBe(423);
    expect(n.cookieEm('/buffet-b/api', COOKIE)).toBeUndefined();
  });
});

describe('o nome da dona dentro de outro buffet pelo caminho', () => {
  it('o responsável é o nome guardado dela', async () => {
    const { novo } = await montar('ativo');
    const n = await donaDentroDeB(novo);
    expect(await (await sessaoEm(n, '/buffet-b/api')).json()).toMatchObject({ adm: true, nomeDoAdm: 'Dona Regra' });
  });

  it('sem nome guardado, o e-mail', async () => {
    const { novo } = await montar('ativo', null);
    const n = await donaDentroDeB(novo);
    expect(await (await sessaoEm(n, '/buffet-b/api')).json()).toMatchObject({ adm: true, nomeDoAdm: DONA.email });
  });
});
