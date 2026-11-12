/**
 * A central de avisos do Regra 3 (desenho `2026-11-09-central-de-avisos`), pela API sem estado (chaves conferidas):
 *  1. o registro das novidades do Regra 3 (só o Regra 3 registra e vê) e as novidades do sistema;
 *  2. "Compartilhar" uma novidade com todos ou alguns buffets (ativos), com título e texto editados; a receita
 *     compartilhada passa a ser oferecida; a entrada mostra quando e com quantos;
 *  3. o buffet que recebe copia o item ali mesmo ("Copiar para a minha loja", o servidor confere o aviso);
 *  4. o "Novo aviso" com os destinatários; os enviados mostram para quais buffets (só no Regra 3);
 *  5. só o ADM do Regra 3, no endereço do Regra 3; nada muda nos dados dos outros buffets sem o clique deles.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import type { DadosDoProdutoNovo } from '@/dominio/cadastro-de-produto';
import { CHAVE_DOS_AVISOS_DA_PLATAFORMA, type AvisoDaPlataforma, type CaixaDeEntrada } from '@/dominio/caixa-de-entrada';
import { CHAVE_DAS_NOVIDADES_DO_REGRA3, type NovidadeDoRegra3 } from '@/dominio/novidades-do-regra3';
import { NOVIDADES_DO_SISTEMA } from '@/dominio/novidades-do-sistema';
import type { Produto, Receita } from '@/dominio/produtos';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { BIBLIOTECA, configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria } from './membros';
import {
  CHAVE_RECEITAS_OFERECIDAS,
  criarRegistroDaPlataformaNaMemoria,
  MENSAGEM_AVISO_SEM_MODELO,
  MENSAGEM_JA_RECEBERAM,
  MENSAGEM_PRODUTO_FORA_DOS_MODELOS,
  MENSAGEM_SEM_DESTINATARIOS,
} from './plataforma';

const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
const HOST_R3 = 'regra3.exemplo.test';
const [P1] = PRODUTOS_DA_PLANILHA;
const DONO = (letra: string) => ({ nome: `Dono ${letra}`, email: `dono@buffet${letra}.com`, senha: `senha-do-${letra}1` });
const NOVO: DadosDoProdutoNovo = { nome: 'Rabanada recheada', categoria: 'Sobremesas', disponibilidade: 'a-venda', embalagemId: '', modoDePreco: 'informado', precoInformado: 48.5 };

type Nav = ReturnType<typeof navegador>;
const corpo = async <T = Record<string, unknown>>(r: Response | Promise<Response>) => (await (await r).json()) as T;

async function montar({ plataforma = true } = {}) {
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const administradores = criarAdministradoresNaMemoria();
  const bancos = criarBancosNaMemoria();
  // os modelos moram na biblioteca (12/11/2026), não mais na loja Regra 3
  const r3 = bancos.armazenamentoDe(BIBLIOTECA);
  // os avisos da plataforma continuam guardados na loja Regra 3
  const loja3 = bancos.armazenamentoDe(REGRA_3);
  r3.setItem('encomendas:produtos', JSON.stringify(PRODUTOS_DA_PLANILHA));
  r3.setItem('encomendas:descricoes-semeadas', 'true');
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: true });
  const catalogo = criarCatalogoNaMemoria();
  const app = criarApp(fonte, {
    autenticacao: falsa.servico,
    membros: criarMembrosNaMemoria(),
    administradoresDaPlataforma: administradores,
    buffets: { catalogo, configuracao: PRODUCAO },
    registroDaPlataforma: criarRegistroDaPlataformaNaMemoria(),
  });
  const em = (host: string) => navegador({ request: (e: string, o?: RequestInit) => app.request(`http://${host}${e}`, o) });
  if (plataforma) administradores.incluir(falsa.usuarioPorEmail(ACESSO_ADM.email)!.id);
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
  return { r3, loja3, dona, buffet, catalogo, em };
}

interface Novidades {
  entradas: NovidadeDoRegra3[];
  sistema: { id: string; titulo: string; compartilhado?: { buffets: number } }[];
}
const novidades = (n: Nav) => corpo<Novidades>(n.buscar('/api/plataforma/novidades'));
const compartilhar = (n: Nav, pedido: Record<string, unknown>) => n.postar('/api/plataforma/compartilhar', { titulo: 'Título', texto: 'Texto', ...pedido });
const caixa = (n: Nav) => corpo<CaixaDeEntrada>(n.buscar('/api/caixa-de-entrada'));
const lerLista = <T>(arm: Pick<Storage, 'getItem'>, chave: string) => JSON.parse(arm.getItem(chave) ?? '[]') as T[];

describe('novidades do Regra 3: o registro', () => {
  it('produto novo, produto alterado, Natal e receita oferecida entram; só o ADM do Regra 3 vê; os outros buffets não registram', async () => {
    const { dona, buffet, r3 } = await montar();
    const b = await buffet('b');
    const novo = await resultado<Produto>(dona.naBiblioteca('produtos', 'criar', NOVO));
    const p1 = (await resultado<Produto[]>(dona.naBiblioteca('produtos', 'listar'))).find((p) => p.id === P1.id)!;
    expect((await dona.naBiblioteca('produtos', 'salvar', { ...p1, descricao: 'Outra descrição' })).status).toBe(200);
    expect((await dona.postar('/api/nossos-modelos/natal', { id: P1.id, natal: false })).status).toBe(200);
    const [receita] = await resultado<Receita[]>(dona.naBiblioteca('receitas', 'listar'));
    expect((await dona.postar('/api/nossos-modelos/receitas/oferecer', { id: receita.id, oferecida: true })).status).toBe(200);
    // deixar de oferecer não entra (escolha nossa: o registro guarda o que foi disponibilizado)
    expect((await dona.postar('/api/nossos-modelos/receitas/oferecer', { id: receita.id, oferecida: false })).status).toBe(200);

    const lidas = await novidades(dona);
    expect(lidas.entradas.map((e) => [e.tipo, e.itemId])).toEqual([
      ['receita-oferecida', receita.id],
      ['natal-saiu', P1.id],
      ['produto-alterado', P1.id],
      ['produto-novo', novo.id],
    ]);
    // o que mudou no produto alterado (proposta 10b)
    expect(lidas.entradas.find((e) => e.tipo === 'produto-alterado')?.mudou).toEqual(['descrição']);
    expect(lidas.sistema.map((s) => s.id)).toEqual(NOVIDADES_DO_SISTEMA.map((s) => s.id));
    expect(lidas.sistema[0].compartilhado).toBeUndefined();

    // o buffet b cria um produto: nada no registro dele nem no do Regra 3
    const antes = r3.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3);
    expect((await b.adm.chamar('produtos', 'criar', NOVO)).status).toBe(200);
    expect(r3.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3)).toBe(antes);
    expect(b.dados.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3)).toBeNull();
    // e não vê o registro do Regra 3
    expect((await b.adm.buscar('/api/plataforma/novidades')).status).toBe(404);
  });
});

describe('Compartilhar', () => {
  it('a entrada vai só aos buffets escolhidos (com o título e o texto editados); fica marcada; os buffets não veem a lista', async () => {
    const { dona, buffet, r3, loja3 } = await montar();
    const b = await buffet('b');
    const c = await buffet('c');
    const p1 = (await resultado<Produto[]>(dona.naBiblioteca('produtos', 'listar'))).find((p) => p.id === P1.id)!;
    await dona.naBiblioteca('produtos', 'salvar', { ...p1, descricao: 'Outra descrição' });
    const [entrada] = (await novidades(dona)).entradas;

    const r = await compartilhar(dona, { origem: { tipo: 'registro', id: entrada.id }, para: [b.id, 'nao-existe'], titulo: '  Torta nova  ', texto: 'Mudou a descrição.' });
    expect(r.status).toBe(200);
    expect(await corpo(r)).toMatchObject({ buffets: 1 });
    const [guardado] = lerLista<AvisoDaPlataforma>(loja3, CHAVE_DOS_AVISOS_DA_PLATAFORMA);
    expect(guardado).toMatchObject({ titulo: 'Torta nova', texto: 'Mudou a descrição.', para: [b.id], acao: { tipo: 'atualizar-modelo', item: 'produto', id: P1.id } });

    const [aviso] = (await caixa(b.adm)).festaSalva;
    expect(aviso).toMatchObject({ id: guardado.id, titulo: 'Torta nova', lida: false });
    expect(aviso).not.toHaveProperty('para');
    expect((await caixa(c.adm)).festaSalva).toEqual([]);

    const depois = await novidades(dona);
    expect(depois.entradas[0].compartilhado).toMatchObject({ buffets: 1, avisoId: guardado.id });
    // os enviados (só no Regra 3) mostram para quais buffets
    const enviados = await corpo<{ avisos: (AvisoDaPlataforma & { destinatarios?: string[] })[] }>(dona.buscar('/api/plataforma/avisos'));
    expect(enviados.avisos[0].destinatarios).toEqual(['Buffet b']);
  });

  it('"Excluir" (11/11/2026): a novidade do sistema e a entrada saem da lista só com a marca (nada é apagado); só a administradora da plataforma; o id desconhecido recusa', async () => {
    const { dona, r3, buffet } = await montar();
    const b = await buffet('b');
    await resultado<Produto>(dona.naBiblioteca('produtos', 'criar', NOVO));
    const [sistema] = NOVIDADES_DO_SISTEMA;
    expect((await dona.postar('/api/plataforma/novidades/excluir', { id: sistema.id })).status).toBe(200);
    expect((await novidades(dona)).sistema.map((n) => n.id)).not.toContain(sistema.id);
    const antes = await novidades(dona);
    const [entrada] = antes.entradas;
    expect(entrada).toBeDefined();
    expect((await dona.postar('/api/plataforma/novidades/excluir', { id: entrada.id })).status).toBe(200);
    expect((await novidades(dona)).entradas.map((e) => e.id)).not.toContain(entrada.id);
    // a entrada continua no registro (os avisos de "Atualizar" usam)
    expect((JSON.parse(r3.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3)!) as { entradas: { id: string }[] }).entradas.map((e) => e.id)).toContain(entrada.id);
    expect((JSON.parse(r3.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3)!) as { excluidas: string[] }).excluidas).toContain(sistema.id);
    expect((await dona.postar('/api/plataforma/novidades/excluir', { id: 'nao-existe' })).status).toBe(400);
    expect((await b.adm.postar('/api/plataforma/novidades/excluir', { id: sistema.id })).status).toBe(404);
  });

  it('"Todos os buffets": os ativos; a novidade do sistema vai só com o texto e fica marcada', async () => {
    const { dona, buffet, r3, loja3 } = await montar();
    const b = await buffet('b');
    const c = await buffet('c');
    const [sistema] = NOVIDADES_DO_SISTEMA;
    const r = await compartilhar(dona, { origem: { tipo: 'sistema', id: sistema.id }, para: 'todos', titulo: sistema.titulo, texto: sistema.texto });
    expect(r.status).toBe(200);
    // a loja Regra 3 recebe como as outras (decisão 6.4 da dona, 12/11/2026)
    expect(await corpo(r)).toMatchObject({ buffets: 3 });
    const [guardado] = lerLista<AvisoDaPlataforma>(loja3, CHAVE_DOS_AVISOS_DA_PLATAFORMA);
    expect(guardado.acao).toBeUndefined();
    expect(guardado.para?.sort()).toEqual([REGRA_3, b.id, c.id].sort());
    expect(guardado.paraTodos).toBe(true);
    expect((await caixa(b.adm)).festaSalva.map((a) => a.titulo)).toEqual([sistema.titulo]);
    expect((await caixa(c.adm)).festaSalva.map((a) => a.titulo)).toEqual([sistema.titulo]);
    expect((await novidades(dona)).sistema[0].compartilhado).toMatchObject({ buffets: 3 });
  });

  it('compartilhar uma receita a oferece; o buffet copia do aviso ("Copiar para a minha loja"); quem não recebeu, não', async () => {
    const { dona, buffet, r3 } = await montar();
    const b = await buffet('b');
    const c = await buffet('c');
    const [receita] = await resultado<Receita[]>(dona.naBiblioteca('receitas', 'listar'));
    await dona.naBiblioteca('receitas', 'salvar', { ...receita, titulo: `${receita.titulo} da casa` });
    const entrada = (await novidades(dona)).entradas.find((e) => e.itemId === receita.id)!;
    expect(lerLista<string>(r3, CHAVE_RECEITAS_OFERECIDAS)).toEqual([]);
    expect((await compartilhar(dona, { origem: { tipo: 'registro', id: entrada.id }, para: [b.id] })).status).toBe(200);
    expect(lerLista<string>(r3, CHAVE_RECEITAS_OFERECIDAS)).toEqual([receita.id]);
    // a receita oferecida pelo compartilhar não abre outra entrada
    expect((await novidades(dona)).entradas.map((e) => e.tipo)).toEqual(['receita-alterada']);

    // nada entra no buffet sem o clique dele
    expect(lerLista<Receita>(b.dados, 'encomendas:receitas')).toEqual([]);
    const [aviso] = (await caixa(b.adm)).festaSalva;
    const r = await b.adm.postar('/api/caixa-de-entrada/copiar', { id: aviso.id });
    expect(r.status).toBe(200);
    expect(lerLista<Receita>(b.dados, 'encomendas:receitas').map((x) => x.origemNoRegra3)).toEqual([receita.id]);

    // c não recebeu este aviso: o servidor recusa
    const recusa = await c.adm.postar('/api/caixa-de-entrada/copiar', { id: aviso.id });
    expect(recusa.status).toBe(400);
    expect(await corpo(recusa)).toMatchObject({ erro: MENSAGEM_AVISO_SEM_MODELO });
    expect(lerLista<Receita>(c.dados, 'encomendas:receitas')).toEqual([]);
  });

  it('o produto copiado do aviso vem sempre com a receita dele', async () => {
    const { dona, buffet } = await montar();
    const b = await buffet('b');
    const p1 = (await resultado<Produto[]>(dona.naBiblioteca('produtos', 'listar'))).find((p) => p.id === P1.id)!;
    await dona.naBiblioteca('produtos', 'salvar', { ...p1, descricao: 'Outra descrição' });
    const [entrada] = (await novidades(dona)).entradas;
    expect((await compartilhar(dona, { origem: { tipo: 'registro', id: entrada.id }, para: 'todos' })).status).toBe(200);
    const [aviso] = (await caixa(b.adm)).festaSalva;
    expect((await b.adm.postar('/api/caixa-de-entrada/copiar', { id: aviso.id })).status).toBe(200);
    const [copia] = lerLista<Produto>(b.dados, 'encomendas:produtos');
    expect(copia.origemNoRegra3).toBe(P1.id);
    expect(lerLista<Receita>(b.dados, 'encomendas:receitas').map((r) => r.id)).toContain(copia.receitaId);
  });

  it('"Avisar as lojas" de Nossos modelos pela janela: os que têm a cópia vêm marcados; o aviso é o de "modelo atualizado"', async () => {
    const { dona, buffet, r3, loja3 } = await montar();
    const b = await buffet('b');
    const c = await buffet('c');
    expect((await b.adm.postar('/api/produtos-festasalva/importar', { ids: [P1.id] })).status).toBe(200);
    const destinatarios = await corpo<{ buffets: { id: string; nome: string; temCopia?: boolean }[] }>(dona.buscar(`/api/plataforma/destinatarios?item=produto&id=${P1.id}`));
    expect(destinatarios.buffets.sort((x, y) => x.nome.localeCompare(y.nome))).toEqual([
      { id: b.id, nome: 'Buffet b', temCopia: true, jaRecebeu: false },
      { id: c.id, nome: 'Buffet c', temCopia: false, jaRecebeu: false },
      // a loja Regra 3 recebe como as outras (decisão 6.4 da dona, 12/11/2026); os produtos dela não contam como cópia
      { id: REGRA_3, nome: 'Regra 3', temCopia: false, jaRecebeu: false },
    ]);
    const semItem = await corpo<{ buffets: { id: string; temCopia?: boolean }[] }>(dona.buscar('/api/plataforma/destinatarios'));
    expect(semItem.buffets.every((x) => x.temCopia === undefined)).toBe(true);

    expect((await compartilhar(dona, { origem: { tipo: 'modelo', item: 'produto', id: P1.id }, para: [b.id] })).status).toBe(200);
    const [guardado] = lerLista<AvisoDaPlataforma>(loja3, CHAVE_DOS_AVISOS_DA_PLATAFORMA);
    expect(guardado).toMatchObject({ tipo: 'modelo-atualizado', para: [b.id], acao: { tipo: 'atualizar-modelo', item: 'produto', id: P1.id } });
    // o buffet b atualiza como antes
    expect((await b.adm.postar('/api/caixa-de-entrada/atualizar', { id: guardado.id })).status).toBe(200);
  });

  it('só a administradora da plataforma, no endereço do Regra 3: o ADM do Regra 3 que não é da plataforma também não', async () => {
    const { dona } = await montar({ plataforma: false });
    const [sistema] = NOVIDADES_DO_SISTEMA;
    expect((await dona.buscar('/api/plataforma/novidades')).status).toBe(403);
    expect((await dona.buscar('/api/plataforma/destinatarios')).status).toBe(403);
    expect((await compartilhar(dona, { origem: { tipo: 'sistema', id: sistema.id }, para: 'todos' })).status).toBe(403);
  });

  it('entrar pelo endereço do Regra 3 (Administração geral, 11/11/2026): a administradora da plataforma abre a Administração geral; o voltar do ADM continua valendo; os outros, a loja', async () => {
    const destino = async (n: Nav, voltar?: string) =>
      (await corpo<{ destino: string }>(n.postar('/api/sessao/entrar', { email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, ...(voltar && { voltar }) }))).destino;
    const comPlataforma = await montar();
    expect(await destino(comPlataforma.em(HOST_R3))).toBe('/adm/geral');
    expect(await destino(comPlataforma.em(HOST_R3), '/adm/produtos')).toBe('/adm/produtos');
    const semPlataforma = await montar({ plataforma: false });
    expect(await destino(semPlataforma.em(HOST_R3))).toBe('/adm/pedidos');
  });

  it('os modelos (Administração geral, 11/11/2026): o ADM do Regra 3 que não é da plataforma não oferece, não mexe no Natal nem nos eventos e não avisa', async () => {
    const { dona } = await montar({ plataforma: false });
    const [receita] = await resultado<Receita[]>(dona.chamar('receitas', 'listar'));
    // nem a biblioteca (12/11/2026)
    expect((await dona.naBiblioteca('receitas', 'listar')).status).toBe(403);
    // ler a lista continua (a loja de testes mostra os modelos como as lojas veem)
    expect((await dona.buscar('/api/nossos-modelos')).status).toBe(200);
    expect((await dona.postar('/api/nossos-modelos/receitas/oferecer', { id: receita.id, oferecida: true })).status).toBe(403);
    expect((await dona.postar('/api/nossos-modelos/receitas/oferecer', { ids: [receita.id], oferecida: true })).status).toBe(403);
    expect((await dona.postar('/api/nossos-modelos/natal', { id: P1.id, natal: false })).status).toBe(403);
    expect((await dona.postar('/api/nossos-modelos/eventos', { nome: 'Páscoa' })).status).toBe(403);
    expect((await dona.postar('/api/nossos-modelos/eventos/natal', { nome: 'Natal' })).status).toBe(403);
    expect((await dona.postar('/api/nossos-modelos/eventos/natal/itens', { ids: [P1.id], dentro: false })).status).toBe(403);
    expect((await dona.postar('/api/nossos-modelos/eventos/natal/excluir', {})).status).toBe(403);
    expect((await dona.postar('/api/nossos-modelos/avisar', { item: 'produto', id: P1.id })).status).toBe(403);
  });

  it('a receita compartilhada é oferecida na mesma gravação do aviso', async () => {
    const { dona, buffet, r3, loja3 } = await montar();
    const b = await buffet('b');
    const [receita] = await resultado<Receita[]>(dona.naBiblioteca('receitas', 'listar'));
    await dona.naBiblioteca('receitas', 'salvar', { ...receita, titulo: `${receita.titulo} da casa` });
    const entrada = (await novidades(dona)).entradas.find((e) => e.itemId === receita.id)!;
    // o título vazio recusa: nem o aviso, nem a oferta, nem a marca
    expect((await compartilhar(dona, { origem: { tipo: 'registro', id: entrada.id }, para: [b.id], titulo: ' ' })).status).toBe(400);
    expect(loja3.getItem(CHAVE_DOS_AVISOS_DA_PLATAFORMA)).toBeNull();
    expect(lerLista<string>(r3, CHAVE_RECEITAS_OFERECIDAS)).toEqual([]);
    expect((await novidades(dona)).entradas[0].compartilhado).toBeUndefined();
  });

  it('sem buffet escolhido ou de fora do Regra 3, recusa', async () => {
    const { dona, buffet } = await montar();
    const b = await buffet('b');
    const [sistema] = NOVIDADES_DO_SISTEMA;
    expect((await compartilhar(b.adm, { origem: { tipo: 'sistema', id: sistema.id }, para: 'todos' })).status).toBe(404);
    expect((await b.adm.buscar('/api/plataforma/destinatarios')).status).toBe(404);
    const vazio = await compartilhar(dona, { origem: { tipo: 'sistema', id: sistema.id }, para: ['nao-existe'] });
    expect(vazio.status).toBe(400);
    expect(await corpo(vazio)).toMatchObject({ erro: MENSAGEM_SEM_DESTINATARIOS });
    expect((await compartilhar(dona, { origem: { tipo: 'sistema', id: 'nao-existe' }, para: 'todos' })).status).toBe(400);
    expect((await compartilhar(dona, { origem: { tipo: 'sistema', id: sistema.id }, para: 'todos', titulo: ' ' })).status).toBe(400);
  });
});

describe('Novo aviso com destinatários', () => {
  it('só para os escolhidos; sem a escolha, para todos (como antes); os enviados mostram para quais', async () => {
    const { dona, buffet } = await montar();
    const b = await buffet('b');
    const c = await buffet('c');
    expect((await dona.postar('/api/plataforma/avisos', { titulo: 'Só b', texto: 'Texto', para: [b.id] })).status).toBe(200);
    expect((await dona.postar('/api/plataforma/avisos', { titulo: 'Todos', texto: 'Texto' })).status).toBe(200);
    expect((await caixa(b.adm)).festaSalva.map((a) => a.titulo)).toEqual(['Todos', 'Só b']);
    expect((await caixa(c.adm)).festaSalva.map((a) => a.titulo)).toEqual(['Todos']);
    const enviados = await corpo<{ avisos: (AvisoDaPlataforma & { destinatarios?: string[] })[] }>(dona.buscar('/api/plataforma/avisos'));
    expect(enviados.avisos.map((a) => [a.titulo, a.destinatarios])).toEqual([
      ['Todos', undefined],
      ['Só b', ['Buffet b']],
    ]);
    const vazio = await dona.postar('/api/plataforma/avisos', { titulo: 'X', texto: 'Y', para: [] });
    expect(vazio.status).toBe(400);
    expect(await corpo(vazio)).toMatchObject({ erro: MENSAGEM_SEM_DESTINATARIOS });
  });

  it('a caixa do Regra 3 diz que é o Regra 3 (a aba das novidades); a dos outros, não', async () => {
    const { dona, buffet } = await montar();
    const b = await buffet('b');
    expect((await caixa(dona)).regra3).toBe(true);
    expect((await caixa(b.adm)).regra3).toBeUndefined();
  });
});

describe('Compartilhar de novo (proposta 10a) e o produto fora de Nossos modelos (10d)', () => {
  const alterarP1 = async (dona: Nav) => {
    const p1 = (await resultado<Produto[]>(dona.naBiblioteca('produtos', 'listar'))).find((p) => p.id === P1.id)!;
    await dona.naBiblioteca('produtos', 'salvar', { ...p1, descricao: `Outra descrição ${Math.random()}` });
    return (await novidades(dona)).entradas.find((e) => e.itemId === P1.id && e.tipo === 'produto-alterado')!;
  };
  type Lista = { buffets: { id: string; jaRecebeu?: boolean }[] };

  it('a mesma entrada não vai de novo a quem já recebeu ("Todos" pula); escolher a loja de novo manda; a marca conta as lojas sem repetir', async () => {
    const { dona, buffet } = await montar();
    const b = await buffet('b');
    const c = await buffet('c');
    const entrada = await alterarP1(dona);
    expect((await compartilhar(dona, { origem: { tipo: 'registro', id: entrada.id }, para: [b.id] })).status).toBe(200);

    const lista = await corpo<Lista>(dona.buscar(`/api/plataforma/destinatarios?origem=registro&id=${entrada.id}`));
    // a loja Regra 3 também está na lista (decisão 6.4 da dona, 12/11/2026)
    expect(Object.fromEntries(lista.buffets.map((x) => [x.id, x.jaRecebeu]))).toEqual({ [b.id]: true, [c.id]: false, [REGRA_3]: false });

    const todos = await compartilhar(dona, { origem: { tipo: 'registro', id: entrada.id }, para: 'todos' });
    expect(await corpo(todos)).toMatchObject({ buffets: 2 });
    expect((await caixa(b.adm)).festaSalva).toHaveLength(1);
    expect((await caixa(c.adm)).festaSalva).toHaveLength(1);
    expect((await novidades(dona)).entradas.find((e) => e.id === entrada.id)?.compartilhado).toMatchObject({ buffets: 3 });

    const nada = await compartilhar(dona, { origem: { tipo: 'registro', id: entrada.id }, para: 'todos' });
    expect(nada.status).toBe(400);
    expect(await corpo(nada)).toMatchObject({ erro: MENSAGEM_JA_RECEBERAM });

    // escolhida de novo, a loja recebe (de propósito)
    expect(await corpo(await compartilhar(dona, { origem: { tipo: 'registro', id: entrada.id }, para: [b.id] }))).toMatchObject({ buffets: 1 });
    expect((await caixa(b.adm)).festaSalva).toHaveLength(2);
    expect((await novidades(dona)).entradas.find((e) => e.id === entrada.id)?.compartilhado).toMatchObject({ buffets: 3 });
  });

  it('a novidade do sistema também não vai de novo a quem já recebeu', async () => {
    const { dona, buffet } = await montar();
    const b = await buffet('b');
    const c = await buffet('c');
    const [sistema] = NOVIDADES_DO_SISTEMA;
    await compartilhar(dona, { origem: { tipo: 'sistema', id: sistema.id }, para: [b.id] });
    // c e a loja Regra 3
    expect(await corpo(await compartilhar(dona, { origem: { tipo: 'sistema', id: sistema.id }, para: 'todos' }))).toMatchObject({ buffets: 2 });
    expect((await caixa(b.adm)).festaSalva).toHaveLength(1);
    expect((await caixa(c.adm)).festaSalva).toHaveLength(1);
  });

  it('os dois caminhos do mesmo item no mesmo dia: quem recebeu por "Avisar as lojas" não recebe pela entrada, e o contrário', async () => {
    const { dona, buffet } = await montar();
    const b = await buffet('b');
    const c = await buffet('c');
    const entrada = await alterarP1(dona);
    expect((await compartilhar(dona, { origem: { tipo: 'modelo', item: 'produto', id: P1.id }, para: [b.id] })).status).toBe(200);
    // c e a loja Regra 3
    expect(await corpo(await compartilhar(dona, { origem: { tipo: 'registro', id: entrada.id }, para: 'todos' }))).toMatchObject({ buffets: 2 });
    expect((await caixa(b.adm)).festaSalva).toHaveLength(1);

    // e a entrada compartilhada conta para o "Avisar as lojas" do mesmo dia
    const lista = await corpo<Lista>(dona.buscar(`/api/plataforma/destinatarios?item=produto&id=${P1.id}`));
    expect(lista.buffets.every((x) => x.jaRecebeu)).toBe(true);
    const nada = await compartilhar(dona, { origem: { tipo: 'modelo', item: 'produto', id: P1.id }, para: 'todos' });
    expect(await corpo(nada)).toMatchObject({ erro: MENSAGEM_JA_RECEBERAM });
    expect((await caixa(c.adm)).festaSalva).toHaveLength(1);

    // uma mudança nova do produto depois disso abre outra entrada, que vai a todos de novo
    const outra = await alterarP1(dona);
    expect(outra.id).not.toBe(entrada.id);
    expect(await corpo(await compartilhar(dona, { origem: { tipo: 'registro', id: outra.id }, para: 'todos' }))).toMatchObject({ buffets: 3 });
  });

  it('o produto fora da vitrine ou sem receita não é compartilhado: a janela e o servidor dizem por quê', async () => {
    const { dona, buffet, r3, loja3 } = await montar();
    await buffet('b');
    const p1 = (await resultado<Produto[]>(dona.naBiblioteca('produtos', 'listar'))).find((p) => p.id === P1.id)!;
    await dona.naBiblioteca('produtos', 'salvar', { ...p1, descricao: 'Outra', disponibilidade: 'oculto' });
    const entrada = (await novidades(dona)).entradas.find((e) => e.itemId === P1.id)!;
    const janela = await dona.buscar(`/api/plataforma/destinatarios?origem=registro&id=${entrada.id}`);
    expect(janela.status).toBe(400);
    expect(await corpo(janela)).toMatchObject({ erro: MENSAGEM_PRODUTO_FORA_DOS_MODELOS });
    const r = await compartilhar(dona, { origem: { tipo: 'registro', id: entrada.id }, para: 'todos' });
    expect(r.status).toBe(400);
    expect(await corpo(r)).toMatchObject({ erro: MENSAGEM_PRODUTO_FORA_DOS_MODELOS });
    expect(loja3.getItem(CHAVE_DOS_AVISOS_DA_PLATAFORMA)).toBeNull();

    // sem receita: a mesma explicação (antes dizia "não existe mais")
    const semReceita = { ...p1, id: 'sem-receita', nome: 'Sem receita', receitaId: undefined, disponibilidade: 'a-venda' as const };
    r3.setItem('encomendas:produtos', JSON.stringify([...lerLista<Produto>(r3, 'encomendas:produtos'), semReceita]));
    const modelo = await compartilhar(dona, { origem: { tipo: 'modelo', item: 'produto', id: 'sem-receita' }, para: 'todos' });
    expect(await corpo(modelo)).toMatchObject({ erro: MENSAGEM_PRODUTO_FORA_DOS_MODELOS });
  });
});
