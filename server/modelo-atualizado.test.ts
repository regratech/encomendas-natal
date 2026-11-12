/**
 * "Avisar as lojas" e "Atualizar com a versão do Festa salva" (desenho de 09/11/2026, item 4), de ponta a ponta na memória:
 * o ADM do Regra 3 avisa uma mudança num produto ou numa receita; o aviso vai só aos buffets que têm a cópia; cada buffet
 * troca a cópia dele pela versão atual do Regra 3 só quando clica (mantendo o preço de venda, a vitrine e a categoria
 * dele); nada muda no Regra 3.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { CHAVE_DOS_AVISOS_DA_PLATAFORMA, type CaixaDeEntrada } from '@/dominio/caixa-de-entrada';
import type { Insumo } from '@/dominio/insumos';
import type { Produto, Receita } from '@/dominio/produtos';
import { emFrase } from '@/lib/titulo';
import { precoSemEmbalagem } from '@/dominio/precificacao';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarApp } from './app';
import { criarBancosNaMemoria, type BancoDeChaves } from './banco-de-chaves';
import { BIBLIOTECA, configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria } from './membros';
import {
  criarRegistroDaPlataformaNaMemoria,
  MENSAGEM_AVISO_SEM_ATUALIZACAO,
  MENSAGEM_PRODUTO_DESCONHECIDO,
  MENSAGEM_SEM_A_COPIA,
  TIPO_DO_AVISO_DE_MODELO,
} from './plataforma';

const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
const HOST_R3 = 'regra3.exemplo.test';
const FOTO_1 = `data:image/png;base64,${Buffer.from([137, 80, 78, 71, 1]).toString('base64')}`;
const FOTO_2 = `data:image/png;base64,${Buffer.from([137, 80, 78, 71, 2]).toString('base64')}`;
const [P1, , , P4] = PRODUTOS_DA_PLANILHA;
const DONO = (letra: string) => ({ nome: `Dono ${letra}`, email: `dono@buffet${letra}.com`, senha: `senha-do-${letra}1` });

type Nav = ReturnType<typeof navegador>;
const corpo = async <T = Record<string, unknown>>(r: Response | Promise<Response>) => (await (await r).json()) as T;

async function montar() {
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const membros = criarMembrosNaMemoria();
  const administradores = criarAdministradoresNaMemoria();
  const bancos = criarBancosNaMemoria();
  // os modelos moram na biblioteca (12/11/2026), não mais na loja Regra 3
  const r3 = bancos.armazenamentoDe(BIBLIOTECA);
  // os avisos da plataforma continuam guardados na loja Regra 3
  const loja3 = bancos.armazenamentoDe(REGRA_3);
  r3.setItem('encomendas:produtos', JSON.stringify(PRODUTOS_DA_PLANILHA.map((p) => (p.id === P1.id ? { ...p, fotos: [{ id: 'f1', tipo: 'image/png' }] } : p))));
  r3.setItem('encomendas:descricoes-semeadas', 'true');
  r3.setItem('encomendas:produto-midia:f1', JSON.stringify(FOTO_1));
  /** Um banco trocado por buffet (o conflito na gravação, a leitura que falha). */
  const ajustes = new Map<string, (b: BancoDeChaves) => BancoDeChaves>();
  const comAjustes = { ...bancos, doBuffet: (id: string) => (ajustes.get(id) ?? ((b: BancoDeChaves) => b))(bancos.doBuffet(id)) };
  const fonte = criarFonteSemEstado(comAjustes, { esperar: async () => undefined, avisar: () => undefined, estrito: true });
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
    return { id: b.id, adm, dados: bancos.armazenamentoDe(b.id) };
  };
  return { r3, loja3, dona, buffet, ajustes };
}

const avisar = (n: Nav, item: 'produto' | 'receita', id: string, recado?: string) => n.postar('/api/nossos-modelos/avisar', { item, id, ...(recado !== undefined && { recado }) });
const atualizar = (n: Nav, id: string) => n.postar('/api/caixa-de-entrada/atualizar', { id });
const caixa = (n: Nav) => corpo<CaixaDeEntrada>(n.buscar('/api/caixa-de-entrada'));
const copiarProdutos = (n: Nav, ids: string[]) => n.postar('/api/produtos-festasalva/importar', { ids });
const excluirProdutos = (n: Nav, ids: string[]) => n.postar('/api/produtos-festasalva/excluir', { ids });
const lerLista = <T>(arm: Pick<Storage, 'getItem'>, chave: string) => JSON.parse(arm.getItem(chave) ?? '[]') as T[];

describe('Avisar as lojas', () => {
  it('o aviso vai só aos buffets que têm a cópia do produto (com o recado); o Regra 3 fica igual', async () => {
    const { dona, buffet, r3, loja3 } = await montar();
    const b = await buffet('b');
    const c = await buffet('c');
    const d = await buffet('d');
    expect((await copiarProdutos(b.adm, [P1.id])).status).toBe(200);
    // d copiou e depois tirou do buffet: não recebe
    expect((await copiarProdutos(d.adm, [P1.id])).status).toBe(200);
    expect((await excluirProdutos(d.adm, [P1.id])).status).toBe(200);
    const produtosDoR3 = r3.getItem('encomendas:produtos');

    const r = await avisar(dona, 'produto', P1.id, '  Nova foto e receita revista.  ');
    expect(r.status).toBe(200);
    expect(await corpo(r)).toEqual({ buffets: 1 });
    const guardados = JSON.parse(loja3.getItem(CHAVE_DOS_AVISOS_DA_PLATAFORMA)!) as { para: string[]; tipo: string; acao: unknown }[];
    expect(guardados).toHaveLength(1);
    expect(guardados[0]).toMatchObject({ tipo: TIPO_DO_AVISO_DE_MODELO, para: [b.id], acao: { tipo: 'atualizar-modelo', item: 'produto', id: P1.id } });

    const [aviso] = (await caixa(b.adm)).festaSalva;
    expect(aviso.titulo).toBe(`Produto atualizado no Festa salva: ${emFrase(P1.nome)}`);
    expect(aviso.texto).toBe('Você pode atualizar a sua cópia com a versão do Festa salva ou continuar com a sua.\n\nNova foto e receita revista.');
    expect(aviso).toMatchObject({ lida: false, atualizado: false });
    expect((await caixa(c.adm)).festaSalva).toEqual([]);
    expect((await caixa(d.adm)).festaSalva).toEqual([]);
    expect(r3.getItem('encomendas:produtos')).toBe(produtosDoR3);
  });

  it('sem cópia em nenhum buffet: nenhum aviso; item que não existe: recusa; só o ADM do Regra 3 avisa', async () => {
    const { dona, buffet, r3, loja3 } = await montar();
    const b = await buffet('b');
    expect(await corpo(avisar(dona, 'produto', P1.id))).toEqual({ buffets: 0 });
    expect(loja3.getItem(CHAVE_DOS_AVISOS_DA_PLATAFORMA)).toBeNull();
    const r = await avisar(dona, 'produto', 'nao-existe');
    expect(r.status).toBe(400);
    expect(await corpo(r)).toMatchObject({ erro: MENSAGEM_PRODUTO_DESCONHECIDO });
    expect((await avisar(dona, 'outra coisa' as 'produto', P1.id)).status).toBe(400);
    expect((await avisar(b.adm, 'produto', P1.id)).status).toBe(403);
  });
});

describe('Atualizar com a versão do Festa salva', () => {
  it('produto: troca o conteúdo, a receita (com o insumo novo de saldo zero) e as fotos; mantém o preço, a vitrine e a categoria do buffet', async () => {
    const { dona, buffet, r3 } = await montar();
    const b = await buffet('b');
    const c = await buffet('c');
    expect((await copiarProdutos(b.adm, [P1.id])).status).toBe(200);
    expect((await copiarProdutos(c.adm, [P1.id])).status).toBe(200);

    // o buffet b mexe na cópia dele: preço, vitrine, categoria e nome
    const [copia] = lerLista<Produto>(b.dados, 'encomendas:produtos');
    b.dados.setItem(
      'encomendas:produtos',
      JSON.stringify([{ ...copia, nome: 'Nome da loja', categoria: 'Minha categoria', disponibilidade: 'esgotado', modoDePreco: 'informado', precoInformado: 99, percentualVenda: 0.5, unidadeDeVenda: 'bandeja' }]),
    );
    const receitaDoBuffet = lerLista<Receita>(b.dados, 'encomendas:receitas').find((x) => x.id === copia.receitaId)!;

    // o Regra 3 muda o produto (nome, descrição, custo, foto) e a receita (título e um insumo que o buffet não tem)
    const insumosDoR3 = await resultado<Insumo[]>(dona.naBiblioteca('insumos', 'listar'));
    const cardamomo: Insumo = { ...insumosDoR3[0], id: 'cardamomo-r3', nome: 'Cardamomo de teste', saldo: 7 };
    r3.setItem('encomendas:insumos', JSON.stringify([...insumosDoR3, cardamomo]));
    const receitasDoR3 = await resultado<Receita[]>(dona.naBiblioteca('receitas', 'listar'));
    r3.setItem(
      'encomendas:receitas',
      JSON.stringify(receitasDoR3.map((x) => (x.id === P1.receitaId ? { ...x, titulo: 'Receita revista', componentes: [{ tipo: 'insumo', id: 'cardamomo-r3', quantidade: 2, unidade: 'G' }] } : x))),
    );
    const produtosDoR3 = lerLista<Produto>(r3, 'encomendas:produtos').map((p) =>
      p.id === P1.id ? { ...p, nome: 'Nome novo do Regra 3', descricao: 'Descrição nova.', custo: 12.5, categoria: 'Outra do Regra 3', fotos: [{ id: 'f2', tipo: 'image/png' }] } : p,
    );
    r3.setItem('encomendas:produtos', JSON.stringify(produtosDoR3));
    r3.setItem('encomendas:produto-midia:f2', JSON.stringify(FOTO_2));
    const r3Antes = { produtos: r3.getItem('encomendas:produtos'), receitas: r3.getItem('encomendas:receitas'), insumos: r3.getItem('encomendas:insumos') };

    expect(await corpo(avisar(dona, 'produto', P1.id))).toEqual({ buffets: 2 });
    // nada muda em buffet nenhum sem o clique
    expect(lerLista<Produto>(b.dados, 'encomendas:produtos')[0].nome).toBe('Nome da loja');
    expect(lerLista<Produto>(c.dados, 'encomendas:produtos')[0].nome).toBe(P1.nome);

    const [aviso] = (await caixa(b.adm)).festaSalva;
    const r = await atualizar(b.adm, aviso.id);
    expect(r.status).toBe(200);

    const [depois] = lerLista<Produto>(b.dados, 'encomendas:produtos');
    expect(depois).toMatchObject({
      id: copia.id,
      origemNoRegra3: P1.id,
      nome: 'Nome novo do Regra 3',
      descricao: 'Descrição nova.',
      custo: 12.5,
      fotos: [{ id: 'f2', tipo: 'image/png' }],
      // do buffet
      categoria: 'Minha categoria',
      disponibilidade: 'esgotado',
      modoDePreco: 'informado',
      precoInformado: 99,
      percentualVenda: 0.5,
      unidadeDeVenda: 'bandeja',
      receitaId: receitaDoBuffet.id,
    });
    // as fotos: a nova entrou, a antiga saiu
    expect(b.dados.getItem('encomendas:produto-midia:f2')).toBe(JSON.stringify(FOTO_2));
    expect(b.dados.getItem('encomendas:produto-midia:f1')).toBeNull();
    // a receita: a mesma do buffet (id), com o conteúdo do Regra 3 e o insumo novo com saldo zero
    const receita = lerLista<Receita>(b.dados, 'encomendas:receitas').find((x) => x.id === receitaDoBuffet.id)!;
    expect(receita).toMatchObject({ titulo: 'Receita revista', origemNoRegra3: P1.receitaId });
    const insumos = await resultado<Insumo[]>(b.adm.chamar('insumos', 'listar'));
    const novo = insumos.find((i) => i.nome === 'Cardamomo de teste')!;
    expect(novo).toMatchObject({ saldo: 0, origemNoRegra3: 'cardamomo-r3' });
    expect(receita.componentes).toEqual([{ tipo: 'insumo', id: novo.id, quantidade: 2, unidade: 'G' }]);

    // o aviso mostra que foi feito; atualizar de novo só confere (nada se repete)
    expect((await caixa(b.adm)).festaSalva[0]).toMatchObject({ atualizado: true, lida: true });
    expect((await atualizar(b.adm, aviso.id)).status).toBe(200);
    expect(lerLista<Produto>(b.dados, 'encomendas:produtos')).toHaveLength(1);
    expect((await resultado<Insumo[]>(b.adm.chamar('insumos', 'listar'))).filter((i) => i.nome === 'Cardamomo de teste')).toHaveLength(1);

    // quem não clicou fica com a dele; o Regra 3 fica igual
    expect(lerLista<Produto>(c.dados, 'encomendas:produtos')[0]).toMatchObject({ nome: P1.nome, fotos: [{ id: 'f1', tipo: 'image/png' }] });
    expect({ produtos: r3.getItem('encomendas:produtos'), receitas: r3.getItem('encomendas:receitas'), insumos: r3.getItem('encomendas:insumos') }).toEqual(r3Antes);
  });

  it('receita: troca a receita copiada sozinha pela do Regra 3 (mesmo id, segue copiada sozinha)', async () => {
    const { dona, buffet, r3 } = await montar();
    expect((await dona.postar('/api/nossos-modelos/receitas/oferecer', { id: P4.receitaId, oferecida: true })).status).toBe(200);
    const b = await buffet('b');
    const c = await buffet('c');
    expect((await b.adm.postar('/api/nossos-modelos/receitas/copiar', { ids: [P4.receitaId] })).status).toBe(200);
    const receitasDoR3 = await resultado<Receita[]>(dona.naBiblioteca('receitas', 'listar'));
    r3.setItem('encomendas:receitas', JSON.stringify(receitasDoR3.map((x) => (x.id === P4.receitaId ? { ...x, titulo: 'Título novo' } : x))));

    expect(await corpo(avisar(dona, 'receita', P4.receitaId!))).toEqual({ buffets: 1 });
    const [aviso] = (await caixa(b.adm)).festaSalva;
    expect(aviso.titulo).toBe('Receita atualizada no Festa salva: Título novo');
    expect(aviso.texto).toBe('Você pode atualizar a sua cópia com a versão do Festa salva ou continuar com a sua.');
    expect((await caixa(c.adm)).festaSalva).toEqual([]);
    expect((await atualizar(b.adm, aviso.id)).status).toBe(200);
    const [receita] = lerLista<Receita>(b.dados, 'encomendas:receitas');
    expect(receita).toMatchObject({ id: P4.receitaId, titulo: 'Título novo', origemNoRegra3: P4.receitaId, copiadaSozinha: true });
  });

  it('o servidor confere: o aviso precisa ser para o buffet, ter o que atualizar e o buffet ainda ter a cópia', async () => {
    const { dona, buffet } = await montar();
    const b = await buffet('b');
    const c = await buffet('c');
    expect((await copiarProdutos(b.adm, [P1.id])).status).toBe(200);
    await avisar(dona, 'produto', P1.id);
    const [aviso] = (await caixa(b.adm)).festaSalva;
    // outro buffet com o id do aviso de b
    const deOutro = await atualizar(c.adm, aviso.id);
    expect(deOutro.status).toBe(400);
    expect(await corpo(deOutro)).toMatchObject({ erro: MENSAGEM_AVISO_SEM_ATUALIZACAO });
    // um aviso comum (sem ação)
    await dona.postar('/api/plataforma/avisos', { titulo: 'Oi', texto: 'Um aviso para todos.' });
    const comum = (await caixa(b.adm)).festaSalva.find((a) => a.titulo === 'Oi')!;
    expect(await corpo(atualizar(b.adm, comum.id))).toMatchObject({ erro: MENSAGEM_AVISO_SEM_ATUALIZACAO });
    // o buffet tirou a cópia depois do aviso
    expect((await excluirProdutos(b.adm, [P1.id])).status).toBe(200);
    const semCopia = await atualizar(b.adm, aviso.id);
    expect(semCopia.status).toBe(400);
    expect(await corpo(semCopia)).toMatchObject({ erro: MENSAGEM_SEM_A_COPIA });
    expect(lerLista<Produto>(b.dados, 'encomendas:produtos')).toEqual([]);
    // a loja Regra 3 atualiza como as outras (12/11/2026), mas este aviso não é para ela
    expect((await atualizar(dona, aviso.id)).status).toBe(400);
  });

  it('o arquivo que a cópia já tem não é enviado de novo: num conflito da gravação, a foto continua no buffet', async () => {
    const { dona, buffet, r3, ajustes } = await montar();
    const b = await buffet('b');
    expect((await copiarProdutos(b.adm, [P1.id])).status).toBe(200);
    r3.setItem('encomendas:produtos', JSON.stringify(lerLista<Produto>(r3, 'encomendas:produtos').map((p) => (p.id === P1.id ? { ...p, nome: 'Nome novo' } : p))));
    await avisar(dona, 'produto', P1.id);
    const [aviso] = (await caixa(b.adm)).festaSalva;
    // a gravação perde sempre (outra gravação ganhou em todas as tentativas): o pedido desiste e nada some
    ajustes.set(b.id, (banco) => ({ ...banco, gravar: async (m) => ({ conflito: m.map((x) => x.chave) }) }));
    expect((await atualizar(b.adm, aviso.id)).status).not.toBe(200);
    ajustes.delete(b.id);
    expect(b.dados.getItem('encomendas:produto-midia:f1')).toBe(JSON.stringify(FOTO_1));
    // e depois, sem conflito, atualiza
    expect((await atualizar(b.adm, aviso.id)).status).toBe(200);
    expect(lerLista<Produto>(b.dados, 'encomendas:produtos')[0]).toMatchObject({ nome: 'Nome novo', fotos: [{ id: 'f1', tipo: 'image/png' }] });
    expect(b.dados.getItem('encomendas:produto-midia:f1')).toBe(JSON.stringify(FOTO_1));
  });

  it('a cópia antiga (sem a marca de origem): a receita renomeada no Regra 3 é trocada, não repetida', async () => {
    const { dona, buffet, r3 } = await montar();
    const b = await buffet('b');
    expect((await copiarProdutos(b.adm, [P1.id, P4.id])).status).toBe(200);
    // como a cópia de "Nova loja" de antes de 05/11/2026: sem as marcas de origem nas receitas
    b.dados.setItem('encomendas:receitas', JSON.stringify(lerLista<Receita>(b.dados, 'encomendas:receitas').map(({ origemNoRegra3: _o, ...r }) => r)));
    const receitasDoR3 = await resultado<Receita[]>(dona.naBiblioteca('receitas', 'listar'));
    r3.setItem('encomendas:receitas', JSON.stringify(receitasDoR3.map((x) => (x.id === P1.receitaId || x.id === P4.receitaId ? { ...x, titulo: `${x.titulo} revista` } : x))));
    const antes = lerLista<Receita>(b.dados, 'encomendas:receitas').length;

    // produto: a receita ligada a ele (mesmo id, sem a marca) é a cópia
    await avisar(dona, 'produto', P1.id);
    expect((await atualizar(b.adm, (await caixa(b.adm)).festaSalva[0].id)).status).toBe(200);
    // receita: a cópia antiga é reconhecida pelo id, mesmo com outro título
    expect(await corpo(avisar(dona, 'receita', P4.receitaId!))).toEqual({ buffets: 1 });
    expect((await atualizar(b.adm, (await caixa(b.adm)).festaSalva[0].id)).status).toBe(200);

    const receitas = lerLista<Receita>(b.dados, 'encomendas:receitas');
    expect(receitas).toHaveLength(antes);
    expect(receitas.find((r) => r.id === P1.receitaId)?.titulo).toMatch(/revista$/);
    expect(receitas.find((r) => r.id === P4.receitaId)?.titulo).toMatch(/revista$/);
    expect(lerLista<Produto>(b.dados, 'encomendas:produtos').find((p) => p.origemNoRegra3 === P1.id)?.receitaId).toBe(P1.receitaId);
  });

  it('o preço calculado: o buffet mantém o % de venda dele e o preço segue o custo novo do Regra 3', async () => {
    const { dona, buffet, r3 } = await montar();
    const b = await buffet('b');
    expect((await copiarProdutos(b.adm, [P1.id])).status).toBe(200);
    const [copia] = lerLista<Produto>(b.dados, 'encomendas:produtos');
    b.dados.setItem('encomendas:produtos', JSON.stringify([{ ...copia, percentualVenda: 40 }]));
    const precoAntes = precoSemEmbalagem({ ...copia, percentualVenda: 40 });
    r3.setItem('encomendas:produtos', JSON.stringify(lerLista<Produto>(r3, 'encomendas:produtos').map((p) => (p.id === P1.id ? { ...p, custo: p.custo * 2 } : p))));
    await avisar(dona, 'produto', P1.id);
    expect((await atualizar(b.adm, (await caixa(b.adm)).festaSalva[0].id)).status).toBe(200);
    const [depois] = lerLista<Produto>(b.dados, 'encomendas:produtos');
    expect(depois.percentualVenda).toBe(40);
    expect(depois.modoDePreco).toBeUndefined();
    expect(depois.custo).toBe(copia.custo * 2);
    expect(precoSemEmbalagem(depois)).toBeCloseTo(precoAntes * 2);
  });
});

describe('Avisar as lojas: quem recebe (decisão da dona, 09/11/2026)', () => {
  it('só os buffets ativos: o suspenso e o em exclusão não recebem; a leitura que falha num buffet não impede os outros', async () => {
    const { dona, buffet, ajustes } = await montar();
    const b = await buffet('b');
    const c = await buffet('c');
    const d = await buffet('d');
    const e = await buffet('e');
    for (const x of [b, c, d, e]) expect((await copiarProdutos(x.adm, [P1.id])).status).toBe(200);
    expect((await dona.postar(`/api/plataforma/buffets/${c.id}/suspender`, { confirmacao: 'Buffet c' })).status).toBe(200);
    expect((await dona.postar(`/api/plataforma/buffets/${d.id}/excluir`, { confirmacao: 'Buffet d' })).status).toBe(200);
    ajustes.set(e.id, (banco) => ({ ...banco, ler: async () => Promise.reject(new Error('o banco do buffet e falhou')) }));
    const r = await avisar(dona, 'produto', P1.id);
    ajustes.delete(e.id);
    expect(r.status).toBe(200);
    expect(await corpo(r)).toEqual({ buffets: 1 });
    expect((await caixa(b.adm)).festaSalva).toHaveLength(1);
    expect((await caixa(e.adm)).festaSalva).toEqual([]);
  });
});
