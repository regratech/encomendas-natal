/**
 * O nome e o link (pedido da dona de 06/11/2026): o administrador do buffet muda o nome em Configurações e o link
 * (menu.festasalva.com.br/<nome>) muda junto, com a mesma regra da criação. O link antigo continua levando ao novo por
 * 5 dias (a API dele segue e as sessões vão junto); depois fica livre. Voltar ao nome de antes pode; outro buffet não
 * pega um endereço ainda nos dias dele. O Regra 3 fica sempre em /regra3. A ficha de "Outros buffets" segue a mesma
 * regra, e apagar um buffet de vez tira também os endereços antigos dele.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { CABECALHO_DA_ABA, CABECALHO_DA_AREA } from '@/dominio/destinos';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegadorComCaminhos } from '../testes/navegador';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, criarCatalogoSupabase, PRAZO_DO_ENDERECO_ANTIGO_EM_DIAS, REGRA_3 } from './buffets';
import { garantirUsuario } from './contas-de-acesso';
import { criarFonteSemEstado } from './fonte-de-dados';
import { caminhoDosCookies, enderecoDaLoja } from './sessoes';
import type { Context } from 'hono';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria } from './membros';
import { MENSAGEM_SUBDOMINIO_EM_USO, MENSAGEM_SUBDOMINIO_RESERVADO, criarRegistroDaPlataformaNaMemoria } from './plataforma';

const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b1';
const SEGREDO = new Uint8Array(32).fill(7);
const HOST = 'http://menu.festasalva.com.br';
const ANA = { email: 'ana@a.com', senha: 'senha-ana1' };
const BIA = { email: 'bia@b.com', senha: 'senha-bia1' };
const DONA = { email: 'dona@regra3.com', senha: 'senha-dona1' };
const DIA = 24 * 60 * 60 * 1000;

async function montar() {
  let relogio = Date.parse('2026-11-06T12:00:00Z');
  const agora = () => relogio;
  const bancos = criarBancosNaMemoria();
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  const falsa = criarAutenticacaoFalsa({ agora });
  const membros = criarMembrosNaMemoria();
  const administradores = criarAdministradoresNaMemoria();
  const catalogo = criarCatalogoNaMemoria(
    [
      { id: REGRA_3, subdominio: 'regra3', nome: 'Regra 3' },
      { id: A, subdominio: 'buffet-a', nome: 'Buffet A' },
      { id: B, subdominio: 'buffet-b', nome: 'Buffet B' },
    ],
    agora,
  );
  const registro = criarRegistroDaPlataformaNaMemoria(agora);
  const app = criarApp(fonte, {
    autenticacao: falsa.servico,
    agora,
    membros,
    administradoresDaPlataforma: administradores,
    buffets: { catalogo, configuracao: configuracaoDosEnderecos({ NODE_ENV: 'production' }) },
    registroDaPlataforma: registro,
    segredoDosCookies: SEGREDO,
  });
  const adm = async (buffetId: string, p: { email: string; senha: string }, nome: string) =>
    (await garantirUsuario(falsa.servico, { email: p.email, papel: 'adm', ativo: true, nome }, { senha: p.senha, buffet: { id: buffetId, membros } })).usuario;
  await adm(A, ANA, 'Ana');
  await adm(B, BIA, 'Bia');
  administradores.incluir((await adm(REGRA_3, DONA, 'Dona')).id);
  const novo = () => navegadorComCaminhos({ request: (e: string, o?: RequestInit) => app.request(e.startsWith('/') ? `${HOST}${e}` : e, o) });
  return { novo, catalogo, registro, passar: (ms: number) => (relogio += ms) };
}

type Nav = ReturnType<typeof navegadorComCaminhos>;
const naAba = (extra: Record<string, string> = {}) => ({ [CABECALHO_DA_ABA]: 'aba-1', [CABECALHO_DA_AREA]: 'adm', ...extra });
const postar = (n: Nav, endereco: string, dados: unknown = {}, metodo = 'POST') =>
  n.buscar(endereco, { method: metodo, headers: naAba({ 'Content-Type': 'application/json' }), body: JSON.stringify(dados) });
const ler = async (n: Nav, endereco: string, extra: Record<string, string> = {}) => {
  const r = await n.buscar(endereco, { headers: naAba(extra) });
  return { status: r.status, corpo: (await r.json()) as Record<string, unknown> };
};
const sessao = async (n: Nav, loja: string, area = 'adm') => (await ler(n, `/${loja}/api/sessao`, { [CABECALHO_DA_AREA]: area })).corpo;

async function anaEmA(m: Awaited<ReturnType<typeof montar>>) {
  const n = m.novo();
  expect((await postar(n, '/buffet-a/api/sessao/adm', ANA)).status).toBe(200);
  expect((await sessao(n, 'buffet-a')).adm).toBe(true);
  return n;
}

describe('o administrador muda o nome e o link muda junto', () => {
  it('a confirmação mostra o link novo; salvo, a tela vai para o link novo ainda dentro (as sessões vão junto)', async () => {
    const m = await montar();
    const n = await anaEmA(m);
    expect((await ler(n, '/buffet-a/api/buffet/link?nome=Buffet%20A')).corpo).toEqual({ muda: false });
    expect((await ler(n, '/buffet-a/api/buffet/link?nome=Casa%20da%20Ana')).corpo).toEqual({ muda: true, endereco: `${HOST}/casa-da-ana` });

    const r = await postar(n, '/buffet-a/api/buffet/nome', { nome: 'Casa da Ana' });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ir: '/casa-da-ana' });
    // o mesmo código da sessão no caminho novo: ninguém entra de novo
    expect(n.cookieEm('/casa-da-ana/api', 'ens_adm_aba-1')).toBe(n.cookieEm('/buffet-a/api', 'ens_adm_aba-1'));
    const noNovo = await sessao(n, 'casa-da-ana');
    expect(noNovo).toMatchObject({ adm: true, enderecoDaVitrine: `${HOST}/casa-da-ana` });
    expect(noNovo.enderecoNovo).toBeUndefined();
    // o nome no cadastro (o oficial, que a leitura de Configurações traz); o nome do PIX do Pagamento não muda (09/11/2026)
    expect((await m.catalogo.porId(A))).toMatchObject({ nome: 'Casa da Ana', subdominios: ['casa-da-ana'] });
    const config = await postar(n, '/casa-da-ana/api/repositorio', { grupo: 'configuracao', metodo: 'obter', args: [] });
    const lida = ((await config.json()) as { resultado: { nomeDoBuffet?: string; nomeOficial?: string } }).resultado;
    expect(lida.nomeOficial).toBe('Casa da Ana');
    expect(lida.nomeDoBuffet ?? '').toBe('');
  });

  it('o link antigo continua: a API é do mesmo buffet e a sessão diz o endereço novo (e leva as sessões, a do cliente também)', async () => {
    const m = await montar();
    const cliente = m.novo();
    const nova = await postar(cliente, '/buffet-a/api/sessao/cliente/nova', { nome: 'Cléo', sobrenome: 'Silva', email: 'cleo@c.com', senha: 'senha-cleo1' });
    expect(nova.status).toBe(200);
    const n = await anaEmA(m);
    expect((await postar(n, '/buffet-a/api/buffet/nome', { nome: 'Casa da Ana' })).status).toBe(200);

    expect((await ler(m.novo(), '/buffet-a/api/versao')).status).toBe(200);
    const pelaVelha = await sessao(cliente, 'buffet-a', 'cliente');
    expect(pelaVelha.enderecoNovo).toBe('/casa-da-ana');
    expect(pelaVelha.cliente).toMatchObject({ email: 'cleo@c.com' });
    expect((await sessao(cliente, 'casa-da-ana', 'cliente')).cliente).toMatchObject({ email: 'cleo@c.com' });
    // quem nunca entrou também é levado (sem sessão nenhuma)
    expect((await sessao(m.novo(), 'buffet-a', 'cliente')).enderecoNovo).toBe('/casa-da-ana');
  });

  it('só as letras maiúsculas mudam: o link fica e não há endereço antigo', async () => {
    const m = await montar();
    const n = await anaEmA(m);
    expect((await ler(n, '/buffet-a/api/buffet/link?nome=BUFFET%20a')).corpo).toEqual({ muda: false });
    const r = await postar(n, '/buffet-a/api/buffet/nome', { nome: 'BUFFET a' });
    expect(await r.json()).toEqual({});
    expect(await m.catalogo.porId(A)).toMatchObject({ nome: 'BUFFET a', subdominios: ['buffet-a'] });
    expect((await sessao(n, 'buffet-a')).enderecoNovo).toBeUndefined();
  });

  it('o endereço de outro buffet e o reservado: recusados com as mensagens da criação; nada muda', async () => {
    const m = await montar();
    const n = await anaEmA(m);
    expect((await ler(n, '/buffet-a/api/buffet/link?nome=Buffet%20B')).corpo).toEqual({ muda: false, erro: MENSAGEM_SUBDOMINIO_EM_USO });
    const r = await postar(n, '/buffet-a/api/buffet/nome', { nome: 'Buffet B' });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { erro: string }).erro).toBe(MENSAGEM_SUBDOMINIO_EM_USO);
    expect(((await (await postar(n, '/buffet-a/api/buffet/nome', { nome: 'Sacola' })).json()) as { erro: string }).erro).toBe(MENSAGEM_SUBDOMINIO_RESERVADO);
    expect(await m.catalogo.porId(A)).toMatchObject({ nome: 'Buffet A', subdominios: ['buffet-a'] });
  });

  it(`o endereço antigo fica ${PRAZO_DO_ENDERECO_ANTIGO_EM_DIAS} dias com o buffet; depois some e fica livre para outro`, async () => {
    const m = await montar();
    const n = await anaEmA(m);
    expect((await postar(n, '/buffet-a/api/buffet/nome', { nome: 'Casa da Ana' })).status).toBe(200);
    const bia = m.novo();
    expect((await postar(bia, '/buffet-b/api/sessao/adm', BIA)).status).toBe(200);
    expect(((await (await postar(bia, '/buffet-b/api/buffet/nome', { nome: 'Buffet A' })).json()) as { erro: string }).erro).toBe(MENSAGEM_SUBDOMINIO_EM_USO);
    expect(await m.catalogo.subdominioEmUso('buffet-a')).toBe(true);

    m.passar(PRAZO_DO_ENDERECO_ANTIGO_EM_DIAS * DIA + 1);
    expect((await ler(m.novo(), '/buffet-a/api/versao')).status).toBe(404);
    expect(await m.catalogo.subdominioEmUso('buffet-a')).toBe(false);
    const bia2 = m.novo();
    expect((await postar(bia2, '/buffet-b/api/sessao/adm', BIA)).status).toBe(200);
    expect(await (await postar(bia2, '/buffet-b/api/buffet/nome', { nome: 'Buffet A' })).json()).toEqual({ ir: '/buffet-a' });
    expect((await m.catalogo.porSubdominio('buffet-a'))?.id).toBe(B);
  });

  it('voltar ao nome de antes (ainda nos dias dele) pode; o outro nome vira o antigo', async () => {
    const m = await montar();
    const n = await anaEmA(m);
    expect((await postar(n, '/buffet-a/api/buffet/nome', { nome: 'Casa da Ana' })).status).toBe(200);
    expect((await ler(n, '/casa-da-ana/api/buffet/link?nome=Buffet%20A')).corpo).toEqual({ muda: true, endereco: `${HOST}/buffet-a` });
    expect(await (await postar(n, '/casa-da-ana/api/buffet/nome', { nome: 'Buffet A' })).json()).toEqual({ ir: '/buffet-a' });
    expect(await m.catalogo.porId(A)).toMatchObject({ subdominios: ['buffet-a'] });
    expect(await m.catalogo.porSubdominio('buffet-a')).toEqual({ id: A, subdominio: 'buffet-a', situacao: 'ativo' });
    expect(await m.catalogo.porSubdominio('casa-da-ana')).toEqual({ id: A, subdominio: 'buffet-a', situacao: 'ativo', enderecoAntigo: 'casa-da-ana' });
    expect((await sessao(n, 'buffet-a')).adm).toBe(true);
  });

  it('o Regra 3 fica sempre em /regra3 e com o nome oficial "Regra 3"', async () => {
    const m = await montar();
    const n = m.novo();
    expect((await postar(n, '/regra3/api/sessao/adm', DONA)).status).toBe(200);
    expect((await ler(n, '/regra3/api/buffet/link?nome=Festa%20Salva')).corpo).toEqual({ muda: false });
    expect(await (await postar(n, '/regra3/api/buffet/nome', { nome: 'Festa Salva' })).json()).toEqual({});
    expect(await m.catalogo.porId(REGRA_3)).toMatchObject({ nome: 'Regra 3', subdominios: ['regra3'] });
    const config = await postar(n, '/regra3/api/repositorio', { grupo: 'configuracao', metodo: 'obter', args: [] });
    expect(((await config.json()) as { resultado: { nomeOficial?: string } }).resultado.nomeOficial).toBe('Regra 3');
  });

  it('o nome vazio é recusado; o administrador de um buffet não muda o nome de outro', async () => {
    const m = await montar();
    const n = await anaEmA(m);
    const vazio = await postar(n, '/buffet-a/api/buffet/nome', { nome: '   ' });
    expect(vazio.status).toBe(400);
    expect(((await vazio.json()) as { erro: string }).erro).toBe('Escreva o nome do buffet.');
    expect((await postar(n, '/buffet-b/api/buffet/nome', { nome: 'Casa da Ana' })).status).toBe(401);
    expect(await m.catalogo.porId(A)).toMatchObject({ nome: 'Buffet A', subdominios: ['buffet-a'] });
    expect(await m.catalogo.porId(B)).toMatchObject({ nome: 'Buffet B', subdominios: ['buffet-b'] });
  });

  it('sem ser administrador: recusado', async () => {
    const m = await montar();
    expect((await postar(m.novo(), '/buffet-a/api/buffet/nome', { nome: 'Casa da Ana' })).status).toBe(401);
    expect((await ler(m.novo(), '/buffet-a/api/buffet/link?nome=x')).status).toBe(401);
    expect(await m.catalogo.porId(A)).toMatchObject({ nome: 'Buffet A', subdominios: ['buffet-a'] });
  });
});

describe('o "Nome do buffet" do Pagamento é só o nome do PIX (09/11/2026)', () => {
  it('salvar o Pagamento nunca muda o nome oficial nem o link; a leitura mostra o oficial, que nunca é gravado', async () => {
    const m = await montar();
    const n = await anaEmA(m);
    const lerConfig = async (loja: string, nav = n) =>
      ((await (await postar(nav, `/${loja}/api/repositorio`, { grupo: 'configuracao', metodo: 'obter', args: [] })).json()) as { resultado: Record<string, unknown> }).resultado;
    const atual = await lerConfig('buffet-a');
    expect(atual.nomeOficial).toBe('Buffet A');
    // a tela salva o que leu (com o nome oficial junto) e o nome do PIX novo
    const salvo = await postar(n, '/buffet-a/api/repositorio', { grupo: 'configuracao', metodo: 'salvar', args: [{ ...atual, nomeDoBuffet: 'Ana Souza', chavePix: 'pix@a.com' }] });
    expect(salvo.status).toBe(200);
    expect(await m.catalogo.porId(A)).toMatchObject({ nome: 'Buffet A', subdominios: ['buffet-a'] });
    expect((await sessao(n, 'buffet-a')).enderecoNovo).toBeUndefined();
    // o cliente (a vitrine) lê o nome oficial; o do PIX continua guardado à parte
    expect(await lerConfig('buffet-a', m.novo())).toMatchObject({ nomeOficial: 'Buffet A', nomeDoBuffet: 'Ana Souza' });
    // o nome oficial muda pelo cartão: a leitura acompanha, e o nome do PIX fica
    expect((await postar(n, '/buffet-a/api/buffet/nome', { nome: 'BUFFET A' })).status).toBe(200);
    expect(await lerConfig('buffet-a', m.novo())).toMatchObject({ nomeOficial: 'BUFFET A', nomeDoBuffet: 'Ana Souza' });
  });
});

describe('a troca do link falha: nada muda', () => {
  it('pelo administrador e pela ficha: o nome, o link e Configurações ficam como estavam', async () => {
    const m = await montar();
    m.catalogo.mudarEndereco = async () => {
      throw new Error('mudar_endereco_do_buffet: sem banco');
    };
    const n = await anaEmA(m);
    expect((await postar(n, '/buffet-a/api/buffet/nome', { nome: 'Casa da Ana' })).status).toBe(500);
    expect(await m.catalogo.porId(A)).toMatchObject({ nome: 'Buffet A', subdominios: ['buffet-a'] });
    const config = await postar(n, '/buffet-a/api/repositorio', { grupo: 'configuracao', metodo: 'obter', args: [] });
    expect(((await config.json()) as { resultado: { nomeDoBuffet?: string } }).resultado.nomeDoBuffet ?? '').toBe('');

    const dona = m.novo();
    expect((await postar(dona, '/regra3/api/sessao/adm', DONA)).status).toBe(200);
    expect((await postar(dona, `/regra3/api/plataforma/buffets/${B}`, { nome: 'Buffet Bela' }, 'PATCH')).status).toBe(500);
    expect(await m.catalogo.porId(B)).toMatchObject({ nome: 'Buffet B', subdominios: ['buffet-b'] });
  });
});

describe('os links que o servidor monta, pelo endereço antigo', () => {
  it('nascem no endereço de hoje do buffet (o e-mail do pedido novo, os links de senha, o retorno do Google)', () => {
    const contexto = (valores: Record<string, string>) =>
      ({ get: (k: string) => valores[k], req: { url: 'http://menu.festasalva.com.br/api/x', header: () => undefined } }) as unknown as Context;
    expect(enderecoDaLoja(contexto({ prefixoDaLoja: '/buffet-a', enderecoNovo: 'casa-da-ana' }))).toBe(`${HOST}/casa-da-ana`);
    expect(enderecoDaLoja(contexto({ prefixoDaLoja: '/casa-da-ana' }))).toBe(`${HOST}/casa-da-ana`);
    // os cookies continuam no caminho do pedido
    expect(caminhoDosCookies(contexto({ prefixoDaLoja: '/buffet-a', enderecoNovo: 'casa-da-ana' }))).toBe('/buffet-a/api');
  });
});

describe('a ficha de Outros buffets segue a mesma regra', () => {
  it('o nome com espaços sobrando fica como o do administrador (um espaço só)', async () => {
    const m = await montar();
    const n = m.novo();
    expect((await postar(n, '/regra3/api/sessao/adm', DONA)).status).toBe(200);
    expect((await postar(n, `/regra3/api/plataforma/buffets/${B}`, { nome: '  Buffet   Bela ' }, 'PATCH')).status).toBe(200);
    expect(await m.catalogo.porId(B)).toMatchObject({ nome: 'Buffet Bela', subdominios: ['buffet-bela'] });
  });

  it('o nome novo muda o link; o antigo leva ao novo; endereço de outro buffet é recusado; fica registrado', async () => {
    const m = await montar();
    const n = m.novo();
    expect((await postar(n, '/regra3/api/sessao/adm', DONA)).status).toBe(200);
    const recusa = await postar(n, `/regra3/api/plataforma/buffets/${B}`, { nome: 'Buffet A' }, 'PATCH');
    expect(recusa.status).toBe(400);
    expect(((await recusa.json()) as { erro: string }).erro).toBe(MENSAGEM_SUBDOMINIO_EM_USO);
    const r = await postar(n, `/regra3/api/plataforma/buffets/${B}`, { nome: 'Buffet Bela' }, 'PATCH');
    expect(r.status).toBe(200);
    expect(((await r.json()) as { ficha: { subdominios: string[] } }).ficha.subdominios).toEqual(['buffet-bela']);
    expect((await m.catalogo.porSubdominio('buffet-b'))?.enderecoAntigo).toBe('buffet-b');
    expect(m.registro.todos().at(-1)).toMatchObject({ acao: 'renomear buffet', buffetId: B, detalhes: { de: 'Buffet B', para: 'Buffet Bela', endereco: { de: 'buffet-b', para: 'buffet-bela' } } });
    // a criação de outro buffet também não pega o endereço ainda nos dias dele
    expect((await ler(n, '/regra3/api/plataforma/subdominio?nome=buffet-b')).corpo).toMatchObject({ disponivel: false, erro: MENSAGEM_SUBDOMINIO_EM_USO });
  });
});

describe('o catálogo no banco', () => {
  /** Um cliente do Supabase de mentira: as linhas de `enderecos_dos_buffets`, filtradas pelos `eq`. */
  function banco(linhas: Record<string, unknown>[]) {
    const rpcs: [string, unknown][] = [];
    const cliente = {
      from: (tabela: string) => {
        expect(tabela).toBe('enderecos_dos_buffets');
        const filtros: [string, unknown][] = [];
        const consulta = {
          select: () => consulta,
          eq: (c: string, v: unknown) => (filtros.push([c, v]), consulta),
          maybeSingle: async () => ({ data: linhas.find((l) => filtros.every(([c, v]) => l[c] === v)) ?? null, error: null }),
        };
        return consulta;
      },
      rpc: async (nome: string, args: unknown) => (rpcs.push([nome, args]), { error: null }),
    };
    return { cliente: cliente as unknown as SupabaseClient, rpcs };
  }
  const daqui = (dias: number) => new Date(Date.now() + dias * DIA).toISOString();

  it('o endereço antigo nos dias dele leva ao de hoje; vencido, não existe', async () => {
    const { cliente } = banco([
      { subdominio: 'casa-da-ana', situacao: 'ativo', buffet_id: A, buffets: { situacao: 'ativo' } },
      { subdominio: 'buffet-a', situacao: 'antigo', valido_ate: daqui(2), buffet_id: A, buffets: { situacao: 'ativo' } },
      { subdominio: 'vencido', situacao: 'antigo', valido_ate: daqui(-1), buffet_id: A, buffets: { situacao: 'ativo' } },
    ]);
    const catalogo = criarCatalogoSupabase(cliente);
    expect(await catalogo.porSubdominio('casa-da-ana')).toEqual({ id: A, subdominio: 'casa-da-ana', situacao: 'ativo' });
    expect(await catalogo.porSubdominio('buffet-a')).toEqual({ id: A, subdominio: 'casa-da-ana', situacao: 'ativo', enderecoAntigo: 'buffet-a' });
    expect(await catalogo.porSubdominio('vencido')).toBeUndefined();
    // em uso: o ativo e o antigo nos dias dele (menos para o próprio buffet); o vencido está livre
    expect(await catalogo.subdominioEmUso!('casa-da-ana', A)).toBe(true);
    expect(await catalogo.subdominioEmUso!('buffet-a')).toBe(true);
    expect(await catalogo.subdominioEmUso!('buffet-a', A)).toBe(false);
    expect(await catalogo.subdominioEmUso!('vencido')).toBe(false);
    expect(await catalogo.subdominioEmUso!('livre')).toBe(false);
  });

  it('a troca vai pela função do banco; o Regra 3 nem chega lá', async () => {
    const { cliente, rpcs } = banco([]);
    const catalogo = criarCatalogoSupabase(cliente);
    await expect(catalogo.mudarEndereco!(REGRA_3, 'outro-nome')).rejects.toThrow();
    await catalogo.mudarEndereco!(A, 'casa-da-ana').catch(() => undefined); // o resumo depois lê `buffets` (fora deste banco de mentira)
    expect(rpcs).toEqual([['mudar_endereco_do_buffet', { p_buffet: A, p_subdominio: 'casa-da-ana' }]]);
  });
});

describe('apagar um buffet de vez tira também os endereços antigos', () => {
  it('o antigo e o de hoje ficam livres', async () => {
    const m = await montar();
    await m.catalogo.mudarEndereco(B, 'buffet-bela');
    expect(await m.catalogo.subdominioEmUso('buffet-b')).toBe(true);
    await m.catalogo.mudarSituacao(B, 'em exclusao');
    await m.catalogo.apagarDeVez(B);
    expect(await m.catalogo.subdominioEmUso('buffet-b')).toBe(false);
    expect(await m.catalogo.subdominioEmUso('buffet-bela')).toBe(false);
    expect(await m.catalogo.porSubdominio('buffet-b')).toBeUndefined();
  });
});
