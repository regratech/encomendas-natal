/**
 * Os eventos de Modelos festa salva (pedido da dona de 11/11/2026), de ponta a ponta na memória: o ADM do Regra 3 cria,
 * muda e exclui eventos e põe ou tira produtos; as outras lojas só leem (cada evento com os produtos oferecidos). O
 * Natal de antes vira um evento com a lista explícita, sem mudar nada para as lojas; o evento novo entra nas novidades.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { CHAVE_DOS_EVENTOS, MENSAGEM_EVENTO_DESCONHECIDO, MENSAGEM_EVENTO_SEM_NOME, MENSAGEM_ICONE_INVALIDO, MENSAGEM_NOME_DO_EVENTO_EM_USO, type EventoDosModelos } from '@/dominio/eventos-dos-modelos';
import { CHAVE_DAS_NOVIDADES_DO_REGRA3 } from '@/dominio/novidades-do-regra3';
import type { Produto } from '@/dominio/produtos';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador } from '../testes/navegador';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { BIBLIOTECA, configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria } from './membros';
import { CHAVE_FORA_DO_NATAL, criarRegistroDaPlataformaNaMemoria, MENSAGEM_PRODUTO_DESCONHECIDO } from './plataforma';

const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
const HOST_R3 = 'regra3.exemplo.test';
const [P1, P2, P3] = PRODUTOS_DA_PLANILHA;
const DONO = { nome: 'Dono B', email: 'dono@buffetb.com', senha: 'senha-do-b1' };

type Nav = ReturnType<typeof navegador>;
const corpo = async <T = Record<string, unknown>>(r: Response | Promise<Response>) => (await (await r).json()) as T;

async function montar() {
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const administradores = criarAdministradoresNaMemoria();
  const bancos = criarBancosNaMemoria();
  // os modelos moram na biblioteca (12/11/2026), não mais na loja Regra 3
  const r3 = bancos.armazenamentoDe(BIBLIOTECA);
  r3.setItem('encomendas:produtos', JSON.stringify(PRODUTOS_DA_PLANILHA));
  r3.setItem('encomendas:descricoes-semeadas', 'true');
  // o Natal de antes: P2 marcado fora
  r3.setItem(CHAVE_FORA_DO_NATAL, JSON.stringify([P2.id]));
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  const app = criarApp(fonte, {
    autenticacao: falsa.servico,
    membros: criarMembrosNaMemoria(),
    administradoresDaPlataforma: administradores,
    buffets: { catalogo: criarCatalogoNaMemoria(), configuracao: PRODUCAO },
    registroDaPlataforma: criarRegistroDaPlataformaNaMemoria(),
  });
  const em = (host: string) => navegador({ request: (e: string, o?: RequestInit) => app.request(`http://${host}${e}`, o) });
  administradores.incluir(falsa.usuarioPorEmail(ACESSO_ADM.email)!.id);
  const dona = em(HOST_R3);
  expect((await dona.entrarComoAdm()).status).toBe(200);
  const r = await dona.postar('/api/plataforma/buffets', { nome: 'Buffet B', subdominio: 'buffet-b', administrador: DONO });
  expect(r.status).toBe(200);
  const loja = em('buffet-b.exemplo.test');
  expect((await loja.postar('/api/sessao/entrar', { email: DONO.email, senha: DONO.senha })).status).toBe(200);
  return { r3, dona, loja };
}

interface EventoNaTela {
  id: string;
  nome: string;
  inicio?: string;
  fim?: string;
  descricao?: string;
  produtos: string[];
}
const eventos = async (n: Nav) => (await corpo<{ eventos: EventoNaTela[] }>(n.buscar('/api/nossos-modelos'))).eventos;
/** Os eventos na gestão (Administração geral › Modelos festa salva, 12/11/2026: a lista da biblioteca). */
const naGestao = async (n: Nav) => (await corpo<{ eventos: EventoNaTela[] }>(n.buscar('/api/plataforma/biblioteca/modelos'))).eventos;
const criar = (n: Nav, dados: Record<string, unknown>) => n.postar('/api/nossos-modelos/eventos', dados);
const itens = (n: Nav, id: string, ids: string[], dentro: boolean) => n.postar(`/api/nossos-modelos/eventos/${id}/itens`, { ids, dentro });
const guardados = (r3: Storage) => JSON.parse(r3.getItem(CHAVE_DOS_EVENTOS)!) as EventoDosModelos[];
const todosMenos = (...fora: string[]) => PRODUTOS_DA_PLANILHA.map((p) => p.id).filter((id) => !fora.includes(id));

describe('eventos: o Natal de antes vira um evento', () => {
  it('a loja vê o Natal como antes (os oferecidos menos os de fora) e nada é gravado no Regra 3 pela leitura dela', async () => {
    const { r3, loja } = await montar();
    const lista = await eventos(loja);
    expect(lista).toEqual([{ id: 'natal', nome: 'Natal', produtos: todosMenos(P2.id) }]);
    expect(r3.getItem(CHAVE_DOS_EVENTOS)).toBeNull();
    // a marca de antes continua valendo
    expect((await corpo<{ produtos: { id: string; natal: boolean }[] }>(loja.buscar('/api/nossos-modelos'))).produtos.find((p) => p.id === P2.id)?.natal).toBe(false);
  });

  it('a primeira leitura do ADM do Regra 3 grava a lista explícita: um produto oferecido depois não entra sozinho', async () => {
    const { r3, dona, loja } = await montar();
    expect(await naGestao(dona)).toEqual([{ id: 'natal', nome: 'Natal', produtos: todosMenos(P2.id) }]);
    expect(guardados(r3).map((e) => [e.id, e.produtos])).toEqual([['natal', todosMenos(P2.id)]]);
    // um produto novo no Regra 3, na vitrine e com receita
    const novo: Produto = { ...P1, id: 'produto-novo', nome: 'Torta nova' };
    r3.setItem('encomendas:produtos', JSON.stringify([...PRODUTOS_DA_PLANILHA, novo]));
    expect((await eventos(loja))[0].produtos).not.toContain('produto-novo');
  });

  it('a marca do Natal de antes (a rota de sempre) põe e tira o produto do evento Natal', async () => {
    const { r3, dona, loja } = await montar();
    expect((await dona.postar('/api/nossos-modelos/natal', { id: P2.id, natal: true })).status).toBe(200);
    expect(guardados(r3)[0].produtos).toContain(P2.id);
    expect((await dona.postar('/api/nossos-modelos/natal', { id: P1.id, natal: false })).status).toBe(200);
    expect((await eventos(loja))[0].produtos).not.toContain(P1.id);
  });
});

describe('eventos: só o ADM do Regra 3 cria, muda e exclui', () => {
  it('criar: o nome é obrigatório e não se repete; as datas e a descrição são opcionais; entra nas novidades ("Evento novo")', async () => {
    const { r3, dona, loja } = await montar();
    const semNome = await criar(dona, { nome: '  ' });
    expect(semNome.status).toBe(400);
    expect((await corpo(semNome)).erro).toBe(MENSAGEM_EVENTO_SEM_NOME);
    expect((await corpo(await criar(dona, { nome: 'natal' }))).erro).toBe(MENSAGEM_NOME_DO_EVENTO_EM_USO);
    const r = await criar(dona, { nome: ' Páscoa ', inicio: '2027-03-20', fim: '2027-03-28', descricao: 'Ovos e colombas' });
    expect(r.status).toBe(200);
    const { evento } = await corpo<{ evento: EventoNaTela }>(r);
    expect(evento).toMatchObject({ nome: 'Páscoa', inicio: '2027-03-20', fim: '2027-03-28', descricao: 'Ovos e colombas', produtos: [] });
    expect((await eventos(loja)).map((e) => e.nome)).toEqual(['Natal', 'Páscoa']);
    const novidades = JSON.parse(r3.getItem(CHAVE_DAS_NOVIDADES_DO_REGRA3)!) as { entradas: { tipo: string; item: string; itemId: string; nome: string }[] };
    expect(novidades.entradas.map((e) => [e.tipo, e.item, e.itemId, e.nome])).toEqual([['evento-novo', 'evento', evento.id, 'Páscoa']]);
    // a loja não cria
    expect((await criar(loja, { nome: 'Dia das mães' })).status).toBe(403);
  });

  it('pôr e tirar produtos: só os oferecidos e que existem; a loja vê só os oferecidos; a loja não muda', async () => {
    const { r3, dona, loja } = await montar();
    const { evento } = await corpo<{ evento: EventoNaTela }>(criar(dona, { nome: 'Páscoa' }));
    expect((await itens(dona, evento.id, [P1.id, P3.id, P1.id], true)).status).toBe(200);
    expect((await eventos(loja)).find((e) => e.id === evento.id)?.produtos).toEqual([P1.id, P3.id]);
    const desconhecido = await itens(dona, evento.id, ['nao-existe'], true);
    expect(desconhecido.status).toBe(400);
    expect((await corpo(desconhecido)).erro).toBe(MENSAGEM_PRODUTO_DESCONHECIDO);
    expect((await itens(dona, evento.id, [P1.id], false)).status).toBe(200);
    expect((await naGestao(dona)).find((e) => e.id === evento.id)?.produtos).toEqual([P3.id]);
    expect((await itens(loja, evento.id, [P1.id], true)).status).toBe(403);
    // um produto que saiu da vitrine do Regra 3 fica guardado no evento, mas a loja não vê
    r3.setItem('encomendas:produtos', JSON.stringify(PRODUTOS_DA_PLANILHA.map((p) => (p.id === P3.id ? { ...p, disponibilidade: 'oculto' } : p))));
    expect((await eventos(loja)).find((e) => e.id === evento.id)?.produtos).toEqual([]);
    expect(guardados(r3).find((e) => e.id === evento.id)?.produtos).toEqual([P3.id]);
  });

  it('o ícone (11/11/2026): só um da lista, guardado no evento e mostrado às lojas', async () => {
    const { r3, dona, loja } = await montar();
    const recusado = await criar(dona, { nome: 'Páscoa', icone: 'foguete' });
    expect(recusado.status).toBe(400);
    expect((await corpo(recusado)).erro).toBe(MENSAGEM_ICONE_INVALIDO);
    const { evento } = await corpo<{ evento: EventoNaTela & { icone?: string } }>(criar(dona, { nome: 'Páscoa', icone: 'coelho' }));
    expect(evento.icone).toBe('coelho');
    expect(guardados(r3).find((e) => e.id === evento.id)?.icone).toBe('coelho');
    expect(((await eventos(loja)).find((e) => e.id === evento.id) as { icone?: string }).icone).toBe('coelho');
    expect((await dona.postar(`/api/nossos-modelos/eventos/${evento.id}`, { nome: 'Páscoa', icone: 'ovo-de-pascoa' })).status).toBe(200);
    expect(guardados(r3).find((e) => e.id === evento.id)?.icone).toBe('ovo-de-pascoa');
    expect((await dona.postar(`/api/nossos-modelos/eventos/${evento.id}`, { nome: 'Páscoa', icone: '<svg>' })).status).toBe(400);
  });

  it('mudar e excluir (o Natal também); o evento que não existe mais recusa', async () => {
    const { dona, loja } = await montar();
    const { evento } = await corpo<{ evento: EventoNaTela }>(criar(dona, { nome: 'Páscoa' }));
    const mudado = await dona.postar(`/api/nossos-modelos/eventos/${evento.id}`, { nome: 'Páscoa 2027', descricao: 'Encomendas até a quinta-feira santa' });
    expect(mudado.status).toBe(200);
    expect((await eventos(loja)).find((e) => e.id === evento.id)).toMatchObject({ nome: 'Páscoa 2027', descricao: 'Encomendas até a quinta-feira santa' });
    expect((await loja.postar(`/api/nossos-modelos/eventos/${evento.id}/excluir`, {})).status).toBe(403);
    expect((await dona.postar('/api/nossos-modelos/eventos/natal/excluir', {})).status).toBe(200);
    expect((await eventos(loja)).map((e) => e.id)).toEqual([evento.id]);
    const sumiu = await dona.postar('/api/nossos-modelos/eventos/natal', { nome: 'Natal' });
    expect(sumiu.status).toBe(400);
    expect((await corpo(sumiu)).erro).toBe(MENSAGEM_EVENTO_DESCONHECIDO);
    // sem o Natal, a marca de antes não tem onde pôr
    expect((await dona.postar('/api/nossos-modelos/natal', { id: P1.id, natal: true })).status).toBe(400);
  });
});
