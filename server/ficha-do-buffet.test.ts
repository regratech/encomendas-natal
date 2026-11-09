/**
 * A ficha do buffet (pedido da dona de 28/10/2026): ao clicar num buffet de "Outros buffets", o cadastro dele e dos
 * administradores, para ver e mudar. De ponta a ponta, na memória: o que a ficha mostra (sem a identidade interna do
 * Auth em lugar nenhum da resposta), o nome do buffet, o nome e o e-mail do administrador (o e-mail novo entra, o antigo
 * não; a falha na participação deixa o antigo entrando), a senha nova (a antiga deixa de valer), desativar e reativar,
 * adicionar outro administrador, o registro de cada mudança, as recusas para quem não é da plataforma e o Regra 3 só
 * para ver.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador } from '../testes/navegador';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, MENSAGEM_REGRA_3_SO_PARA_VER, REGRA_3 } from './buffets';
import { MENSAGEM_EMAIL_DE_OUTRA_CONTA } from './contas-de-acesso';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria, DOMINIO_DAS_IDENTIDADES, identidadeDoEmail, type MembrosDosBuffets } from './membros';
import { criarRegistroDaPlataformaNaMemoria } from './plataforma';

const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
const HOST_R3 = 'regra3.exemplo.test';
const HOST_B = 'buffet-b.exemplo.test';
const DONO_B = { nome: 'Bia Dona', email: 'dono@buffetb.com', senha: 'senha-do-b1' };

interface Administrador {
  id: string;
  nome: string;
  email: string;
  ativo: boolean;
  criadoEm?: string;
}
interface Ficha {
  id: string;
  nome: string;
  situacao: string;
  subdominios: string[];
  criadoEm?: string;
  protegido?: boolean;
  administradores: Administrador[];
}

function montar(opcoes: { membros?: MembrosDosBuffets } = {}) {
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const membros = opcoes.membros ?? criarMembrosNaMemoria();
  const administradores = criarAdministradoresNaMemoria();
  const fonte = criarFonteSemEstado(criarBancosNaMemoria(), { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  const catalogo = criarCatalogoNaMemoria();
  const registro = criarRegistroDaPlataformaNaMemoria();
  const app = criarApp(fonte, { autenticacao: falsa.servico, membros, administradoresDaPlataforma: administradores, buffets: { catalogo, configuracao: PRODUCAO }, registroDaPlataforma: registro });
  const em = (host: string) => navegador({ request: (e: string, o?: RequestInit) => app.request(`http://${host}${e}`, o) });
  return { falsa, membros, administradores, registro, em };
}

const json = async <T = Record<string, unknown>>(r: Response | Promise<Response>) => (await (await r).json()) as T;
type Nav = ReturnType<typeof navegador>;
const enviar = (n: Nav, metodo: 'PATCH' | 'POST', endereco: string, dados: unknown = {}) =>
  n.buscar(endereco, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) });

/** A dona no Regra 3 com o buffet B criado pela plataforma. */
async function comBuffetB(opcoes: { membros?: MembrosDosBuffets } = {}) {
  const m = montar(opcoes);
  m.administradores.incluir(m.falsa.usuarioPorEmail(ACESSO_ADM.email)!.id);
  const n = m.em(HOST_R3);
  expect((await n.entrarComoAdm()).status).toBe(200);
  const r = await n.postar('/api/plataforma/buffets', { nome: 'Buffet B', subdominio: 'buffet-b', administrador: DONO_B, produtos: [] });
  expect(r.status).toBe(200);
  const B = (await json<{ buffet: { id: string } }>(r)).buffet.id;
  const ficha = async () => (await json<{ ficha: Ficha; dominio: string | null }>(n.buscar(`/api/plataforma/buffets/${B}`))).ficha;
  const adm = async () => (await ficha()).administradores[0];
  const entrarEmB = async (email: string, senha: string) => (await m.em(HOST_B).postar('/api/sessao/entrar', { email, senha })).status;
  return { ...m, n, B, ficha, adm, entrarEmB };
}

describe('a ficha do buffet: o que mostra', () => {
  it('o cadastro do buffet e do administrador, com o e-mail de verdade; nenhuma identidade interna na resposta', async () => {
    const { n, B, falsa } = await comBuffetB();
    const r = await n.buscar(`/api/plataforma/buffets/${B}`);
    expect(r.status).toBe(200);
    const texto = await r.text();
    expect(texto).not.toContain(DOMINIO_DAS_IDENTIDADES);
    expect(texto).not.toContain(identidadeDoEmail(B, DONO_B.email));
    expect(texto).not.toContain(DONO_B.senha);
    const { ficha, dominio } = JSON.parse(texto) as { ficha: Ficha; dominio: string };
    expect(dominio).toBe('exemplo.test');
    expect(ficha).toMatchObject({ id: B, nome: 'Buffet B', situacao: 'ativo', subdominios: ['buffet-b'] });
    expect(ficha.protegido).toBeUndefined();
    expect(Date.parse(ficha.criadoEm!)).not.toBeNaN();
    expect(ficha.administradores).toHaveLength(1);
    expect(ficha.administradores[0]).toMatchObject({ nome: DONO_B.nome, email: DONO_B.email, ativo: true });
    expect(ficha.administradores[0].id).toBe(falsa.usuarioPorEmail(identidadeDoEmail(B, DONO_B.email))!.id);
    expect(Date.parse(ficha.administradores[0].criadoEm!)).not.toBeNaN();
    // o nome do administrador fica no app_metadata (só o servidor grava)
    expect(falsa.usuarioPorEmail(identidadeDoEmail(B, DONO_B.email))!.appMetadata.nome).toBe(DONO_B.nome);
  });

  it('buffet desconhecido: 404', async () => {
    const { n } = await comBuffetB();
    expect((await n.buscar('/api/plataforma/buffets/nao-existe')).status).toBe(404);
  });
});

describe('a ficha do buffet: as mudanças', () => {
  it('o nome do buffet: salvo, recusado vazio, registrado', async () => {
    const { n, B, ficha, registro } = await comBuffetB();
    expect(await json(enviar(n, 'PATCH', `/api/plataforma/buffets/${B}`, { nome: '  ' }))).toMatchObject({ erro: 'Escreva o nome do buffet.' });
    const r = await enviar(n, 'PATCH', `/api/plataforma/buffets/${B}`, { nome: 'Buffet Bela' });
    expect(r.status).toBe(200);
    expect((await json<{ ficha: Ficha }>(r)).ficha.nome).toBe('Buffet Bela');
    expect((await ficha()).nome).toBe('Buffet Bela');
    const lista = await json<{ buffets: { id: string; nome: string }[] }>(n.buscar('/api/plataforma/buffets'));
    expect(lista.buffets.find((b) => b.id === B)?.nome).toBe('Buffet Bela');
    expect(registro.todos().at(-1)).toMatchObject({ acao: 'renomear buffet', buffetId: B, email: ACESSO_ADM.email, detalhes: { de: 'Buffet B', para: 'Buffet Bela' } });
  });

  it('o nome novo chega à vitrine do buffet como o nome oficial; o nome do PIX do Pagamento é outro e não muda (09/11/2026)', async () => {
    const { n, B, em } = await comBuffetB();
    // o link muda com o nome e o antigo para de abrir na hora (09/11/2026): cada nome no endereço dele
    const nomeNaVitrine = async (host: string) =>
      (await json<{ resultado: { nomeOficial?: string } }>(em(host).chamar('configuracao', 'obter'))).resultado.nomeOficial;
    const renomear = (nome: string) => enviar(n, 'PATCH', `/api/plataforma/buffets/${B}`, { nome });
    const doDono = async (host: string) => {
      const dono = em(host);
      expect((await dono.postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha })).status).toBe(200);
      const doAdm = async () => (await json<{ resultado: Record<string, unknown> }>(dono.chamar('configuracao', 'obter'))).resultado;
      const salvarComo = async (extra: Record<string, unknown> = {}) => expect((await dono.chamar('configuracao', 'salvar', { ...(await doAdm()), ...extra })).status).toBe(200);
      return { doAdm, salvarComo };
    };
    let dono = await doDono(HOST_B);
    // a vitrine e o administrador recebem o nome do cadastro; o nome do PIX fica vazio
    expect(await nomeNaVitrine(HOST_B)).toBe('Buffet B');
    expect(await dono.doAdm()).toMatchObject({ nomeOficial: 'Buffet B' });
    expect((await dono.doAdm()).nomeDoBuffet ?? '').toBe('');
    // salvar Configurações (com o nome oficial lido junto) não prende o nome do cadastro
    await dono.salvarComo();
    await renomear('Buffet Bela');
    expect(await nomeNaVitrine('buffet-bela.exemplo.test')).toBe('Buffet Bela');
    dono = await doDono('buffet-bela.exemplo.test');
    expect((await dono.doAdm()).nomeDoBuffet ?? '').toBe('');
    // o nome do PIX que o buffet escolheu fica, e a vitrine continua com o nome oficial
    await dono.salvarComo({ nomeDoBuffet: 'Casa da Bela' });
    await renomear('Buffet Novo');
    expect(await nomeNaVitrine('buffet-novo.exemplo.test')).toBe('Buffet Novo');
    dono = await doDono('buffet-novo.exemplo.test');
    expect((await dono.doAdm()).nomeDoBuffet).toBe('Casa da Bela');
  });

  it('o e-mail do administrador: o novo entra, o antigo não, a identidade e a participação mudam juntas; registrado', async () => {
    const { n, B, adm, entrarEmB, falsa, membros, registro } = await comBuffetB();
    const a = await adm();
    const r = await enviar(n, 'PATCH', `/api/plataforma/buffets/${B}/administradores/${a.id}`, { nome: 'Bia Souza', email: ' Novo@BuffetB.com ' });
    expect(r.status).toBe(200);
    const texto = await r.text();
    expect(texto).not.toContain(DOMINIO_DAS_IDENTIDADES);
    expect((JSON.parse(texto) as { ficha: Ficha }).ficha.administradores[0]).toMatchObject({ id: a.id, nome: 'Bia Souza', email: 'novo@buffetb.com' });
    expect(falsa.usuarioPorEmail(identidadeDoEmail(B, 'novo@buffetb.com'))?.id).toBe(a.id);
    expect(falsa.usuarioPorEmail(identidadeDoEmail(B, DONO_B.email))).toBeUndefined();
    expect(await membros.doUsuario(a.id)).toMatchObject({ buffetId: B, email: 'novo@buffetb.com', papel: 'adm' });
    expect(await entrarEmB('novo@buffetb.com', DONO_B.senha)).toBe(200);
    expect(await entrarEmB(DONO_B.email, DONO_B.senha)).toBe(400);
    expect(registro.todos().at(-1)).toMatchObject({
      acao: 'editar administrador',
      buffetId: B,
      detalhes: { administrador: DONO_B.email, emailNovo: 'novo@buffetb.com', nomeNovo: 'Bia Souza' },
    });
    // só o nome: o e-mail fica
    await enviar(n, 'PATCH', `/api/plataforma/buffets/${B}/administradores/${a.id}`, { nome: 'Bia', email: 'novo@buffetb.com' });
    expect(registro.todos().at(-1)?.detalhes).toEqual({ administrador: 'novo@buffetb.com', nomeNovo: 'Bia' });
    expect(await entrarEmB('novo@buffetb.com', DONO_B.senha)).toBe(200);
  });

  it('o e-mail: recusado se já é de outra conta do buffet, inválido ou interno; o nome vazio também', async () => {
    const { n, B, adm, entrarEmB } = await comBuffetB();
    const a = await adm();
    expect((await enviar(n, 'POST', `/api/plataforma/buffets/${B}/administradores`, { nome: 'Caio', email: 'caio@buffetb.com', senha: 'senha-do-caio' })).status).toBe(200);
    const caminho = `/api/plataforma/buffets/${B}/administradores/${a.id}`;
    expect(await json(enviar(n, 'PATCH', caminho, { nome: 'Bia', email: 'caio@buffetb.com' }))).toMatchObject({ erro: MENSAGEM_EMAIL_DE_OUTRA_CONTA });
    expect(await json(enviar(n, 'PATCH', caminho, { nome: 'Bia', email: 'sem-arroba' }))).toMatchObject({ erro: 'E-mail inválido.' });
    expect(await json(enviar(n, 'PATCH', caminho, { nome: 'Bia', email: `x@${DOMINIO_DAS_IDENTIDADES}` }))).toMatchObject({ erro: 'E-mail inválido.' });
    expect(await json(enviar(n, 'PATCH', caminho, { nome: ' ', email: DONO_B.email }))).toMatchObject({ erro: 'Escreva o nome do administrador.' });
    expect(await entrarEmB(DONO_B.email, DONO_B.senha)).toBe(200);
  });

  it('a participação falha ao trocar o e-mail: a identidade volta e o e-mail antigo continua entrando', async () => {
    const membrosDeVerdade = criarMembrosNaMemoria();
    let falhar = false;
    const membros: MembrosDosBuffets = {
      ...membrosDeVerdade,
      gravar: async (m) => {
        if (falhar) throw new Error('banco fora');
        return membrosDeVerdade.gravar(m);
      },
    };
    const { n, B, adm, entrarEmB, falsa } = await comBuffetB({ membros });
    const a = await adm();
    falhar = true;
    const r = await enviar(n, 'PATCH', `/api/plataforma/buffets/${B}/administradores/${a.id}`, { nome: DONO_B.nome, email: 'novo@buffetb.com' });
    expect(r.status).toBe(500);
    falhar = false;
    expect(falsa.usuarioPorEmail(identidadeDoEmail(B, DONO_B.email))?.id).toBe(a.id);
    expect(await entrarEmB(DONO_B.email, DONO_B.senha)).toBe(200);
    expect(await entrarEmB('novo@buffetb.com', DONO_B.senha)).toBe(400);
  });

  it('redefinir senha: a nova entra, a antiga não, as sessões abertas caem; a senha não vai para o registro', async () => {
    const { n, B, adm, em, entrarEmB, registro } = await comBuffetB();
    const a = await adm();
    const aberta = em(HOST_B);
    expect((await aberta.postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha })).status).toBe(200);
    const caminho = `/api/plataforma/buffets/${B}/administradores/${a.id}/senha`;
    expect(await json(enviar(n, 'POST', caminho, { senha: '123' }))).toMatchObject({ erro: 'Use pelo menos 6 caracteres.' });
    expect((await enviar(n, 'POST', caminho, { senha: 'senha-nova-1' })).status).toBe(200);
    expect(await entrarEmB(DONO_B.email, DONO_B.senha)).toBe(400);
    expect(await entrarEmB(DONO_B.email, 'senha-nova-1')).toBe(200);
    expect((await aberta.buscar('/api/sessao')).status).toBe(200);
    expect((await json<{ adm: boolean }>(aberta.buscar('/api/sessao'))).adm).toBe(false);
    const ultimo = registro.todos().at(-1)!;
    expect(ultimo).toMatchObject({ acao: 'redefinir senha do administrador', buffetId: B, detalhes: { administrador: DONO_B.email } });
    expect(JSON.stringify(ultimo)).not.toContain('senha-nova-1');
    // o nome continua
    expect((await adm()).nome).toBe(DONO_B.nome);
  });

  it('desativar e reativar o administrador: desativado não entra e a sessão aberta cai; registrado', async () => {
    const { n, B, adm, em, entrarEmB, registro } = await comBuffetB();
    const a = await adm();
    const aberta = em(HOST_B);
    expect((await aberta.postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha })).status).toBe(200);
    const caminho = `/api/plataforma/buffets/${B}/administradores/${a.id}/ativo`;
    const r = await enviar(n, 'POST', caminho, { ativo: false });
    expect(r.status).toBe(200);
    expect((await json<{ ficha: Ficha }>(r)).ficha.administradores[0].ativo).toBe(false);
    expect(await entrarEmB(DONO_B.email, DONO_B.senha)).toBe(400);
    expect((await json<{ adm: boolean }>(aberta.buscar('/api/sessao'))).adm).toBe(false);
    expect(registro.todos().at(-1)).toMatchObject({ acao: 'desativar administrador', buffetId: B });
    await enviar(n, 'POST', caminho, { ativo: true });
    expect((await adm()).ativo).toBe(true);
    expect(await entrarEmB(DONO_B.email, DONO_B.senha)).toBe(200);
    expect(registro.todos().at(-1)).toMatchObject({ acao: 'reativar administrador', buffetId: B });
  });

  it('adicionar administrador: os mesmos campos da criação; entra só em B; e-mail repetido recusado; registrado', async () => {
    const { n, B, ficha, em, entrarEmB, registro } = await comBuffetB();
    const caminho = `/api/plataforma/buffets/${B}/administradores`;
    expect(await json(enviar(n, 'POST', caminho, { nome: 'Caio', email: DONO_B.email, senha: 'senha-do-caio' }))).toMatchObject({ erro: MENSAGEM_EMAIL_DE_OUTRA_CONTA });
    expect(await json(enviar(n, 'POST', caminho, { nome: 'Caio', email: 'caio@buffetb.com', senha: '123' }))).toMatchObject({ erro: 'Use pelo menos 6 caracteres.' });
    expect(await json(enviar(n, 'POST', caminho, { nome: '', email: 'caio@buffetb.com', senha: 'senha-do-caio' }))).toMatchObject({ erro: 'Escreva o nome do administrador.' });
    expect((await enviar(n, 'POST', caminho, { nome: 'Caio', email: 'caio@buffetb.com', senha: 'senha-do-caio' })).status).toBe(200);
    expect((await ficha()).administradores.map((a) => [a.nome, a.email])).toEqual([
      [DONO_B.nome, DONO_B.email],
      ['Caio', 'caio@buffetb.com'],
    ]);
    expect(await entrarEmB('caio@buffetb.com', 'senha-do-caio')).toBe(200);
    expect((await em(HOST_R3).postar('/api/sessao/entrar', { email: 'caio@buffetb.com', senha: 'senha-do-caio' })).status).toBe(400);
    expect(registro.todos().at(-1)).toMatchObject({ acao: 'adicionar administrador', buffetId: B, detalhes: { administrador: 'caio@buffetb.com' } });
    // a senha do primeiro não mudou
    expect(await entrarEmB(DONO_B.email, DONO_B.senha)).toBe(200);
  });

  it('um usuário que não é administrador DESTE buffet: 404', async () => {
    const { n, B, falsa } = await comBuffetB();
    const dona = falsa.usuarioPorEmail(ACESSO_ADM.email)!.id;
    expect((await enviar(n, 'POST', `/api/plataforma/buffets/${B}/administradores/${dona}/senha`, { senha: 'senha-nova-1' })).status).toBe(404);
    expect((await enviar(n, 'PATCH', `/api/plataforma/buffets/${B}/administradores/nao-existe`, { nome: 'X', email: 'x@x.com' })).status).toBe(404);
  });
});

describe('a ficha do buffet: quem pode', () => {
  it('sem sessão 401; administrador fora da plataforma 403; o administrador de B, pelo endereço de B, 404', async () => {
    const { n, B, adm, em, falsa } = await comBuffetB();
    const a = await adm();
    const rotas: [string, 'GET' | 'PATCH' | 'POST', string, unknown?][] = [
      ['ver', 'GET', `/api/plataforma/buffets/${B}`],
      ['nome', 'PATCH', `/api/plataforma/buffets/${B}`, { nome: 'X' }],
      ['adm', 'PATCH', `/api/plataforma/buffets/${B}/administradores/${a.id}`, { nome: 'X', email: 'x@x.com' }],
      ['senha', 'POST', `/api/plataforma/buffets/${B}/administradores/${a.id}/senha`, { senha: 'senha-nova-1' }],
      ['ativo', 'POST', `/api/plataforma/buffets/${B}/administradores/${a.id}/ativo`, { ativo: false }],
      ['novo', 'POST', `/api/plataforma/buffets/${B}/administradores`, { nome: 'X', email: 'x@x.com', senha: 'senha-nova-1' }],
    ];
    const pedir = (nav: Nav, [, metodo, caminho, dados]: (typeof rotas)[number]) =>
      metodo === 'GET' ? nav.buscar(caminho) : enviar(nav, metodo, caminho, dados);
    await falsa.servico.admin.criar({ email: 'outro-adm@ex.com', senha: 'senha-123', appMetadata: { papel: 'adm' } });
    const outroAdm = em(HOST_R3);
    expect((await outroAdm.postar('/api/sessao/adm', { email: 'outro-adm@ex.com', senha: 'senha-123' })).status).toBe(200);
    const admB = em(HOST_B);
    expect((await admB.postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha })).status).toBe(200);
    for (const rota of rotas) {
      expect((await pedir(em(HOST_R3), rota)).status, rota[0]).toBe(401);
      expect((await pedir(outroAdm, rota)).status, rota[0]).toBe(403);
      expect((await pedir(admB, rota)).status, rota[0]).toBe(404);
    }
    // nada mudou
    expect(await json<{ ficha: Ficha }>(n.buscar(`/api/plataforma/buffets/${B}`))).toMatchObject({ ficha: { nome: 'Buffet B', administradores: [{ email: DONO_B.email, ativo: true }] } });
  });

  it('o Regra 3: a ficha abre só para ver; toda mudança é recusada e nada muda', async () => {
    const { n, falsa, registro } = await comBuffetB();
    const r = await json<{ ficha: Ficha }>(n.buscar(`/api/plataforma/buffets/${REGRA_3}`));
    expect(r.ficha).toMatchObject({ id: REGRA_3, nome: 'Regra 3', protegido: true });
    const dona = falsa.usuarioPorEmail(ACESSO_ADM.email)!;
    expect(r.ficha.administradores.map((a) => a.email)).toContain(ACESSO_ADM.email);
    const antes = registro.todos().length;
    const recusas = [
      enviar(n, 'PATCH', `/api/plataforma/buffets/${REGRA_3}`, { nome: 'Outro nome' }),
      enviar(n, 'PATCH', `/api/plataforma/buffets/${REGRA_3}/administradores/${dona.id}`, { nome: 'X', email: 'x@x.com' }),
      enviar(n, 'POST', `/api/plataforma/buffets/${REGRA_3}/administradores/${dona.id}/senha`, { senha: 'senha-nova-1' }),
      enviar(n, 'POST', `/api/plataforma/buffets/${REGRA_3}/administradores/${dona.id}/ativo`, { ativo: false }),
      enviar(n, 'POST', `/api/plataforma/buffets/${REGRA_3}/administradores`, { nome: 'X', email: 'x@x.com', senha: 'senha-nova-1' }),
    ];
    for (const recusa of recusas) {
      const resposta = await recusa;
      expect(resposta.status).toBe(400);
      expect(await json(resposta)).toMatchObject({ erro: MENSAGEM_REGRA_3_SO_PARA_VER });
    }
    expect(registro.todos()).toHaveLength(antes);
    expect(falsa.usuarioPorEmail(ACESSO_ADM.email)).toMatchObject({ id: dona.id, bloqueado: false });
    expect((await n.entrarComoAdm()).status).toBe(200);
    expect((await json<{ ficha: Ficha }>(n.buscar(`/api/plataforma/buffets/${REGRA_3}`))).ficha.nome).toBe('Regra 3');
  });
});
