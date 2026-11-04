/**
 * "Sua vitrine" (pedido da dona de 04/11/2026): o ADM mostra em Configurações › Informações do buffet o endereço da loja
 * do buffet. Quem sabe o endereço é o servidor (`enderecoDaVitrine` no `GET /api/sessao`, só para o administrador): na
 * raiz e no endereço com barra, `<origem>/<nome>`; pelo subdomínio, `<protocolo>//<nome>.<domínio principal>`. Vale
 * também para a dona dentro de outro buffet (Outros buffets), pelo caminho e pela troca.
 */
import { describe, expect, it } from 'vitest';
import { CABECALHO_DA_ABA, CABECALHO_DA_AREA } from '@/dominio/destinos';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegadorComCaminhos } from '../testes/navegador';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { garantirUsuario } from './contas-de-acesso';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria } from './membros';
import { criarRegistroDaPlataformaNaMemoria } from './plataforma';

const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b1';
const SEGREDO = new Uint8Array(32).fill(5);
const HOST = 'http://menu.festasalva.com.br';
const ANA = { email: 'ana@a.com', senha: 'senha-ana1' };
const DONA = { email: 'dona@regra3.com', senha: 'senha-dona1' };

async function montar(configuracao = configuracaoDosEnderecos({ NODE_ENV: 'production' }), host = HOST) {
  const bancos = criarBancosNaMemoria();
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  const falsa = criarAutenticacaoFalsa();
  const membros = criarMembrosNaMemoria();
  const administradores = criarAdministradoresNaMemoria();
  const catalogo = criarCatalogoNaMemoria([
    { id: REGRA_3, subdominio: 'regra3', nome: 'Regra 3' },
    { id: A, subdominio: 'buffet-a', nome: 'Buffet A' },
    { id: B, subdominio: 'buffet-b', nome: 'Buffet B' },
  ]);
  const app = criarApp(fonte, {
    autenticacao: falsa.servico,
    membros,
    administradoresDaPlataforma: administradores,
    buffets: { catalogo, configuracao },
    registroDaPlataforma: criarRegistroDaPlataformaNaMemoria(),
    segredoDosCookies: SEGREDO,
  });
  const adm = async (buffetId: string, p: { email: string; senha: string }, nome: string) =>
    (await garantirUsuario(falsa.servico, { email: p.email, papel: 'adm', ativo: true, nome }, { senha: p.senha, buffet: { id: buffetId, membros } })).usuario;
  await adm(A, ANA, 'Ana');
  administradores.incluir((await adm(REGRA_3, DONA, 'Dona')).id);
  const novo = () => navegadorComCaminhos({ request: (e: string, o?: RequestInit) => app.request(e.startsWith('/') ? `${host}${e}` : e, o) });
  return { novo };
}

type Nav = ReturnType<typeof navegadorComCaminhos>;
const naAba = (extra: Record<string, string> = {}) => ({ [CABECALHO_DA_ABA]: 'aba-1', [CABECALHO_DA_AREA]: 'adm', ...extra });
const postar = (n: Nav, endereco: string, dados: unknown = {}) =>
  n.buscar(endereco, { method: 'POST', headers: naAba({ 'Content-Type': 'application/json' }), body: JSON.stringify(dados) });
const sessao = async (n: Nav, endereco = '/api/sessao', extra: Record<string, string> = {}) =>
  (await (await n.buscar(endereco, { headers: naAba(extra) })).json()) as Record<string, unknown>;

describe('o endereço da vitrine no GET /api/sessao', () => {
  it('ADM na raiz: o endereço com barra do buffet dele (https atrás do proxy)', async () => {
    const { novo } = await montar();
    const n = novo();
    expect((await postar(n, '/api/sessao/entrar', ANA)).status).toBe(200);
    expect((await sessao(n)).enderecoDaVitrine).toBe('http://menu.festasalva.com.br/buffet-a');
    expect((await sessao(n, '/api/sessao', { 'x-forwarded-proto': 'https' })).enderecoDaVitrine).toBe('https://menu.festasalva.com.br/buffet-a');
  });

  it('Regra 3: /regra3', async () => {
    const { novo } = await montar();
    const n = novo();
    expect((await postar(n, '/regra3/api/sessao/adm', DONA)).status).toBe(200);
    expect((await sessao(n, '/regra3/api/sessao')).enderecoDaVitrine).toBe('http://menu.festasalva.com.br/regra3');
  });

  it('a dona dentro de outro buffet: pelo caminho e pela troca', async () => {
    const { novo } = await montar();
    const n = novo();
    expect((await postar(n, '/regra3/api/sessao/adm', DONA)).status).toBe(200);
    expect((await postar(n, `/regra3/api/plataforma/buffets/${B}/entrar`)).status).toBe(200);
    expect((await sessao(n, '/buffet-b/api/sessao')).enderecoDaVitrine).toBe('http://menu.festasalva.com.br/buffet-b');

    // pela troca, no subdomínio do Regra 3
    const troca = await montar(configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' }), 'http://regra3.exemplo.test');
    const t = troca.novo();
    expect((await postar(t, '/api/sessao/adm', DONA)).status).toBe(200);
    expect((await sessao(t)).enderecoDaVitrine).toBe('http://regra3.exemplo.test');
    expect((await postar(t, `/api/plataforma/buffets/${B}/entrar`)).status).toBe(200);
    expect((await sessao(t)).enderecoDaVitrine).toBe('http://buffet-b.exemplo.test');
  });

  it('sem ADM não há endereço', async () => {
    const { novo } = await montar();
    expect(await sessao(novo())).not.toHaveProperty('enderecoDaVitrine');
    const n = novo();
    const r = await n.postar('/buffet-a/api/sessao/cliente/nova', { nome: 'Cida', sobrenome: 'Silva', email: 'cida@a.com', senha: 'senha-cida1' });
    expect(r.status).toBe(200);
    const doCliente = (await (await n.buscar('/buffet-a/api/sessao', { headers: { [CABECALHO_DA_AREA]: 'cliente' } })).json()) as Record<string, unknown>;
    expect(doCliente.cliente).toBeTruthy();
    expect(doCliente).not.toHaveProperty('enderecoDaVitrine');
  });
});
