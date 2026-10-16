/**
 * O acesso pelo Supabase Auth (fase B1), com o Supabase Auth de mentira (`testes/autenticacao-falsa.ts`): a conferência
 * do token em todo pedido, o papel só de `app_metadata`, a conta desativada, o Esqueci Minha Senha e a página Criar
 * Senha, a conta nova do cliente e o plano da troca. As regras de quem pode o quê continuam em `acessos.test.ts`.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE } from '@/autenticacao/acesso-local';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import type { Conta } from '@/dados/repositorios';
import type { ContaGuardada } from '@/dominio/usuarios';
import { MENSAGEM_CONTA_DESATIVADA, MENSAGEM_LOGIN_OU_SENHA } from '@/dominio/usuarios';
import { criarAppDeTeste, criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import {
  criarApp,
  MENSAGEM_ACESSO_INDISPONIVEL,
  MENSAGEM_ADM_INCORRETO,
  MENSAGEM_CLIENTE_INCORRETO,
  MENSAGEM_CONTA_JA_EXISTE,
  MENSAGEM_ENTRE_DE_NOVO,
  MENSAGEM_LINK_ENVIADO,
  MENSAGEM_LINK_INVALIDO,
  MENSAGEM_SEM_PERMISSAO,
} from './app';
import { criarArmazenamento } from './armazenamento';
import { identidadeDasDeclaracoes, type UsuarioDoSupabase } from './autenticacao';
import { BLOQUEIO_SEM_FIM, criarAutenticacaoSupabase, motivoDoErro } from './autenticacao-supabase';
import { emailMascarado, MENSAGEM_LOGIN_SEM_EMAIL, planejarTroca } from './contas-de-acesso';

async function status(resposta: Promise<Response>) {
  const r = await resposta;
  return { status: r.status, corpo: (await r.json()) as Record<string, unknown> };
}

async function montar() {
  let agora = Date.parse('2026-10-15T10:00:00.000Z');
  const relogio = { avancar: (ms: number) => (agora += ms) };
  const falsa = criarAutenticacaoFalsa({ agora: () => agora });
  const app = criarAppDeTeste(criarArmazenamento(), { agora: () => agora, falsa });
  const adm = navegador(app);
  expect((await adm.entrarComoAdm()).status).toBe(200);
  const repos = criarRepositoriosRemotos('/api', adm.buscar);
  return { app, falsa, relogio, adm, repos };
}

describe('o token conferido em todo pedido', () => {
  it('o token de acesso vencido é renovado sem a pessoa perceber (no servidor: o cookie é o mesmo código); código inventado é 401', async () => {
    const { app, relogio, adm } = await montar();
    const antes = adm.cookies.get('ens_adm_0');
    expect(antes).toMatch(/^[A-Za-z0-9_-]{32}$/); // só um código sorteado: os tokens ficam no servidor
    relogio.avancar(61 * 60 * 1000); // o token de acesso vale 1 hora
    expect((await status(adm.chamar('pedidos', 'listar'))).status).toBe(200);
    expect(adm.cookies.get('ens_adm_0')).toBe(antes);
    relogio.avancar(61 * 60 * 1000);
    expect((await status(adm.chamar('pedidos', 'listar'))).status).toBe(200);

    const falso = navegador(app);
    const tokenInventado = Buffer.from(JSON.stringify(['eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.', 'qualquer'])).toString('base64url');
    falso.cookies.set('ens_adm_0', tokenInventado);
    expect(await status(falso.chamar('pedidos', 'listar'))).toEqual({ status: 401, corpo: { erro: MENSAGEM_ENTRE_DE_NOVO, sessao: true } });
    expect(falso.cookies.has('ens_adm_0')).toBe(false);
  });

  it('o cookie de uma sessão não serve para outra (o papel decide, não o nome do cookie)', async () => {
    const { app, adm } = await montar();
    const ana = navegador(app);
    await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    // o cookie da cliente posto no lugar do cookie do administrador
    const copia = navegador(app);
    copia.cookies.set('ens_adm_0', ana.cookies.get('ens_cliente_0')!);
    expect((await status(copia.chamar('pedidos', 'listar'))).status).toBe(401);
    expect((await status(adm.chamar('pedidos', 'listar'))).status).toBe(200);
  });

  it('sem o Supabase Auth configurado, ninguém entra (não existe acesso de reserva)', async () => {
    const app = criarApp(criarArmazenamento());
    const n = navegador(app);
    expect(await status(n.postar('/api/sessao/adm', { email: ACESSO_ADM_DE_TESTE.email, senha: ACESSO_ADM_DE_TESTE.senha }))).toEqual({ status: 503, corpo: { erro: MENSAGEM_ACESSO_INDISPONIVEL } });
    expect((await status(n.chamar('pedidos', 'listar'))).status).toBe(401);
  });
});

describe('o papel vem só de app_metadata', () => {
  it('a cliente que escreve "adm" no próprio user_metadata continua cliente', async () => {
    const { app, falsa } = await montar();
    const ana = navegador(app);
    await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    falsa.mudarUserMetadata('ana@ex.com', { papel: 'adm', conta_id: 'outra' });
    expect((await status(ana.postar('/api/sessao/adm', { email: 'ana@ex.com', senha: 'segredo1' }))).status).toBe(400);
    expect(ana.cookies.has('ens_adm_0')).toBe(false);
    expect(await status(ana.chamar('pedidos', 'listar'))).toEqual({ status: 403, corpo: { erro: MENSAGEM_SEM_PERMISSAO, acesso: true } });
    expect(identidadeDasDeclaracoes({ sub: 'u', exp: 1, user_metadata: { papel: 'adm' }, app_metadata: {} })).toEqual({ usuarioId: 'u', googleConectado: false });
  });

  it('cada área aceita só o seu papel: a equipe não entra como administrador nem como cliente', async () => {
    const { app, repos } = await montar();
    await repos.usuarios.salvar({ nome: 'Rita', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha1' });
    const n = navegador(app);
    expect((await status(n.postar('/api/sessao/adm', { email: 'rita@equipe.com', senha: 'cozinha1' }))).corpo.erro).toBe(MENSAGEM_ADM_INCORRETO);
    expect((await status(n.postar('/api/sessao/cliente', { email: 'rita@equipe.com', senha: 'cozinha1' }))).corpo.erro).toBe(MENSAGEM_CLIENTE_INCORRETO);
    expect(n.cookies.size).toBe(0);
    expect((await n.entrarDaEquipe('rita@equipe.com', 'cozinha1')).status).toBe(200);
  });

  it('um usuário sem papel (criado à mão no Supabase) não entra em nada', async () => {
    const { app, falsa } = await montar();
    await falsa.servico.admin.criar({ email: 'solto@ex.com', senha: 'segredo1', appMetadata: {} });
    const n = navegador(app);
    for (const [caminho, corpo] of [
      ['/api/sessao/adm', { email: 'solto@ex.com', senha: 'segredo1' }],
      ['/api/sessao/equipe', { login: 'solto@ex.com', senha: 'segredo1' }],
      ['/api/sessao/cliente', { email: 'solto@ex.com', senha: 'segredo1' }],
    ] as const)
      expect((await status(n.postar(caminho, corpo))).status).toBe(400);
    expect(n.cookies.size).toBe(0);
  });
});

describe('a conta da equipe no Supabase', () => {
  it('salvar a conta cria o usuário com papel e cadastro em app_metadata; o acesso precisa ser um e-mail', async () => {
    const { adm, falsa, repos } = await montar();
    const rita = await repos.usuarios.salvar({ nome: 'Rita', contato: '(11) 92222-3333', login: 'Rita@Equipe.com', perfil: 'cozinha', senha: 'cozinha1' });
    expect(falsa.usuarioPorEmail('rita@equipe.com')).toMatchObject({ appMetadata: { papel: 'cozinha', conta_id: rita.id }, bloqueado: false });
    const r = await status(adm.chamar('usuarios', 'salvar', { nome: 'Zé', contato: '(11) 92222-3334', login: 'ze', perfil: 'entregador', senha: 'entrega1' }));
    expect(r).toEqual({ status: 400, corpo: { erro: MENSAGEM_LOGIN_SEM_EMAIL, acesso: true } });
    expect(await repos.usuarios.listar()).toHaveLength(1);
    // salvar de novo não duplica; trocar o e-mail muda o mesmo usuário
    await repos.usuarios.salvar({ ...rita, login: 'rita.nova@equipe.com' });
    expect((await falsa.servico.admin.listar()).filter((u) => u.appMetadata.conta_id === rita.id).map((u) => u.email)).toEqual(['rita.nova@equipe.com']);
  });

  it('o e-mail de uma cliente não vira acesso da equipe', async () => {
    const { app, adm } = await montar();
    await navegador(app).criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    const r = await status(adm.chamar('usuarios', 'salvar', { nome: 'Ana', contato: '(11) 92222-3333', login: 'ana@ex.com', perfil: 'cozinha', senha: 'cozinha1' }));
    expect(r.status).toBe(400);
    expect(r.corpo.erro).toBe('Este E-mail Já É Usado por Outra Conta do Sistema.');
  });

  it('desativar bloqueia na hora: o token em uso para de valer, a renovação e o login são recusados', async () => {
    const { app, falsa, relogio, repos } = await montar();
    const rita = await repos.usuarios.salvar({ nome: 'Rita', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha1' });
    const cozinha = navegador(app);
    await cozinha.entrarDaEquipe('rita@equipe.com', 'cozinha1');
    const copia = navegador(app);
    for (const [nome, valor] of cozinha.cookies) copia.cookies.set(nome, valor);
    expect((await status(cozinha.chamar('tarefas', 'comandas'))).status).toBe(200);

    await repos.usuarios.salvar({ ...rita, ativo: false });
    expect(falsa.usuarioPorEmail('rita@equipe.com')?.bloqueado).toBe(true);
    expect((await status(cozinha.chamar('tarefas', 'comandas'))).status).toBe(401);
    relogio.avancar(61 * 60 * 1000);
    expect((await status(copia.chamar('tarefas', 'comandas'))).status).toBe(401);
    expect((await status(cozinha.entrarDaEquipe('rita@equipe.com', 'cozinha1'))).corpo.erro).toBe(MENSAGEM_CONTA_DESATIVADA);

    // reativada, entra de novo
    await repos.usuarios.salvar({ ...rita, ativo: true });
    expect(falsa.usuarioPorEmail('rita@equipe.com')?.bloqueado).toBe(false);
    expect((await cozinha.entrarDaEquipe('rita@equipe.com', 'cozinha1')).status).toBe(200);
  });

  it('a senha redefinida pelo administrador vale também depois de religar o servidor (app_metadata.valido_desde)', async () => {
    let agora = Date.parse('2026-10-15T10:00:00.000Z');
    const falsa = criarAutenticacaoFalsa({ agora: () => agora });
    const armazenamento = criarArmazenamento();
    const app = criarAppDeTeste(armazenamento, { agora: () => agora, falsa });
    const adm = navegador(app);
    await adm.entrarComoAdm();
    const repos = criarRepositoriosRemotos('/api', adm.buscar);
    const rita = await repos.usuarios.salvar({ nome: 'Rita', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha1' });
    const cozinha = navegador(app);
    await cozinha.entrarDaEquipe('rita@equipe.com', 'cozinha1');
    agora += 60_000;
    await repos.usuarios.salvar({ ...rita, senha: 'nova-senha' });
    // outro servidor (religado): não sabe das sessões vistas, mas o token renovado traz `valido_desde`
    const religado = criarAppDeTeste(armazenamento, { agora: () => agora, falsa });
    const mesma = navegador(religado);
    for (const [nome, valor] of cozinha.cookies) mesma.cookies.set(nome, valor);
    agora += 61 * 60 * 1000;
    expect((await status(mesma.chamar('tarefas', 'comandas'))).status).toBe(401);
    expect((await mesma.entrarDaEquipe('rita@equipe.com', 'nova-senha')).status).toBe(200);
    expect((await status(mesma.chamar('tarefas', 'comandas'))).status).toBe(200);
  });

  it('login da equipe com nome de usuário (sem e-mail) é recusado com a mensagem de sempre', async () => {
    const { app } = await montar();
    expect((await status(navegador(app).entrarDaEquipe('rita', 'cozinha1'))).corpo.erro).toBe(MENSAGEM_LOGIN_OU_SENHA);
  });
});

describe('a conta nova do cliente', () => {
  it('cria o usuário já confirmado e ligado ao cadastro; e-mail repetido não deixa usuário solto', async () => {
    const { app, falsa } = await montar();
    const ana = navegador(app);
    const conta = ((await (await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'Ana@Ex.com', senha: 'segredo1' })).json()) as { cliente: Conta }).cliente;
    expect(conta).toMatchObject({ email: 'ana@ex.com', resumoDaSenha: '' });
    expect(falsa.usuarioPorEmail('ana@ex.com')?.appMetadata).toMatchObject({ papel: 'cliente', conta_id: conta.id });
    expect(ana.cookies.has('ens_cliente_0')).toBe(true);

    const outra = navegador(app);
    expect((await status(outra.criarConta({ nome: 'Ana', sobrenome: 'X', email: 'ana@ex.com', senha: 'outra-senha' }))).corpo.erro).toBe(MENSAGEM_CONTA_JA_EXISTE);
    expect((await falsa.servico.admin.listar()).filter((u) => u.email === 'ana@ex.com')).toHaveLength(1);
    expect((await status(outra.criarConta({ nome: 'Bia', sobrenome: 'X', email: 'bia@ex.com', senha: '123' }))).status).toBe(400);
    expect(falsa.usuarioPorEmail('bia@ex.com')).toBeUndefined();
  });
});

describe('Esqueci Minha Senha e Criar Senha', () => {
  it('o link chega para a página Criar Senha deste endereço; a senha nova abre a área certa; o link vale uma vez', async () => {
    const { app, falsa, repos } = await montar();
    await repos.usuarios.salvar({ nome: 'Rita', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha1' });
    const n = navegador(app);
    expect(await status(n.postar('/api/sessao/esqueci', { email: 'rita@equipe.com' }))).toEqual({ status: 200, corpo: { mensagem: MENSAGEM_LINK_ENVIADO } });
    // e-mail sem conta: a mesma resposta, e nada sai
    expect(await status(n.postar('/api/sessao/esqueci', { email: 'ninguem@ex.com' }))).toEqual({ status: 200, corpo: { mensagem: MENSAGEM_LINK_ENVIADO } });
    expect(falsa.enviados).toHaveLength(1);
    const [link] = falsa.enviados;
    expect(link.endereco).toBe('http://localhost/criar-senha');

    expect((await status(n.postar('/api/sessao/criar-senha', { tokenHash: link.tokenHash, tipo: 'recovery', senha: '123' }))).status).toBe(400);
    expect(await status(n.postar('/api/sessao/criar-senha', { tokenHash: link.tokenHash, tipo: 'recovery', senha: 'senha-nova' }))).toEqual({ status: 200, corpo: { papel: 'cozinha' } });
    expect(n.cookies.has('ens_cozinha_0')).toBe(true);
    expect((await status(n.chamar('tarefas', 'comandas'))).status).toBe(200);
    expect((await n.entrarDaEquipe('rita@equipe.com', 'senha-nova')).status).toBe(200);

    expect((await status(navegador(app).postar('/api/sessao/criar-senha', { tokenHash: link.tokenHash, tipo: 'recovery', senha: 'outra-senha' }))).corpo.erro).toBe(MENSAGEM_LINK_INVALIDO);
  });

  it('a conta desativada cria a senha, mas não entra', async () => {
    const { app, falsa, repos } = await montar();
    const rita = await repos.usuarios.salvar({ nome: 'Rita', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha1' });
    await repos.usuarios.salvar({ ...rita, ativo: false });
    // no Supabase de verdade a conta bloqueada nem recebe sessão; aqui o link é conferido antes do bloqueio
    await falsa.servico.admin.atualizar(falsa.usuarioPorEmail('rita@equipe.com')!.id, { bloqueado: false });
    const n = navegador(app);
    await n.postar('/api/sessao/esqueci', { email: 'rita@equipe.com' });
    const r = await status(n.postar('/api/sessao/criar-senha', { tokenHash: falsa.enviados[0].tokenHash, tipo: 'recovery', senha: 'senha-nova' }));
    expect(r).toEqual({ status: 200, corpo: { papel: 'cozinha', erro: MENSAGEM_CONTA_DESATIVADA } });
    expect(n.cookies.size).toBe(0);
  });
});

describe('o plano da troca (npm run login:supabase)', () => {
  const equipe = (id: string, login: string, perfil: 'entregador' | 'cozinha', ativo = true): ContaGuardada => ({ id, nome: id, contato: '', login, perfil, ativo, criadoEm: '', resumoDaSenha: 'x' });
  const cliente = (id: string, email: string): Conta => ({ id, nome: id, sobrenome: '', email, resumoDaSenha: 'x' });
  const usuario = (email: string, appMetadata: UsuarioDoSupabase['appMetadata'], jaEntrou = false): UsuarioDoSupabase => ({ id: email, email, appMetadata, bloqueado: false, jaEntrou });

  it('cria todos, manda link só para a equipe ativa, deixa de fora quem não tem e-mail ou repete e-mail', () => {
    const plano = planejarTroca(
      {
        emailDoAdm: 'Dona@Ex.com',
        equipe: [equipe('m1', 'entrega@ex.com', 'entregador'), equipe('m2', 'rita', 'cozinha'), equipe('m3', 'parado@ex.com', 'entregador', false)],
        contas: [cliente('c1', 'ana@ex.com'), cliente('c2', 'dona@ex.com')],
      },
      [],
    );
    expect(plano.itens.map((i) => [i.conta.email, i.conta.papel, i.acao, i.recebeLink])).toEqual([
      ['dona@ex.com', 'adm', 'criar', true],
      ['entrega@ex.com', 'entregador', 'criar', true],
      ['parado@ex.com', 'entregador', 'criar', false],
      ['ana@ex.com', 'cliente', 'criar', false],
    ]);
    expect(plano.foraDaTroca.map((f) => [f.login, f.motivo])).toEqual([
      ['rita', 'O Acesso Não É um E-mail.'],
      ['dona@ex.com', 'E-mail Repetido: Fica com a Conta Anterior da Lista.'],
    ]);
  });

  it('repetir não duplica: quem já existe igual fica igual; quem já entrou não recebe outro link', () => {
    const dados = { emailDoAdm: 'dona@ex.com', equipe: [equipe('m1', 'entrega@ex.com', 'entregador')], contas: [cliente('c1', 'ana@ex.com')] };
    const plano = planejarTroca(dados, [
      usuario('dona@ex.com', { papel: 'adm' }, true),
      usuario('entrega@ex.com', { papel: 'entregador', conta_id: 'm1' }),
      usuario('ana@ex.com', { papel: 'cliente', conta_id: 'c1' }),
    ]);
    expect(plano.itens.map((i) => [i.acao, i.recebeLink])).toEqual([
      ['igual', false],
      ['igual', true],
      ['igual', false],
    ]);
    // o e-mail já usado por outro cadastro no Supabase fica de fora (não troca o papel de ninguém)
    const outro = planejarTroca(dados, [usuario('ana@ex.com', { papel: 'cliente', conta_id: 'c9' })]);
    expect(outro.foraDaTroca.map((f) => f.login)).toEqual(['ana@ex.com']);
  });

  it('o e-mail aparece mascarado nos relatórios', () => {
    expect(emailMascarado('regratech@gmail.com')).toBe('r*****h@gmail.com');
    expect(emailMascarado('ab@ex.com')).toBe('a*@ex.com');
  });
});

describe('a ligação com o Supabase (criarAutenticacaoSupabase)', () => {
  function clienteFalso() {
    const chamadas: { metodo: string; args: unknown[] }[] = [];
    const registrar =
      (metodo: string, resposta: unknown) =>
      async (...args: unknown[]) => {
        chamadas.push({ metodo, args });
        return resposta;
      };
    const user = { id: 'u1', email: 'a@ex.com', app_metadata: { papel: 'cliente', provider: 'email' }, last_sign_in_at: null, banned_until: null };
    const cliente = {
      auth: {
        getClaims: vi.fn(async (token: string) =>
          token === 'bom' ? { data: { claims: { sub: 'u1', exp: 9e9, app_metadata: { papel: 'cliente' } } }, error: null } : { data: null, error: { message: 'invalid JWT' } },
        ),
        signInWithPassword: registrar('signInWithPassword', { data: null, error: { code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' } }),
        admin: {
          createUser: registrar('createUser', { data: { user }, error: null }),
          updateUserById: registrar('updateUserById', { data: { user }, error: null }),
        },
      },
    };
    return { cliente: cliente as unknown as SupabaseClient, chamadas };
  }

  it('confere o token com getClaims; grava só os campos do sistema em app_metadata; bloqueia com ban_duration', async () => {
    const { cliente, chamadas } = clienteFalso();
    const auth = criarAutenticacaoSupabase({ url: 'https://x.supabase.co', chavePublicavel: 'pub', chaveSecreta: 'sec' }, { criarCliente: () => cliente });
    expect(await auth.verificar('bom')).toMatchObject({ sub: 'u1' });
    expect(await auth.verificar('ruim')).toBeNull();
    await expect(auth.entrar('a@ex.com', 'x')).rejects.toMatchObject({ motivo: 'credenciais' });
    await auth.admin.criar({ email: 'a@ex.com', senha: 'segredo1', appMetadata: { papel: 'cliente' } });
    await auth.admin.atualizar('u1', { bloqueado: true });
    await auth.admin.atualizar('u1', { bloqueado: false });
    const [criar, bloquear, desbloquear] = chamadas.filter((c) => c.metodo !== 'signInWithPassword').map((c) => c.args);
    expect(criar[0]).toEqual({ email: 'a@ex.com', password: 'segredo1', email_confirm: true, app_metadata: { papel: 'cliente', conta_id: null, valido_desde: null } });
    expect(bloquear[1]).toEqual({ ban_duration: BLOQUEIO_SEM_FIM });
    expect(desbloquear[1]).toEqual({ ban_duration: 'none' });
  });

  it('os códigos de erro do Supabase viram o motivo que a tela entende', () => {
    expect(motivoDoErro({ code: 'user_banned' })).toBe('bloqueado');
    expect(motivoDoErro({ code: 'otp_expired' })).toBe('link');
    expect(motivoDoErro({ code: 'over_email_send_rate_limit' })).toBe('limite');
    expect(motivoDoErro({ code: 'email_address_not_authorized' })).toBe('nao-autorizado');
    expect(motivoDoErro({ code: 'email_exists' })).toBe('ja-existe');
    expect(motivoDoErro({ status: 500 })).toBe('outro');
  });
});
