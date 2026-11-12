/**
 * Abrir produtos e receitas ao clicar (pedido da dona de 11/11/2026): a loja vê o produto e a receita do Festa salva que
 * ainda não copiou, inteiros e só para ler, por rotas só do administrador da loja. Só o que o Regra 3 oferece (o produto
 * da vitrine dele com a receita; a receita marcada "Oferecer"), sem custo nem preço de compra, e as fotos só do produto
 * pedido.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import type { Produto } from '@/dominio/produtos';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador } from '../testes/navegador';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { BIBLIOTECA, configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria } from './membros';
import { criarRegistroDaPlataformaNaMemoria, MENSAGEM_PRODUTO_DESCONHECIDO, MENSAGEM_RECEITA_DESCONHECIDA } from './plataforma';

const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
const HOST_R3 = 'regra3.exemplo.test';
const [P1, P2, P3] = PRODUTOS_DA_PLANILHA;
const DONO = (letra: string) => ({ nome: `Dono ${letra}`, email: `dono@loja${letra}.com`, senha: `senha-do-${letra}1` });
// um PNG de 1 ponto
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const corpo = async <T = Record<string, unknown>>(r: Response | Promise<Response>) => (await (await r).json()) as T;

async function montar() {
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const administradores = criarAdministradoresNaMemoria();
  const bancos = criarBancosNaMemoria();
  // os modelos moram na biblioteca (12/11/2026), não mais na loja Regra 3
  const r3 = bancos.armazenamentoDe(BIBLIOTECA);
  // P1 com uma foto e um vídeo; P2 fora da vitrine do Regra 3 (não é oferecido)
  const produtos: Produto[] = PRODUTOS_DA_PLANILHA.map((p) =>
    p.id === P1.id
      ? { ...p, descricao: 'Descrição do primeiro', fotos: [{ id: 'foto-p1', tipo: 'image/png' }], videos: [{ id: 'video-p1', tipo: 'video/mp4' }] }
      : p.id === P2.id
        ? { ...p, disponibilidade: 'oculto', fotos: [{ id: 'foto-p2', tipo: 'image/png' }] }
        : p,
  );
  r3.setItem('encomendas:produtos', JSON.stringify(produtos));
  r3.setItem('encomendas:descricoes-semeadas', 'true');
  r3.setItem('encomendas:produto-midia:foto-p1', JSON.stringify(`data:image/png;base64,${PNG}`));
  r3.setItem('encomendas:produto-midia:video-p1', JSON.stringify('data:video/mp4;base64,AAAA'));
  r3.setItem('encomendas:produto-midia:foto-p2', JSON.stringify(`data:image/png;base64,${PNG}`));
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
  const r = await dona.postar('/api/plataforma/buffets', { nome: 'Loja b', subdominio: 'loja-b', administrador: DONO('b') });
  expect(r.status).toBe(200);
  const adm = em('loja-b.exemplo.test');
  expect((await adm.postar('/api/sessao/entrar', { email: DONO('b').email, senha: DONO('b').senha })).status).toBe(200);
  return { dona, adm, em };
}

describe('Modelos festa salva: ver o produto e a receita antes de copiar', () => {
  it('o produto oferecido vem inteiro (cadastro, preço de venda, fotos, vídeos e a receita com ingredientes e modo de preparo), sem custo', async () => {
    const { adm } = await montar();
    const r = await adm.buscar(`/api/nossos-modelos/produtos/${encodeURIComponent(P1.id)}`);
    expect(r.status).toBe(200);
    const { produto } = await corpo<{ produto: Record<string, unknown> & { receita: Record<string, unknown> } }>(r);
    expect(produto).toMatchObject({ id: P1.id, nome: P1.nome, categoria: P1.categoria, descricao: 'Descrição do primeiro' });
    expect(typeof produto.preco).toBe('number');
    expect(produto.fotos).toEqual([{ id: 'foto-p1', tipo: 'image/png' }]);
    expect(produto.videos).toEqual([{ id: 'video-p1', tipo: 'video/mp4' }]);
    expect(produto.receita.id).toBe(P1.receitaId);
    const preparos = produto.receita.preparos as { nome: string; ingredientes: { nome: string }[]; passos: string[] }[];
    expect(preparos.length).toBeGreaterThan(0);
    expect(preparos[0].ingredientes.length).toBeGreaterThan(0);
    // nada de custo, preço de compra nem margem do Regra 3
    const texto = JSON.stringify(produto);
    for (const campo of ['"custo"', '"percentualVenda"', '"total"', '"resumo"', '"precoInformado"', '"embalagemId"']) expect(texto).not.toContain(campo);
  });

  it('o produto fora da vitrine do Regra 3 e o que não existe são recusados; nada se grava na loja', async () => {
    const { adm } = await montar();
    for (const id of [P2.id, 'nao-existe']) {
      const r = await adm.buscar(`/api/nossos-modelos/produtos/${encodeURIComponent(id)}`);
      expect(r.status).toBe(400);
      expect((await corpo(r)).erro).toBe(MENSAGEM_PRODUTO_DESCONHECIDO);
    }
    const lista = await corpo<{ produtos: { noBuffet: boolean }[] }>(adm.buscar('/api/nossos-modelos'));
    expect(lista.produtos.every((p) => !p.noBuffet)).toBe(true);
  });

  it('a receita só quando o Regra 3 oferece; vem com os ingredientes, as quantidades e o modo de preparo', async () => {
    const { adm, dona } = await montar();
    const id = P3.receitaId!;
    const antes = await adm.buscar(`/api/nossos-modelos/receitas/${encodeURIComponent(id)}`);
    expect(antes.status).toBe(400);
    expect((await corpo(antes)).erro).toBe(MENSAGEM_RECEITA_DESCONHECIDA);
    expect((await dona.postar('/api/nossos-modelos/receitas/oferecer', { id, oferecida: true })).status).toBe(200);
    const r = await adm.buscar(`/api/nossos-modelos/receitas/${encodeURIComponent(id)}`);
    expect(r.status).toBe(200);
    const { receita } = await corpo<{ receita: { id: string; titulo: string; preparos: { ingredientes: { nome: string; quantidade: number | null; unidade: string }[] }[] } }>(r);
    expect(receita.id).toBe(id);
    expect(receita.preparos[0].ingredientes[0]).toEqual({ nome: expect.any(String), quantidade: expect.anything(), unidade: expect.any(String) });
    expect(JSON.stringify(receita)).not.toContain('"custo"');
  });

  it('as fotos e os vídeos: só os do produto pedido, e só de produto oferecido', async () => {
    const { adm } = await montar();
    const foto = await adm.buscar(`/api/nossos-modelos/midia/${encodeURIComponent(P1.id)}/foto-p1`);
    expect(foto.status).toBe(200);
    expect(foto.headers.get('Content-Type')).toBe('image/png');
    expect(foto.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect((await foto.arrayBuffer()).byteLength).toBeGreaterThan(0);
    expect((await adm.buscar(`/api/nossos-modelos/midia/${encodeURIComponent(P1.id)}/video-p1`)).status).toBe(200);
    // a foto de outro produto pelo caminho deste, a do produto fora da vitrine e uma chave qualquer: não saem
    expect((await adm.buscar(`/api/nossos-modelos/midia/${encodeURIComponent(P1.id)}/foto-p2`)).status).toBe(404);
    expect((await adm.buscar(`/api/nossos-modelos/midia/${encodeURIComponent(P2.id)}/foto-p2`)).status).toBe(404);
    expect((await adm.buscar(`/api/nossos-modelos/midia/${encodeURIComponent(P1.id)}/..%2Fprodutos`)).status).toBe(404);
  });

  it('só o administrador de uma loja: sem sessão recusa; a loja Regra 3 abre como as outras (12/11/2026)', async () => {
    const { dona, em } = await montar();
    const semSessao = em('loja-b.exemplo.test');
    for (const caminho of [`/api/nossos-modelos/produtos/${P1.id}`, `/api/nossos-modelos/receitas/${P1.receitaId}`, `/api/nossos-modelos/midia/${P1.id}/foto-p1`])
      expect((await semSessao.buscar(caminho)).status).toBe(401);
    expect((await dona.buscar(`/api/nossos-modelos/produtos/${P1.id}`)).status).toBe(200);
  });
});
