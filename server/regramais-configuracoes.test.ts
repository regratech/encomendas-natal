/**
 * Regra+ parte 7 (03/12/2026): as Configurações da loja. O membro de leitura lê pela ponte o mesmo que o administrador
 * recebe (sem senha nem resumo de senha em lista nenhuma) e não grava nada. O administrador muda o nome (e o link), as
 * contas da cozinha e a identidade visual na loja do vínculo, nunca em outra. Só senhas de mentira.
 */
import { describe, expect, it } from 'vitest';
import type { IdentidadeVisual } from '@/dominio/identidade-visual';
import { MENSAGEM_TIPO_DO_LOGO } from '@/dominio/identidade-visual';
import type { ContaDaEquipe } from '@/dominio/usuarios';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador } from '../testes/navegador';
import { criarApp, MENSAGEM_NOME_DO_BUFFET, MENSAGEM_SEM_PERMISSAO } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { MENSAGEM_EMAIL_DE_OUTRA_CONTA } from './contas-de-acesso';
import { MENSAGEM_ENVIO_SUMIU, PREFIXO_DOS_ENVIOS } from './envios';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarMembrosNaMemoria } from './membros';
import { MENSAGEM_SUBDOMINIO_EM_USO } from './plataforma';
import { criarConferidorNaMemoria, criarVinculosNaMemoria, type EntradaDoRegramais } from './regramais';

const LOJA_A = '00000000-0000-4000-8000-0000000000f1';
const LOJA_B = '00000000-0000-4000-8000-0000000000b2';
const BUFFETS = [
  { id: REGRA_3, subdominio: 'regra3', nome: 'Regra 3' },
  { id: LOJA_A, subdominio: 'fulano', nome: 'Loja A' },
  { id: LOJA_B, subdominio: 'outro', nome: 'Loja B' },
];
const API = 'https://menu.festasalva.com.br';
const DA_LOJA_A = 'https://fulano.exemplo.test';
const DA_LOJA_B = 'https://outro.exemplo.test';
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
  'tk-dono-b': entrada({ usuarioId: 'u3', donoId: 'd2' }),
};

const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
const PDF = new TextEncoder().encode('%PDF-1.4 arquivo de teste');
const CUPOM = { id: 'cupom-1', codigo: 'TESTE10', tipo: 'porcentagem', desconto: 10, ativo: true, usos: 0 };
const COZINHA = { nome: 'Rita', contato: '(11) 92222-3333', login: 'rita@equipe.test', perfil: 'cozinha' };
const SENHA = 'cozinha1';

interface Resposta {
  status: number;
  corpo: Record<string, unknown>;
  cookies: string[];
}

async function montar() {
  const bancos = criarBancosNaMemoria();
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: true });
  const catalogo = criarCatalogoNaMemoria(BUFFETS);
  const vinculos = criarVinculosNaMemoria({ lojas: BUFFETS.map((b) => b.id), administradoras: [] });
  await vinculos.ligar('d1', LOJA_A);
  await vinculos.ligar('d2', LOJA_B);
  const app = criarApp(fonte, {
    autenticacao: criarAutenticacaoFalsa().servico,
    membros: criarMembrosNaMemoria(),
    buffets: { catalogo, configuracao: configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' }) },
    regramais: { conferidor: criarConferidorNaMemoria(TOKENS), vinculos, origens: [ORIGEM] },
  });
  const pedir = async (token: string, caminho: string, dados?: unknown, { base = API, cookie }: { base?: string; cookie?: string } = {}): Promise<Resposta> => {
    const r = await app.request(`${base}${caminho}`, {
      method: dados === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${token}`, Origin: ORIGEM, 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
      ...(dados !== undefined && { body: JSON.stringify(dados) }),
    });
    return { status: r.status, corpo: (await r.json()) as Record<string, unknown>, cookies: r.headers.getSetCookie() };
  };
  const chamar = (token: string, metodo: string, args: unknown[] = [], base = API) => {
    const [grupo, nome] = metodo.split('.');
    return pedir(token, '/api/repositorio', { grupo, metodo: nome, args }, { base });
  };
  /** O mesmo caminho da tela: pede o endereço do envio, manda o arquivo e devolve a referência `envio:<id>`. */
  const enviar = async (token: string, tipo: string, bytes: Uint8Array<ArrayBuffer>) => {
    const pedido = await pedir(token, '/api/envios', { tipo, tamanho: bytes.length });
    expect(pedido.status).toBe(200);
    const { url, referencia } = pedido.corpo as { url: string; referencia: string };
    const r = await app.request(`${API}${url}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': tipo }, body: bytes });
    expect(r.status).toBe(204);
    return referencia;
  };
  const arquivo = async (token: string, caminho: string) => {
    const r = await app.request(`${API}${caminho}`, { headers: { Authorization: `Bearer ${token}` } });
    return { status: r.status, bytes: new Uint8Array(await r.arrayBuffer()) };
  };
  /** Tudo o que está guardado numa loja (para conferir que nada mudou). */
  const guardado = (buffet: string) => {
    const arm = bancos.armazenamentoDe(buffet);
    const chaves = Array.from({ length: arm.length }, (_, i) => arm.key(i) ?? '').sort();
    return chaves.map((chave) => [chave, arm.getItem(chave)] as const);
  };
  /** Um aparelho no endereço de uma loja (a entrada da equipe continua pelo cookie). */
  const aparelho = (base: string) => navegador({ request: (e: string, o?: RequestInit) => app.request(`${base}${e}`, o) });
  return { app, catalogo, pedir, chamar, enviar, arquivo, guardado, aparelho };
}
type Montado = Awaited<ReturnType<typeof montar>>;

/** Uma loja com as configurações preenchidas, pelo administrador e pela ponte. */
async function preencher({ chamar }: Montado) {
  const gravacoes: [string, unknown][] = [
    ['configuracao.salvar', { chavePix: 'pix@a.test', whatsapp: '(11) 90000-0000' }],
    ['frete.salvar', { modo: 'proprio', valorProprio: 25, calcularPorDistancia: true }],
    ['cupons.salvar', CUPOM],
    ['contatoDoBuffet.salvar', { nome: 'Ana', telefones: ['(11) 91111-2222'] }],
    ['usuarios.salvar', { ...COZINHA, senha: SENHA }],
    ['entregadores.salvar', { nome: 'Zé', telefones: ['(11) 91111-1111'], vinculo: 'buffet', login: 'ze@equipe.test', senha: 'entrega1' }],
    ['veiculos.salvar', { id: 'v1', nome: 'Moto', placa: 'ABC1D23', motorista: 'Zé', tipo: 'moto' }],
    ['identidade.salvarConjunto', { nome: 'Da loja', cor: '#225588' }],
  ];
  for (const [metodo, dados] of gravacoes) expect([metodo, (await chamar('tk-dono', metodo, [dados])).status]).toEqual([metodo, 200]);
}

describe('Configurações da loja no Regra+: leitura', () => {
  it('leitura lê o mesmo que o ADM, e nenhuma lista leva senha nem resumo da senha', async () => {
    const m = await montar();
    await preencher(m);
    const antes = [LOJA_A, LOJA_B].map(m.guardado);
    // os resumos guardados de verdade: nenhum pode aparecer numa resposta
    const resumos = [...JSON.stringify(m.guardado(LOJA_A)).matchAll(/resumoDaSenha\\*":\\*"([^"\\]+)/g)].map((r) => r[1]);
    expect(resumos).toHaveLength(2);
    const lidos: Record<string, unknown> = {};
    for (const metodo of ['frete.obter', 'cupons.listar', 'contatoDoBuffet.obter', 'usuarios.listar', 'configuracao.obter', 'identidade.obter', 'pedidos.listar', 'entregadores.listar', 'veiculos.listar']) {
      const adm = await m.chamar('tk-dono', metodo);
      // pelo endereço da outra loja, de propósito: vale a do vínculo
      const leitura = await m.chamar('tk-leitura', metodo, [], DA_LOJA_B);
      expect([metodo, adm.status, leitura.status]).toEqual([metodo, 200, 200]);
      expect(leitura.corpo).toEqual(adm.corpo);
      const texto = JSON.stringify([adm.corpo, leitura.corpo]);
      expect(texto).not.toMatch(/senha/i);
      for (const segredo of [...resumos, SENHA, 'entrega1']) expect(texto.includes(segredo), metodo).toBe(false);
      lidos[metodo] = leitura.corpo.resultado;
    }
    expect(lidos['frete.obter']).toMatchObject({ modo: 'proprio', valorProprio: 25 });
    expect(lidos['cupons.listar']).toEqual([CUPOM]);
    expect(lidos['contatoDoBuffet.obter']).toEqual({ nome: 'Ana', telefones: ['(11) 91111-2222'] });
    expect((lidos['usuarios.listar'] as ContaDaEquipe[]).map((u) => u.login).sort()).toEqual(['rita@equipe.test', 'ze@equipe.test']);
    expect(lidos['configuracao.obter']).toMatchObject({ chavePix: 'pix@a.test', nomeOficial: 'Loja A' });
    expect([LOJA_A, LOJA_B].map(m.guardado)).toEqual(antes);
  });

  it('leitura não grava nada, não vê o link do nome e não envia arquivo', async () => {
    const m = await montar();
    await preencher(m);
    const conjunto = ((await m.chamar('tk-dono', 'identidade.obter')).corpo.resultado as IdentidadeVisual).proprios![0].id;
    const conta = ((await m.chamar('tk-dono', 'usuarios.listar')).corpo.resultado as ContaDaEquipe[])[0];
    const antes = [LOJA_A, LOJA_B].map(m.guardado);
    const recusa = { erro: MENSAGEM_SEM_PERMISSAO, acesso: true };
    const gravacoes: [string, unknown][] = [
      ['configuracao.salvar', { chavePix: 'outra', whatsapp: '' }],
      ['frete.salvar', { modo: 'proprio', valorProprio: 1, calcularPorDistancia: true }],
      ['cupons.salvar', { ...CUPOM, ativo: false }],
      ['contatoDoBuffet.salvar', null],
      ['usuarios.salvar', { ...conta, senha: 'trocada1' }],
      ['entregadores.salvar', { nome: 'Novo', telefones: ['(11) 93333-3333'], vinculo: 'buffet' }],
      ['veiculos.salvar', { id: 'v2', nome: 'Carro' }],
      ['veiculos.remover', 'v1'],
      ['identidade.salvar', { conjunto }],
      ['identidade.salvarConjunto', { nome: 'Outro', cor: '#000000' }],
      ['identidade.removerConjunto', conjunto],
      // ler uma conta só e conferir a senha de alguém também não são da leitura
      ['usuarios.obter', conta.id],
      ['usuarios.entrar', COZINHA.login],
    ];
    for (const [metodo, dados] of gravacoes) {
      const r = await m.chamar('tk-leitura', metodo, [dados, SENHA]);
      expect([metodo, r.status, r.corpo]).toEqual([metodo, 403, recusa]);
    }
    for (const [caminho, dados] of [
      ['/api/buffet/link?nome=Casa%20Nova', undefined],
      ['/api/buffet/nome', { nome: 'Casa Nova' }],
      ['/api/envios', { tipo: 'image/png', tamanho: 10 }],
    ] as const) {
      const r = await m.pedir('tk-leitura', caminho, dados);
      expect([caminho, r.status, r.corpo]).toEqual([caminho, 403, recusa]);
    }
    expect([LOJA_A, LOJA_B].map(m.guardado)).toEqual(antes);
    expect(await m.catalogo.porId(LOJA_A)).toMatchObject({ nome: 'Loja A', subdominios: ['fulano'] });
  });

  it('quem não entrou continua sem ver as quatro leituras novas', async () => {
    const m = await montar();
    await preencher(m);
    for (const [grupo, metodo] of [['frete', 'obter'], ['cupons', 'listar'], ['contatoDoBuffet', 'obter'], ['usuarios', 'listar']]) {
      expect([grupo, (await m.aparelho(DA_LOJA_A).chamar(grupo, metodo)).status]).toEqual([grupo, 401]);
    }
  });
});

describe('Configurações da loja no Regra+: o ADM muda o nome e o link', () => {
  const enderecoDaEntrada = async (m: Montado, token: string) => (await m.pedir(token, '/api/regramais/entrada')).corpo.loja;

  it('o nome muda o link, a próxima entrada traz o endereço novo e nenhum cookie conta', async () => {
    const m = await montar();
    // a entrada já lida antes: a próxima não pode vir guardada
    expect(await enderecoDaEntrada(m, 'tk-dono')).toEqual({ id: LOJA_A, nome: 'Loja A', endereco: 'https://exemplo.test/fulano' });
    const outras = await Promise.all([LOJA_B, REGRA_3].map((id) => m.catalogo.porId(id)));
    const cookies = 'ens_adm_aba-1=inventado; ens_raiz=inventado';
    // pelo endereço da outra loja e com cookies, de propósito
    const link = await m.pedir('tk-dono', '/api/buffet/link?nome=Casa%20da%20Ana', undefined, { base: DA_LOJA_B, cookie: cookies });
    expect(link).toEqual({ status: 200, corpo: { muda: true, endereco: expect.stringMatching(/\/casa-da-ana$/) }, cookies: [] });
    expect(await m.catalogo.porId(LOJA_A)).toMatchObject({ nome: 'Loja A', subdominios: ['fulano'] });

    const r = await m.pedir('tk-dono', '/api/buffet/nome', { nome: ' Casa  da Ana ' }, { base: DA_LOJA_B, cookie: cookies });
    expect(r).toEqual({ status: 200, corpo: { ir: '/casa-da-ana' }, cookies: [] });
    for (const token of ['tk-dono', 'tk-leitura']) {
      expect(await enderecoDaEntrada(m, token)).toEqual({ id: LOJA_A, nome: 'Casa da Ana', endereco: 'https://exemplo.test/casa-da-ana' });
    }
    expect((await m.chamar('tk-dono', 'configuracao.obter')).corpo.resultado).toMatchObject({ nomeOficial: 'Casa da Ana' });
    // a vitrine abre no link novo e o antigo para na hora
    expect((await m.app.request(`${API.replace('menu.festasalva.com.br', 'casa-da-ana.exemplo.test')}/api/versao`)).status).toBe(200);
    expect((await m.app.request(`${DA_LOJA_A}/api/versao`)).status).toBe(404);
    expect(await Promise.all([LOJA_B, REGRA_3].map((id) => m.catalogo.porId(id)))).toEqual(outras);
  });

  it('sem cookie nenhum, a mesma resposta', async () => {
    const m = await montar();
    expect(await m.pedir('tk-dono', '/api/buffet/nome', { nome: 'Casa da Ana' })).toEqual({ status: 200, corpo: { ir: '/casa-da-ana' }, cookies: [] });
  });

  it('o nome de outra loja e o nome vazio são recusados com os textos de hoje, e nada muda', async () => {
    const m = await montar();
    expect((await m.pedir('tk-dono', '/api/buffet/link?nome=Outro')).corpo).toEqual({ muda: false, erro: MENSAGEM_SUBDOMINIO_EM_USO });
    for (const [nome, erro] of [['Outro', MENSAGEM_SUBDOMINIO_EM_USO], ['  ', MENSAGEM_NOME_DO_BUFFET]]) {
      expect(await m.pedir('tk-dono', '/api/buffet/nome', { nome })).toMatchObject({ status: 400, corpo: { erro, acesso: true } });
    }
    expect(await enderecoDaEntrada(m, 'tk-dono')).toMatchObject({ nome: 'Loja A', endereco: 'https://exemplo.test/fulano' });
  });
});

describe('Configurações da loja no Regra+: o ADM e as contas da cozinha', () => {
  const entrar = (m: Montado, login: string, senha: string, base = DA_LOJA_A) => m.aparelho(base).entrarDaEquipe(login, senha);

  it('cria e edita na loja do vínculo: a senha em branco continua a mesma, a nova troca, a desativada não entra', async () => {
    const m = await montar();
    const daB = m.guardado(LOJA_B);
    const criada = await m.chamar('tk-dono', 'usuarios.salvar', [{ ...COZINHA, senha: SENHA }], DA_LOJA_B);
    expect(criada.status).toBe(200);
    expect(JSON.stringify(criada.corpo)).not.toMatch(/senha/i);
    const conta = criada.corpo.resultado as ContaDaEquipe;
    expect((await entrar(m, COZINHA.login, SENHA)).status).toBe(200);
    expect((await entrar(m, COZINHA.login, SENHA, DA_LOJA_B)).status).toBe(400);

    // a senha em branco mantém (sem o campo e com o campo vazio)
    for (const extra of [{}, { senha: '' }]) {
      const editada = await m.chamar('tk-dono', 'usuarios.salvar', [{ ...conta, nome: 'Rita Lima', ...extra }]);
      expect(editada).toMatchObject({ status: 200, corpo: { resultado: { id: conta.id, nome: 'Rita Lima' } } });
      expect((await entrar(m, COZINHA.login, SENHA)).status).toBe(200);
    }
    expect((await m.chamar('tk-dono', 'usuarios.salvar', [{ ...conta, senha: 'cozinha2' }])).status).toBe(200);
    expect((await entrar(m, COZINHA.login, SENHA)).status).toBe(400);

    // desativar: quem já estava dentro perde o acesso na hora, e não entra de novo
    const rita = m.aparelho(DA_LOJA_A);
    expect((await rita.entrarDaEquipe(COZINHA.login, 'cozinha2')).status).toBe(200);
    expect((await rita.chamar('tarefas', 'comandas')).status).toBe(200);
    expect((await m.chamar('tk-dono', 'usuarios.salvar', [{ ...conta, ativo: false }])).status).toBe(200);
    expect((await rita.chamar('tarefas', 'comandas')).status).toBe(401);
    expect((await entrar(m, COZINHA.login, 'cozinha2')).status).toBe(400);
    expect(m.guardado(LOJA_B)).toEqual(daB);
  });

  it('o e-mail de outra conta da loja é recusado com o texto de hoje e nada é gravado; em outra loja, é outra conta', async () => {
    const m = await montar();
    await m.chamar('tk-dono', 'usuarios.salvar', [{ ...COZINHA, senha: SENHA }]);
    const bia = (await m.chamar('tk-dono', 'usuarios.salvar', [{ ...COZINHA, nome: 'Bia', login: 'bia@equipe.test', senha: SENHA }])).corpo.resultado as ContaDaEquipe;
    const antes = m.guardado(LOJA_A);
    for (const dados of [{ ...COZINHA, nome: 'Outra', senha: SENHA }, { ...bia, login: 'RITA@equipe.test' }]) {
      expect(await m.chamar('tk-dono', 'usuarios.salvar', [dados])).toMatchObject({ status: 400, corpo: { erro: MENSAGEM_EMAIL_DE_OUTRA_CONTA, acesso: true } });
    }
    expect(m.guardado(LOJA_A)).toEqual(antes);
    expect((await entrar(m, 'bia@equipe.test', SENHA)).status).toBe(200);
    expect((await m.chamar('tk-dono-b', 'usuarios.salvar', [{ ...COZINHA, senha: 'daloja-b' }])).status).toBe(200);
    expect((await entrar(m, COZINHA.login, SENHA)).status).toBe(200);
  });
});

describe('Configurações da loja no Regra+: o ADM e a identidade visual', () => {
  const identidade = async (m: Montado, token = 'tk-dono') => (await m.chamar(token, 'identidade.obter')).corpo.resultado as IdentidadeVisual;

  it('salva o logo e o banner com envio:<id> na loja do vínculo; trocar só as cores não apaga os dois', async () => {
    const m = await montar();
    const daB = m.guardado(LOJA_B);
    const { conjunto } = await identidade(m);
    const logo = await m.enviar('tk-dono', 'image/png', PNG);
    const foto = await m.enviar('tk-dono', 'image/png', PNG);
    const nova = { conjunto, logo, banner: { modo: 'estatico', passagem: 'automatica', midias: [{ conteudo: foto }] } };
    const salva = await m.chamar('tk-dono', 'identidade.salvar', [nova], DA_LOJA_B);
    expect(salva.status).toBe(200);
    expect(JSON.stringify(salva.corpo)).not.toContain('base64');
    const guardada = await identidade(m, 'tk-leitura');
    expect(guardada.logo?.tipo).toBe('image/png');
    expect(guardada.banner?.midias).toHaveLength(1);
    for (const caminho of ['/api/logo-do-buffet', `/api/midia/${guardada.banner!.midias[0].id}`]) {
      expect([caminho, await m.arquivo('tk-leitura', caminho)]).toEqual([caminho, { status: 200, bytes: PNG }]);
      expect([caminho, (await m.arquivo('tk-dono-b', caminho)).status]).toEqual([caminho, 404]);
    }
    // nenhum envio fica para trás
    expect(m.guardado(LOJA_A).filter(([chave]) => chave.startsWith(PREFIXO_DOS_ENVIOS))).toEqual([]);

    const proprio = (await m.chamar('tk-dono', 'identidade.salvarConjunto', [{ nome: 'Da loja', cor: '#225588' }])).corpo.resultado as { conjunto: { id: string } };
    expect((await m.chamar('tk-dono', 'identidade.salvar', [{ conjunto: proprio.conjunto.id }])).status).toBe(200);
    expect(await identidade(m)).toMatchObject({ conjunto: proprio.conjunto.id, logo: guardada.logo, banner: guardada.banner });
    expect(m.guardado(LOJA_B)).toEqual(daB);
  });

  it('o arquivo recusado e o envio de outra loja: o motivo, e nada é gravado', async () => {
    const m = await montar();
    const { conjunto } = await identidade(m);
    const pdf = await m.enviar('tk-dono', 'application/pdf', PDF);
    expect(await m.chamar('tk-dono', 'identidade.salvar', [{ conjunto, logo: pdf }])).toMatchObject({ status: 400, corpo: { erro: MENSAGEM_TIPO_DO_LOGO, acesso: true } });
    const daB = await m.enviar('tk-dono-b', 'image/png', PNG);
    expect(await m.chamar('tk-dono', 'identidade.salvar', [{ conjunto, logo: daB }])).toMatchObject({ status: 400, corpo: { erro: MENSAGEM_ENVIO_SUMIU, acesso: true } });
    expect((await identidade(m)).logo).toBeUndefined();
  });
});
