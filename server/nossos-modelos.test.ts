/**
 * "Modelos festa salva" (desenho de 09/11/2026), de ponta a ponta na memória: a lista do catálogo do Regra 3 (produtos com a
 * marca do Natal, receitas) com o que o buffet já copiou, a cópia de receitas (só a receita e os insumos dela), a marca
 * do Natal (só o administrador do Regra 3 muda) e a regra dura: nenhum produto entra sem a receita dele.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { CHAVE_DOS_EVENTOS } from '@/dominio/eventos-dos-modelos';
import type { Insumo } from '@/dominio/insumos';
import type { Produto, Receita } from '@/dominio/produtos';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { BIBLIOTECA, configuracaoDosEnderecos, criarCatalogoNaMemoria } from './buffets';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria } from './membros';
import { CHAVE_FORA_DO_NATAL, CHAVE_RECEITAS_OFERECIDAS, criarRegistroDaPlataformaNaMemoria, MENSAGEM_PRODUTO_DESCONHECIDO, MENSAGEM_RECEITA_DESCONHECIDA } from './plataforma';

const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
const HOST_R3 = 'regra3.exemplo.test';
const [P1, P2, , P4] = PRODUTOS_DA_PLANILHA;
const DONO = (letra: string) => ({ nome: `Dono ${letra}`, email: `dono@buffet${letra}.com`, senha: `senha-do-${letra}1` });

type Nav = ReturnType<typeof navegador>;
const corpo = async <T = Record<string, unknown>>(r: Response | Promise<Response>) => (await (await r).json()) as T;

async function montar(ajustar: (ps: Produto[]) => Produto[] = (ps) => ps) {
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const membros = criarMembrosNaMemoria();
  const administradores = criarAdministradoresNaMemoria();
  const bancos = criarBancosNaMemoria();
  // os modelos moram na biblioteca (12/11/2026), não mais na loja Regra 3
  const r3 = bancos.armazenamentoDe(BIBLIOTECA);
  r3.setItem('encomendas:produtos', JSON.stringify(ajustar(PRODUTOS_DA_PLANILHA)));
  r3.setItem('encomendas:descricoes-semeadas', 'true');
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  const app = criarApp(fonte, {
    autenticacao: falsa.servico,
    membros,
    administradoresDaPlataforma: administradores,
    buffets: { catalogo: criarCatalogoNaMemoria(), configuracao: PRODUCAO },
    registroDaPlataforma: criarRegistroDaPlataformaNaMemoria(),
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
    return { id: b.id, adm };
  };
  return { bancos, r3, dona, em, buffet };
}

interface Modelos {
  regra3: boolean;
  produtos: { id: string; nome: string; categoria: string; natal: boolean; noBuffet: boolean }[];
  receitas: { id: string; titulo: string; categoria: string; noBuffet: boolean; oferecida?: boolean }[];
}
/** O ADM do Regra 3 oferece (ou deixa de oferecer) uma receita em Nossos modelos › Receitas. */
const oferecer = (n: Nav, id: string, oferecida = true) => n.postar('/api/nossos-modelos/receitas/oferecer', { id, oferecida });
const modelos = (n: Nav) => corpo<Modelos>(n.buscar('/api/nossos-modelos'));
/** A lista da gestão (Administração geral › Modelos festa salva, 12/11/2026): só a administradora da plataforma. */
const gestao = (n: Nav) => corpo<Modelos>(n.buscar('/api/plataforma/biblioteca/modelos'));
const copiarProdutos = (n: Nav, ids: string[]) => n.postar('/api/produtos-festasalva/importar', { ids });
const copiarReceitas = (n: Nav, ids: string[]) => n.postar('/api/nossos-modelos/receitas/copiar', { ids });
const marcarNatal = (n: Nav, id: string, natal: boolean) => n.postar('/api/nossos-modelos/natal', { id, natal });
const ids = <T extends { id: string }>(xs: T[]) => xs.map((x) => x.id).sort();

describe('Nossos modelos: a lista', () => {
  it('no buffet: os produtos da vitrine do Regra 3 (todos do Natal de início) e só as receitas que o Regra 3 oferece, com o que ele já copiou', async () => {
    const { buffet, dona } = await montar();
    const b = await buffet('b');
    const antes = await modelos(b.adm);
    expect(antes.regra3).toBe(false);
    expect(antes.produtos).toHaveLength(PRODUTOS_DA_PLANILHA.length);
    expect(antes.produtos.every((p) => p.natal && !p.noBuffet)).toBe(true);
    expect(antes.produtos.find((p) => p.id === P1.id)).toEqual({ id: P1.id, nome: P1.nome, categoria: P1.categoria, natal: true, noBuffet: false });
    // de início, nenhuma receita é oferecida
    expect(antes.receitas).toEqual([]);
    expect((await oferecer(dona, P1.receitaId!)).status).toBe(200);
    const oferecidas = (await modelos(b.adm)).receitas;
    expect(oferecidas.map((r) => [r.id, r.noBuffet])).toEqual([[P1.receitaId, false]]);
    expect(oferecidas[0]).not.toHaveProperty('oferecida');

    expect((await copiarProdutos(b.adm, [P1.id])).status).toBe(200);
    const depois = await modelos(b.adm);
    expect(depois.produtos.filter((p) => p.noBuffet).map((p) => p.id)).toEqual([P1.id]);
    expect(depois.receitas.filter((r) => r.noBuffet).map((r) => r.id)).toEqual([P1.receitaId]);
  });

  it('na gestão (a biblioteca): a mesma lista, com regra3 e nada marcado como no buffet; a loja Regra 3 recebe a lista das lojas', async () => {
    const { dona } = await montar();
    const r = await gestao(dona);
    expect(r.regra3).toBe(true);
    expect(r.produtos).toHaveLength(PRODUTOS_DA_PLANILHA.length);
    expect(r.produtos.every((p) => !p.noBuffet)).toBe(true);
    // todas as receitas do Regra 3, com a marca de oferecida (de início, nenhuma)
    expect(r.receitas.length).toBeGreaterThan(1);
    expect(r.receitas.every((x) => x.oferecida === false && !x.noBuffet)).toBe(true);
    // a loja Regra 3 (12/11/2026): como as outras lojas, e os produtos dela (mesmos ids, sem a marca) não contam como cópia
    const daLoja = await modelos(dona);
    expect(daLoja.regra3).toBe(false);
    expect(daLoja.produtos).toHaveLength(PRODUTOS_DA_PLANILHA.length);
    expect(daLoja.produtos.every((p) => !p.noBuffet)).toBe(true);
    expect(daLoja.receitas).toEqual([]);
  });
});

describe('Nossos modelos: as receitas oferecidas (decisão da dona, 09/11/2026)', () => {
  it('"Oferecer todas" e "Tirar todas" (proposta 10e): várias numa gravação só; só o Regra 3; uma que não existe recusa tudo', async () => {
    const { buffet, dona, r3 } = await montar();
    const b = await buffet('b');
    const todas = (await gestao(dona)).receitas.map((x) => x.id);
    const lote = (n: Nav, idsPedidos: string[], oferecida: boolean) => n.postar('/api/nossos-modelos/receitas/oferecer', { ids: idsPedidos, oferecida });
    expect((await lote(dona, todas, true)).status).toBe(200);
    expect([...JSON.parse(r3.getItem(CHAVE_RECEITAS_OFERECIDAS)!)].sort()).toEqual([...todas].sort());
    expect((await modelos(b.adm)).receitas).toHaveLength(todas.length);
    expect((await lote(b.adm, todas, false)).status).toBe(403);
    expect((await lote(dona, [todas[0], 'nao-existe'], false)).status).toBe(400);
    expect(JSON.parse(r3.getItem(CHAVE_RECEITAS_OFERECIDAS)!)).toHaveLength(todas.length);
    expect((await lote(dona, todas.slice(1), false)).status).toBe(200);
    expect(JSON.parse(r3.getItem(CHAVE_RECEITAS_OFERECIDAS)!)).toEqual([todas[0]]);
  });

  it('só o administrador do Regra 3 escolhe; a não oferecida não se copia sozinha; o produto continua vindo com a receita', async () => {
    const { buffet, dona, r3 } = await montar();
    const b = await buffet('b');
    expect((await oferecer(dona, P4.receitaId!)).status).toBe(200);
    expect(JSON.parse(r3.getItem(CHAVE_RECEITAS_OFERECIDAS)!)).toEqual([P4.receitaId]);
    expect((await gestao(dona)).receitas.find((x) => x.id === P4.receitaId)?.oferecida).toBe(true);
    // o buffet não escolhe
    expect((await oferecer(b.adm, P1.receitaId!)).status).toBe(403);
    expect((await modelos(b.adm)).receitas.map((x) => x.id)).toEqual([P4.receitaId]);
    // a não oferecida: recusa (nada entra)
    const r = await copiarReceitas(b.adm, [P1.receitaId!]);
    expect(r.status).toBe(400);
    expect(await corpo(r)).toMatchObject({ erro: MENSAGEM_RECEITA_DESCONHECIDA });
    expect(await resultado<unknown[]>(b.adm.chamar('receitas', 'listar'))).toEqual([]);
    // o produto traz a receita dele mesmo sem ela ser oferecida
    expect((await corpo<{ importados: Record<string, number> }>(copiarProdutos(b.adm, [P1.id]))).importados).toMatchObject({ produtos: 1, receitas: 1 });
    // deixar de oferecer
    expect((await oferecer(dona, P4.receitaId!, false)).status).toBe(200);
    expect(JSON.parse(r3.getItem(CHAVE_RECEITAS_OFERECIDAS)!)).toEqual([]);
    expect((await copiarReceitas(b.adm, [P4.receitaId!])).status).toBe(400);
    // uma receita que não existe
    const nova = await oferecer(dona, 'nao-existe');
    expect(nova.status).toBe(400);
    expect(await corpo(nova)).toMatchObject({ erro: MENSAGEM_RECEITA_DESCONHECIDA });
  });
});

describe('Nossos modelos: copiar receitas', () => {
  it('traz só a receita (com os insumos dela, pelo nome), sem produto; de novo não duplica; o produto depois usa a mesma receita', async () => {
    const { buffet, bancos, dona } = await montar();
    await oferecer(dona, P4.receitaId!);
    const b = await buffet('b');
    const r = await copiarReceitas(b.adm, [P4.receitaId!, P4.receitaId!]);
    expect(r.status).toBe(200);
    expect((await corpo<{ copiadas: Record<string, number> }>(r)).copiadas).toMatchObject({ receitas: 1 });
    expect(await resultado<unknown[]>(b.adm.chamar('produtos', 'listar'))).toEqual([]);
    const receitas = await resultado<Receita[]>(b.adm.chamar('receitas', 'listar'));
    expect(receitas.map((x) => [x.id, x.origemNoRegra3])).toEqual([[P4.receitaId, P4.receitaId]]);
    // os insumos já estão no buffet (os com que ele nasce): nenhum se repete
    const insumosDepois = await resultado<Insumo[]>(b.adm.chamar('insumos', 'listar'));
    expect(new Set(insumosDepois.map((i) => i.nome)).size).toBe(insumosDepois.length);
    expect((await modelos(b.adm)).receitas.find((x) => x.id === P4.receitaId)?.noBuffet).toBe(true);

    expect((await corpo<{ copiadas: Record<string, number> }>(copiarReceitas(b.adm, [P4.receitaId!]))).copiadas).toMatchObject({ receitas: 0 });
    expect((await corpo<{ importados: Record<string, number> }>(copiarProdutos(b.adm, [P4.id]))).importados).toMatchObject({ produtos: 1, receitas: 0 });
    const [p4] = await resultado<Produto[]>(b.adm.chamar('produtos', 'listar'));
    expect(p4.receitaId).toBe(P4.receitaId);
    expect(ids(await resultado<Receita[]>(b.adm.chamar('receitas', 'listar')))).toEqual([P4.receitaId]);

    // o buffet sem insumos: os da receita entram com saldo zero e a marca
    const c = await buffet('c');
    bancos.armazenamentoDe(c.id).setItem('encomendas:insumos', '[]');
    expect((await corpo<{ copiadas: Record<string, number> }>(copiarReceitas(c.adm, [P4.receitaId!]))).copiadas.insumos).toBeGreaterThan(0);
    const insumosC = await resultado<Insumo[]>(c.adm.chamar('insumos', 'listar'));
    expect(insumosC.length).toBeGreaterThan(0);
    expect(insumosC.every((i) => i.saldo === 0 && i.origemNoRegra3 !== undefined)).toBe(true);
  });

  it('excluir o produto copiado nunca tira a receita que o buffet copiou sozinha (antes ou depois do produto)', async () => {
    const { buffet, dona } = await montar();
    await oferecer(dona, P4.receitaId!);
    const excluir = (n: Nav, ids: string[]) => n.postar('/api/produtos-festasalva/excluir', { ids });
    // a receita antes do produto
    const b = await buffet('b');
    await copiarReceitas(b.adm, [P4.receitaId!]);
    await copiarProdutos(b.adm, [P4.id]);
    expect((await corpo<{ excluidos: Record<string, number> }>(excluir(b.adm, [P4.id]))).excluidos).toMatchObject({ produtos: 1, receitas: 0 });
    expect(ids(await resultado<Receita[]>(b.adm.chamar('receitas', 'listar')))).toEqual([P4.receitaId]);
    // o produto antes da receita
    const c = await buffet('c');
    await copiarProdutos(c.adm, [P4.id]);
    await copiarReceitas(c.adm, [P4.receitaId!]);
    expect((await corpo<{ excluidos: Record<string, number> }>(excluir(c.adm, [P4.id]))).excluidos).toMatchObject({ produtos: 1, receitas: 0 });
    expect(ids(await resultado<Receita[]>(c.adm.chamar('receitas', 'listar')))).toEqual([P4.receitaId]);
    // só o produto: a receita que veio com ele sai junto (como sempre)
    const d = await buffet('d');
    await copiarProdutos(d.adm, [P4.id]);
    expect((await corpo<{ excluidos: Record<string, number> }>(excluir(d.adm, [P4.id]))).excluidos).toMatchObject({ produtos: 1, receitas: 1 });
  });

  it('uma receita que não existe no Regra 3 recusa (nada entra)', async () => {
    const { buffet, dona } = await montar();
    await oferecer(dona, P4.receitaId!);
    const b = await buffet('b');
    const r = await copiarReceitas(b.adm, [P4.receitaId!, 'nao-existe']);
    expect(r.status).toBe(400);
    expect(await corpo(r)).toMatchObject({ erro: MENSAGEM_RECEITA_DESCONHECIDA });
    expect(await resultado<unknown[]>(b.adm.chamar('receitas', 'listar'))).toEqual([]);
  });
});

describe('Nossos modelos: a marca do Natal', () => {
  it('só o administrador do Regra 3 muda; vale para a lista de todos; os produtos do Regra 3 ficam iguais', async () => {
    const { buffet, dona, r3 } = await montar();
    const b = await buffet('b');
    const produtosDoR3 = r3.getItem('encomendas:produtos');
    expect((await marcarNatal(dona, P2.id, false)).status).toBe(200);
    // desde 11/11/2026 o Natal é um evento: a marca tira o produto da lista dele
    const doNatal = () => (JSON.parse(r3.getItem(CHAVE_DOS_EVENTOS)!) as { id: string; produtos: string[] }[]).find((e) => e.id === 'natal')!.produtos;
    expect(doNatal()).not.toContain(P2.id);
    expect(r3.getItem(CHAVE_FORA_DO_NATAL)).toBeNull();
    expect((await gestao(dona)).produtos.find((p) => p.id === P2.id)?.natal).toBe(false);
    expect((await modelos(b.adm)).produtos.find((p) => p.id === P2.id)?.natal).toBe(false);
    expect((await modelos(b.adm)).produtos.filter((p) => p.natal)).toHaveLength(PRODUTOS_DA_PLANILHA.length - 1);
    // o buffet não muda a marca
    expect((await marcarNatal(b.adm, P1.id, false)).status).toBe(403);
    expect((await modelos(b.adm)).produtos.find((p) => p.id === P1.id)?.natal).toBe(true);
    // de volta ao Natal
    expect((await marcarNatal(dona, P2.id, true)).status).toBe(200);
    expect(doNatal()).toContain(P2.id);
    // um produto que não existe
    const r = await marcarNatal(dona, 'nao-existe', false);
    expect(r.status).toBe(400);
    expect(await corpo(r)).toMatchObject({ erro: MENSAGEM_PRODUTO_DESCONHECIDO });
    expect(r3.getItem('encomendas:produtos')).toBe(produtosDoR3);
  });
});

describe('Nossos modelos: a regra dura (nenhum produto sem a receita)', () => {
  /** Todo produto do buffet aponta para uma receita do buffet que veio da receita dele no Regra 3. */
  async function todosComAReceita(n: Nav) {
    const produtos = await resultado<Produto[]>(n.chamar('produtos', 'listar'));
    const receitas = await resultado<Receita[]>(n.chamar('receitas', 'listar'));
    expect(produtos.length).toBeGreaterThan(0);
    for (const p of produtos) {
      const doR3 = PRODUTOS_DA_PLANILHA.find((x) => x.id === p.origemNoRegra3)!;
      const receita = receitas.find((r) => r.id === p.receitaId);
      expect(receita, p.nome).toBeDefined();
      expect(receita!.origemNoRegra3).toBe(doR3.receitaId);
    }
  }

  it('em todo caminho de cópia (Produtos, Adicionar todos à minha loja, Escolher itens do Natal) o produto vem com a receita', async () => {
    const { buffet, dona } = await montar();
    await marcarNatal(dona, P2.id, false);
    // Produtos
    const b = await buffet('b');
    expect((await copiarProdutos(b.adm, [P1.id])).status).toBe(200);
    await todosComAReceita(b.adm);
    // Adicionar todos à minha loja: os do Natal que a lista mostra
    const c = await buffet('c');
    const doNatal = (await modelos(c.adm)).produtos.filter((p) => p.natal).map((p) => p.id);
    expect(doNatal).not.toContain(P2.id);
    expect((await copiarProdutos(c.adm, doNatal)).status).toBe(200);
    expect((await resultado<Produto[]>(c.adm.chamar('produtos', 'listar'))).map((p) => p.origemNoRegra3).sort()).toEqual([...doNatal].sort());
    await todosComAReceita(c.adm);
    // Escolher itens do Natal
    const d = await buffet('d');
    expect((await copiarProdutos(d.adm, [P4.id])).status).toBe(200);
    await todosComAReceita(d.adm);
  });

  it('o produto do Regra 3 sem receita (ou com a receita que não existe mais) não é oferecido e nunca entra', async () => {
    const { buffet } = await montar((ps) =>
      ps.map((p) => (p.id === P1.id ? { ...p, receitaId: undefined } : p.id === P2.id ? { ...p, receitaId: 'receita-que-sumiu' } : p)),
    );
    const b = await buffet('b');
    const oferecidos = (await modelos(b.adm)).produtos.map((p) => p.id);
    expect(oferecidos).not.toContain(P1.id);
    expect(oferecidos).not.toContain(P2.id);
    for (const id of [P1.id, P2.id]) {
      const r = await copiarProdutos(b.adm, [id, P4.id]);
      expect(r.status).toBe(400);
      expect(await corpo(r)).toMatchObject({ erro: MENSAGEM_PRODUTO_DESCONHECIDO });
    }
    expect(await resultado<unknown[]>(b.adm.chamar('produtos', 'listar'))).toEqual([]);
  });
});

describe('Nossos modelos: quem pode', () => {
  it('sem sessão, cliente e equipe: recusados; a loja Regra 3 copia como as outras (só a oferecida)', async () => {
    const { buffet, em, dona } = await montar();
    const b = await buffet('b');
    const B = 'buffet-b.exemplo.test';
    const estados = async (n: Nav) =>
      Promise.all([n.buscar('/api/nossos-modelos'), copiarReceitas(n, [P4.receitaId!]), marcarNatal(n, P1.id, false), oferecer(n, P4.receitaId!)].map(async (r) => (await r).status));
    expect(await estados(em(B))).toEqual([401, 401, 401, 401]);
    const cliente = em(B);
    expect((await cliente.criarConta({ nome: 'Cida', sobrenome: 'Silva', email: 'cida@b.com', senha: 'senha-cida1' })).status).toBe(200);
    expect(await estados(cliente)).toEqual([403, 403, 403, 403]);
    await criarRepositoriosRemotos('/api', b.adm.buscar).usuarios.salvar({ nome: 'Rita', contato: '(11) 92222-3333', login: 'rita@b.com', perfil: 'cozinha', senha: 'cozinha-1' });
    const cozinha = em(B);
    expect((await cozinha.postar('/api/sessao/entrar', { email: 'rita@b.com', senha: 'cozinha-1' })).status).toBe(200);
    expect(await estados(cozinha)).toEqual([403, 403, 403, 403]);
    expect((await copiarReceitas(dona, [P4.receitaId!])).status).toBe(400);
    expect(await resultado<unknown[]>(b.adm.chamar('receitas', 'listar'))).toEqual([]);
  });
});
