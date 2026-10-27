/**
 * Vários buffets, F1 (27/10/2026): contas e sessões POR BUFFET. Resposta 2 da dona: o mesmo e-mail em dois buffets são
 * DUAS contas sem ligação, cada uma com a sua senha. O Supabase Auth de mentira tem um usuário por e-mail no projeto
 * inteiro (como o de verdade): só a identidade interna dos outros buffets (`membros.ts`) faz as duas contas existirem.
 *
 * Aqui: isolamento (senha, sessão, administrador, desativar), as contas do Regra 3 de antes (sem participação) que
 * continuam iguais, a administradora da plataforma, o Google só no Regra 3, "Esqueci minha senha" nos outros buffets,
 * criar conta e equipe por buffet, e a varredura que confere que o e-mail interno nunca sai numa resposta.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import { CABECALHO_DA_ABA, CABECALHO_DA_AREA } from '@/dominio/destinos';
import { criarAcessoNoBuffet, criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarApp, MENSAGEM_SENHA_PELO_BUFFET } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria, DOMINIO_DAS_IDENTIDADES, ehEmailInterno, identidadeDoEmail } from './membros';
import { cookieDaSessao, criarCofresNaMemoria, type CofreDeSessoes } from './sessoes';

const OUTRO = '00000000-0000-4000-8000-0000000000b2';
const TERCEIRO = '00000000-0000-4000-8000-0000000000d4';
const BUFFETS = [
  { id: REGRA_3, subdominio: 'regra3', nome: 'Regra 3' },
  { id: OUTRO, subdominio: 'outro', nome: 'Outro buffet' },
  { id: TERCEIRO, subdominio: 'terceiro', nome: 'Terceiro buffet' },
];
const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
const HOST_A = 'regra3.exemplo.test';
const HOST_B = 'outro.exemplo.test';

/** Tudo o que o servidor respondeu (corpo e cabeçalhos), para a varredura do e-mail interno. */
type Respostas = string[];

function montar(opcoes: { cofreUnico?: boolean } = {}) {
  const falsa = criarAutenticacaoFalsa();
  // o administrador do Regra 3 como é hoje: só `app_metadata`, sem participação (o caminho das contas antigas)
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const membros = criarMembrosNaMemoria();
  const administradores = criarAdministradoresNaMemoria();
  const fonte = criarFonteSemEstado(criarBancosNaMemoria(), { esperar: async () => undefined, avisar: () => undefined });
  // `cofreUnico`: o MESMO cofre para todos os buffets (como se o cofre por buffet falhasse); a participação ainda barra
  const cofre = opcoes.cofreUnico ? (() => {
    const unico: CofreDeSessoes = criarCofresNaMemoria().doBuffet(REGRA_3);
    return { doBuffet: () => unico };
  })() : undefined;
  const app = criarApp(fonte, {
    autenticacao: falsa.servico,
    membros,
    administradoresDaPlataforma: administradores,
    buffets: { catalogo: criarCatalogoNaMemoria(BUFFETS), configuracao: PRODUCAO },
    ...(cofre && { cofreDeSessoes: cofre }),
  });
  const respostas: Respostas = [];
  /** O app visto de um endereço; toda resposta fica anotada. */
  const noHost = (host: string) => ({
    request: async (e: string, o?: RequestInit) => {
      const r = await app.request(`http://${host}${e}`, o);
      const copia = r.clone();
      respostas.push(`${[...copia.headers].map(([k, v]) => `${k}: ${v}`).join('\n')}\n${await copia.text()}`);
      return r;
    },
  });
  const em = (host: string) => navegador(noHost(host));
  /** O administrador do outro buffet (a F4 vai criar pela plataforma): o MESMO e-mail do administrador do Regra 3. */
  const admDoOutro = (senha = 'senha-do-outro') => criarAcessoNoBuffet(falsa, membros, OUTRO, { email: ACESSO_ADM.email, senha });
  return { app, falsa, membros, administradores, noHost, em, respostas, admDoOutro };
}

const corpo = async <T = Record<string, unknown>>(r: Response | Promise<Response>) => (await (await r).json()) as T;
const sessao = (n: ReturnType<typeof navegador>, area?: string) =>
  corpo<{ adm: boolean; equipe: { login: string } | null; cliente: { email: string } | null }>(n.buscar('/api/sessao', area ? { headers: { [CABECALHO_DA_AREA]: area } } : {}));
const novaConta = (email: string, senha: string, nome = 'Ana') => ({ nome, sobrenome: 'Souza', email, senha });

describe('a identidade de cada buffet no Supabase Auth', () => {
  it('no Regra 3 é o próprio e-mail; nos outros, um e-mail interno (.invalid) diferente em cada buffet e sempre o mesmo para o mesmo par', () => {
    expect(identidadeDoEmail(REGRA_3, ' Ana@Ex.com ')).toBe('ana@ex.com');
    const noOutro = identidadeDoEmail(OUTRO, 'ana@ex.com');
    expect(noOutro).toMatch(new RegExp(`^[0-9a-f]{40}@${DOMINIO_DAS_IDENTIDADES.replace(/\./g, '\\.')}$`));
    expect(noOutro.endsWith('.invalid')).toBe(true);
    expect(identidadeDoEmail(OUTRO, 'ANA@ex.com')).toBe(noOutro);
    expect(identidadeDoEmail(TERCEIRO, 'ana@ex.com')).not.toBe(noOutro);
    expect(noOutro).not.toContain('ana');
    expect(ehEmailInterno(noOutro)).toBe(true);
    expect(ehEmailInterno('ana@ex.com')).toBe(false);
    expect(() => identidadeDoEmail('regra3', 'ana@ex.com')).toThrow(/Buffet inválido/);
  });

  it('o Auth de mentira tem um usuário por e-mail, como o Supabase: só a identidade do buffet deixa o mesmo e-mail existir duas vezes', async () => {
    const falsa = criarAutenticacaoFalsa();
    await falsa.servico.admin.criar({ email: 'ana@ex.com', senha: 'senha-a1', appMetadata: {} });
    await expect(falsa.servico.admin.criar({ email: 'ANA@ex.com', senha: 'senha-b1', appMetadata: {} })).rejects.toMatchObject({ motivo: 'ja-existe' });
    await falsa.servico.admin.criar({ email: identidadeDoEmail(OUTRO, 'ana@ex.com'), senha: 'senha-b1', appMetadata: {} });
    expect(falsa.todos()).toHaveLength(2);
  });
});

describe('contas separadas por buffet', () => {
  it('o mesmo e-mail cria uma conta de cliente em cada buffet, cada uma com a sua senha; a senha de um não abre o outro', async () => {
    const { em, falsa, membros } = montar();
    const a = em(HOST_A);
    const b = em(HOST_B);
    expect((await a.criarConta(novaConta('ana@ex.com', 'senha-do-a'))).status).toBe(200);
    expect((await b.criarConta(novaConta('ana@ex.com', 'senha-do-b', 'Ana B'))).status).toBe(200);
    // duas contas no Auth, sem ligação: a do Regra 3 com o e-mail de verdade, a do outro com o e-mail interno
    const doA = falsa.usuarioPorEmail('ana@ex.com')!;
    const doB = falsa.usuarioPorEmail(identidadeDoEmail(OUTRO, 'ana@ex.com'))!;
    expect(doA.id).not.toBe(doB.id);
    expect((await membros.doUsuario(doA.id))?.buffetId).toBe(REGRA_3);
    expect(await membros.doUsuario(doB.id)).toMatchObject({ buffetId: OUTRO, email: 'ana@ex.com', papel: 'cliente' });
    // cada cadastro é do seu buffet
    expect((await sessao(a)).cliente?.email).toBe('ana@ex.com');
    expect((await sessao(b)).cliente?.email).toBe('ana@ex.com');

    // entrar: cada endereço com a sua senha; a senha do outro buffet é "senha errada"
    for (const [host, certa, errada] of [
      [HOST_A, 'senha-do-a', 'senha-do-b'],
      [HOST_B, 'senha-do-b', 'senha-do-a'],
    ]) {
      expect((await em(host).postar('/api/sessao/entrar', { email: 'ana@ex.com', senha: errada })).status, `${host} com a senha do outro`).toBe(400);
      expect((await em(host).entrarComoCliente('ana@ex.com', errada)).status).toBe(400);
      const certo = em(host);
      expect((await certo.postar('/api/sessao/entrar', { email: 'Ana@Ex.com', senha: certa })).status, host).toBe(200);
      expect((await sessao(certo)).cliente?.email).toBe('ana@ex.com');
    }
    // criar de novo no mesmo buffet: já existe (nos dois)
    expect(await corpo(a.criarConta(novaConta('ana@ex.com', 'outra-senha')))).toMatchObject({ erro: 'Já existe uma conta com esse e-mail.' });
    expect(await corpo(b.criarConta(novaConta('ANA@ex.com', 'outra-senha')))).toMatchObject({ erro: 'Já existe uma conta com esse e-mail.' });
    // e o e-mail interno nunca serve como e-mail de verdade
    expect((await em(HOST_B).postar('/api/sessao/entrar', { email: identidadeDoEmail(OUTRO, 'ana@ex.com'), senha: 'senha-do-b' })).status).toBe(400);
    expect((await em(HOST_A).postar('/api/sessao/entrar', { email: identidadeDoEmail(OUTRO, 'ana@ex.com'), senha: 'senha-do-b' })).status).toBe(400);
    expect(await corpo(em(HOST_B).criarConta(novaConta(identidadeDoEmail(TERCEIRO, 'x@ex.com'), 'senha-123')))).toMatchObject({ erro: 'E-mail inválido.' });
  });

  it('a sessão de um buffet não vale em outro, mesmo se o cofre fosse o mesmo (a participação barra)', async () => {
    const { em, noHost, admDoOutro } = montar({ cofreUnico: true });
    await admDoOutro();
    const a = em(HOST_A);
    expect((await a.criarConta(novaConta('ana@ex.com', 'senha-do-a'))).status).toBe(200);
    expect((await a.entrarComoAdm()).status).toBe(200);
    const cookies = [...a.cookies].map(([nome, valor]) => `${nome}=${valor}`).join('; ');
    const comOsCookies = (host: string) => corpo<{ adm: boolean; cliente: unknown }>(noHost(host).request('/api/sessao', { headers: { Cookie: cookies } }));
    expect(await comOsCookies(HOST_A)).toMatchObject({ adm: true, cliente: { email: 'ana@ex.com' } });
    expect(await comOsCookies(HOST_B)).toMatchObject({ adm: false, cliente: null });
    const chamada = await noHost(HOST_B).request('/api/repositorio', {
      method: 'POST',
      headers: { Cookie: cookies, 'Content-Type': 'application/json' },
      body: JSON.stringify({ grupo: 'veiculos', metodo: 'listar', args: [] }),
    });
    expect(chamada.status).toBe(401);
    // e o Regra 3 continua dentro
    expect((await comOsCookies(HOST_A)).adm).toBe(true);
  });

  it('o administrador de um buffet não administra outro: nem pela sessão, nem pela senha', async () => {
    const { em, noHost, admDoOutro } = montar();
    const a = em(HOST_A);
    expect((await a.entrarComoAdm()).status).toBe(200);
    // o outro buffet ainda sem administrador: o do Regra 3 não entra lá
    expect((await em(HOST_B).entrarComoAdm()).status).toBe(400);
    expect((await em(HOST_B).postar('/api/sessao/entrar', { email: ACESSO_ADM.email, senha: ACESSO_ADM.senha })).status).toBe(400);
    // com o administrador dele (mesmo e-mail, outra senha): a senha do Regra 3 não abre
    await admDoOutro('senha-do-outro');
    expect((await em(HOST_B).entrarComoAdm()).status).toBe(400);
    const b = em(HOST_B);
    expect((await b.postar('/api/sessao/adm', { email: ACESSO_ADM.email, senha: 'senha-do-outro' })).status).toBe(200);
    expect((await em(HOST_A).postar('/api/sessao/adm', { email: ACESSO_ADM.email, senha: 'senha-do-outro' })).status).toBe(400);
    // o cookie do administrador do Regra 3 no outro endereço: 401
    const cookie = `${cookieDaSessao('adm')}=${a.cookies.get(cookieDaSessao('adm'))}`;
    const r = await noHost(HOST_B).request('/api/repositorio', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ grupo: 'usuarios', metodo: 'listar', args: [] }),
    });
    expect(r.status).toBe(401);
    // cada administrador só vê a equipe do seu buffet
    await resultado(a.chamar('usuarios', 'salvar', { nome: 'Rita A', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha-a' }));
    expect(await resultado<unknown[]>(b.chamar('usuarios', 'listar'))).toEqual([]);
  });

  it('a equipe por buffet: o mesmo e-mail na equipe dos dois, cada um com a sua senha; desativar em um não mexe no outro', async () => {
    const { em, admDoOutro, falsa } = montar();
    await admDoOutro();
    const admA = em(HOST_A);
    const admB = em(HOST_B);
    expect((await admA.entrarComoAdm()).status).toBe(200);
    expect((await admB.postar('/api/sessao/adm', { email: ACESSO_ADM.email, senha: 'senha-do-outro' })).status).toBe(200);
    const reposA = criarRepositoriosRemotos('/api', admA.buscar);
    const reposB = criarRepositoriosRemotos('/api', admB.buscar);
    const ritaA = await reposA.usuarios.salvar({ nome: 'Rita A', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha-a' });
    // no outro buffet o mesmo e-mail é outra conta (não é "e-mail de outra conta")
    const ritaB = await reposB.usuarios.salvar({ nome: 'Rita B', contato: '(11) 93333-4444', login: 'rita@equipe.com', perfil: 'entregador', senha: 'entrega-b' });
    expect(falsa.todos().filter((u) => u.email === 'rita@equipe.com' || u.email === identidadeDoEmail(OUTRO, 'rita@equipe.com'))).toHaveLength(2);

    const cozinhaA = em(HOST_A);
    const entregadorB = em(HOST_B);
    expect((await cozinhaA.entrarDaEquipe('rita@equipe.com', 'cozinha-a')).status).toBe(200);
    expect((await entregadorB.entrarDaEquipe('rita@equipe.com', 'entrega-b')).status).toBe(200);
    expect((await em(HOST_A).entrarDaEquipe('rita@equipe.com', 'entrega-b')).status).toBe(400);
    expect((await em(HOST_B).entrarDaEquipe('rita@equipe.com', 'cozinha-a')).status).toBe(400);

    // a senha redefinida pelo administrador de B só muda a de B
    await reposB.usuarios.salvar({ ...ritaB, senha: 'nova-senha-b' });
    // a sessão de B acaba (senha redefinida, como sempre); a de A continua
    expect((await sessao(entregadorB)).equipe).toBeNull();
    expect((await sessao(cozinhaA)).equipe?.login).toBe('rita@equipe.com');
    expect((await entregadorB.entrarDaEquipe('rita@equipe.com', 'nova-senha-b')).status).toBe(200);
    expect((await em(HOST_A).entrarDaEquipe('rita@equipe.com', 'cozinha-a')).status).toBe(200);
    expect((await em(HOST_A).entrarDaEquipe('rita@equipe.com', 'nova-senha-b')).status).toBe(400);

    // desativar em A: a de A sai e não entra; a de B continua dentro e entra
    await reposA.usuarios.salvar({ ...ritaA, ativo: false });
    expect((await sessao(cozinhaA)).equipe).toBeNull();
    expect((await em(HOST_A).entrarDaEquipe('rita@equipe.com', 'cozinha-a')).status).toBe(400);
    expect((await sessao(entregadorB)).equipe?.login).toBe('rita@equipe.com');
    expect((await em(HOST_B).entrarDaEquipe('rita@equipe.com', 'nova-senha-b')).status).toBe(200);
  });

  it('dentro do buffet, o e-mail de outra conta continua recusado na equipe (como antes)', async () => {
    const { em, admDoOutro } = montar();
    await admDoOutro();
    const admB = em(HOST_B);
    expect((await admB.postar('/api/sessao/adm', { email: ACESSO_ADM.email, senha: 'senha-do-outro' })).status).toBe(200);
    expect((await em(HOST_B).criarConta(novaConta('cliente@ex.com', 'senha-123'))).status).toBe(200);
    const r = await admB.chamar('usuarios', 'salvar', { nome: 'Rita', contato: '(11) 92222-3333', login: 'cliente@ex.com', perfil: 'cozinha', senha: 'cozinha-b' });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { erro: string }).erro).toBe('Este e-mail já é usado por outra conta do sistema.');
    // o e-mail interno não é aceito como acesso
    const interno = await admB.chamar('usuarios', 'salvar', { nome: 'X', contato: '(11) 92222-3333', login: identidadeDoEmail(OUTRO, 'x@ex.com'), perfil: 'cozinha', senha: 'cozinha-b' });
    expect(interno.status).toBe(400);
  });
});

describe('as contas do Regra 3 de antes continuam iguais', () => {
  it('sem participação (só app_metadata), entram e ficam dentro no Regra 3; em outro endereço, não', async () => {
    const { em, falsa, membros, noHost } = montar();
    // cliente e equipe como o código de antes criava: só app_metadata
    const contaAntiga = em(HOST_A);
    expect((await contaAntiga.criarConta(novaConta('bia@ex.com', 'senha-bia'))).status).toBe(200);
    const bia = falsa.usuarioPorEmail('bia@ex.com')!;
    await membros.apagar(bia.id); // como se a conta fosse de antes da migração
    expect((await sessao(contaAntiga)).cliente?.email).toBe('bia@ex.com'); // quem estava dentro continua dentro
    const de_novo = em(HOST_A);
    expect((await de_novo.postar('/api/sessao/entrar', { email: 'bia@ex.com', senha: 'senha-bia' })).status).toBe(200);
    expect((await sessao(de_novo)).cliente?.email).toBe('bia@ex.com');
    // o administrador de teste é desse jeito desde o começo
    const adm = em(HOST_A);
    expect((await adm.entrarComoAdm()).status).toBe(200);
    expect((await sessao(adm)).adm).toBe(true);
    // no outro endereço, nada
    expect((await em(HOST_B).postar('/api/sessao/entrar', { email: 'bia@ex.com', senha: 'senha-bia' })).status).toBe(400);
    const cookies = [...de_novo.cookies].map(([n, v]) => `${n}=${v}`).join('; ');
    expect((await corpo<{ cliente: unknown }>(noHost(HOST_B).request('/api/sessao', { headers: { Cookie: cookies } }))).cliente).toBeNull();
  });

  it('o caminho das contas antigas nunca vale para um usuário marcado de outro buffet', async () => {
    const { em, falsa } = montar();
    // um usuário de outro buffet que perdeu a participação (ou um app_metadata de outro buffet): não vira conta do Regra 3
    await falsa.servico.admin.criar({ email: 'marcado@ex.com', senha: 'senha-123', appMetadata: { papel: 'adm', buffet_id: OUTRO } });
    expect((await em(HOST_A).postar('/api/sessao/adm', { email: 'marcado@ex.com', senha: 'senha-123' })).status).toBe(400);
    await falsa.servico.admin.criar({ email: identidadeDoEmail(OUTRO, 'y@ex.com'), senha: 'senha-123', appMetadata: { papel: 'adm' } });
    expect((await em(HOST_A).postar('/api/sessao/adm', { email: identidadeDoEmail(OUTRO, 'y@ex.com'), senha: 'senha-123' })).status).toBe(400);
  });

  it('o e-mail de "Esqueci minha senha" no Regra 3 continua indo para o e-mail de verdade', async () => {
    const { em, falsa } = montar();
    expect((await em(HOST_A).criarConta(novaConta('ana@ex.com', 'senha-do-a'))).status).toBe(200);
    const r = await em(HOST_A).postar('/api/sessao/esqueci', { email: 'ana@ex.com' });
    expect(r.status).toBe(200);
    expect(falsa.enviados.map((e) => e.email)).toEqual(['ana@ex.com']);
  });
});

describe('o que é só do Regra 3', () => {
  it('"Esqueci minha senha" nos outros buffets: a mensagem para falar com o administrador ou com o buffet, e nenhum e-mail sai', async () => {
    const { em, falsa } = montar();
    expect((await em(HOST_B).criarConta(novaConta('ana@ex.com', 'senha-do-b'))).status).toBe(200);
    const r = await em(HOST_B).postar('/api/sessao/esqueci', { email: 'ana@ex.com' });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ erro: MENSAGEM_SENHA_PELO_BUFFET, acesso: true });
    expect(falsa.enviados).toEqual([]);
  });

  it('entrar com Google: oculto e recusado no servidor nos outros buffets; no Regra 3, igual', async () => {
    const { em, noHost } = montar();
    expect(await corpo(em(HOST_A).buscar('/api/sessao/google'))).toEqual({ disponivel: true });
    expect(await corpo(em(HOST_B).buscar('/api/sessao/google'))).toEqual({ disponivel: false, oculto: true });
    expect((await em(HOST_B).postar('/api/sessao/google/entrar', {})).status).toBe(403);
    for (const caminho of ['/api/sessao/google/pendente', '/api/sessao/google/concluir', '/api/sessao/google/cancelar']) {
      const r = await em(HOST_B).postar(caminho, {});
      expect(r.status, caminho).toBe(403);
    }
    const retorno = await noHost(HOST_B).request('/api/sessao/google/retorno?code=x');
    expect(retorno.status).toBe(302);
    expect(retorno.headers.get('location')).toContain('google=indisponivel');
    // o fluxo começado no Regra 3 não vale se a volta cair em outro endereço (cookie assinado com o buffet)
    const a = em(HOST_A);
    const comeco = await a.postar('/api/sessao/google/entrar', {});
    expect(comeco.status).toBe(200);
  });

  it('a volta do Google levada a outro endereço, com o cookie do fluxo do Regra 3, não abre nada lá', async () => {
    const { em, falsa, noHost, membros } = montar();
    const a = em(HOST_A);
    const { url } = await corpo<{ url: string }>(a.postar('/api/sessao/google/entrar', {}));
    const volta = new URL(falsa.escolherNoGoogle(url, { email: 'nova@ex.com', nome: 'Nova' }));
    const cookies = [...a.cookies].map(([n, v]) => `${n}=${v}`).join('; ');
    const r = await noHost(HOST_B).request(`${volta.pathname}${volta.search}`, { headers: { Cookie: cookies } });
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toContain('google=indisponivel');
    expect(r.headers.getSetCookie().filter((l) => l.startsWith('ens_'))).toEqual([]);
    expect(membros.todos()).toEqual([]);
  });
});

describe('a administradora da plataforma', () => {
  it('só a sessão de administrador do Regra 3 de quem está na tabela; nunca em outro endereço, nunca pelo app_metadata', async () => {
    const { em, falsa, administradores, admDoOutro, noHost } = montar();
    const caminho = '/api/plataforma/buffets';
    expect((await em(HOST_A).buscar(caminho)).status).toBe(401);
    const adm = em(HOST_A);
    expect((await adm.entrarComoAdm()).status).toBe(200);
    // administrador do Regra 3, mas fora da tabela
    expect((await adm.buscar(caminho)).status).toBe(403);
    administradores.incluir(falsa.usuarioPorEmail(ACESSO_ADM.email)!.id);
    const lista = await corpo<{ buffets: { id: string; nome: string; subdominios: string[] }[] }>(adm.buscar(caminho));
    expect(lista.buffets.map((b) => b.id)).toEqual([REGRA_3, OUTRO, TERCEIRO]);
    expect(lista.buffets[1]).toMatchObject({ nome: 'Outro buffet', situacao: 'ativo', subdominios: ['outro'] });

    // em outro endereço, como um endereço que não existe (mesmo com o cookie da dona)
    const cookie = `${cookieDaSessao('adm')}=${adm.cookies.get(cookieDaSessao('adm'))}`;
    expect((await noHost(HOST_B).request(caminho, { headers: { Cookie: cookie } })).status).toBe(404);
    // o administrador de outro buffet, mesmo se estivesse na tabela: não passa (a sessão dele não vale no Regra 3)
    const doOutro = await admDoOutro();
    administradores.incluir(doOutro.id);
    const b = em(HOST_B);
    expect((await b.postar('/api/sessao/adm', { email: ACESSO_ADM.email, senha: 'senha-do-outro' })).status).toBe(200);
    expect((await b.buscar(caminho)).status).toBe(404);
    const cookieDoOutro = `${cookieDaSessao('adm')}=${b.cookies.get(cookieDaSessao('adm'))}`;
    expect((await noHost(HOST_A).request(caminho, { headers: { Cookie: cookieDoOutro } })).status).toBe(401);
    // app_metadata não faz ninguém administrador da plataforma
    await falsa.servico.admin.criar({ email: 'quase@ex.com', senha: 'senha-123', appMetadata: { papel: 'adm', plataforma: true } as never });
    const quase = em(HOST_A);
    expect((await quase.postar('/api/sessao/adm', { email: 'quase@ex.com', senha: 'senha-123' })).status).toBe(200);
    expect((await quase.buscar(caminho)).status).toBe(403);
  });
});

describe('o e-mail interno nunca sai do servidor', () => {
  it('varredura de todas as respostas de um dia inteiro num buffet que não é o Regra 3', async () => {
    const { em, admDoOutro, respostas, falsa } = montar();
    await admDoOutro();
    const admB = em(HOST_B);
    expect((await admB.postar('/api/sessao/entrar', { email: ACESSO_ADM.email, senha: 'senha-do-outro' })).status).toBe(200);
    const reposB = criarRepositoriosRemotos('/api', admB.buscar);
    await reposB.usuarios.salvar({ nome: 'Rita', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha-b' });
    await reposB.entregadores.salvar({ nome: 'Edu', telefones: ['(11) 91111-1111'], vinculo: 'particular', login: 'edu@equipe.com', senha: 'entrega-b' });
    const cliente = em(HOST_B);
    await cliente.criarConta(novaConta('ana@ex.com', 'senha-do-b'));
    await cliente.postar('/api/sessao/entrar', { email: 'ana@ex.com', senha: 'senha-do-b' });
    const cozinha = em(HOST_B);
    await cozinha.entrarDaEquipe('rita@equipe.com', 'cozinha-b');
    await cozinha.postar('/api/sessao/entrar', { email: 'rita@equipe.com', senha: 'cozinha-b' });
    const entregador = em(HOST_B);
    await entregador.postar('/api/sessao/entrar', { email: 'edu@equipe.com', senha: 'entrega-b' });
    for (const n of [admB, cliente, cozinha, entregador]) {
      await sessao(n);
      for (const area of ['adm', 'cliente', 'cozinha', 'entregador']) await sessao(n, area);
    }
    // várias abas: a aba nova pergunta qual conta usar (nome e e-mail de cada uma)
    const duasAbas = em(HOST_B);
    const comAba = (aba: string) => ({ [CABECALHO_DA_ABA]: aba, [CABECALHO_DA_AREA]: 'adm', 'Content-Type': 'application/json' });
    await duasAbas.buscar('/api/sessao/adm', { method: 'POST', headers: comAba('a1'), body: JSON.stringify({ email: ACESSO_ADM.email, senha: 'senha-do-outro' }) });
    await duasAbas.buscar('/api/sessao/adm', { method: 'POST', headers: comAba('a2'), body: JSON.stringify({ email: ACESSO_ADM.email, senha: 'senha-do-outro' }) });
    const contas = await corpo<{ contas: { email: string }[] }>(duasAbas.buscar('/api/sessao/contas', { headers: comAba('a3') }));
    expect(contas.contas.map((c) => c.email)).toEqual([ACESSO_ADM.email, ACESSO_ADM.email]);
    expect((await corpo<{ nomeDoAdm?: string }>(admB.buscar('/api/sessao'))).nomeDoAdm).toBe(ACESSO_ADM.email);
    for (const [grupo, metodo] of [
      ['usuarios', 'listar'],
      ['entregadores', 'listar'],
      ['contas', 'listar'],
      ['configuracao', 'obter'],
    ])
      await admB.chamar(grupo, metodo);
    await admB.chamar('estoque', 'lancar', { insumoId: 'nao-existe', quantidade: 1, tipo: 'entrada' });
    await em(HOST_B).postar('/api/sessao/esqueci', { email: 'ana@ex.com' });
    await em(HOST_B).postar('/api/sessao/entrar', { email: 'ana@ex.com', senha: 'errada' });
    await em(HOST_B).criarConta(novaConta('ana@ex.com', 'outra-senha'));

    // as identidades existem no Auth (o teste não está vazio)...
    const internos = falsa.todos().filter((u) => ehEmailInterno(u.email));
    expect(internos.length).toBeGreaterThanOrEqual(4);
    // ...e nenhuma resposta (corpo ou cabeçalho) leva o domínio interno nem o resumo de alguma identidade
    expect(respostas.length).toBeGreaterThan(30);
    for (const texto of respostas) {
      expect(texto).not.toContain(DOMINIO_DAS_IDENTIDADES);
      for (const u of internos) expect(texto).not.toContain(u.email.split('@')[0]);
    }
  });
});

describe('onde ficam as participações', () => {
  it('na memória e no banco: nunca levam um usuário de um buffet para outro', async () => {
    const membros = criarMembrosNaMemoria();
    const u = '11111111-1111-4111-8111-111111111111';
    await membros.gravar({ buffetId: OUTRO, usuarioId: u, email: 'Ana@Ex.com', papel: 'cliente', contaId: 'c1', ativo: true });
    expect(await membros.porEmail(OUTRO, 'ana@ex.com')).toMatchObject({ usuarioId: u, email: 'ana@ex.com' });
    expect(await membros.porEmail(REGRA_3, 'ana@ex.com')).toBeUndefined();
    await expect(membros.gravar({ buffetId: REGRA_3, usuarioId: u, email: 'ana@ex.com', papel: 'adm', ativo: true })).rejects.toThrow(/outro buffet/);
    await expect(membros.gravar({ buffetId: OUTRO, usuarioId: '22222222-2222-4222-8222-222222222222', email: 'ana@ex.com', papel: 'adm', ativo: true })).rejects.toThrow(/repetido/);
  });

  it('no banco: cada consulta filtra pelo buffet ou pelo usuário, a lista vem de 1000 em 1000, a gravação é pela função', async () => {
    const consultas: { tabela: string; filtros: [string, unknown][]; faixa?: [number, number]; apagar?: boolean }[] = [];
    const rpcs: { funcao: string; args: Record<string, unknown> }[] = [];
    let paginas = 0;
    const cliente = {
      from: (tabela: string) => {
        const c: (typeof consultas)[number] = { tabela, filtros: [] };
        consultas.push(c);
        const q = {
          select: () => q,
          delete: () => ((c.apagar = true), q),
          eq: (col: string, v: unknown) => (c.filtros.push([col, v]), c.apagar ? Promise.resolve({ error: null }) : q),
          order: () => q,
          maybeSingle: async () => ({ data: null, error: null }),
          range: async (de: number, ate: number) => {
            c.faixa = [de, ate];
            paginas++;
            const linha = { buffet_id: OUTRO, usuario_id: `u${paginas}`, email: 'x@ex.com', papel: 'cliente', conta_id: null, ativo: true };
            return { data: paginas === 1 ? Array.from({ length: 1000 }, () => linha) : [linha], error: null };
          },
        };
        return q;
      },
      rpc: async (funcao: string, args: Record<string, unknown>) => (rpcs.push({ funcao, args }), { error: null }),
    };
    const { criarMembrosSupabase, criarAdministradoresSupabase } = await import('./membros');
    const membros = criarMembrosSupabase(cliente as never);
    const u = '11111111-1111-4111-8111-111111111111';
    expect(await membros.doUsuario('nao-e-uuid')).toBeUndefined();
    expect(consultas).toEqual([]); // nem foi ao banco
    await membros.doUsuario(u);
    await membros.porEmail(OUTRO, ' Ana@Ex.com ');
    expect((await membros.doBuffet(OUTRO)).length).toBe(1001);
    await membros.gravar({ buffetId: OUTRO, usuarioId: u, email: 'Ana@Ex.com', papel: 'cliente', contaId: 'c1', ativo: true });
    await membros.apagar(u);
    expect(await criarAdministradoresSupabase(cliente as never).eh(u)).toBe(false);
    expect(consultas.map((c) => [c.tabela, c.filtros])).toEqual([
      ['membros_dos_buffets', [['usuario_id', u]]],
      ['membros_dos_buffets', [['buffet_id', OUTRO], ['email', 'ana@ex.com']]],
      ['membros_dos_buffets', [['buffet_id', OUTRO]]],
      ['membros_dos_buffets', [['buffet_id', OUTRO]]],
      ['membros_dos_buffets', [['usuario_id', u]]],
      ['administradores_da_plataforma', [['usuario_id', u]]],
    ]);
    expect(consultas.filter((c) => c.faixa).map((c) => c.faixa)).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(rpcs).toEqual([{ funcao: 'gravar_membro_do_buffet', args: { p_buffet: OUTRO, p_usuario: u, p_email: 'ana@ex.com', p_papel: 'cliente', p_conta: 'c1', p_ativo: true } }]);
    await expect(membros.porEmail('regra3', 'a@ex.com')).rejects.toThrow(/Buffet inválido/);
  });
});
