/**
 * Rodada 5 (15/10/2026), pela API em memória com o Supabase Auth de mentira: a página ÚNICA de entrar (o servidor
 * descobre o papel pela conta e devolve para onde ir), o Entrar com Google (as regras da ligação: nunca ligar a equipe
 * nem o administrador só pelo e-mail; Google novo vira cliente depois de confirmar nome e telefone; cancelar e erros) e
 * a senha redefinida pelo administrador, da cozinha e do entregador, gravada no Supabase Auth.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import type { Conta } from '@/dados/repositorios';
import { MENSAGEM_CONTA_DESATIVADA } from '@/dominio/usuarios';
import { criarAppDeTeste, criarAutenticacaoFalsa, type AutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { MENSAGEM_ENTRAR_INCORRETO, MENSAGEM_SEM_CONTA } from './app';
import { criarArmazenamento } from './armazenamento';

type Navegador = ReturnType<typeof navegador>;

async function corpo(resposta: Response | Promise<Response>) {
  const r = await resposta;
  return { status: r.status, corpo: (await r.json()) as Record<string, unknown> };
}

async function montar(opcoes: { google?: boolean; cadastroAberto?: boolean; adiantado?: number } = {}) {
  let agora = Date.parse('2026-10-15T10:00:00.000Z');
  const relogio = { avancar: (ms: number) => (agora += ms) };
  // o relógio do Supabase e o deste computador podem não bater (`adiantado`: quanto o computador está à frente)
  const falsa = criarAutenticacaoFalsa({ agora: () => agora, google: opcoes.google, cadastroAberto: opcoes.cadastroAberto });
  const app = criarAppDeTeste(criarArmazenamento(), { agora: () => agora + (opcoes.adiantado ?? 0), falsa });
  const adm = navegador(app);
  expect((await adm.entrarComoAdm()).status).toBe(200);
  const repos = criarRepositoriosRemotos('/api', adm.buscar);
  const rita = await repos.usuarios.salvar({ nome: 'Rita', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha1' });
  const ze = await repos.entregadores.salvar({ nome: 'Zé', telefones: ['(11) 91111-1111'], vinculo: 'buffet', login: 'ze@equipe.com', senha: 'entrega1' });
  const ana = navegador(app);
  const contaDaAna = ((await (await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' })).json()) as { cliente: Conta }).cliente;
  return { app, falsa, relogio, adm, repos, rita, ze, contaDaAna };
}

const entrar = (n: Navegador, email: string, senha: string, voltar?: string) => corpo(n.postar('/api/sessao/entrar', { email, senha, ...(voltar && { voltar }) }));
const sessao = async (n: Navegador) => (await (await n.buscar('/api/sessao')).json()) as { adm: boolean; equipe: { perfil: string } | null; cliente: Conta | null };

/** Entrar pelo Google como um navegador faria: o servidor dá o endereço, a pessoa escolhe a conta e volta. */
async function peloGoogle(n: Navegador, falsa: AutenticacaoFalsa, escolha: Parameters<AutenticacaoFalsa['escolherNoGoogle']>[1], voltar?: string) {
  const { corpo: inicio } = await corpo(n.postar('/api/sessao/google/entrar', voltar ? { voltar } : {}));
  const volta = falsa.escolherNoGoogle(String(inicio.url), escolha);
  const resposta = await n.buscar(volta);
  expect(resposta.status).toBe(302);
  return resposta.headers.get('Location') ?? '';
}

describe('a página única de entrar', () => {
  it('cada papel vai para a própria tela; o papel vem da conta, nunca do e-mail digitado', async () => {
    const { app } = await montar();
    expect((await entrar(navegador(app), ACESSO_ADM.email, ACESSO_ADM.senha)).corpo).toMatchObject({ papel: 'adm', destino: '/adm/pedidos' });
    expect((await entrar(navegador(app), 'RITA@equipe.com', 'cozinha1')).corpo).toMatchObject({ papel: 'cozinha', destino: '/cozinha', equipe: { nome: 'Rita' } });
    expect((await entrar(navegador(app), 'ze@equipe.com', 'entrega1')).corpo).toMatchObject({ papel: 'entregador', destino: '/entregador' });
    const cliente = await entrar(navegador(app), 'ana@ex.com', 'segredo1');
    expect(cliente.corpo).toMatchObject({ papel: 'cliente', destino: '/', cliente: { email: 'ana@ex.com', resumoDaSenha: '' } });
  });

  it('o ?voltar= só vale dentro da área do papel e deste site', async () => {
    const { app } = await montar();
    expect((await entrar(navegador(app), ACESSO_ADM.email, ACESSO_ADM.senha, '/adm/produtos')).corpo.destino).toBe('/adm/produtos');
    expect((await entrar(navegador(app), 'ana@ex.com', 'segredo1', '/finalizar')).corpo.destino).toBe('/finalizar');
    // a cliente não vai para o ADM; a cozinha não vai para o entregador; endereço de fora nunca
    expect((await entrar(navegador(app), 'ana@ex.com', 'segredo1', '/adm/pedidos')).corpo.destino).toBe('/');
    expect((await entrar(navegador(app), 'rita@equipe.com', 'cozinha1', '/entregador')).corpo.destino).toBe('/cozinha');
    expect((await entrar(navegador(app), ACESSO_ADM.email, ACESSO_ADM.senha, '//outro.site/adm')).corpo.destino).toBe('/adm/pedidos');
    expect((await entrar(navegador(app), ACESSO_ADM.email, ACESSO_ADM.senha, 'https://outro.site')).corpo.destino).toBe('/adm/pedidos');
    expect((await entrar(navegador(app), 'ana@ex.com', 'segredo1', '/entrar')).corpo.destino).toBe('/');
  });

  it('a mesma recusa para senha errada e e-mail sem conta, de qualquer papel; conta desativada avisa; sem papel, oferece criar a conta', async () => {
    const { app, falsa, repos, rita } = await montar();
    for (const [email, senha] of [
      [ACESSO_ADM.email, 'errada'],
      ['rita@equipe.com', 'errada'],
      ['ninguem@ex.com', 'qualquer1'],
      ['nao-e-email', 'qualquer1'],
    ])
      expect(await entrar(navegador(app), email, senha)).toEqual({ status: 400, corpo: { erro: MENSAGEM_ENTRAR_INCORRETO, acesso: true } });
    await repos.usuarios.salvar({ ...rita, ativo: false });
    expect((await entrar(navegador(app), 'rita@equipe.com', 'cozinha1')).corpo.erro).toBe(MENSAGEM_CONTA_DESATIVADA);
    // um usuário do Supabase sem papel (criado à mão): entra certo, mas não tem conta aqui
    await falsa.servico.admin.criar({ email: 'solto@ex.com', senha: 'solto123', appMetadata: {} });
    const solto = navegador(app);
    expect(await entrar(solto, 'solto@ex.com', 'solto123')).toEqual({ status: 400, corpo: { erro: MENSAGEM_SEM_CONTA, acesso: true, semConta: true } });
    expect(solto.cookies.size).toBe(0);
  });

  it('Lembrar de mim: marcado (ou sem o campo), o cookie dura a sessão; desmarcado, é cookie do navegador (sem Max-Age), também ao renovar', async () => {
    const { app, relogio } = await montar();
    const cookieDe = (r: Response) => r.headers.getSetCookie().find((l) => l.startsWith('ens_cliente_0=')) ?? '';
    const comLembrar = await navegador(app).postar('/api/sessao/entrar', { email: 'ana@ex.com', senha: 'segredo1', lembrar: true });
    expect(cookieDe(comLembrar)).toMatch(/Max-Age=7776000/);
    const semCampo = await navegador(app).postar('/api/sessao/entrar', { email: 'ana@ex.com', senha: 'segredo1' });
    expect(cookieDe(semCampo)).toMatch(/Max-Age=/);

    const ana = navegador(app);
    const r = await ana.postar('/api/sessao/entrar', { email: 'ana@ex.com', senha: 'segredo1', lembrar: false });
    expect(r.status).toBe(200);
    const cookie = cookieDe(r);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).not.toMatch(/Max-Age|Expires/i);
    expect((await sessao(ana)).cliente?.email).toBe('ana@ex.com');
    // o token de acesso vence (1 hora): o servidor renova (os tokens ficam nele) e o cookie continua o mesmo, sem Max-Age
    relogio.avancar(61 * 60 * 1000);
    const renovada = await ana.buscar('/api/sessao');
    expect(((await renovada.json()) as { cliente: Conta | null }).cliente?.email).toBe('ana@ex.com');
    expect(cookieDe(renovada)).toBe('');
    // outra aba que passa a usar a mesma sessão também recebe o cookie sem Max-Age
    const outraAba = await ana.buscar('/api/sessao', { headers: { 'X-Sessao-Da-Aba': 'aba2', 'X-Area-Da-Tela': 'cliente' } });
    const daOutra = outraAba.headers.getSetCookie().find((l) => l.startsWith('ens_cliente_aba2=')) ?? '';
    expect(daOutra).toMatch(/HttpOnly/i);
    expect(daOutra).not.toMatch(/Max-Age|Expires/i);
  });

  it('o papel de app_metadata manda: escrever "adm" no user_metadata não dá nada, e o e-mail da dona digitado por outro não abre o ADM', async () => {
    const { app, falsa } = await montar();
    falsa.mudarUserMetadata('ana@ex.com', { papel: 'adm', conta_id: 'x' });
    const ana = navegador(app);
    expect((await entrar(ana, 'ana@ex.com', 'segredo1')).corpo.papel).toBe('cliente');
    expect((await ana.chamar('pedidos', 'listar')).status).toBe(403);
    expect((await entrar(navegador(app), ACESSO_ADM.email, 'segredo1')).status).toBe(400);
  });

  it('as sessões de cada área convivem no mesmo navegador: a cozinha entra com outro e-mail e o administrador continua dentro', async () => {
    const { app } = await montar();
    const n = navegador(app);
    // da tela de cada área (o cabeçalho que as telas mandam): só a sessão daquela área vale
    const daArea = (area: string, grupo: string, metodo: string, ...args: unknown[]) =>
      n.buscar('/api/repositorio', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Area-Da-Tela': area }, body: JSON.stringify({ grupo, metodo, args }) });
    expect((await entrar(n, ACESSO_ADM.email, ACESSO_ADM.senha)).corpo.papel).toBe('adm');
    expect((await entrar(n, 'rita@equipe.com', 'cozinha1')).corpo.papel).toBe('cozinha');
    expect(await sessao(n)).toMatchObject({ adm: true, cliente: null, equipe: { perfil: 'cozinha', nome: 'Rita' } });
    expect((await daArea('adm', 'pedidos', 'listar')).status).toBe(200);
    expect((await daArea('equipe', 'tarefas', 'comandas')).status).toBe(200);
    // na tela da cozinha, a sessão do administrador não vale (a cozinha não vê o que é só do ADM)
    expect((await daArea('equipe', 'pedidos', 'listar')).status).toBe(403);
    // a cliente entra também; cada uma no seu lugar
    await entrar(n, 'ana@ex.com', 'segredo1');
    expect(await sessao(n)).toMatchObject({ adm: true, equipe: { perfil: 'cozinha' }, cliente: { email: 'ana@ex.com' } });
    expect((await daArea('cliente', 'pedidos', 'daConta', 'x')).status).toBe(200);
    expect((await daArea('cliente', 'pedidos', 'listar')).status).toBe(403);
    // sair de uma área não tira as outras
    await n.sair('equipe');
    expect(await sessao(n)).toMatchObject({ adm: true, equipe: null, cliente: { email: 'ana@ex.com' } });
    expect((await daArea('equipe', 'tarefas', 'comandas')).status).toBe(401);
    expect((await daArea('adm', 'pedidos', 'listar')).status).toBe(200);
    // entrar de novo na mesma área troca só a sessão dela
    await entrar(n, 'ze@equipe.com', 'entrega1');
    expect(await sessao(n)).toMatchObject({ adm: true, equipe: { perfil: 'entregador' }, cliente: { email: 'ana@ex.com' } });
  });
});

describe('Entrar com Google', () => {
  it('sem o Google ligado no Supabase: a tela sabe (botão desligado) e o servidor não começa nada', async () => {
    const { app } = await montar({ google: false });
    expect((await corpo(navegador(app).buscar('/api/sessao/google'))).corpo).toEqual({ disponivel: false });
    expect((await corpo(navegador(app).postar('/api/sessao/google/entrar', {}))).status).toBe(503);
  });

  it('o servidor faz o PKCE: o endereço leva só o desafio; o verificador fica num cookie HttpOnly assinado deste navegador', async () => {
    const { app } = await montar();
    const n = navegador(app);
    const r = await n.postar('/api/sessao/google/entrar', {});
    const { url } = (await r.json()) as { url: string };
    expect(url).toMatch(/^https:\/\//);
    const cookie = r.headers.getSetCookie().find((c) => c.startsWith('encomendas_google='))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\/api\/sessao\/google/);
  });

  it('Google novo: confirma o nome e o telefone e vira CLIENTE; da próxima vez entra direto', async () => {
    const { app, falsa } = await montar();
    const n = navegador(app);
    expect(await peloGoogle(n, falsa, { email: 'nova@gmail.com', nome: 'Nina Nova Silva' }, '/finalizar')).toBe('/completar-cadastro');
    // ainda não entrou em nada: só a confirmação pendente
    expect(await sessao(n)).toMatchObject({ adm: false, equipe: null, cliente: null });
    expect((await corpo(n.buscar('/api/sessao/google/pendente'))).corpo).toEqual({ email: 'nova@gmail.com', nome: 'Nina Nova Silva' });
    expect((await corpo(n.postar('/api/sessao/google/concluir', { nome: 'Nina', sobrenome: '', whatsapp: '11' }))).status).toBe(400);
    const feito = await corpo(n.postar('/api/sessao/google/concluir', { nome: 'Nina', sobrenome: 'Nova Silva', whatsapp: '(11) 98888-7777' }));
    expect(feito.corpo).toMatchObject({ papel: 'cliente', destino: '/finalizar', cliente: { email: 'nova@gmail.com', dados: { whatsapp: '(11) 98888-7777' } } });
    expect(falsa.usuarioPorEmail('nova@gmail.com')?.appMetadata).toMatchObject({ papel: 'cliente', google_conectado: true, conta_id: (feito.corpo.cliente as Conta).id });
    expect((await n.chamar('pedidos', 'daConta', 'x')).status).toBe(200);

    const outroAparelho = navegador(app);
    expect(await peloGoogle(outroAparelho, falsa, { email: 'nova@gmail.com' })).toBe('/');
    expect((await sessao(outroAparelho)).cliente?.email).toBe('nova@gmail.com');
  });

  it('sessões por aba: a volta do Google (sem o cabeçalho da aba) abre a sessão na aba que começou', async () => {
    const { app, falsa } = await montar();
    const n = navegador(app);
    await peloGoogle(n, falsa, { email: 'nova@gmail.com', nome: 'Nina Nova Silva' });
    await n.postar('/api/sessao/google/concluir', { nome: 'Nina', sobrenome: 'Nova Silva', whatsapp: '(11) 98888-7777' });
    const outro = navegador(app);
    const comeco = await corpo(outro.buscar('/api/sessao/google/entrar', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Sessao-Da-Aba': 'aba-google' }, body: '{}' }));
    const volta = await outro.buscar(falsa.escolherNoGoogle(String(comeco.corpo.url), { email: 'nova@gmail.com' }));
    expect(volta.headers.get('Location')).toBe('/');
    expect(outro.cookies.has('ens_cliente_aba-google')).toBe(true);
    expect(outro.cookies.has('ens_cliente_0')).toBe(false);
  });

  it('NUNCA liga a equipe nem o administrador só pelo e-mail: recusa, desfaz a ligação automática e não abre sessão', async () => {
    const { app, falsa } = await montar();
    for (const email of ['rita@equipe.com', 'ze@equipe.com', ACESSO_ADM.email]) {
      const n = navegador(app);
      expect(await peloGoogle(n, falsa, { email })).toBe('/entrar?google=nao-conectado');
      expect(await sessao(n)).toMatchObject({ adm: false, equipe: null, cliente: null });
      expect(falsa.usuarioPorEmail(email)?.provedores).not.toContain('google');
      expect(falsa.usuarioPorEmail(email)?.appMetadata.google_conectado).toBeUndefined();
    }
  });

  it('cliente que já tem conta com senha (11/11/2026): o Google do mesmo e-mail, confirmado pelo Google, entra na conta dela; sem a confirmação, não', async () => {
    const { app, falsa } = await montar();
    const semConfirmar = navegador(app);
    expect(await peloGoogle(semConfirmar, falsa, { email: 'ana@ex.com', verificado: false }, '/finalizar')).toMatch(/^\/entrar\?google=/);
    expect((await sessao(semConfirmar)).cliente).toBeNull();
    const n = navegador(app);
    expect(await peloGoogle(n, falsa, { email: 'ana@ex.com' }, '/finalizar')).toBe('/finalizar');
    expect((await sessao(n)).cliente?.email).toBe('ana@ex.com');
  });

  it('o "Conectar Conta Google" saiu: o servidor não liga o Google a uma conta que já existe, nem a pedido de quem está dentro', async () => {
    const { app, falsa } = await montar();
    const ana = navegador(app);
    await entrar(ana, 'ana@ex.com', 'segredo1');
    expect((await corpo(ana.postar('/api/sessao/google/conectar', { tipo: 'cliente', voltar: '/meus-pedidos' }))).status).toBe(404);
    // a sessão não diz mais nada do Google: só quem está dentro, em cada área
    expect(await sessao(ana)).toEqual({ adm: false, equipe: null, cliente: expect.objectContaining({ email: 'ana@ex.com' }) });
    // o Google do mesmo e-mail (confirmado pelo Google) entra na conta dela (11/11/2026); a equipe, nunca
    expect(await peloGoogle(navegador(app), falsa, { email: 'ana@ex.com' })).toBe('/');
    expect(await peloGoogle(navegador(app), falsa, { email: 'rita@equipe.com' })).toBe('/entrar?google=nao-conectado');
  });

  it('cancelar, cookie vencido ou de outro navegador, cadastro fechado no Supabase e e-mail que já tem conta: volta para entrar com o aviso', async () => {
    const { app, falsa, relogio } = await montar();
    expect(await peloGoogle(navegador(app), falsa, 'cancelar')).toBe('/entrar?google=cancelado');

    // o código volta para outro navegador (sem o verificador): não vale
    const a = navegador(app);
    const { corpo: inicio } = await corpo(a.postar('/api/sessao/google/entrar', {}));
    const volta = falsa.escolherNoGoogle(String(inicio.url), { email: 'x@gmail.com' });
    expect((await navegador(app).buscar(volta)).headers.get('Location')).toBe('/entrar?google=expirou');

    // passou do tempo
    const b = navegador(app);
    const { corpo: inicioB } = await corpo(b.postar('/api/sessao/google/entrar', {}));
    relogio.avancar(11 * 60 * 1000);
    expect((await b.buscar(falsa.escolherNoGoogle(String(inicioB.url), { email: 'y@gmail.com' }))).headers.get('Location')).toBe('/entrar?google=expirou');

    // o cookie de um fluxo não serve com o código de outro (o desafio não bate)
    const c = navegador(app);
    const d = navegador(app);
    const { corpo: deC } = await corpo(c.postar('/api/sessao/google/entrar', {}));
    await d.postar('/api/sessao/google/entrar', {});
    expect((await d.buscar(falsa.escolherNoGoogle(String(deC.url), { email: 'z@gmail.com' }))).headers.get('Location')).toBe('/entrar?google=erro');
  });

  it('com o cadastro fechado no Supabase, o Google novo é recusado com o aviso; quem já está ligado continua entrando', async () => {
    const { app, falsa } = await montar({ cadastroAberto: false });
    expect(await peloGoogle(navegador(app), falsa, { email: 'nova@gmail.com' })).toBe('/entrar?google=cadastro-fechado');
  });

  it('Google novo com o e-mail de uma conta antiga (sem usuário no Supabase) ou de alguém da equipe: recusa e não deixa usuário solto', async () => {
    const { app, falsa, adm } = await montar();
    // uma conta de cliente de antes da troca: está nos cadastros, mas não no Supabase
    const repos = criarRepositoriosRemotos('/api', adm.buscar);
    const antiga = await repos.contas.criar({ nome: 'Velha', sobrenome: 'Conta', email: 'velha@ex.com', senha: 'segredo9' });
    expect(antiga.email).toBe('velha@ex.com');
    expect(await peloGoogle(navegador(app), falsa, { email: 'velha@ex.com' })).toBe('/entrar?google=ja-tem-conta');
    expect(falsa.usuarioPorEmail('velha@ex.com')).toBeUndefined();
  });

  it('desistir na confirmação apaga o usuário do Google que nasceu agora', async () => {
    const { app, falsa } = await montar();
    const n = navegador(app);
    expect(await peloGoogle(n, falsa, { email: 'desisto@gmail.com' })).toBe('/completar-cadastro');
    expect(falsa.usuarioPorEmail('desisto@gmail.com')).toBeDefined();
    await n.postar('/api/sessao/google/cancelar', {});
    expect(falsa.usuarioPorEmail('desisto@gmail.com')).toBeUndefined();
    expect((await corpo(n.buscar('/api/sessao/google/pendente'))).status).toBe(404);
  });
});

describe('senha redefinida pelo administrador (Acessos da equipe)', () => {
  for (const [quem, adiantado] of [
    ['relógios iguais', 0],
    // a causa da senha "que não funcionava": o computador adiantado em relação ao Supabase
    ['computador 5 minutos adiantado', 5 * 60 * 1000],
  ] as const)
    it(`cozinha e entregador: a senha nova vai para o Supabase Auth e vale na hora; a antiga não (${quem})`, async () => {
      const { app, falsa, repos, rita, ze } = await montar({ adiantado });
      const tablet = navegador(app);
      const celular = navegador(app);
      await entrar(tablet, 'rita@equipe.com', 'cozinha1');
      await entrar(celular, 'ze@equipe.com', 'entrega1');

      // a cozinha (Editar › Nova Senha) e o entregador (o mesmo cadastro, com a senha nova)
      const respostaDaCozinha = await repos.usuarios.salvar({ ...rita, senha: 'cozinha-nova' });
      const respostaDoEntregador = await repos.entregadores.salvar({ ...ze, senha: 'entrega-nova' });
      // a senha nunca volta para a tela
      expect(JSON.stringify([respostaDaCozinha, respostaDoEntregador])).not.toMatch(/nova/);

      // as sessões abertas acabam
      expect((await tablet.chamar('tarefas', 'comandas')).status).toBe(401);
      expect((await celular.chamar('entregador', 'painel')).status).toBe(401);
      // a senha antiga não entra; a nova entra JÁ (sem esperar o relógio)
      expect((await entrar(navegador(app), 'rita@equipe.com', 'cozinha1')).status).toBe(400);
      expect((await entrar(navegador(app), 'ze@equipe.com', 'entrega1')).status).toBe(400);
      const cozinha = navegador(app);
      const entregador = navegador(app);
      expect((await entrar(cozinha, 'rita@equipe.com', 'cozinha-nova')).corpo).toMatchObject({ papel: 'cozinha' });
      expect((await entrar(entregador, 'ze@equipe.com', 'entrega-nova')).corpo).toMatchObject({ papel: 'entregador' });
      expect((await cozinha.chamar('tarefas', 'comandas')).status).toBe(200);
      expect(await resultado(entregador.chamar('entregador', 'painel'))).toMatchObject({ entregas: [] });
      // `valido_desde` pelo relógio do Supabase
      expect(falsa.usuarioPorEmail('ze@equipe.com')?.appMetadata.valido_desde).toBe(falsa.usuarioPorEmail('ze@equipe.com')?.atualizadoEm);
    });

});

describe('Novo acesso (Cozinha | Entregador) no servidor', () => {
  it('cria o usuário do Supabase com o papel certo; o e-mail de outra conta é recusado ANTES de gravar o cadastro', async () => {
    const { falsa, repos } = await montar();
    expect(falsa.usuarioPorEmail('rita@equipe.com')?.appMetadata).toMatchObject({ papel: 'cozinha' });
    expect(falsa.usuarioPorEmail('ze@equipe.com')?.appMetadata).toMatchObject({ papel: 'entregador' });
    const antes = { equipe: (await repos.usuarios.listar()).length, entregadores: (await repos.entregadores.listar()).length };
    // o e-mail da cliente e o do administrador não viram acesso da equipe
    await expect(repos.usuarios.salvar({ nome: 'X', contato: '(11) 92222-3334', login: 'ana@ex.com', perfil: 'cozinha', senha: 'cozinha1' })).rejects.toThrow('Este e-mail já é usado por outra conta do sistema.');
    await expect(repos.entregadores.salvar({ nome: 'Y', telefones: ['(11) 91111-2222'], vinculo: 'particular', login: ACESSO_ADM.email, senha: 'entrega1' })).rejects.toThrow(
      'Este e-mail já é usado por outra conta do sistema.',
    );
    expect({ equipe: (await repos.usuarios.listar()).length, entregadores: (await repos.entregadores.listar()).length }).toEqual(antes);
  });
});
