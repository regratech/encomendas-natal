/**
 * Entrar geral na raiz (pedido da dona de 04/11/2026): a raiz do endereço principal (o domínio próprio, o endereço da
 * Vercel e o computador) deixa de ser o Regra 3. Lá só respondem a página de entrar e as perguntas de sempre (versão e
 * sessão); os dados pedem para entrar. O Regra 3 abre em `/regra3`, como qualquer buffet, e `regra3` fica reservado.
 */
import { describe, expect, it } from 'vitest';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegadorComCaminhos } from '../testes/navegador';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { nomeDaLojaNoCaminho } from '@/dominio/endereco-da-loja';
import { criarApp, MENSAGEM_ENTRE_DE_NOVO } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, MENSAGEM_ENDERECO_NAO_ENCONTRADO, REGRA_3, type ConfiguracaoDosEnderecos } from './buffets';
import { garantirUsuario } from './contas-de-acesso';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarMembrosNaMemoria } from './membros';
import { CABECALHO_DA_LOJA } from './prefixo-da-loja';
import { erroDoSubdominio, MENSAGEM_SUBDOMINIO_RESERVADO } from './plataforma';
import { assinarBuffetDaRaiz, COOKIE_DA_RAIZ } from './raiz';

const FULANO = '00000000-0000-4000-8000-0000000000f1';
const PARADO = '00000000-0000-4000-8000-0000000000c3';
const BUFFETS = [
  { id: REGRA_3, subdominio: 'regra3' },
  { id: FULANO, subdominio: 'fulano' },
  { id: PARADO, subdominio: 'parado', situacao: 'suspenso' as const },
];
const SEGREDO = new Uint8Array(32).fill(7);
const PRODUCAO = configuracaoDosEnderecos({ NODE_ENV: 'production' });

async function montar(configuracao: ConfiguracaoDosEnderecos = PRODUCAO) {
  const bancos = criarBancosNaMemoria();
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  const falsa = criarAutenticacaoFalsa();
  const membros = criarMembrosNaMemoria();
  const app = criarApp(fonte, { autenticacao: falsa.servico, membros, buffets: { catalogo: criarCatalogoNaMemoria(BUFFETS), configuracao }, segredoDosCookies: SEGREDO });
  // as versões dos dois buffets ficam diferentes, para saber de quem é a resposta
  await bancos.doBuffet(FULANO).subirVersaoGeral();
  await bancos.doBuffet(FULANO).subirVersaoGeral();
  const pedir = async (endereco: string, opcoes: RequestInit = {}) => {
    const r = await app.request(endereco, opcoes);
    return { status: r.status, corpo: (await r.json()) as Record<string, unknown> };
  };
  const doRegra3 = await bancos.doBuffet(REGRA_3).versaoGeral();
  const doFulano = await bancos.doBuffet(FULANO).versaoGeral();
  return { app, bancos, falsa, membros, pedir, doRegra3, doFulano };
}

describe('a raiz do endereço principal', () => {
  it('a raiz do endereço principal não é mais o Regra 3', async () => {
    const { pedir, doRegra3 } = await montar();
    expect(doRegra3).not.toBe(0);
    for (const host of ['menu.festasalva.com.br', 'encomendas-natal.vercel.app', 'localhost']) {
      expect(await pedir(`http://${host}/api/versao`), host).toEqual({ status: 200, corpo: { versao: 0 } });
    }
  });

  it('o Regra 3 abre em /regra3', async () => {
    const { pedir, doRegra3, doFulano } = await montar();
    expect(doRegra3).not.toBe(doFulano);
    expect(await pedir('http://menu.festasalva.com.br/regra3/api/versao')).toEqual({ status: 200, corpo: { versao: doRegra3 } });
    expect(await pedir('http://menu.festasalva.com.br/Regra3/api/versao')).toEqual({ status: 200, corpo: { versao: doRegra3 } });
    expect(await pedir('http://menu.festasalva.com.br/fulano/api/versao')).toEqual({ status: 200, corpo: { versao: doFulano } });
  });

  it('sem login na raiz, os dados pedem para entrar', async () => {
    const { pedir } = await montar();
    const dados = await pedir('http://menu.festasalva.com.br/api/repositorio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grupo: 'produtos', metodo: 'listar', args: [] }),
    });
    expect(dados).toEqual({ status: 401, corpo: { erro: MENSAGEM_ENTRE_DE_NOVO, sessao: true } });
    expect(dados.corpo.erro).toBe('Sua sessão expirou. Entre novamente para continuar.');
    expect((await pedir('http://menu.festasalva.com.br/api/midia/x')).status).toBe(401);
  });

  it('a pergunta de sempre responde na raiz', async () => {
    const { pedir } = await montar();
    expect(await pedir('http://menu.festasalva.com.br/api/sessao')).toEqual({ status: 200, corpo: { adm: false, equipe: null, cliente: null, raiz: true } });
  });

  it('o cabeçalho da loja vindo de fora não escolhe buffet na raiz', async () => {
    const { pedir } = await montar();
    expect(await pedir('http://menu.festasalva.com.br/api/versao', { headers: { [CABECALHO_DA_LOJA]: 'fulano' } })).toEqual({ status: 200, corpo: { versao: 0 } });
  });

  it('HOSTS_LEGADOS continua levando a raiz a um buffet (escolha explícita)', async () => {
    const { pedir, doRegra3 } = await montar(configuracaoDosEnderecos({ HOSTS_LEGADOS: 'menu.festasalva.com.br=regra3', NODE_ENV: 'production' }));
    expect(await pedir('http://menu.festasalva.com.br/api/versao')).toEqual({ status: 200, corpo: { versao: doRegra3 } });
    const sessao = await pedir('http://menu.festasalva.com.br/api/sessao');
    expect(sessao.status).toBe(200);
    expect(sessao.corpo).not.toHaveProperty('raiz');
  });

  it('o computador: qualquer endereço é principal', async () => {
    const { pedir, doFulano } = await montar({ ...PRODUCAO, qualquerEnderecoEhPrincipal: true });
    expect((await pedir('http://192.168.0.10/api/sessao')).corpo.raiz).toBe(true);
    expect(await pedir('http://192.168.0.10/fulano/api/versao')).toEqual({ status: 200, corpo: { versao: doFulano } });
  });

  it('endereço desconhecido em produção: 404', async () => {
    const { pedir } = await montar();
    expect(await pedir('http://outro.site/api/versao')).toEqual({ status: 404, corpo: { erro: MENSAGEM_ENDERECO_NAO_ENCONTRADO } });
    expect(MENSAGEM_ENDERECO_NAO_ENCONTRADO).toBe('Endereço não encontrado');
  });

  it('regra3, adm e api são reservados', () => {
    for (const nome of ['regra3', 'adm', 'api']) expect(erroDoSubdominio(nome), nome).toBe(MENSAGEM_SUBDOMINIO_RESERVADO);
    expect(nomeDaLojaNoCaminho('/regra3/adm')).toBe('regra3');
  });
});

describe('o cookie da raiz escolhe o buffet do ADM em /adm', () => {
  const HOST = 'http://menu.festasalva.com.br';
  /** O ADM do FULANO (Ana), a Torta do Fulano no banco dele e um navegador que respeita o caminho dos cookies. */
  async function comAdmDoFulano() {
    const m = await montar();
    await garantirUsuario(m.falsa.servico, { email: 'ana@fulano.com', papel: 'adm', ativo: true, nome: 'Ana' }, { senha: 'senha-ana1', buffet: { id: FULANO, membros: m.membros } });
    const doFulano = m.bancos.armazenamentoDe(FULANO);
    doFulano.setItem('encomendas:produtos', JSON.stringify([{ ...PRODUTOS_DA_PLANILHA[0], id: 'torta-do-fulano', nome: 'Torta do Fulano' }]));
    doFulano.setItem('encomendas:descricoes-semeadas', 'true');
    const n = navegadorComCaminhos({ request: (e: string, o?: RequestInit) => m.app.request(e.startsWith('/') ? `${HOST}${e}` : e, o) });
    const sessao = async (endereco = '/api/sessao') => (await (await n.buscar(endereco, { headers: { 'X-Area-Da-Tela': 'adm' } })).json()) as Record<string, unknown>;
    const nomesDosProdutos = async () => {
      const r = await n.chamar('produtos', 'listar');
      return { status: r.status, nomes: r.ok ? ((await r.json()) as { resultado: { nome: string }[] }).resultado.map((p) => p.nome) : undefined };
    };
    return { ...m, n, sessao, nomesDosProdutos };
  }
  const entrar = (n: ReturnType<typeof navegadorComCaminhos>) => n.postar(`${HOST}/api/sessao/adm`, { email: 'ana@fulano.com', senha: 'senha-ana1' });

  it('o cookie assinado da raiz abre o ADM do buffet dele', async () => {
    const { n, sessao, nomesDosProdutos } = await comAdmDoFulano();
    n.definir('/api', COOKIE_DA_RAIZ, assinarBuffetDaRaiz(SEGREDO, { buffetId: FULANO, ate: Date.now() + 3_600_000 }));
    const r = await entrar(n);
    expect(r.status).toBe(200);
    const cookie = r.headers.getSetCookie().find((l) => l.startsWith('ens_adm_0='));
    expect(cookie).toMatch(/Path=\/api(;|$)/);
    expect(await sessao()).toMatchObject({ adm: true, raiz: true });
    expect(await nomesDosProdutos()).toEqual({ status: 200, nomes: ['Torta do Fulano'] });
  });

  it('cookie inventado, vencido, do Regra 3 ou de buffet suspenso não escolhe buffet', async () => {
    const agora = Date.now();
    const bom = assinarBuffetDaRaiz(SEGREDO, { buffetId: FULANO, ate: agora + 3_600_000 });
    const trocado = bom.slice(0, -1) + (bom.endsWith('A') ? 'B' : 'A');
    const casos = {
      inventado: trocado,
      vencido: assinarBuffetDaRaiz(SEGREDO, { buffetId: FULANO, ate: agora - 1 }),
      'do Regra 3': assinarBuffetDaRaiz(SEGREDO, { buffetId: REGRA_3, ate: agora + 3_600_000 }),
      suspenso: assinarBuffetDaRaiz(SEGREDO, { buffetId: PARADO, ate: agora + 3_600_000 }),
    };
    for (const [caso, valor] of Object.entries(casos)) {
      const { n, sessao, nomesDosProdutos } = await comAdmDoFulano();
      n.definir('/api', COOKIE_DA_RAIZ, valor);
      expect(await (await n.buscar('/api/versao')).json(), caso).toEqual({ versao: 0 });
      expect(await sessao(), caso).toMatchObject({ adm: false, raiz: true });
      expect((await nomesDosProdutos()).status, caso).toBe(401);
    }
  });

  it('os cookies da raiz não vão para as lojas', async () => {
    const { n, sessao } = await comAdmDoFulano();
    n.definir('/api', COOKIE_DA_RAIZ, assinarBuffetDaRaiz(SEGREDO, { buffetId: FULANO, ate: Date.now() + 3_600_000 }));
    expect((await entrar(n)).status).toBe(200);
    expect(await sessao()).toMatchObject({ adm: true });
    expect(await sessao('/fulano/api/sessao')).toMatchObject({ adm: false });
  });

  it('sair na raiz fecha só a sessão desta aba', async () => {
    const { n, sessao } = await comAdmDoFulano();
    n.definir('/api', COOKIE_DA_RAIZ, assinarBuffetDaRaiz(SEGREDO, { buffetId: FULANO, ate: Date.now() + 3_600_000 }));
    expect((await entrar(n)).status).toBe(200);
    const saiu = (await (await n.postar('/api/sessao/sair', { tipo: 'adm' })).json()) as { saiu: string[] };
    expect(saiu.saiu).toContain('adm');
    expect(await sessao()).toMatchObject({ adm: false, raiz: true });
    // o cookie da raiz fica (só escolhe o cofre; as outras abas mantêm a sessão)
    expect(n.cookieEm('/api', COOKIE_DA_RAIZ)).toBeDefined();
  });
});
