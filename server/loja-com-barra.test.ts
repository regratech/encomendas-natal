/**
 * A loja com barra no endereço (pedido da dona de 03/11/2026): `<endereço principal>/<nome>/api/...` chega ao buffet
 * `<nome>`, além do subdomínio. O prefixo só vale no endereço do Regra 3 (um host legado ou o próprio domínio principal);
 * no subdomínio de outro buffet, 404. O cabeçalho interno da loja mandado de fora nunca escolhe o buffet.
 */
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, MENSAGEM_ENDERECO_NAO_ENCONTRADO, REGRA_3, resolverBuffet } from './buffets';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarMembrosNaMemoria } from './membros';
import { CABECALHO_DA_LOJA, comPrefixoDaLoja, separarPrefixoDaLoja } from './prefixo-da-loja';

const FULANO = '00000000-0000-4000-8000-0000000000f1';
const PARADO = '00000000-0000-4000-8000-0000000000c3';
const BUFFETS = [
  { id: REGRA_3, subdominio: 'regra3' },
  { id: FULANO, subdominio: 'fulano' },
  { id: PARADO, subdominio: 'parado', situacao: 'suspenso' as const },
];
const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });

async function montar() {
  const bancos = criarBancosNaMemoria();
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined });
  const app = criarApp(fonte, { autenticacao: criarAutenticacaoFalsa().servico, membros: criarMembrosNaMemoria(), buffets: { catalogo: criarCatalogoNaMemoria(BUFFETS), configuracao: PRODUCAO } });
  // as versões dos dois buffets ficam diferentes, para saber de quem é a resposta
  await bancos.doBuffet(FULANO).subirVersaoGeral();
  await bancos.doBuffet(FULANO).subirVersaoGeral();
  const versaoEm = async (endereco: string, cabecalhos: Record<string, string> = {}) => {
    const r = await app.request(endereco, { headers: cabecalhos });
    return { status: r.status, corpo: (await r.json()) as { versao?: number; erro?: string; indisponivel?: boolean } };
  };
  return { app, bancos, versaoEm };
}

describe('o servidor acha o buffet pelo nome depois da barra', () => {
  it('/fulano/api/versao no endereço da Vercel é o buffet fulano; /api/versao é a raiz, sem buffet (04/11/2026)', async () => {
    const { bancos, versaoEm } = await montar();
    const doFulano = await bancos.doBuffet(FULANO).versaoGeral();
    const doRegra3 = await bancos.doBuffet(REGRA_3).versaoGeral();
    expect(doFulano).not.toBe(doRegra3);
    expect(await versaoEm('http://encomendas-natal.vercel.app/fulano/api/versao')).toEqual({ status: 200, corpo: { versao: doFulano } });
    expect(await versaoEm('http://encomendas-natal.vercel.app/api/versao')).toEqual({ status: 200, corpo: { versao: 0 } });
    // o endereço próprio (04/11/2026): o mesmo jeito do endereço da Vercel
    expect(await versaoEm('http://menu.festasalva.com.br/fulano/api/versao')).toEqual({ status: 200, corpo: { versao: doFulano } });
    expect(await versaoEm('http://menu.festasalva.com.br/api/versao')).toEqual({ status: 200, corpo: { versao: 0 } });
    // o próprio domínio principal também aceita o nome depois da barra
    expect((await versaoEm('http://exemplo.test/fulano/api/versao')).corpo.versao).toBe(doFulano);
  });

  it('loja que não existe: 404 "Endereço não encontrado"; loja suspensa: 423', async () => {
    const { versaoEm } = await montar();
    expect(await versaoEm('http://encomendas-natal.vercel.app/nao-existe/api/versao')).toEqual({ status: 404, corpo: { erro: MENSAGEM_ENDERECO_NAO_ENCONTRADO } });
    const parado = await versaoEm('http://encomendas-natal.vercel.app/parado/api/versao');
    expect(parado.status).toBe(423);
    expect(parado.corpo.indisponivel).toBe(true);
  });

  it('no subdomínio de outro buffet, o nome depois da barra é 404', async () => {
    const { versaoEm } = await montar();
    expect((await versaoEm('http://regra3.exemplo.test/fulano/api/versao')).status).toBe(404);
    expect((await versaoEm('http://fulano.exemplo.test/regra3/api/versao')).status).toBe(404);
  });

  it('o cabeçalho interno da loja mandado de fora é ignorado', async () => {
    const { bancos, versaoEm } = await montar();
    const doRegra3 = await bancos.doBuffet(REGRA_3).versaoGeral();
    expect(await versaoEm('http://encomendas-natal.vercel.app/api/versao', { [CABECALHO_DA_LOJA]: 'fulano' })).toEqual({ status: 200, corpo: { versao: 0 } });
    // nem num subdomínio, nem por cima do nome depois da barra
    expect((await versaoEm('http://regra3.exemplo.test/api/versao', { [CABECALHO_DA_LOJA]: 'fulano' })).corpo.versao).toBe(doRegra3);
    expect((await versaoEm('http://encomendas-natal.vercel.app/regra3/api/versao', { [CABECALHO_DA_LOJA]: 'fulano' })).corpo.versao).toBe(doRegra3);
  });

  it('o prefixo da loja fica no contexto (`/<nome>` ou vazio)', async () => {
    // um app pequeno só com o resolvedor e uma rota que mostra o prefixo
    const pequeno = comPrefixoDaLoja(new Hono());
    pequeno.use('/api/*', resolverBuffet(criarCatalogoNaMemoria(BUFFETS), { configuracao: PRODUCAO }));
    pequeno.get('/api/prefixo', (c) => c.json({ prefixo: c.get('prefixoDaLoja') }));
    expect(await (await pequeno.request('http://encomendas-natal.vercel.app/fulano/api/prefixo')).json()).toEqual({ prefixo: '/fulano' });
    expect(await (await pequeno.request('http://encomendas-natal.vercel.app/api/prefixo')).json()).toEqual({ prefixo: '' });
    expect(await (await pequeno.request('http://fulano.exemplo.test/api/prefixo')).json()).toEqual({ prefixo: '' });
  });
});

describe('separarPrefixoDaLoja', () => {
  it('/<nome>/api/x?y vira /api/x?y com a loja; mantém o método, o corpo e os cabeçalhos', async () => {
    const original = new Request('http://encomendas-natal.vercel.app/Fulano/api/repositorio?aba=1', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-qualquer': 'sim', [CABECALHO_DA_LOJA]: 'forjado' },
      body: JSON.stringify({ metodo: 'x' }),
    });
    const { pedido, loja } = separarPrefixoDaLoja(original);
    expect(loja).toBe('fulano');
    expect(pedido.url).toBe('http://encomendas-natal.vercel.app/api/repositorio?aba=1');
    expect(pedido.method).toBe('POST');
    expect(pedido.headers.get('content-type')).toBe('application/json');
    expect(pedido.headers.get('x-qualquer')).toBe('sim');
    expect(pedido.headers.get(CABECALHO_DA_LOJA)).toBe('fulano');
    expect(await pedido.json()).toEqual({ metodo: 'x' });
  });

  it('sem prefixo: o mesmo endereço, sem a loja e sem o cabeçalho de fora', async () => {
    for (const endereco of ['http://h/api/versao', 'http://h/fulano/outra', 'http://h/adm/api/versao', 'http://h/']) {
      const { pedido, loja } = separarPrefixoDaLoja(new Request(endereco, { headers: { [CABECALHO_DA_LOJA]: 'fulano' } }));
      expect(loja, endereco).toBeUndefined();
      expect(pedido.url, endereco).toBe(endereco);
      expect(pedido.headers.get(CABECALHO_DA_LOJA), endereco).toBeNull();
    }
  });
});

/**
 * Um navegador que respeita o caminho dos cookies (como o de verdade): guarda cada cookie pelo nome E pelo caminho e só
 * manda num pedido os cookies cujo caminho é o começo do endereço. Assim o cookie do Regra 3 (`/api`) e o de
 * `/fulano` (`/fulano/api`), com o mesmo nome, convivem.
 */
function navegadorComCaminhos(app: { request(endereco: string, opcoes?: RequestInit): Response | Promise<Response> }) {
  const cookies = new Map<string, { nome: string; valor: string; caminho: string }>();
  const vale = (caminho: string, endereco: string) => {
    const p = new URL(endereco).pathname;
    return p === caminho || p.startsWith(caminho.endsWith('/') ? caminho : `${caminho}/`);
  };
  const buscar = async (endereco: string, opcoes: RequestInit = {}) => {
    const cabecalhos = new Headers(opcoes.headers);
    const enviados = [...cookies.values()].filter((k) => vale(k.caminho, endereco));
    if (enviados.length) cabecalhos.set('Cookie', enviados.map((k) => `${k.nome}=${k.valor}`).join('; '));
    const resposta = await app.request(endereco, { ...opcoes, headers: cabecalhos });
    for (const linha of resposta.headers.getSetCookie()) {
      const [par, ...atributos] = linha.split(';');
      const igual = par.indexOf('=');
      const nome = par.slice(0, igual).trim();
      const valor = par.slice(igual + 1).trim();
      const caminho = atributos.map((a) => a.trim()).find((a) => /^path=/i.test(a))?.slice(5) ?? '/';
      const chave = `${caminho} ${nome}`;
      if (!valor || /max-age=0\b/i.test(linha)) cookies.delete(chave);
      else cookies.set(chave, { nome, valor, caminho });
    }
    return resposta;
  };
  const postar = (endereco: string, corpo: unknown) => buscar(endereco, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  return { buscar, postar, cookies };
}

describe('os cookies e os links no caminho da loja (Tarefa 3)', () => {
  const VERCEL = 'http://encomendas-natal.vercel.app';
  const RITA = { nome: 'Rita', sobrenome: 'Souza', email: 'rita@ex.com', senha: 'senha-da-rita1' };

  it('entrar em /fulano/api grava o cookie com Path=/fulano/api; no subdomínio do Regra 3 continua Path=/api', async () => {
    const { app } = await montar();
    const noFulano = await app.request(`${VERCEL}/fulano/api/sessao/cliente/nova`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(RITA) });
    expect(noFulano.status).toBe(200);
    const deFulano = noFulano.headers.getSetCookie().filter((l) => l.startsWith('ens_'));
    expect(deFulano.length).toBeGreaterThan(0);
    for (const l of deFulano) expect(l).toMatch(/Path=\/fulano\/api(;|$)/);

    const noRegra3 = await app.request(`http://regra3.exemplo.test/api/sessao/cliente/nova`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(RITA) });
    expect(noRegra3.status).toBe(200);
    const doRegra3 = noRegra3.headers.getSetCookie().filter((l) => l.startsWith('ens_'));
    expect(doRegra3.length).toBeGreaterThan(0);
    for (const l of doRegra3) expect(l).toMatch(/Path=\/api(;|$)/);
  });

  it('a mesma pessoa logada no Regra 3 e em /fulano, no mesmo navegador: os dois cookies existem e as duas sessões valem', async () => {
    const { app } = await montar();
    const n = navegadorComCaminhos(app);
    expect((await n.postar(`${VERCEL}/regra3/api/sessao/cliente/nova`, RITA)).status).toBe(200);
    expect((await n.postar(`${VERCEL}/fulano/api/sessao/cliente/nova`, { ...RITA, senha: 'outra-senha-1' })).status).toBe(200);
    const caminhos = [...n.cookies.values()].map((k) => k.caminho);
    expect(caminhos).toContain('/regra3/api');
    expect(caminhos).toContain('/fulano/api');

    const quem = async (endereco: string) => ((await (await n.buscar(endereco, { headers: { 'X-Area-Da-Tela': 'cliente' } })).json()) as { cliente: { email: string } | null }).cliente;
    expect((await quem(`${VERCEL}/regra3/api/sessao`))?.email).toBe(RITA.email);
    expect((await quem(`${VERCEL}/fulano/api/sessao`))?.email).toBe(RITA.email);
    // de novo no Regra 3 depois de usar /fulano: continua dentro
    expect((await quem(`${VERCEL}/regra3/api/sessao`))?.email).toBe(RITA.email);
  });

  it('entrar com Google pela loja com barra: o endereço de volta leva o nome da loja', async () => {
    // a loja do Regra 3 pelo caminho é /regra3 (as outras lojas, pelo nome delas: ver "em /fulano" abaixo)
    const falsa = criarAutenticacaoFalsa();
    const retornos: string[] = [];
    const original = falsa.servico.google.enderecoParaEntrar.bind(falsa.servico.google);
    falsa.servico.google.enderecoParaEntrar = async (retorno, desafio) => (retornos.push(retorno), original(retorno, desafio));
    const fonte = criarFonteSemEstado(criarBancosNaMemoria(), { esperar: async () => undefined, avisar: () => undefined });
    const app = criarApp(fonte, { autenticacao: falsa.servico, membros: criarMembrosNaMemoria(), buffets: { catalogo: criarCatalogoNaMemoria(BUFFETS), configuracao: PRODUCAO } });
    const comBarra = await app.request(`https://encomendas-natal.vercel.app/regra3/api/sessao/google/entrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    expect(comBarra.status).toBe(200);
    expect(retornos.at(-1)).toBe('https://encomendas-natal.vercel.app/regra3/api/sessao/google/retorno');
    expect(comBarra.headers.getSetCookie().join('\n')).toMatch(/Path=\/regra3\/api\/sessao\/google(;|$)/m);

    const semBarra = await app.request(`https://regra3.exemplo.test/api/sessao/google/entrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    expect(semBarra.status).toBe(200);
    expect(retornos.at(-1)).toBe('https://regra3.exemplo.test/api/sessao/google/retorno');
    expect(semBarra.headers.getSetCookie().join('\n')).toMatch(/Path=\/api\/sessao\/google(;|$)/m);
  });
});

describe('o Google pela loja com barra volta para as páginas da loja (Tarefa 3, correção)', () => {
  const ORIGEM = 'https://encomendas-natal.vercel.app';
  function montarComGoogle(configuracao = PRODUCAO) {
    const falsa = criarAutenticacaoFalsa();
    const fonte = criarFonteSemEstado(criarBancosNaMemoria(), { esperar: async () => undefined, avisar: () => undefined });
    const app = criarApp(fonte, { autenticacao: falsa.servico, membros: criarMembrosNaMemoria(), buffets: { catalogo: criarCatalogoNaMemoria(BUFFETS), configuracao } });
    /** Entra pelo Google como um navegador faria (começa em `<prefixo>/api`, escolhe a conta, volta): o `Location` da volta. */
    const peloGoogle = async (n: ReturnType<typeof navegadorComCaminhos>, prefixo: string, escolha: Parameters<typeof falsa.escolherNoGoogle>[1]) => {
      const { url } = (await (await n.postar(`${ORIGEM}${prefixo}/api/sessao/google/entrar`, {})).json()) as { url: string };
      const volta = falsa.escolherNoGoogle(url, escolha);
      expect(volta.startsWith(`${ORIGEM}${prefixo}/api/sessao/google/retorno?`)).toBe(true);
      const resposta = await n.buscar(volta);
      expect(resposta.status).toBe(302);
      return resposta.headers.get('Location') ?? '';
    };
    return { app, peloGoogle };
  }
  const NINA = { nome: 'Nina', sobrenome: 'Nova', whatsapp: '(11) 98888-7777' };
  const clienteEm = async (n: ReturnType<typeof navegadorComCaminhos>, endereco: string) =>
    ((await (await n.buscar(endereco, { headers: { 'X-Area-Da-Tela': 'cliente' } })).json()) as { cliente: { email: string } | null }).cliente;

  it('em /regra3: Google novo vai para /regra3/completar-cadastro (o cookie pendente chega), a conta que existe vai para o destino em /regra3, cancelar vai para /regra3/entrar', async () => {
    const { app, peloGoogle } = montarComGoogle();
    const n = navegadorComCaminhos(app);
    expect(await peloGoogle(n, '/regra3', { email: 'nina@gmail.com', nome: 'Nina Nova' })).toBe('/regra3/completar-cadastro');
    // a página /regra3/completar-cadastro chama /regra3/api: o cookie pendente chega e a conta nasce
    expect((await n.postar(`${ORIGEM}/regra3/api/sessao/google/concluir`, NINA)).status).toBe(200);

    // a mesma conta, já com o Google, em outro aparelho: vai para o destino dela dentro de /regra3, com a sessão valendo lá
    const outro = navegadorComCaminhos(app);
    expect(await peloGoogle(outro, '/regra3', { email: 'nina@gmail.com' })).toBe('/regra3/');
    expect((await clienteEm(outro, `${ORIGEM}/regra3/api/sessao`))?.email).toBe('nina@gmail.com');

    expect(await peloGoogle(navegadorComCaminhos(app), '/regra3', 'cancelar')).toBe('/regra3/entrar?google=cancelado');
  });

  it('em /fulano (11/11/2026, o Google em todas as lojas): a volta, a confirmação e a sessão ficam na loja dele; o Regra 3 não vê nada', async () => {
    const { app, peloGoogle } = montarComGoogle();
    const n = navegadorComCaminhos(app);
    expect(await peloGoogle(n, '/fulano', { email: 'nina@gmail.com', nome: 'Nina Nova' })).toBe('/fulano/completar-cadastro');
    // o cookie pendente é de /fulano/api: em /regra3/api não chega
    expect((await n.buscar(`${ORIGEM}/regra3/api/sessao/google/pendente`)).status).toBe(404);
    expect((await n.postar(`${ORIGEM}/fulano/api/sessao/google/concluir`, NINA)).status).toBe(200);
    expect((await clienteEm(n, `${ORIGEM}/fulano/api/sessao`))?.email).toBe('nina@gmail.com');
    expect(await clienteEm(n, `${ORIGEM}/regra3/api/sessao`)).toBeNull();
    const outro = navegadorComCaminhos(app);
    expect(await peloGoogle(outro, '/fulano', { email: 'nina@gmail.com' })).toBe('/fulano/');
    expect(await peloGoogle(navegadorComCaminhos(app), '/fulano', 'cancelar')).toBe('/fulano/entrar?google=cancelado');
  });

  it('num host legado (a raiz é o Regra 3 por HOSTS_LEGADOS): os mesmos redirecionamentos, sem prefixo', async () => {
    const { app, peloGoogle } = montarComGoogle(configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', HOSTS_LEGADOS: 'encomendas-natal.vercel.app=regra3', NODE_ENV: 'production' }));
    const n = navegadorComCaminhos(app);
    expect(await peloGoogle(n, '', { email: 'nina@gmail.com', nome: 'Nina Nova' })).toBe('/completar-cadastro');
    expect((await n.postar(`${ORIGEM}/api/sessao/google/concluir`, NINA)).status).toBe(200);
    const outro = navegadorComCaminhos(app);
    expect(await peloGoogle(outro, '', { email: 'nina@gmail.com' })).toBe('/');
    expect((await clienteEm(outro, `${ORIGEM}/api/sessao`))?.email).toBe('nina@gmail.com');
    expect(await peloGoogle(navegadorComCaminhos(app), '', 'cancelar')).toBe('/entrar?google=cancelado');
  });
});
