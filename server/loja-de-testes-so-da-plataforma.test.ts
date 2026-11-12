/**
 * A loja Regra 3 (a Loja de Testes) só para a administradora da plataforma (pedido da dona de 11/11/2026: "ninguém além
 * de mim"). Com a opção ligada (na Vercel): o ADM do Regra 3 de quem não é da plataforma não entra, com a mensagem da
 * loja de testes, e a sessão que já estava aberta deixa de valer. A equipe do Regra 3 (cozinha e entregador) continua
 * (correção da dona de 12/11/2026). A vitrine do Regra 3 fica só para ela. Os outros buffets não mudam.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { CABECALHO_DA_AREA } from '@/dominio/destinos';
import { AVISOS_DO_GOOGLE } from '@/dominio/google';
import { MENSAGEM_LOGIN_OU_SENHA } from '@/dominio/usuarios';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarApp, MENSAGEM_LOJA_DE_TESTES } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { garantirUsuario } from './contas-de-acesso';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria } from './membros';
import { criarCofresNaMemoria, criarRegistroNaMemoria } from './sessoes';

const FULANO = '00000000-0000-4000-8000-0000000000f1';
const BUFFETS = [
  { id: REGRA_3, subdominio: 'regra3' },
  { id: FULANO, subdominio: 'fulano' },
];
const HOST = 'http://menu.festasalva.com.br';
const OUTRO_ADM = { email: 'socia@regra3.com', senha: 'senha-da-socia1' };

const json = async (r: Response | Promise<Response>) => {
  const resposta = await r;
  return { status: resposta.status, corpo: (await resposta.json()) as Record<string, unknown> };
};

/** `aberto` (sem a opção) prepara as contas e as sessões; `fechado` (com a opção, como na Vercel) é o que se confere. */
async function montar() {
  const bancos = criarBancosNaMemoria();
  bancos.armazenamentoDe(REGRA_3).setItem('encomendas:produtos', JSON.stringify(PRODUTOS_DA_PLANILHA));
  bancos.armazenamentoDe(REGRA_3).setItem('encomendas:descricoes-semeadas', 'true');
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const membros = criarMembrosNaMemoria();
  const administradores = criarAdministradoresNaMemoria();
  administradores.incluir(falsa.usuarioPorEmail(ACESSO_ADM.email)!.id);
  const comuns = {
    autenticacao: falsa.servico,
    membros,
    administradoresDaPlataforma: administradores,
    buffets: { catalogo: criarCatalogoNaMemoria(BUFFETS), configuracao: configuracaoDosEnderecos({ NODE_ENV: 'production' }) },
    segredoDosCookies: new Uint8Array(32).fill(7),
    registroDeSessoes: criarRegistroNaMemoria(),
    cofreDeSessoes: criarCofresNaMemoria(),
    vitrineDoRegra3SoParaAdministradores: true,
  };
  const aberto = criarApp(fonte, comuns);
  const fechado = criarApp(fonte, { ...comuns, regra3SoDaPlataforma: true });
  const estado = { ligado: true };
  const naRaiz = () => navegador({ request: (e: string, o?: RequestInit) => (estado.ligado ? fechado : aberto).request(`${HOST}${e}`, o) });
  const em = (nome: 'regra3' | 'fulano') => navegador({ request: (e: string, o?: RequestInit) => (estado.ligado ? fechado : aberto).request(`${HOST}/${nome}${e}`, o) });
  // outra administradora do Regra 3 (não é da plataforma) e a equipe do Regra 3, criadas sem a opção
  await garantirUsuario(falsa.servico, { email: OUTRO_ADM.email, papel: 'adm', ativo: true, nome: 'Sócia' }, { senha: OUTRO_ADM.senha, buffet: { id: REGRA_3, membros } });
  estado.ligado = false;
  const dona = em('regra3');
  expect((await dona.entrarComoAdm()).status).toBe(200);
  await resultado(dona.chamar('usuarios', 'salvar', { nome: 'Rita', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha1' }));
  await resultado(dona.chamar('usuarios', 'salvar', { nome: 'Zé', contato: '(11) 92222-3334', login: 'ze@equipe.com', perfil: 'entregador', senha: 'entrega1' }));
  estado.ligado = true;
  return { em, naRaiz, estado, falsa, membros };
}

const recusa = { status: 400, corpo: { erro: MENSAGEM_LOJA_DE_TESTES, acesso: true } };

describe('a Loja de Testes (Regra 3) só para a administradora da plataforma', () => {
  it('o texto (para a dona aprovar)', () => {
    expect(MENSAGEM_LOJA_DE_TESTES).toBe('Esta loja é de testes e só pode ser acessada pela administração geral.');
  });

  it('a administradora da plataforma entra no ADM do Regra 3 e vê a vitrine', async () => {
    const { em } = await montar();
    const dona = em('regra3');
    expect((await dona.entrarComoAdm()).status).toBe(200);
    expect((await json(dona.chamar('pedidos', 'listar'))).status).toBe(200);
    const vitrine = await json(dona.buscar('/api/repositorio', { method: 'POST', headers: { 'Content-Type': 'application/json', [CABECALHO_DA_AREA]: 'cliente' }, body: JSON.stringify({ grupo: 'produtos', metodo: 'listar', args: [] }) }));
    expect(vitrine.status).toBe(200);
  });

  it('outro administrador do Regra 3 não entra (pela loja e pela página de entrar geral) e não vê a vitrine', async () => {
    const { em, naRaiz } = await montar();
    expect(await json(naRaiz().postar('/api/sessao/entrar', OUTRO_ADM))).toEqual(recusa);
    const socia = em('regra3');
    expect(await json(socia.postar('/api/sessao/adm', OUTRO_ADM))).toEqual(recusa);
    expect(await json(socia.postar('/api/sessao/entrar', OUTRO_ADM))).toEqual(recusa);
    expect((await json(socia.chamar('pedidos', 'listar'))).status).toBe(401);
    const vitrine = await json(socia.chamar('produtos', 'listar'));
    expect(vitrine.status).toBe(401);
  });

  it('a cozinha e o entregador do Regra 3 continuam entrando e usando as telas deles (12/11/2026), mas não veem a vitrine', async () => {
    const { em } = await montar();
    const cozinha = em('regra3');
    expect((await cozinha.entrarDaEquipe('rita@equipe.com', 'cozinha1')).status).toBe(200);
    expect((await json(cozinha.chamar('tarefas', 'comandas'))).status).toBe(200);
    const entregador = em('regra3');
    expect((await entregador.entrarDaEquipe('ze@equipe.com', 'entrega1')).status).toBe(200);
    expect((await json(entregador.chamar('entregador', 'painel'))).status).toBe(200);
    const vitrine = await json(cozinha.buscar('/api/repositorio', { method: 'POST', headers: { 'Content-Type': 'application/json', [CABECALHO_DA_AREA]: 'cliente' }, body: JSON.stringify({ grupo: 'produtos', metodo: 'listar', args: [] }) }));
    expect(vitrine.status).not.toBe(200);
  });

  it('a sessão aberta antes pela outra administradora deixa de valer; as da equipe e a da plataforma continuam', async () => {
    const { em, estado } = await montar();
    estado.ligado = false;
    const socia = em('regra3');
    expect((await socia.postar('/api/sessao/adm', OUTRO_ADM)).status).toBe(200);
    const cozinha = em('regra3');
    expect((await cozinha.entrarDaEquipe('rita@equipe.com', 'cozinha1')).status).toBe(200);
    const entregador = em('regra3');
    expect((await entregador.entrarDaEquipe('ze@equipe.com', 'entrega1')).status).toBe(200);
    const dona = em('regra3');
    expect((await dona.entrarComoAdm()).status).toBe(200);
    expect((await json(socia.chamar('pedidos', 'listar'))).status).toBe(200);
    estado.ligado = true;
    expect((await json(socia.chamar('pedidos', 'listar'))).status).toBe(401);
    expect((await json(cozinha.chamar('tarefas', 'comandas'))).status).toBe(200);
    expect((await json(entregador.chamar('entregador', 'painel'))).status).toBe(200);
    expect((await json(socia.buscar('/api/sessao'))).corpo.adm).toBe(false);
    expect((await json(dona.chamar('pedidos', 'listar'))).status).toBe(200);
  });

  it('a recusa só depois do papel certo: a senha errada e o papel errado continuam como "senha errada" (não revela a senha)', async () => {
    const { em } = await montar();
    const socia = em('regra3');
    const errada = await json(socia.postar('/api/sessao/adm', { email: OUTRO_ADM.email, senha: 'senha-errada-1' }));
    expect(errada.status).toBe(400);
    expect(errada.corpo.erro).not.toBe(MENSAGEM_LOJA_DE_TESTES);
    // a senha certa da administradora, mas pela entrada da equipe (o papel errado): a mesma mensagem da senha errada
    const equipe = await json(socia.postar('/api/sessao/equipe', { login: OUTRO_ADM.email, senha: OUTRO_ADM.senha }));
    expect(equipe.status).toBe(400);
    expect(equipe.corpo.erro).toBe(MENSAGEM_LOGIN_OU_SENHA);
  });

  it('criar a senha pelo link: a senha fica, mas a outra administradora não entra (a mensagem da loja de testes)', async () => {
    const { em, falsa } = await montar();
    const n = em('regra3');
    await n.postar('/api/sessao/esqueci', { email: OUTRO_ADM.email });
    const link = falsa.enviados.at(-1)!;
    const r = await json(n.postar('/api/sessao/criar-senha', { tokenHash: link.tokenHash, tipo: 'recovery', senha: 'senha-nova-da-socia' }));
    expect(r).toEqual({ status: 200, corpo: { papel: 'adm', erro: MENSAGEM_LOJA_DE_TESTES } });
    expect((await json(n.chamar('pedidos', 'listar'))).status).toBe(401);
  });

  it('pelo Google: a outra administradora (com o Google ligado) volta para entrar com o aviso da loja de testes', async () => {
    const { em, falsa } = await montar();
    const id = falsa.usuarioPorEmail(OUTRO_ADM.email)!.id;
    await falsa.servico.admin.atualizar(id, { appMetadata: { google_conectado: true } });
    const n = em('regra3');
    const { corpo: inicio } = await json(n.postar('/api/sessao/google/entrar', {}));
    const volta = falsa.escolherNoGoogle(String(inicio.url), { email: OUTRO_ADM.email });
    // o endereço de volta já vem completo (com o /regra3): o navegador de teste só quer o caminho depois dele
    const resposta = await n.buscar(volta.replace(/^https?:\/\/[^/]+\/regra3/, ''));
    expect(resposta.status).toBe(302);
    expect(resposta.headers.get('Location')).toContain('google=loja-de-testes');
    expect(AVISOS_DO_GOOGLE['loja-de-testes']).toBe(MENSAGEM_LOJA_DE_TESTES);
    expect((await json(n.chamar('pedidos', 'listar'))).status).toBe(401);
  });

  it('nos outros buffets nada muda', async () => {
    const { em, falsa, membros } = await montar();
    await garantirUsuario(falsa.servico, { email: 'dono@fulano.com', papel: 'adm', ativo: true, nome: 'Dono' }, { senha: 'senha-do-dono1', buffet: { id: FULANO, membros } });
    const dono = em('fulano');
    expect((await dono.postar('/api/sessao/entrar', { email: 'dono@fulano.com', senha: 'senha-do-dono1' })).status).toBe(200);
    expect((await json(dono.chamar('pedidos', 'listar'))).status).toBe(200);
  });

  it('na Vercel, a opção vem ligada', () => {
    expect(readFileSync(new URL('./sem-estado.ts', import.meta.url), 'utf8')).toContain('regra3SoDaPlataforma: true');
  });
});
