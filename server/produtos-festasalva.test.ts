/**
 * "Produtos Festa salva" (pedido da dona de 05/11/2026), de ponta a ponta na memória: o administrador de um buffet (menos
 * o Regra 3) traz produtos do Regra 3 (com a receita, os insumos sem saldo, a embalagem e as fotos; a origem fica no
 * produto), importar de novo não duplica, "Excluir" tira só os trazidos e as receitas e os insumos que só eles usavam, e
 * ninguém além do administrador do próprio buffet usa as rotas.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import type { Insumo } from '@/dominio/insumos';
import type { TabelaDePrecos } from '@/dominio/custos';
import type { Preparo } from '@/dominio/estoque';
import type { Embalagem, Produto, Receita } from '@/dominio/produtos';
import { precoDaVitrine } from '@/dominio/vitrine';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { BIBLIOTECA, configuracaoDosEnderecos, criarCatalogoNaMemoria } from './buffets';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria } from './membros';
import { criarRegistroDaPlataformaNaMemoria, MENSAGEM_PRODUTO_DESCONHECIDO } from './plataforma';

const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
const HOST_R3 = 'regra3.exemplo.test';
const FOTO = `data:image/png;base64,${Buffer.from([137, 80, 78, 71, 1]).toString('base64')}`;
// P3 usa a mesma receita de P1 (a receita compartilhada); P4 tem a dele
const [P1, P2, P3base, P4] = PRODUTOS_DA_PLANILHA;
const P3: Produto = { ...P3base, receitaId: P1.receitaId };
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
  const produtos = ajustar(PRODUTOS_DA_PLANILHA.map((p) => (p.id === P1.id ? { ...p, fotos: [{ id: 'f1', tipo: 'image/png' }] } : p.id === P3.id ? P3 : p)));
  r3.setItem('encomendas:produtos', JSON.stringify(produtos));
  r3.setItem('encomendas:descricoes-semeadas', 'true');
  r3.setItem('encomendas:produto-midia:f1', JSON.stringify(FOTO));
  r3.setItem('encomendas:pedidos', JSON.stringify([{ id: 'p-do-r3', numero: 5410, contaId: 'c1', itens: [], subtotal: 0, total: 0, criadoEm: '2026-10-01T10:00:00.000Z' }]));
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  const app = criarApp(fonte, {
    autenticacao: falsa.servico,
    membros,
    administradoresDaPlataforma: administradores,
    buffets: { catalogo: criarCatalogoNaMemoria(), configuracao: PRODUCAO },
    registroDaPlataforma: criarRegistroDaPlataformaNaMemoria(),
  });
  /** Um navegador cujo endereço pode mudar (o cookie de um buffet levado a outro). */
  const emVarios = (host: string) => {
    const atual = { host };
    return { nav: navegador({ request: (e: string, o?: RequestInit) => app.request(`http://${atual.host}${e}`, o) }), atual };
  };
  const em = (host: string) => emVarios(host).nav;
  administradores.incluir(falsa.usuarioPorEmail(ACESSO_ADM.email)!.id);
  const dona = em(HOST_R3);
  expect((await dona.entrarComoAdm()).status).toBe(200);
  /** Um buffet novo e o administrador dele já dentro. */
  const buffet = async (letra: string) => {
    const r = await dona.postar('/api/plataforma/buffets', { nome: `Buffet ${letra}`, subdominio: `buffet-${letra}`, administrador: DONO(letra) });
    expect(r.status).toBe(200);
    const { buffet: b } = await corpo<{ buffet: { id: string } }>(r);
    const adm = em(`buffet-${letra}.exemplo.test`);
    expect((await adm.postar('/api/sessao/entrar', { email: DONO(letra).email, senha: DONO(letra).senha })).status).toBe(200);
    return { id: b.id, adm };
  };
  return { app, bancos, r3, dona, em, emVarios, buffet };
}

const lista = (n: Nav) => corpo<{ produtos: { id: string; nome: string; categoria: string; noCardapio: boolean }[] }>(n.buscar('/api/produtos-festasalva'));
const importar = (n: Nav, ids: string[]) => n.postar('/api/produtos-festasalva/importar', { ids });
const excluir = (n: Nav, ids: string[]) => n.postar('/api/produtos-festasalva/excluir', { ids });
const ids = <T extends { id: string }>(xs: T[]) => xs.map((x) => x.id).sort();

describe('"Produtos Festa salva": importar', () => {
  it('copia o produto com a receita, os insumos sem saldo, a embalagem e as fotos, marca a origem; o Regra 3 fica igual', async () => {
    const { buffet, bancos, r3, dona } = await montar();
    const antesDoR3 = r3.getItem('encomendas:produtos');
    const b = await buffet('b');
    // a sessão diz que o botão aparece (desde 12/11/2026 também na loja Regra 3, que copia como as outras)
    expect((await corpo(b.adm.buscar('/api/sessao'))).produtosFestasalva).toBe(true);
    expect((await corpo(dona.buscar('/api/sessao'))).produtosFestasalva).toBe(true);

    const antes = await lista(b.adm);
    expect(antes.produtos).toHaveLength(PRODUTOS_DA_PLANILHA.length);
    expect(antes.produtos.every((p) => !p.noCardapio)).toBe(true);
    expect(antes.produtos.find((p) => p.id === P1.id)).toMatchObject({ id: P1.id, nome: P1.nome, categoria: P1.categoria, noCardapio: false });

    const r = await importar(b.adm, [P1.id]);
    expect(r.status).toBe(200);
    expect((await corpo<{ importados: Record<string, number> }>(r)).importados).toMatchObject({ produtos: 1, receitas: 1, embalagens: 1, arquivos: 1 });
    const produtosB = await resultado<Produto[]>(b.adm.chamar('produtos', 'listar'));
    expect(produtosB.map((p) => [p.id, p.origemNoRegra3, p.categoria])).toEqual([[P1.id, P1.id, P1.categoria]]);
    expect(ids(await resultado<Receita[]>(b.adm.chamar('receitas', 'listar')))).toEqual([P1.receitaId]);
    const insumosB = await resultado<Insumo[]>(b.adm.chamar('insumos', 'listar'));
    expect(insumosB.length).toBeGreaterThan(0);
    expect(insumosB.every((i) => i.saldo === 0 && i.ultimaMovimentacaoEm === undefined)).toBe(true);
    expect(await resultado<unknown[]>(b.adm.chamar('embalagens', 'listar'))).toHaveLength(1);
    // nada de pedidos, clientes nem estoque
    expect(await resultado<unknown[]>(b.adm.chamar('pedidos', 'listar'))).toEqual([]);
    expect(await resultado<unknown[]>(b.adm.chamar('estoque', 'movimentacoes'))).toEqual([]);
    expect(bancos.armazenamentoDe(b.id).getItem('encomendas:produto-midia:f1')).toBe(JSON.stringify(FOTO));
    expect(r3.getItem('encomendas:produtos')).toBe(antesDoR3);

    const depois = await lista(b.adm);
    expect(depois.produtos.filter((p) => p.noCardapio).map((p) => p.id)).toEqual([P1.id]);
  });

  it('importar de novo não duplica (nem o produto, nem a receita, nem os insumos); o que o buffet mudou fica', async () => {
    const { buffet } = await montar();
    const b = await buffet('b');
    await importar(b.adm, [P1.id]);
    const [p] = await resultado<Produto[]>(b.adm.chamar('produtos', 'listar'));
    await resultado(b.adm.chamar('produtos', 'salvar', { ...p, nome: 'Torta do B' }));
    const insumosAntes = ids(await resultado<Insumo[]>(b.adm.chamar('insumos', 'listar')));

    const r = await corpo<{ importados: Record<string, number> }>(importar(b.adm, [P1.id, P1.id]));
    expect(r.importados).toMatchObject({ produtos: 0, receitas: 0, insumos: 0, embalagens: 0 });
    // P3 usa a mesma receita: entra o produto, a receita não se repete
    expect((await corpo<{ importados: Record<string, number> }>(importar(b.adm, [P3.id]))).importados).toMatchObject({ produtos: 1, receitas: 0, insumos: 0 });
    const produtosB = await resultado<Produto[]>(b.adm.chamar('produtos', 'listar'));
    expect(produtosB.map((x) => [x.id, x.nome])).toEqual([
      [P1.id, 'Torta do B'],
      [P3.id, P3.nome],
    ]);
    expect(ids(await resultado<Receita[]>(b.adm.chamar('receitas', 'listar')))).toEqual([P1.receitaId]);
    expect(ids(await resultado<Insumo[]>(b.adm.chamar('insumos', 'listar')))).toEqual(insumosAntes);
  });

  it('um produto que não existe no Regra 3 recusa (nada entra)', async () => {
    const { buffet } = await montar();
    const b = await buffet('b');
    const r = await importar(b.adm, [P1.id, 'nao-existe']);
    expect(r.status).toBe(400);
    expect(await corpo(r)).toMatchObject({ erro: MENSAGEM_PRODUTO_DESCONHECIDO });
    expect(await resultado<unknown[]>(b.adm.chamar('produtos', 'listar'))).toEqual([]);
  });
});

describe('"Produtos Festa salva": excluir', () => {
  it('tira só os trazidos e as receitas e os insumos que só eles usavam; o produto próprio e a receita compartilhada ficam', async () => {
    const { buffet } = await montar();
    const b = await buffet('b');
    expect((await importar(b.adm, [P1.id, P2.id, P3.id, P4.id])).status).toBe(200);
    // um produto do próprio buffet, com a receita de P2
    const proprio = await resultado<Produto>(
      b.adm.chamar('produtos', 'criar', { nome: 'Torta da casa', categoria: P2.categoria, disponibilidade: 'oculto', embalagemId: P2.embalagemId, receitaId: P2.receitaId, modoDePreco: 'informado', precoInformado: 50 }),
    );
    expect(proprio.origemNoRegra3).toBeUndefined();

    // o mesmo resultado esperado: um buffet que trouxe só os que ficam
    const c = await buffet('c');
    await importar(c.adm, [P2.id, P3.id]);
    const insumosEsperados = ids(await resultado<Insumo[]>(c.adm.chamar('insumos', 'listar')));

    // P1 (receita compartilhada com P3), P2 (receita usada pelo produto próprio) e P4 (receita só dele); o próprio não sai por aqui
    const r = await excluir(b.adm, [P1.id, P2.id, P4.id, proprio.id]);
    expect(r.status).toBe(200);
    expect((await corpo<{ excluidos: Record<string, number> }>(r)).excluidos).toMatchObject({ produtos: 3, receitas: 1 });
    expect(ids(await resultado<Produto[]>(b.adm.chamar('produtos', 'listar')))).toEqual([P3.id, proprio.id].sort());
    expect(ids(await resultado<Receita[]>(b.adm.chamar('receitas', 'listar')))).toEqual([P1.receitaId, P2.receitaId].sort());
    expect(ids(await resultado<Insumo[]>(b.adm.chamar('insumos', 'listar')))).toEqual(insumosEsperados);
    const marcados = (await lista(b.adm)).produtos.filter((p) => p.noCardapio).map((p) => p.id);
    expect(marcados).toEqual([P3.id]);

    // trazer de novo depois de excluir: volta com a receita e os insumos
    expect((await corpo<{ importados: Record<string, number> }>(importar(b.adm, [P4.id]))).importados).toMatchObject({ produtos: 1, receitas: 1 });
    expect(ids(await resultado<Receita[]>(b.adm.chamar('receitas', 'listar')))).toContain(P4.receitaId);
  });
});

describe('"Produtos Festa salva": quem pode', () => {
  it('sem sessão, cliente, equipe e administrador de outro buffet: recusados; a loja Regra 3 vê a lista como as outras', async () => {
    const { buffet, em, emVarios, dona } = await montar();
    const b = await buffet('b');
    await buffet('c');
    const B = 'buffet-b.exemplo.test';
    const rotas = (n: Nav) => [n.buscar('/api/produtos-festasalva'), importar(n, [P1.id]), excluir(n, [P1.id])];
    const estados = async (n: Nav) => Promise.all(rotas(n).map(async (r) => (await r).status));

    // sem sessão
    expect(await estados(em(B))).toEqual([401, 401, 401]);
    // a cliente de B
    const cliente = em(B);
    expect((await cliente.criarConta({ nome: 'Cida', sobrenome: 'Silva', email: 'cida@b.com', senha: 'senha-cida1' })).status).toBe(200);
    expect(await estados(cliente)).toEqual([403, 403, 403]);
    // a cozinha de B
    await criarRepositoriosRemotos('/api', b.adm.buscar).usuarios.salvar({ nome: 'Rita', contato: '(11) 92222-3333', login: 'rita@b.com', perfil: 'cozinha', senha: 'cozinha-1' });
    const cozinha = em(B);
    expect((await cozinha.postar('/api/sessao/entrar', { email: 'rita@b.com', senha: 'cozinha-1' })).status).toBe(200);
    expect(await estados(cozinha)).toEqual([403, 403, 403]);
    // o administrador de C levando a sessão dele para o endereço de B
    const deC = emVarios('buffet-c.exemplo.test');
    expect((await deC.nav.postar('/api/sessao/entrar', { email: DONO('c').email, senha: DONO('c').senha })).status).toBe(200);
    deC.atual.host = B;
    expect(await estados(deC.nav)).toEqual([401, 401, 401]);
    // o administrador da loja Regra 3 (a dona): desde 12/11/2026 copia da biblioteca como as outras
    expect((await dona.buscar('/api/produtos-festasalva')).status).toBe(200);
    // nada mudou em B
    expect(await resultado<unknown[]>(b.adm.chamar('produtos', 'listar'))).toEqual([]);
  });
});

describe('"Produtos Festa salva": a revisão de 05/11/2026', () => {
  /** O que o Regra 3 tem (pela dona). */
  const doRegra3 = async (dona: Nav) => ({
    receitas: await resultado<Receita[]>(dona.naBiblioteca('receitas', 'listar')),
    insumos: await resultado<Insumo[]>(dona.naBiblioteca('insumos', 'listar')),
  });

  it('a receita do buffet com o mesmo id fica; a trazida ganha outro id (e a marca); o insumo de mesmo nome do buffet nunca sai', async () => {
    const { buffet, bancos, dona } = await montar();
    const r3 = await doRegra3(dona);
    const b = await buffet('b');
    // um insumo da receita de P4, cadastrado no buffet com outro id (sem a marca)
    const c = await buffet('c');
    // sem os insumos com que o buffet nasce (05/11/2026), para a importação trazer os da receita com a marca
    bancos.armazenamentoDe(c.id).setItem('encomendas:insumos', '[]');
    await importar(c.adm, [P4.id]);
    const daReceita = (await resultado<Insumo[]>(c.adm.chamar('insumos', 'listar'))).find((i) => i.origemNoRegra3)!;
    const { origemNoRegra3: _o, ...semMarca } = daReceita;
    const meuInsumo: Insumo = { ...semMarca, id: 'meu-insumo' };
    const minhaReceita: Receita = { id: P4.receitaId!, titulo: 'Receita da casa', categoria: 'Tortas', blocos: [], componentes: [] };
    bancos.armazenamentoDe(b.id).setItem('encomendas:receitas', JSON.stringify([minhaReceita]));
    bancos.armazenamentoDe(b.id).setItem('encomendas:insumos', JSON.stringify([meuInsumo]));

    expect((await importar(b.adm, [P4.id])).status).toBe(200);
    const [p4] = await resultado<Produto[]>(b.adm.chamar('produtos', 'listar'));
    expect(p4.receitaId).toBe(`${P4.receitaId}-2`);
    const receitas = await resultado<Receita[]>(b.adm.chamar('receitas', 'listar'));
    expect(receitas.find((r) => r.id === P4.receitaId)?.titulo).toBe('Receita da casa');
    expect(receitas.find((r) => r.id === `${P4.receitaId}-2`)).toMatchObject({ origemNoRegra3: P4.receitaId, titulo: r3.receitas.find((r) => r.id === P4.receitaId)!.titulo });
    const insumos = await resultado<Insumo[]>(b.adm.chamar('insumos', 'listar'));
    expect(insumos.filter((i) => i.nome === meuInsumo.nome).map((i) => i.id)).toEqual(['meu-insumo']);

    expect((await excluir(b.adm, [P4.id])).status).toBe(200);
    expect(await resultado<unknown[]>(b.adm.chamar('produtos', 'listar'))).toEqual([]);
    expect(ids(await resultado<Receita[]>(b.adm.chamar('receitas', 'listar')))).toEqual([P4.receitaId]);
    expect((await resultado<Insumo[]>(b.adm.chamar('insumos', 'listar'))).map((i) => i.id)).toEqual(['meu-insumo']);
  });

  it('o produto com encomenda em aberto fica (até ser entregue); com a entregue ou a cancelada, sai', async () => {
    const { buffet, bancos } = await montar();
    const b = await buffet('b');
    await importar(b.adm, [P1.id, P2.id, P4.id]);
    const encomenda = (id: string, produtoId: string, extra: Record<string, unknown>) => ({
      id,
      numero: 1,
      contaId: 'c1',
      itens: [{ produtoId, nome: 'x', modo: 'unidade', quantidade: 1, precoAplicado: 1, valor: 1 }],
      subtotal: 1,
      total: 1,
      situacaoDoPagamento: 'Pago',
      situacaoDaEntrega: 'A preparar',
      criadoEm: '2026-11-01T10:00:00.000Z',
      ...extra,
    });
    bancos.armazenamentoDe(b.id).setItem(
      'encomendas:pedidos',
      JSON.stringify([
        encomenda('e1', P1.id, {}),
        encomenda('e2', P2.id, { situacaoDaEntrega: 'Entregue' }),
        encomenda('e3', P4.id, { cancelamento: { em: '2026-11-02T10:00:00.000Z', motivo: 'Desistiu' } }),
      ]),
    );
    const r = await corpo<{ excluidos: { produtos: number; mantidos: string[] } }>(excluir(b.adm, [P1.id, P2.id, P4.id]));
    expect(r.excluidos).toMatchObject({ produtos: 2, mantidos: [P1.id] });
    expect(ids(await resultado<Produto[]>(b.adm.chamar('produtos', 'listar')))).toEqual([P1.id]);
  });

  it('o buffet da cópia antiga (sem a marca): "Já no seu cardápio", importar não duplica, "Excluir" tira o produto e a receita; os insumos sem a marca e o cadastrado à mão nunca', async () => {
    const { buffet, bancos, dona } = await montar();
    const r3 = await doRegra3(dona);
    const b = await buffet('b');
    // como a cópia de "Nova loja" gravava: os mesmos ids, sem a marca; P2 aqui foi cadastrado à mão com o mesmo id
    const receitaDeP1 = r3.receitas.find((r) => r.id === P1.receitaId)!;
    const arm = bancos.armazenamentoDe(b.id);
    arm.setItem('encomendas:produtos', JSON.stringify([P1, { ...P2, criadoNoAdm: true }]));
    arm.setItem('encomendas:receitas', JSON.stringify([receitaDeP1]));
    arm.setItem('encomendas:insumos', JSON.stringify(r3.insumos.map((i) => ({ ...i, saldo: 0 }))));

    const marcados = (await lista(b.adm)).produtos.filter((p) => p.noCardapio).map((p) => p.id);
    expect(marcados).toEqual([P1.id]);
    expect((await corpo<{ importados: Record<string, number> }>(importar(b.adm, [P1.id]))).importados).toMatchObject({ produtos: 0, receitas: 0 });
    const antes = (await resultado<Insumo[]>(b.adm.chamar('insumos', 'listar'))).length;
    const r = await corpo<{ excluidos: Record<string, number> }>(excluir(b.adm, [P1.id, P2.id]));
    expect(r.excluidos).toMatchObject({ produtos: 1, receitas: 1 });
    // os insumos sem a marca (aqui com o mesmo id e o mesmo nome dos do Regra 3, como os de um buffet) nunca saem
    expect(r.excluidos.insumos).toBe(0);
    expect(ids(await resultado<Insumo[]>(b.adm.chamar('insumos', 'listar'))).length).toBe(antes);
    expect(ids(await resultado<Produto[]>(b.adm.chamar('produtos', 'listar')))).toEqual([P2.id]);
  });

  it('dois pedidos de importar ao mesmo tempo não duplicam', async () => {
    const { buffet } = await montar();
    const b = await buffet('b');
    const respostas = await Promise.all([importar(b.adm, [P1.id]), importar(b.adm, [P1.id])]);
    expect(respostas.some((r) => r.status === 200)).toBe(true);
    expect(ids(await resultado<Produto[]>(b.adm.chamar('produtos', 'listar')))).toEqual([P1.id]);
    expect(ids(await resultado<Receita[]>(b.adm.chamar('receitas', 'listar')))).toEqual([P1.receitaId]);
  });

  it('só os produtos da vitrine do Regra 3: o "Fora da vitrine" não aparece nem entra; o já trazido continua na lista para sair', async () => {
    const { buffet, r3 } = await montar((ps) => ps.map((p) => (p.id === P2.id ? { ...p, disponibilidade: 'oculto' as const } : p)));
    const b = await buffet('b');
    expect((await lista(b.adm)).produtos.map((p) => p.id)).not.toContain(P2.id);
    const r = await importar(b.adm, [P2.id]);
    expect(r.status).toBe(400);
    expect(await corpo(r)).toMatchObject({ erro: MENSAGEM_PRODUTO_DESCONHECIDO });
    // trazido e depois tirado da vitrine do Regra 3
    await importar(b.adm, [P1.id]);
    const doR3 = JSON.parse(r3.getItem('encomendas:produtos')!) as Produto[];
    r3.setItem('encomendas:produtos', JSON.stringify(doR3.map((p) => (p.id === P1.id ? { ...p, disponibilidade: 'oculto' } : p))));
    expect((await lista(b.adm)).produtos.find((p) => p.id === P1.id)).toMatchObject({ noCardapio: true });
    // importar de novo o já trazido que saiu da vitrine não recusa (nada entra)
    expect((await corpo<{ importados: Record<string, number> }>(importar(b.adm, [P1.id]))).importados).toMatchObject({ produtos: 0 });
    expect((await excluir(b.adm, [P1.id])).status).toBe(200);
    expect((await lista(b.adm)).produtos.map((p) => p.id)).not.toContain(P1.id);
  });
});

describe('"Produtos Festa salva" com as categorias da vitrine do buffet (04/11/2026)', () => {
  it('a categoria do Regra 3 que o buffet não tem entra no fim da lista e o produto salva; a que ele tem não se repete', async () => {
    const { buffet } = await montar((ps) => ps.map((p) => (p.id === P4.id ? { ...p, categoria: 'Especiais de Natal' } : p)));
    const b = await buffet('b');
    const antes = await resultado<string[]>(b.adm.chamar('categorias', 'listar'));
    expect(antes).toContain(P1.categoria);
    expect((await importar(b.adm, [P1.id, P4.id])).status).toBe(200);
    expect(await resultado<string[]>(b.adm.chamar('categorias', 'listar'))).toEqual([...antes, 'Especiais de Natal']);
    const p4 = (await resultado<Produto[]>(b.adm.chamar('produtos', 'listar'))).find((p) => p.id === P4.id)!;
    expect(p4.categoria).toBe('Especiais de Natal');
    expect((await b.adm.chamar('produtos', 'salvar', { ...p4, nome: 'Torta de Natal do B' })).status).toBe(200);
    // importar outro da mesma categoria não repete
    await importar(b.adm, [P2.id]);
    const depois = await resultado<string[]>(b.adm.chamar('categorias', 'listar'));
    expect(depois.filter((c) => c === 'Especiais de Natal')).toHaveLength(1);
    expect(depois.filter((c) => c === P2.categoria)).toHaveLength(1);
  });
});

describe('"Produtos Festa salva": o preço de venda do Regra 3 na lista (pedido da dona de 10/11/2026)', () => {
  it('cada produto vem com o preço da vitrine do Regra 3; nada de custo nem foto', async () => {
    const { buffet, dona } = await montar();
    const b = await buffet('b');
    const [produtos, receitas, precos, embalagens, insumos, preparos] = await Promise.all([
      resultado<Produto[]>(dona.naBiblioteca('produtos', 'listar')),
      resultado<Receita[]>(dona.naBiblioteca('receitas', 'listar')),
      resultado<TabelaDePrecos>(dona.naBiblioteca('precos', 'obter')),
      resultado<Embalagem[]>(dona.naBiblioteca('embalagens', 'listar')),
      resultado<Insumo[]>(dona.naBiblioteca('insumos', 'listar')),
      resultado<Preparo[]>(dona.naBiblioteca('preparos', 'listar')),
    ]);
    const itens = (await lista(b.adm)).produtos as unknown as { id: string; preco: number | null }[];
    const p1 = itens.find((p) => p.id === P1.id)!;
    for (const item of itens) {
      const original = produtos.find((p) => p.id === item.id)!;
      expect(item.preco).toBe(precoDaVitrine(original, receitas, precos, embalagens, { insumos, preparos }));
      expect(Object.keys(item).sort()).toEqual(['categoria', 'id', 'nome', 'noCardapio', 'preco'].sort());
    }
    expect(typeof p1.preco).toBe('number');
  });
});
