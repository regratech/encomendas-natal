/**
 * Vários buffets, F0 (27/10/2026): dois buffets na memória com os MESMOS ids, nomes e números de pedido. Cada endereço
 * só vê o que é dele em todos os métodos dos repositórios (o laço sai do mapa dos métodos: método novo entra sozinho),
 * os cabeçalhos forjados não valem em produção, endereço desconhecido é 404, os endereços antigos são o Regra 3, os
 * arquivos ficam sempre em `b/<buffet>/`, versão, vitrine guardada, sessões e contador são de cada buffet, e os cookies
 * continuam sem `Domain=`.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { criarAcessoNoBuffet, criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarApp } from './app';
import { criarArmazenamento } from './armazenamento';
import { caminhoDaChave } from './armazenamento-supabase';
import { criarBancoSupabase, criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, criarCatalogoSupabase, HOSTS_PRINCIPAIS_PADRAO, lerHostsPrincipais, REGRA_3, type CatalogoDeBuffets } from './buffets';
import { CHAVES_DE_QUEM_PEDE, chavesPrevistas, METODOS_PREVISTOS } from './chaves-dos-metodos';
import { criarFonteSemEstado, type FonteDeDados } from './fonte-de-dados';
import { cacheDoFreteNoBanco, limiteDoFreteNoBanco } from './frete';
import { criarMembrosNaMemoria } from './membros';
import { cookieDaSessao, criarCofreSupabase } from './sessoes';

const OUTRO = '00000000-0000-4000-8000-0000000000b2';
const PARADO = '00000000-0000-4000-8000-0000000000c3';
const BUFFETS = [
  { id: REGRA_3, subdominio: 'regra3' },
  { id: OUTRO, subdominio: 'outro' },
  { id: PARADO, subdominio: 'parado', situacao: 'suspenso' as const },
];
const DESENVOLVIMENTO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'test', BUFFET_PELO_PEDIDO: '1' });
const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production', BUFFET_PELO_PEDIDO: '1' });
const opcoesDaFonte = { esperar: async () => undefined, avisar: () => undefined };

function montar(configuracao = PRODUCAO, catalogo: CatalogoDeBuffets = criarCatalogoNaMemoria(BUFFETS), agora?: () => number) {
  const bancos = criarBancosNaMemoria();
  const fonte = criarFonteSemEstado(bancos, opcoesDaFonte);
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  // F1: o outro buffet tem o administrador DELE (o mesmo e-mail, outra conta do Auth)
  const membros = criarMembrosNaMemoria();
  const pronto = criarAcessoNoBuffet(falsa, membros, OUTRO, { email: ACESSO_ADM.email, senha: ACESSO_ADM.senha });
  const app = criarApp(fonte, { autenticacao: falsa.servico, membros, buffets: { catalogo, configuracao }, ...(agora && { agora }) });
  /** O app visto de um endereço (como o navegador naquele endereço). */
  const noHost = (host: string) => ({ request: (e: string, o?: RequestInit) => app.request(`http://${host}${e}`, o) });
  return { app, bancos, fonte, noHost, pronto };
}

const versaoEm = async (a: { request: (e: string, o?: RequestInit) => Response | Promise<Response> }, cabecalhos: Record<string, string> = {}) => {
  const r = await a.request('/api/versao', { headers: cabecalhos });
  return { status: r.status, corpo: (await r.json()) as { versao?: number; erro?: string } };
};

/** Roda uma tarefa nos repositórios de um buffet (as chaves que ela usa, lidas antes). */
async function noBuffet<T>(fonte: FonteDeDados, buffet: string, chaves: string[], tarefa: (repos: Repositorios) => Promise<T>) {
  const exec = fonte.abrir(buffet);
  await exec.precarregar([...CHAVES_DE_QUEM_PEDE, ...chaves]);
  return exec.executar((repos) => tarefa(repos));
}

/** Tudo o que um `Storage` guarda (para conferir que nada mudou). */
function fotografia(armazenamento: Storage): Record<string, string | null> {
  const tudo: Record<string, string | null> = {};
  for (let i = 0; i < armazenamento.length; i++) {
    const chave = armazenamento.key(i)!;
    tudo[chave] = armazenamento.getItem(chave);
  }
  return tudo;
}

describe('o buffet de cada pedido vem do endereço', () => {
  it('os endereços antigos (o da Vercel e o computador) são endereços principais: a raiz sem buffet, o Regra 3 em /regra3', async () => {
    const { noHost, bancos } = montar();
    const doRegra3 = await bancos.doBuffet(REGRA_3).versaoGeral();
    expect(doRegra3).not.toBe(0);
    for (const host of ['encomendas-natal.vercel.app', 'localhost', 'localhost:4330', '127.0.0.1:4330', '[::1]:4330']) {
      expect(await versaoEm(noHost(host)), host).toEqual({ status: 200, corpo: { versao: 0 } });
      const r = await noHost(host).request('/regra3/api/versao');
      expect(((await r.json()) as { versao: number }).versao, host).toBe(doRegra3);
    }
    expect((await versaoEm(noHost('regra3.exemplo.test'))).corpo.versao).toBe(doRegra3);
    expect([...lerHostsPrincipais(HOSTS_PRINCIPAIS_PADRAO)]).toEqual(['encomendas-natal.vercel.app', 'menu.festasalva.com.br', 'localhost', '127.0.0.1', '[::1]']);
  });

  it('endereço desconhecido, subdomínio que não existe ou nome inválido: 404; buffet suspenso: 423 (F4)', async () => {
    const { noHost } = montar();
    for (const host of ['outro-site.com', 'naoexiste.exemplo.test', 'a.b.exemplo.test', 'regra3.exemplo.test.outro-site.com']) {
      const { status, corpo } = await versaoEm(noHost(host));
      expect(status, host).toBe(404);
      expect(corpo.erro).toBe('Endereço não encontrado');
    }
    const parado = await versaoEm(noHost('parado.exemplo.test'));
    expect(parado.status).toBe(423);
    expect(parado.corpo.erro).toBe('Este buffet está indisponível no momento.');
    // e nenhuma rota responde sem o buffet
    expect((await noHost('outro-site.com').request('/api/sessao')).status).toBe(404);
    expect((await noHost('outro-site.com').request('/api/repositorio', { method: 'POST', body: '{}' })).status).toBe(404);
    // o próprio domínio principal é endereço principal (04/11/2026): a raiz sem buffet
    expect(await versaoEm(noHost('exemplo.test'))).toEqual({ status: 200, corpo: { versao: 0 } });
  });

  it('em produção os cabeçalhos e o ?buffet= forjados não valem; o x-forwarded-host só vale na Vercel', async () => {
    const { noHost, fonte } = montar(PRODUCAO);
    expect((await versaoEm(noHost('outro-site.com'), { 'X-Buffet': 'regra3' })).status).toBe(404);
    expect((await noHost('outro-site.com').request('/api/versao?buffet=regra3')).status).toBe(404);
    expect((await versaoEm(noHost('outro-site.com'), { 'X-Forwarded-Host': 'regra3.exemplo.test' })).status).toBe(404);
    // no endereço de um buffet, o cabeçalho e o ?buffet= não levam a outro
    await noBuffet(fonte, OUTRO, ['encomendas:veiculos'], (r) => r.veiculos.salvar({ id: 'v1', nome: 'Do outro', placa: 'AAA1A11' } as never));
    expect(await fonte.versao(OUTRO)).not.toBe(await fonte.versao(REGRA_3));
    expect((await versaoEm(noHost('outro.exemplo.test'), { 'X-Buffet': 'regra3' })).corpo.versao).toBe(await fonte.versao(OUTRO));
    expect(((await (await noHost('outro.exemplo.test').request('/api/versao?buffet=regra3')).json()) as { versao: number }).versao).toBe(await fonte.versao(OUTRO));

    const naVercel = montar({ ...PRODUCAO, naVercel: true });
    expect((await versaoEm(naVercel.noHost('qualquer.vercel.internal'), { 'X-Forwarded-Host': 'outro.exemplo.test' })).status).toBe(200);
    expect((await versaoEm(naVercel.noHost('regra3.exemplo.test'), { 'X-Forwarded-Host': 'outro-site.com' })).status).toBe(404);

    // a configuração: o atalho só existe fora de produção e com a variável ligada
    expect(configuracaoDosEnderecos({ BUFFET_PELO_PEDIDO: '1', VERCEL: '1' }).buffetPeloPedido).toBe(false);
    expect(configuracaoDosEnderecos({ BUFFET_PELO_PEDIDO: '1', VERCEL_ENV: 'preview' }).buffetPeloPedido).toBe(false);
    expect(configuracaoDosEnderecos({ BUFFET_PELO_PEDIDO: '1', NODE_ENV: 'production' }).buffetPeloPedido).toBe(false);
    expect(configuracaoDosEnderecos({ NODE_ENV: 'test' }).buffetPeloPedido).toBe(false);
    expect(configuracaoDosEnderecos({ BUFFET_PELO_PEDIDO: '1', NODE_ENV: 'test' }).buffetPeloPedido).toBe(true);
  });

  it('no desenvolvimento, com BUFFET_PELO_PEDIDO=1, o ?buffet= e o X-Buffet escolhem o buffet', async () => {
    const { noHost, fonte } = montar(DESENVOLVIMENTO);
    await noBuffet(fonte, OUTRO, ['encomendas:veiculos'], (r) => r.veiculos.salvar({ id: 'v1', nome: 'Do outro', placa: 'AAA1A11' } as never));
    const versaoDoOutro = await fonte.versao(OUTRO);
    expect((await versaoEm(noHost('localhost'), { 'X-Buffet': 'outro' })).corpo.versao).toBe(versaoDoOutro);
    expect(((await (await noHost('localhost').request('/api/versao?buffet=outro')).json()) as { versao: number }).versao).toBe(versaoDoOutro);
    expect((await versaoEm(noHost('localhost'))).corpo.versao).toBe(0);
    expect((await versaoEm(noHost('localhost'), { 'X-Buffet': 'naoexiste' })).status).toBe(404);
  });

  it('só no servidor do computador, qualquer endereço é principal (o celular no mesmo Wi-Fi)', async () => {
    expect((await versaoEm(montar(PRODUCAO).noHost('192.168.0.10:4330'))).status).toBe(404);
    const { noHost, fonte } = montar({ ...PRODUCAO, qualquerEnderecoEhPrincipal: true });
    expect(await versaoEm(noHost('192.168.0.10:4330'))).toEqual({ status: 200, corpo: { versao: 0 } });
    expect(((await (await noHost('192.168.0.10:4330').request('/regra3/api/versao')).json()) as { versao: number }).versao).toBe(await fonte.versao(REGRA_3));
    expect((await versaoEm(noHost('naoexiste.exemplo.test'))).status).toBe(404);
  });

  it('cada instância guarda o buffet achado por 30 s', async () => {
    let perguntas = 0;
    const base = criarCatalogoNaMemoria(BUFFETS);
    const catalogo: CatalogoDeBuffets = { porSubdominio: (n) => (perguntas++, base.porSubdominio(n)) };
    let agora = 1_000_000;
    const { noHost } = montar(PRODUCAO, catalogo, () => agora);
    await versaoEm(noHost('outro.exemplo.test'));
    await versaoEm(noHost('outro.exemplo.test'));
    expect(perguntas).toBe(1);
    agora += 31_000;
    await versaoEm(noHost('outro.exemplo.test'));
    expect(perguntas).toBe(2);
  });

  it('o catálogo no banco procura o endereço ativo e a situação do buffet', async () => {
    const filtros: [string, string][] = [];
    const consulta = {
      select: (colunas: string) => (expect(colunas).toContain('buffets(situacao)'), consulta),
      eq: (c: string, v: string) => (filtros.push([c, v]), consulta),
      maybeSingle: async () => ({ data: { subdominio: 'outro', buffet_id: OUTRO, buffets: { situacao: 'ativo' } }, error: null }),
    };
    const catalogo = criarCatalogoSupabase({ from: (t: string) => (expect(t).toBe('enderecos_dos_buffets'), consulta) } as unknown as SupabaseClient);
    expect(await catalogo.porSubdominio('outro')).toEqual({ id: OUTRO, subdominio: 'outro', situacao: 'ativo' });
    expect(filtros).toEqual([
      ['subdominio', 'outro'],
      ['situacao', 'ativo'],
    ]);
  });
});

describe('dois buffets com os mesmos ids, nomes e números', () => {
  it('pela API: cada endereço vê só os seus dados, a sua versão e as suas sessões; os cookies continuam sem Domain', async () => {
    const { noHost, pronto } = montar();
    await pronto;
    const a = navegador(noHost('regra3.exemplo.test'));
    const b = navegador(noHost('outro.exemplo.test'));
    const entradaA = await a.entrarComoAdm();
    expect(entradaA.status).toBe(200);
    expect(entradaA.headers.getSetCookie().length).toBeGreaterThan(0);
    for (const linha of entradaA.headers.getSetCookie()) expect(linha).not.toMatch(/domain=/i);
    expect((await b.entrarComoAdm()).status).toBe(200);

    await resultado(a.chamar('veiculos', 'salvar', { id: 'v1', nome: 'Fiorino do Regra 3', placa: 'AAA1A11' }));
    const versaoDeB = (await versaoEm(noHost('outro.exemplo.test'))).corpo.versao;
    await resultado(b.chamar('veiculos', 'salvar', { id: 'v1', nome: 'Fiorino do outro', placa: 'AAA1A11' }));
    expect((await versaoEm(noHost('outro.exemplo.test'))).corpo.versao).not.toBe(versaoDeB);
    const versaoDeA = (await versaoEm(noHost('regra3.exemplo.test'))).corpo.versao;
    await resultado(b.chamar('veiculos', 'salvar', { id: 'v2', nome: 'Outro carro', placa: 'BBB2B22' }));
    // gravar em B não muda a versão de A (as telas de A não releem por causa de B)
    expect((await versaoEm(noHost('regra3.exemplo.test'))).corpo.versao).toBe(versaoDeA);

    expect((await resultado<{ nome: string }[]>(a.chamar('veiculos', 'listar'))).map((v) => v.nome)).toEqual(['Fiorino do Regra 3']);
    expect((await resultado<{ nome: string }[]>(b.chamar('veiculos', 'listar'))).map((v) => v.nome).sort()).toEqual(['Fiorino do outro', 'Outro carro']);

    // o cookie do Regra 3 levado ao endereço do outro buffet não abre nada (o cofre das sessões é de cada buffet)
    const cookie = `${cookieDaSessao('adm')}=${a.cookies.get(cookieDaSessao('adm'))}`;
    const comCookie = (host: string) => Promise.resolve(noHost(host).request('/api/sessao', { headers: { Cookie: cookie } })).then((r) => r.json() as Promise<{ adm: boolean }>);
    expect((await comCookie('regra3.exemplo.test')).adm).toBe(true);
    expect((await comCookie('outro.exemplo.test')).adm).toBe(false);
    // sair no outro buffet não derruba a sessão do Regra 3
    await b.sair('adm');
    expect((await comCookie('regra3.exemplo.test')).adm).toBe(true);
  });

  it('o número dos pedidos é de cada buffet: o Regra 3 continua do número dele, o outro começa do primeiro número dele', async () => {
    const { bancos, fonte } = montar();
    bancos.armazenamentoDe(REGRA_3).setItem('encomendas:pedidos', JSON.stringify([{ id: 'p-antigo', numero: 5410, contaId: 'c1', itens: [], subtotal: 0, total: 0, criadoEm: '2026-10-01T10:00:00.000Z' }]));
    const novo = { contaId: 'c1', itens: [], subtotal: 0, total: 0, formaDePagamento: 'dinheiro' } as never;
    const criar = (buffet: string) => noBuffet(fonte, buffet, chavesPrevistas('pedidos', 'criar', [novo]), (r) => r.pedidos.criar(novo)).then((p) => p.numero);
    expect(await criar(REGRA_3)).toBe(5411);
    // o piso de cada buffet vem do banco (`buffets.primeiro_numero_do_pedido`; o padrão da coluna é 1), não o 5400 de todos
    expect(await criar(OUTRO)).toBe(1);
    expect(await criar(OUTRO)).toBe(2);
    expect(await criar(REGRA_3)).toBe(5412);
    expect(await bancos.doBuffet(REGRA_3).proximoNumeroDoPedido(0)).toBe(5413);
    expect(await bancos.doBuffet(OUTRO).proximoNumeroDoPedido(0)).toBe(3);
  });

  it('a vitrine guardada (lembrança) é de cada buffet', async () => {
    const { fonte } = montar();
    const calcularCom = (marca: string) => async () => marca;
    expect(await fonte.lembrar!(REGRA_3, 'vitrine', [], calcularCom('do Regra 3'))).toBe('do Regra 3');
    expect(await fonte.lembrar!(OUTRO, 'vitrine', [], calcularCom('do outro'))).toBe('do outro');
    // guardadas: voltam sem calcular, cada uma a sua
    expect(await fonte.lembrar!(REGRA_3, 'vitrine', [], calcularCom('errado'))).toBe('do Regra 3');
    expect(await fonte.lembrar!(OUTRO, 'vitrine', [], calcularCom('errado'))).toBe('do outro');
  });

  it('todo método dos repositórios, em cada buffet, nunca vê nem muda os dados do outro', async () => {
    const forma = criarRepositoriosLocais(criarArmazenamento()) as unknown as Record<string, Record<string, unknown>>;
    const metodos = Object.entries(forma).flatMap(([g, o]) =>
      Object.entries(o)
        .filter(([, f]) => typeof f === 'function')
        .map(([m]) => `${g}.${m}`),
    );
    expect(metodos.length).toBeGreaterThan(50);
    expect(metodos.filter((m) => !METODOS_PREVISTOS.includes(m))).toEqual([]);

    const { bancos, fonte } = montar();
    /** Os mesmos ids nos dois buffets; os nomes levam a marca do buffet. */
    const semear = async (buffet: string, marca: string) => {
      const arm = bancos.armazenamentoDe(buffet);
      const registro = (extra: Record<string, unknown> = {}) => [{ id: 'mesmo-id', nome: `Nome ${marca}`, ...extra }];
      arm.setItem('encomendas:fornecedores', JSON.stringify(registro()));
      arm.setItem('encomendas:embalagens', JSON.stringify(registro()));
      arm.setItem('encomendas:equipe', JSON.stringify(registro({ login: `${marca}@ex.com`, perfil: 'entregador', ativo: true })));
      arm.setItem('encomendas:entregadores', JSON.stringify(registro({ contaId: 'mesmo-id', ativo: true })));
      arm.setItem('encomendas:configuracao', JSON.stringify({ nomeDoBuffet: `Buffet ${marca}` }));
      await noBuffet(fonte, buffet, ['encomendas:veiculos'], (r) => r.veiculos.salvar({ id: 'mesmo-id', nome: `Carro ${marca}`, placa: 'AAA1A11' } as never));
      await noBuffet(fonte, buffet, ['encomendas:contas'], (r) => r.contas.criar({ nome: `Cliente ${marca}`, sobrenome: 'Igual', email: 'igual@ex.com', senha: 'segredo9' }));
      const novo = { contaId: 'mesmo-id', itens: [], subtotal: 0, total: 0, formaDePagamento: 'dinheiro', observacoes: `Pedido ${marca}` } as never;
      await noBuffet(fonte, buffet, chavesPrevistas('pedidos', 'criar', [novo]), (r) => r.pedidos.criar(novo));
    };
    await semear(REGRA_3, 'MARCA-DO-REGRA-3');
    await semear(OUTRO, 'MARCA-DO-OUTRO');

    for (const [buffet, outro, marcaDoOutro] of [
      [REGRA_3, OUTRO, 'MARCA-DO-OUTRO'],
      [OUTRO, REGRA_3, 'MARCA-DO-REGRA-3'],
    ] as const) {
      const antesDoOutro = fotografia(bancos.armazenamentoDe(outro));
      const versaoDoOutro = await bancos.doBuffet(outro).versaoGeral();
      for (const nome of metodos) {
        const [grupo, metodo] = nome.split('.');
        for (const args of [[], ['mesmo-id'], ['mesmo-id', 'mesmo-id'], [{ id: 'mesmo-id' }]]) {
          let visto: unknown;
          try {
            visto = await noBuffet(fonte, buffet, chavesPrevistas(grupo, metodo, args), async (r) =>
              (r as unknown as Record<string, Record<string, (...a: unknown[]) => unknown>>)[grupo][metodo](...args),
            );
          } catch (erro) {
            visto = erro instanceof Error ? erro.message : erro;
          }
          expect(JSON.stringify(visto) ?? '', `${nome}(${JSON.stringify(args)}) em ${buffet}`).not.toContain(marcaDoOutro);
        }
      }
      expect(fotografia(bancos.armazenamentoDe(outro)), `o outro buffet mudou rodando em ${buffet}`).toEqual(antesDoOutro);
      expect(await bancos.doBuffet(outro).versaoGeral()).toBe(versaoDoOutro);
    }
  }, 120_000);
});

describe('o banco de verdade por buffet (cliente do Supabase de mentira)', () => {
  /** Anota cada chamada: rpc (args), tabelas (filtros e gravações) e caminhos do Storage. */
  function clienteFalso(existentes: Set<string> = new Set()) {
    const rpcs: { funcao: string; args: Record<string, unknown> }[] = [];
    const caminhos: { acao: string; caminho: string }[] = [];
    const filtros: { tabela: string; coluna: string; valor: unknown }[] = [];
    const gravacoes: { tabela: string; linha: Record<string, unknown>; opcoes?: { onConflict?: string } }[] = [];
    const naoAchou = { message: 'Object not found', status: 404 };
    const storage = {
      from: () => ({
        download: async (c: string) => (caminhos.push({ acao: 'baixar', caminho: c }), existentes.has(c) ? { data: new Blob(['x'], { type: 'image/png' }), error: null } : { data: null, error: naoAchou }),
        upload: async (c: string) => (caminhos.push({ acao: 'enviar', caminho: c }), { error: null }),
        remove: async (cs: string[]) => (cs.forEach((c) => caminhos.push({ acao: 'apagar', caminho: c })), { error: null }),
        createSignedUrl: async (c: string) => (caminhos.push({ acao: 'endereco', caminho: c }), existentes.has(c) ? { data: { signedUrl: `https://assinado/${c}` }, error: null } : { data: null, error: naoAchou }),
        createSignedUploadUrl: async (c: string) => (caminhos.push({ acao: 'envio', caminho: c }), { data: { signedUrl: `https://envio/${c}` }, error: null }),
      }),
    };
    const from = (tabela: string) => {
      const q = {
        select: () => q,
        eq: (coluna: string, valor: unknown) => (filtros.push({ tabela, coluna, valor }), q),
        in: () => Promise.resolve({ data: [], error: null }),
        gt: () => q,
        maybeSingle: async () => ({ data: null, error: null }),
        upsert: async (linha: Record<string, unknown>, opcoes?: { onConflict?: string }) => (gravacoes.push({ tabela, linha, opcoes }), { error: null }),
      };
      return q;
    };
    const rpc = async (funcao: string, args: Record<string, unknown>) => {
      rpcs.push({ funcao, args });
      return { data: funcao === 'ler_chaves' ? {} : funcao === 'gravar_chaves' ? { geral: 1, versoes: {} } : funcao === 'ler_sessoes_das_abas' ? [] : 1, error: null };
    };
    return { cliente: { rpc, from, storage } as unknown as SupabaseClient, rpcs, caminhos, filtros, gravacoes };
  }

  it('toda função do banco leva o buffet; tabelas lidas e gravadas pelo buffet; buffet vazio ou inventado é recusado', async () => {
    const f = clienteFalso();
    const banco = criarBancoSupabase(f.cliente).doBuffet(OUTRO);
    await banco.ler(['encomendas:pedidos']);
    await banco.gravar([{ operacao: 'valor', chave: 'encomendas:configuracao', valor: '{}' }], { 'encomendas:configuracao': 0 });
    await banco.versaoGeral();
    await banco.subirVersaoGeral();
    await banco.proximoNumeroDoPedido(5400);
    await banco.versoesDe(['encomendas:pedidos']);
    await banco.lerLembranca('vitrine');
    await banco.gravarLembranca('vitrine', {}, []);
    const cofre = criarCofreSupabase(f.cliente).doBuffet(OUTRO);
    await cofre.ler(['k']);
    await cofre.guardar('k', { tipo: 'adm', tokens: { tokenDeAcesso: 'a', tokenDeRenovacao: 'r' }, lembrar: true, expiraEm: Date.now() + 1000 });
    await cofre.trocar('k', 1, { tokenDeAcesso: 'a', tokenDeRenovacao: 'r' });
    await cofre.apagar('k');
    const cache = cacheDoFreteNoBanco(f.cliente, OUTRO);
    await cache.ler('ida:x');
    await cache.gravar('ida:x', 1, 1000);
    await limiteDoFreteNoBanco(f.cliente, OUTRO).cabe('conta');

    expect(f.rpcs.map((r) => r.funcao).sort()).toEqual(
      ['apagar_sessao_da_aba', 'gravar_chaves', 'guardar_sessao_da_aba', 'ler_chaves', 'ler_sessoes_das_abas', 'proximo_numero', 'registrar_consulta_do_frete', 'subir_versao_geral', 'trocar_tokens_da_aba', 'versao_geral'].sort(),
    );
    for (const r of f.rpcs) expect(r.args.p_buffet, r.funcao).toBe(OUTRO);
    for (const tabela of new Set(f.filtros.map((x) => x.tabela))) expect(f.filtros.some((x) => x.tabela === tabela && x.coluna === 'buffet_id' && x.valor === OUTRO), tabela).toBe(true);
    for (const g of f.gravacoes) {
      expect(g.linha.buffet_id, g.tabela).toBe(OUTRO);
      expect(g.opcoes?.onConflict?.startsWith('buffet_id,'), g.tabela).toBe(true);
    }

    for (const ruim of ['', 'regra3', 'x; drop table pedidos', undefined as unknown as string]) {
      expect(() => criarBancoSupabase(f.cliente).doBuffet(ruim)).toThrow(/Buffet inválido/);
      expect(() => criarCofreSupabase(f.cliente).doBuffet(ruim)).toThrow(/Buffet inválido/);
      expect(() => cacheDoFreteNoBanco(f.cliente, ruim)).toThrow(/Buffet inválido/);
      expect(() => criarFonteSemEstado(criarBancoSupabase(f.cliente)).abrir(ruim)).toThrow(/Buffet inválido/);
    }
  });

  it('os arquivos de cada buffet ficam sempre em b/<buffet>/; só o Regra 3 lê (e apaga) também o caminho antigo', async () => {
    const chave = 'encomendas:midia:m1';
    const antigo = caminhoDaChave(chave);
    const f = clienteFalso(new Set([antigo]));
    const outro = criarBancoSupabase(f.cliente).doBuffet(OUTRO);
    expect(await outro.baixarArquivo(chave)).toBeNull(); // o arquivo antigo (do Regra 3) não aparece para outro buffet
    expect(await outro.enderecoDoArquivo!(chave, 60)).toBeUndefined();
    await outro.enviarArquivo(chave, { bytes: new Uint8Array([1]), tipo: 'image/png' });
    await outro.apagarArquivos([chave, 'encomendas:comprovante:p1']);
    await outro.enderecoDeEnvio!('encomendas:envio:e1', 'image/png');
    for (const c of f.caminhos) expect(c.caminho.startsWith(`b/${OUTRO}/`), `${c.acao} ${c.caminho}`).toBe(true);

    const g = clienteFalso(new Set([antigo]));
    const regra3 = criarBancoSupabase(g.cliente).doBuffet(REGRA_3);
    expect(await regra3.baixarArquivo(chave)).not.toBeNull(); // ainda não copiado: vem do caminho antigo
    expect(await regra3.enderecoDoArquivo!(chave, 60)).toBe(`https://assinado/${antigo}`);
    await regra3.enviarArquivo(chave, { bytes: new Uint8Array([1]), tipo: 'image/png' });
    await regra3.apagarArquivos([chave]);
    expect(g.caminhos).toEqual([
      { acao: 'baixar', caminho: `b/${REGRA_3}/encomendas/midia/m1` },
      { acao: 'baixar', caminho: antigo },
      { acao: 'endereco', caminho: `b/${REGRA_3}/encomendas/midia/m1` },
      { acao: 'endereco', caminho: antigo },
      { acao: 'enviar', caminho: `b/${REGRA_3}/encomendas/midia/m1` },
      { acao: 'apagar', caminho: `b/${REGRA_3}/encomendas/midia/m1` },
      { acao: 'apagar', caminho: antigo },
    ]);
    // já copiado: só o caminho novo
    const h = clienteFalso(new Set([`b/${REGRA_3}/encomendas/midia/m1`]));
    expect(await criarBancoSupabase(h.cliente).doBuffet(REGRA_3).baixarArquivo(chave)).not.toBeNull();
    expect(h.caminhos).toEqual([{ acao: 'baixar', caminho: `b/${REGRA_3}/encomendas/midia/m1` }]);
  });
});
