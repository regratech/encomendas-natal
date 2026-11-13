/**
 * A biblioteca dos modelos (12/11/2026, desenho `biblioteca-modelos-analise.md`, decisões da dona), de ponta a ponta na
 * memória: só a administradora da plataforma mexe nela, pela rota dela, com o buffet dos dados forçado no servidor e a
 * lista fechada de métodos; ela nunca aparece nem muda pelas telas das lojas; as lojas (o Regra 3 também) leem dela; a
 * loja Regra 3 deixa de ser a fonte dos modelos, e os produtos dela continuam dela.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { CHAVE_DAS_NOVIDADES_DO_REGRA3 } from '@/dominio/novidades-do-regra3';
import type { Embalagem, Produto } from '@/dominio/produtos';
import type { Insumo } from '@/dominio/insumos';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarApp } from './app';
import { apagarVencidos } from './apagar-buffet';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { BIBLIOTECA, configuracaoDosEnderecos, criarCatalogoNaMemoria, MENSAGEM_BIBLIOTECA_PROTEGIDA, REGRA_3 } from './buffets';
import { MENSAGEM_EMBALAGEM_EM_USO, METODOS_DA_BIBLIOTECA } from './biblioteca';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria } from './membros';
import { criarRegistroDaPlataformaNaMemoria, FONTE_DOS_MODELOS } from './plataforma';

const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
const HOST_R3 = 'regra3.exemplo.test';
const [P1, P2] = PRODUTOS_DA_PLANILHA;
const FOTO = `data:image/png;base64,${Buffer.from([137, 80, 78, 71, 9]).toString('base64')}`;
const DONO = (letra: string) => ({ nome: `Dono ${letra}`, email: `dono@buffet${letra}.com`, senha: `senha-do-${letra}1` });
const SEGUNDO_ADM = { email: 'outro@regra3.com', senha: 'senha-do-outro1' };

type Nav = ReturnType<typeof navegador>;
const corpo = async <T = Record<string, unknown>>(r: Response | Promise<Response>) => (await (await r).json()) as T;
interface Modelos {
  regra3: boolean;
  produtos: { id: string; noBuffet: boolean }[];
  receitas: { id: string }[];
}

async function montar() {
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  // um administrador do Regra 3 que não é da plataforma
  void falsa.servico.admin.criar({ email: SEGUNDO_ADM.email, senha: SEGUNDO_ADM.senha, appMetadata: { papel: 'adm' } });
  const membros = criarMembrosNaMemoria();
  const administradores = criarAdministradoresNaMemoria();
  const bancos = criarBancosNaMemoria();
  // a biblioteca: os produtos da planilha, P1 com foto (as receitas, os insumos e a embalagem ficam na semente)
  const bib = bancos.armazenamentoDe(BIBLIOTECA);
  bib.setItem('encomendas:produtos', JSON.stringify(PRODUTOS_DA_PLANILHA.map((p) => (p.id === P1.id ? { ...p, fotos: [{ id: 'foto-p1', tipo: 'image/png' }] } : p))));
  bib.setItem('encomendas:descricoes-semeadas', 'true');
  bib.setItem('encomendas:produto-midia:foto-p1', JSON.stringify(FOTO));
  // a loja Regra 3 com os mesmos produtos (a biblioteca nasceu como cópia dela), sem marca
  const r3 = bancos.armazenamentoDe(REGRA_3);
  r3.setItem('encomendas:produtos', JSON.stringify(PRODUTOS_DA_PLANILHA));
  r3.setItem('encomendas:descricoes-semeadas', 'true');
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: true });
  const catalogo = criarCatalogoNaMemoria();
  const app = criarApp(fonte, {
    autenticacao: falsa.servico,
    membros,
    administradoresDaPlataforma: administradores,
    buffets: { catalogo, configuracao: PRODUCAO },
    registroDaPlataforma: criarRegistroDaPlataformaNaMemoria(),
    bancos,
  });
  const em = (host: string) => navegador({ request: (e: string, o?: RequestInit) => app.request(`http://${host}${e}`, o) });
  administradores.incluir(falsa.usuarioPorEmail(ACESSO_ADM.email)!.id);
  const dona = em(HOST_R3);
  expect((await dona.entrarComoAdm()).status).toBe(200);
  const buffet = async (letra: string) => {
    const r = await dona.postar('/api/plataforma/buffets', { nome: `Buffet ${letra}`, subdominio: `buffet-${letra}`, administrador: DONO(letra) });
    expect(r.status).toBe(200);
    const { buffet: b } = await corpo<{ buffet: { id: string } }>(r);
    const adm = em(`buffet-${letra}.exemplo.test`);
    expect((await adm.postar('/api/sessao/entrar', { email: DONO(letra).email, senha: DONO(letra).senha })).status).toBe(200);
    return { id: b.id, adm, dados: bancos.armazenamentoDe(b.id) };
  };
  return { bancos, bib, r3, dona, em, buffet, catalogo, fonte };
}

const modelos = (n: Nav) => corpo<Modelos>(n.buscar('/api/nossos-modelos'));
const lista = <T>(arm: Storage, chave: string) => JSON.parse(arm.getItem(chave) ?? '[]') as T[];

describe('a biblioteca: quem entra', () => {
  it('sem sessão, o ADM de uma loja e o ADM do Regra 3 que não é da plataforma: recusados em todas as rotas', async () => {
    const { em, buffet } = await montar();
    const b = await buffet('b');
    const outro = em(HOST_R3);
    expect((await outro.postar('/api/sessao/adm', SEGUNDO_ADM)).status).toBe(200);
    const rotas = (n: Nav) => [
      n.buscar('/api/plataforma/biblioteca/modelos'),
      n.naBiblioteca('produtos', 'listar'),
      n.postar('/api/plataforma/biblioteca/excluir', { tipo: 'produto', id: P1.id }),
      n.postar('/api/plataforma/biblioteca/envios', { tipo: 'image/png', tamanho: 10 }),
      n.buscar('/api/plataforma/biblioteca/midia/foto-p1'),
    ];
    const estados = async (n: Nav) => Promise.all(rotas(n).map(async (r) => (await r).status));
    expect(await estados(em(HOST_R3))).toEqual([401, 401, 401, 401, 401]);
    expect(await estados(outro)).toEqual([403, 403, 403, 403, 403]);
    // no endereço de outra loja, as rotas da plataforma não existem
    expect(await estados(b.adm)).toEqual([404, 404, 404, 404, 404]);
  });

  it('só os métodos da lista fechada: pedidos, estoque, contas, configuração gravada e o resto recusam', async () => {
    const { dona, bib } = await montar();
    const antes = JSON.stringify(Object.fromEntries(Object.keys(bib).map((k) => [k, bib.getItem(k)])));
    for (const [grupo, metodo, ...args] of [
      ['pedidos', 'listar'],
      ['estoque', 'lancar', {}],
      ['contas', 'listar'],
      ['configuracao', 'salvar', {}],
      ['usuarios', 'listar'],
      ['insumos', 'registrarDaPlanilha', []],
      ['importacao', 'aplicarEstoque', { arquivo: 'x', linhas: [] }],
      ['nao', 'existe'],
    ] as [string, string, ...unknown[]][])
      expect((await dona.naBiblioteca(grupo, metodo, ...args)).status, `${grupo}.${metodo}`).toBe(403);
    expect(METODOS_DA_BIBLIOTECA).not.toContain('pedidos.listar');
    expect(JSON.stringify(Object.fromEntries(Object.keys(bib).map((k) => [k, bib.getItem(k)])))).toBe(antes);
    // os da lista passam
    expect((await resultado<Produto[]>(dona.naBiblioteca('produtos', 'listar'))).map((p) => p.id)).toContain(P1.id);
  });

  it('o buffet dos dados é sempre a biblioteca: nem o cabeçalho, nem o endereço, nem o corpo mudam (em produção)', async () => {
    const { dona, bib, r3, buffet } = await montar();
    const b = await buffet('b');
    const [p] = await resultado<Produto[]>(dona.naBiblioteca('produtos', 'listar'));
    const r = await dona.buscar(`/api/plataforma/biblioteca/repositorio?buffet=buffet-b`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Buffet': 'buffet-b' },
      body: JSON.stringify({ grupo: 'produtos', metodo: 'salvar', args: [{ ...p, nome: 'Mudado na biblioteca' }], buffet: b.id, buffetId: b.id }),
    });
    expect(r.status).toBe(200);
    expect(lista<Produto>(bib, 'encomendas:produtos').find((x) => x.id === p.id)?.nome).toBe('Mudado na biblioteca');
    expect(lista<Produto>(r3, 'encomendas:produtos').find((x) => x.id === p.id)?.nome).toBe(p.nome);
    expect(b.dados.getItem('encomendas:produtos')).toBe('[]');
  });

  it('a "entrada" da plataforma numa loja não muda o buffet da biblioteca', async () => {
    const { dona, bib, buffet } = await montar();
    const b = await buffet('b');
    expect((await dona.postar(`/api/plataforma/buffets/${b.id}/entrar`, {})).status).toBe(200);
    // as rotas da loja vão para B; a da biblioteca continua na biblioteca
    expect(await resultado<unknown[]>(dona.chamar('produtos', 'listar'))).toEqual([]);
    expect((await resultado<Produto[]>(dona.naBiblioteca('produtos', 'listar'))).length).toBe(lista(bib, 'encomendas:produtos').length);
  });
});

describe('a biblioteca nunca aparece nem muda pelas telas das lojas', () => {
  it('fora das listas e do porId; suspender, excluir, renomear, mudar o endereço e apagar de vez recusam', async () => {
    const catalogo = criarCatalogoNaMemoria([
      { id: REGRA_3, subdominio: 'regra3', nome: 'Regra 3' },
      // mesmo que alguém a pusesse na lista
      { id: BIBLIOTECA, subdominio: 'biblioteca', nome: 'Biblioteca Festa salva' },
    ]);
    expect((await catalogo.listar()).map((b) => b.id)).toEqual([REGRA_3]);
    expect(await catalogo.porId(BIBLIOTECA)).toBeUndefined();
    await expect(catalogo.mudarSituacao(BIBLIOTECA, 'suspenso')).rejects.toThrow(MENSAGEM_BIBLIOTECA_PROTEGIDA);
    await expect(catalogo.mudarSituacao(BIBLIOTECA, 'em exclusao')).rejects.toThrow(MENSAGEM_BIBLIOTECA_PROTEGIDA);
    await expect(catalogo.apagarDeVez(BIBLIOTECA)).rejects.toThrow(MENSAGEM_BIBLIOTECA_PROTEGIDA);
    await expect(catalogo.renomear(BIBLIOTECA, 'Outro')).rejects.toThrow(MENSAGEM_BIBLIOTECA_PROTEGIDA);
    await expect(catalogo.mudarEndereco(BIBLIOTECA, 'outro-nome')).rejects.toThrow(MENSAGEM_BIBLIOTECA_PROTEGIDA);
  });

  it('não está em Lojas, não se entra nela, e a varredura do cron nunca apaga os arquivos dela', async () => {
    const { dona, bancos, catalogo } = await montar();
    const lojas = await corpo<{ buffets: { id: string }[] }>(dona.buscar('/api/plataforma/buffets'));
    expect(lojas.buffets.map((b) => b.id)).not.toContain(BIBLIOTECA);
    expect((await dona.postar(`/api/plataforma/buffets/${BIBLIOTECA}/entrar`, {})).status).toBe(404);
    expect((await dona.postar(`/api/plataforma/buffets/${BIBLIOTECA}/suspender`, { confirmacao: 'Biblioteca Festa salva' })).status).toBe(404);
    await apagarVencidos({ catalogo, bancos, membros: criarMembrosNaMemoria(), autenticacao: criarAutenticacaoFalsa().servico, registro: criarRegistroDaPlataformaNaMemoria() }, Date.now());
    expect(bancos.armazenamentoDe(BIBLIOTECA).getItem('encomendas:produto-midia:foto-p1')).toBe(JSON.stringify(FOTO));
    await expect(bancos.apagarArquivosDoBuffet(BIBLIOTECA)).rejects.toThrow(MENSAGEM_BIBLIOTECA_PROTEGIDA);
  });

  it('a biblioteca não é destinatária dos avisos nem copia de si mesma', async () => {
    const { dona, fonte } = await montar();
    const destinatarios = await corpo<{ buffets: { id: string }[] }>(dona.buscar('/api/plataforma/destinatarios'));
    expect(destinatarios.buffets.map((b) => b.id)).toEqual([REGRA_3]);
    const { importarDoRegra3 } = await import('./plataforma');
    await expect(importarDoRegra3(fonte, FONTE_DOS_MODELOS, [P1.id])).rejects.toThrow();
  });
});

describe('as lojas leem da biblioteca; a loja Regra 3 é uma loja comum', () => {
  it('mudar no Regra 3 não muda os modelos das lojas; mudar na biblioteca muda', async () => {
    const { dona, r3, buffet } = await montar();
    const b = await buffet('b');
    const antes = await modelos(b.adm);
    // o Regra 3 tira P1 da vitrine dele e muda o nome de P2
    r3.setItem('encomendas:produtos', JSON.stringify(PRODUTOS_DA_PLANILHA.map((p) => (p.id === P1.id ? { ...p, disponibilidade: 'oculto' } : p.id === P2.id ? { ...p, nome: 'Outro nome' } : p))));
    expect(await modelos(b.adm)).toEqual(antes);
    // na biblioteca, P1 vira rascunho: some das lojas
    const p1 = (await resultado<Produto[]>(dona.naBiblioteca('produtos', 'listar'))).find((p) => p.id === P1.id)!;
    expect((await dona.naBiblioteca('produtos', 'salvar', { ...p1, disponibilidade: 'oculto' })).status).toBe(200);
    expect((await modelos(b.adm)).produtos.map((p) => p.id)).not.toContain(P1.id);
  });

  it('o rascunho não aparece para as lojas, nem para ver, nem a foto dele', async () => {
    const { dona, buffet } = await montar();
    const b = await buffet('b');
    expect((await b.adm.buscar(`/api/nossos-modelos/produtos/${P1.id}`)).status).toBe(200);
    expect((await b.adm.buscar(`/api/nossos-modelos/midia/${P1.id}/foto-p1`)).status).toBe(200);
    const p1 = (await resultado<Produto[]>(dona.naBiblioteca('produtos', 'listar'))).find((p) => p.id === P1.id)!;
    await dona.naBiblioteca('produtos', 'salvar', { ...p1, disponibilidade: 'oculto' });
    expect((await b.adm.buscar(`/api/nossos-modelos/produtos/${P1.id}`)).status).toBe(400);
    expect((await b.adm.buscar(`/api/nossos-modelos/midia/${P1.id}/foto-p1`)).status).toBe(404);
    expect((await b.adm.postar('/api/produtos-festasalva/importar', { ids: [P1.id] })).status).toBe(400);
  });

  it('a loja Regra 3 copia da biblioteca; "Excluir" tira só o copiado, os produtos dela (mesmos ids, sem marca) ficam', async () => {
    const { dona, r3 } = await montar();
    // de início, nada da loja Regra 3 conta como cópia
    expect((await modelos(dona)).produtos.every((p) => !p.noBuffet)).toBe(true);
    // "Excluir" de um produto dela (mesmo id da biblioteca): nada sai
    expect(await corpo(dona.postar('/api/produtos-festasalva/excluir', { ids: [P1.id] }))).toMatchObject({ excluidos: { produtos: 0 } });
    expect(lista<Produto>(r3, 'encomendas:produtos')).toHaveLength(PRODUTOS_DA_PLANILHA.length);
    // copiar: entra uma cópia com a marca (outro id, porque o dela tem o mesmo)
    expect((await dona.postar('/api/produtos-festasalva/importar', { ids: [P1.id] })).status).toBe(200);
    const depois = lista<Produto>(r3, 'encomendas:produtos');
    expect(depois).toHaveLength(PRODUTOS_DA_PLANILHA.length + 1);
    expect(depois.find((p) => p.origemNoRegra3 === P1.id)).toMatchObject({ id: `${P1.id}-2` });
    expect((await modelos(dona)).produtos.find((p) => p.id === P1.id)?.noBuffet).toBe(true);
    // "Excluir" tira só a cópia
    expect((await dona.postar('/api/produtos-festasalva/excluir', { ids: [P1.id] })).status).toBe(200);
    expect(lista<Produto>(r3, 'encomendas:produtos').map((p) => p.id).sort()).toEqual(PRODUTOS_DA_PLANILHA.map((p) => p.id).sort());
  });

  it('as cópias antigas das lojas (com a marca e sem a marca, pelo mesmo id) continuam reconhecidas', async () => {
    const { buffet } = await montar();
    const b = await buffet('b');
    b.dados.setItem('encomendas:produtos', JSON.stringify([{ ...P1, origemNoRegra3: P1.id }, P2]));
    const lida = await modelos(b.adm);
    expect(lida.produtos.filter((p) => p.noBuffet).map((p) => p.id).sort()).toEqual([P1.id, P2.id].sort());
  });

  it('a loja nova nasce com os insumos da biblioteca (saldo zero)', async () => {
    const { bib, buffet } = await montar();
    const insumo: Insumo = { id: 'so-da-biblioteca', nome: 'Insumo só da biblioteca', categoria: '', unidade: 'kg', precoPorEmbalagem: 10, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir', ativo: true, saldo: 9 };
    bib.setItem('encomendas:insumos', JSON.stringify([insumo]));
    const b = await buffet('b');
    const insumos = lista<Insumo>(b.dados, 'encomendas:insumos');
    expect(insumos.find((i) => i.id === 'so-da-biblioteca')).toMatchObject({ saldo: 0 });
  });

  it('as novidades nascem das mudanças na biblioteca; as da loja Regra 3 não entram', async () => {
    const { dona, bib, r3 } = await montar();
    const p2 = (await resultado<Produto[]>(dona.chamar('produtos', 'listar'))).find((p) => p.id === P2.id)!;
    expect((await dona.chamar('produtos', 'salvar', { ...p2, descricao: 'Mudado na loja' })).status).toBe(200);
    expect(r3.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3)).toBeNull();
    expect(bib.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3)).toBeNull();
    const naBib = (await resultado<Produto[]>(dona.naBiblioteca('produtos', 'listar'))).find((p) => p.id === P2.id)!;
    expect((await dona.naBiblioteca('produtos', 'salvar', { ...naBib, descricao: 'Mudado na biblioteca' })).status).toBe(200);
    expect(JSON.parse(bib.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3)!).entradas.map((e: { itemId: string }) => e.itemId)).toEqual([P2.id]);
    const novidades = await corpo<{ entradas: { itemId: string }[] }>(dona.buscar('/api/plataforma/novidades'));
    expect(novidades.entradas.map((e) => e.itemId)).toEqual([P2.id]);
  });
});

describe('a biblioteca: as fotos e o excluir', () => {
  it('as fotos saem pela rota da biblioteca (o endereço da imagem da embalagem vem trocado na lista) e o envio grava nela', async () => {
    const { dona, bib, r3 } = await montar();
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    expect((await dona.naBiblioteca('embalagens', 'salvar', { id: 'caixa', nome: 'Caixa', descricao: '', tamanho: '', custo: 1, imagem: `data:image/png;base64,${png}` })).status).toBe(200);
    const caixa = (await resultado<Embalagem[]>(dona.naBiblioteca('embalagens', 'listar'))).find((e) => e.id === 'caixa')!;
    expect(caixa.imagem).toBe('/api/plataforma/biblioteca/midia/embalagem/caixa');
    expect((await dona.buscar(caixa.imagem!)).status).toBe(200);
    expect((await dona.buscar('/api/midia/embalagem/caixa')).status).toBe(404);
    const foto = await dona.buscar('/api/plataforma/biblioteca/midia/foto-p1');
    expect(foto.status).toBe(200);
    expect(foto.headers.get('Content-Type')).toBe('image/png');
    // a mesma foto não está na loja Regra 3
    expect((await dona.buscar('/api/midia/foto-p1')).status).toBe(404);
    // o envio (no computador, pela própria API): o arquivo fica nos dados da biblioteca
    const bytes = Buffer.from(png, 'base64');
    const destino = await corpo<{ referencia: string; url: string }>(dona.postar('/api/plataforma/biblioteca/envios', { tipo: 'image/png', tamanho: bytes.length }));
    expect(destino.url).toMatch(/^\/api\/plataforma\/biblioteca\/envios\//);
    expect((await dona.buscar(destino.url, { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: bytes })).status).toBe(204);
    const id = destino.referencia.slice('envio:'.length);
    expect(bib.getItem(`encomendas:envio:${id}`)).not.toBeNull();
    expect(r3.getItem(`encomendas:envio:${id}`)).toBeNull();
  });

  it('excluir um produto tira ele e a foto; a embalagem em uso recusa; a que ninguém usa sai', async () => {
    const { dona, bib } = await montar();
    expect((await dona.postar('/api/plataforma/biblioteca/excluir', { tipo: 'produto', id: P1.id })).status).toBe(200);
    expect(lista<Produto>(bib, 'encomendas:produtos').map((p) => p.id)).not.toContain(P1.id);
    expect(bib.getItem('encomendas:produto-midia:foto-p1')).toBeNull();
    const [embalagem] = await resultado<Embalagem[]>(dona.naBiblioteca('embalagens', 'listar'));
    const emUso = await dona.postar('/api/plataforma/biblioteca/excluir', { tipo: 'embalagem', id: embalagem.id });
    expect(emUso.status).toBe(400);
    expect(await corpo(emUso)).toMatchObject({ erro: MENSAGEM_EMBALAGEM_EM_USO });
    await dona.naBiblioteca('embalagens', 'salvar', { id: 'caixa-nova', nome: 'Caixa nova', descricao: '', tamanho: '', custo: 1 });
    expect((await dona.postar('/api/plataforma/biblioteca/excluir', { tipo: 'embalagem', id: 'caixa-nova' })).status).toBe(200);
    expect(lista<Embalagem>(bib, 'encomendas:embalagens').map((e) => e.id)).not.toContain('caixa-nova');
  });
});
