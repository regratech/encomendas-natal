/**
 * Entrar geral na raiz (pedido da dona de 04/11/2026): um e-mail administra um buffet só. "Novo buffet", "Adicionar
 * administrador" e a troca do e-mail na ficha recusam o e-mail que já é administrador de OUTRO buffet (cliente ou
 * equipe em outro buffet não contam). Os duplicados de antes são só conferidos (script só de leitura).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador } from '../testes/navegador';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { garantirUsuario, MENSAGEM_EMAIL_ADMINISTRADOR_DE_OUTRO_BUFFET } from './contas-de-acesso';
import { criarFonteSemEstado } from './fonte-de-dados';
import { administradoresEmVariosBuffets, criarAdministradoresNaMemoria, criarMembrosNaMemoria, type Membro } from './membros';
import { criarRegistroDaPlataformaNaMemoria } from './plataforma';

const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
const HOST_R3 = 'regra3.exemplo.test';
const A = '00000000-0000-4000-8000-0000000000a1';
const C = '00000000-0000-4000-8000-0000000000c1';
const DONO_B = { nome: 'Bia Dona', email: 'dono@buffetb.com', senha: 'senha-do-b1' };
const RECUSA = { erro: MENSAGEM_EMAIL_ADMINISTRADOR_DE_OUTRO_BUFFET, acesso: true };

async function montar() {
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const membros = criarMembrosNaMemoria();
  const administradores = criarAdministradoresNaMemoria();
  const bancos = criarBancosNaMemoria();
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  const catalogo = criarCatalogoNaMemoria([
    { id: REGRA_3, subdominio: 'regra3', nome: 'Regra 3' },
    { id: A, subdominio: 'buffet-a', nome: 'Buffet A' },
  ]);
  const app = criarApp(fonte, { autenticacao: falsa.servico, membros, administradoresDaPlataforma: administradores, buffets: { catalogo, configuracao: PRODUCAO }, registroDaPlataforma: criarRegistroDaPlataformaNaMemoria() });
  // A: a Ana é administradora; a Cida é cliente
  await garantirUsuario(falsa.servico, { email: 'ana@a.com', papel: 'adm', ativo: true, nome: 'Ana' }, { senha: 'senha-ana1', buffet: { id: A, membros } });
  await garantirUsuario(falsa.servico, { email: 'cida@a.com', papel: 'cliente', contaId: 'conta-cida', ativo: true, nome: 'Cida' }, { senha: 'senha-cida1', buffet: { id: A, membros } });
  // a dona no Regra 3
  administradores.incluir(falsa.usuarioPorEmail(ACESSO_ADM.email)!.id);
  const n = navegador({ request: (e: string, o?: RequestInit) => app.request(`http://${HOST_R3}${e}`, o) });
  expect((await n.entrarComoAdm()).status).toBe(200);
  return { n, membros, catalogo };
}

type Nav = ReturnType<typeof navegador>;
const enviar = (n: Nav, metodo: 'PATCH' | 'POST', endereco: string, dados: unknown = {}) =>
  n.buscar(endereco, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) });
const json = async (r: Response | Promise<Response>) => (await (await r).json()) as Record<string, unknown>;

/** A dona com o buffet B criado pela plataforma (o administrador dele é o DONO_B). */
async function comBuffetB() {
  const m = await montar();
  const r = await m.n.postar('/api/plataforma/buffets', { nome: 'Buffet B', subdominio: 'buffet-b', administrador: DONO_B, produtos: [] });
  expect(r.status).toBe(200);
  const B = ((await r.json()) as { buffet: { id: string } }).buffet.id;
  const admDeB = (await m.membros.doBuffet(B)).find((x) => x.papel === 'adm')!;
  return { ...m, B, admDeB };
}

describe('um e-mail administra um buffet só', () => {
  it('Novo buffet com administrador de outro buffet: recusado', async () => {
    const { n, catalogo } = await montar();
    const antes = (await catalogo.listar()).length;
    const r = await n.postar('/api/plataforma/buffets', { nome: 'Buffet B', subdominio: 'buffet-b', administrador: { ...DONO_B, email: 'Ana@A.com ' }, produtos: [] });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual(RECUSA);
    expect(await catalogo.listar()).toHaveLength(antes);
  });

  it('Adicionar administrador com o e-mail do administrador de outro buffet: recusado', async () => {
    const { n, membros, B } = await comBuffetB();
    const antes = await membros.doBuffet(B);
    const r = await enviar(n, 'POST', `/api/plataforma/buffets/${B}/administradores`, { nome: 'Ana', email: ' ANA@a.com', senha: 'senha-ana2' });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual(RECUSA);
    expect(await membros.doBuffet(B)).toEqual(antes);
  });

  it('Trocar o e-mail do administrador para o de outro buffet: recusado', async () => {
    const { n, membros, B, admDeB } = await comBuffetB();
    const r = await enviar(n, 'PATCH', `/api/plataforma/buffets/${B}/administradores/${admDeB.usuarioId}`, { nome: DONO_B.nome, email: 'ana@a.com' });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual(RECUSA);
    expect((await membros.doUsuario(admDeB.usuarioId))?.email).toBe(DONO_B.email);
  });

  it('cliente ou equipe em outro buffet não contam', async () => {
    const { n, membros, B } = await comBuffetB();
    const r = await enviar(n, 'POST', `/api/plataforma/buffets/${B}/administradores`, { nome: 'Cida', email: 'cida@a.com', senha: 'senha-cida2' });
    expect(r.status).toBe(200);
    expect((await membros.porEmail(B, 'cida@a.com'))?.papel).toBe('adm');
  });

  it('manter o próprio e-mail continua valendo', async () => {
    const { n, B, admDeB } = await comBuffetB();
    const r = await enviar(n, 'PATCH', `/api/plataforma/buffets/${B}/administradores/${admDeB.usuarioId}`, { nome: 'Bia Souza', email: DONO_B.email });
    expect(r.status).toBe(200);
    const ficha = (await json(r)).ficha as { administradores: { nome: string }[] };
    expect(ficha.administradores[0].nome).toBe('Bia Souza');
  });

  it('a lista dos duplicados', () => {
    const B = '00000000-0000-4000-8000-0000000000b1';
    const membro = (buffetId: string, usuarioId: string, email: string, papel: Membro['papel']): Membro => ({ buffetId, usuarioId, email, papel, ativo: true });
    expect(
      administradoresEmVariosBuffets([membro(B, 'u1', 'duda@x.com', 'adm'), membro(A, 'u2', 'DUDA@x.com', 'adm'), membro(C, 'u3', 'duda@x.com', 'cliente'), membro(A, 'u4', 'ana@a.com', 'adm')]),
    ).toEqual([{ email: 'duda@x.com', buffets: [A, B].sort() }]);
    expect(administradoresEmVariosBuffets([])).toEqual([]);
  });

  it('o script só lê', () => {
    const texto = readFileSync(new URL('../scripts/administradores-em-dois-buffets.ts', import.meta.url), 'utf8');
    expect(texto).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
  });
});
