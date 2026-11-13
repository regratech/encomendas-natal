/**
 * A caixa de entrada (09/11/2026), pela API: o ADM do Regra 3 (a administradora da plataforma) escreve um aviso para
 * todos os buffets ("Festa salva"); cada buffet lê os avisos e os acontecimentos dele ("Minha loja"), marca como lidos
 * (a marca é do buffet) e ninguém além do administrador do buffet lê ou marca. Só a administradora da plataforma, no
 * endereço do Regra 3, escreve avisos.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { CHAVE_DA_CAIXA_DO_BUFFET, CHAVE_DOS_AVISOS_DA_PLATAFORMA, type CaixaDeEntrada, type ItemDoBuffet } from '@/dominio/caixa-de-entrada';
import type { Pedido } from '@/dominio/pedidos';
import { COMPROVANTE_DE_TESTE } from '../testes/comprovante';
import { criarAppDeTeste, criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarApp } from './app';
import { criarArmazenamento } from './armazenamento';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria } from './membros';
import { criarRegistroDaPlataformaNaMemoria } from './plataforma';

const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
const HOST_R3 = 'regra3.exemplo.test';
const DONO = (letra: string) => ({ nome: `Dono ${letra}`, email: `dono@buffet${letra}.com`, senha: `senha-do-${letra}1` });
const corpo = async <T = Record<string, unknown>>(r: Response | Promise<Response>) => (await (await r).json()) as T;

async function montar() {
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const membros = criarMembrosNaMemoria();
  const administradores = criarAdministradoresNaMemoria();
  const bancos = criarBancosNaMemoria();
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: true });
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
    return { id: b.id, adm, anonimo: em(`buffet-${letra}.exemplo.test`) };
  };
  return { bancos, dona, em, buffet, fonte };
}

type Nav = ReturnType<typeof navegador>;
const caixa = (n: Nav) => corpo<CaixaDeEntrada>(n.buscar('/api/caixa-de-entrada'));
const enviar = (n: Nav, aviso: Record<string, unknown>) => n.postar('/api/plataforma/avisos', aviso);

describe('caixa de entrada: Festa salva', () => {
  it('o aviso do Regra 3 chega a todos os buffets, sem ler; o Regra 3 vê na lista dos enviados', async () => {
    const { dona, buffet, bancos } = await montar();
    const b = await buffet('b');
    const c = await buffet('c');
    const r = await enviar(dona, { titulo: '  Novidade  ', texto: 'Chegaram os modelos de Natal.' });
    expect(r.status).toBe(200);
    const { aviso } = await corpo<{ aviso: { id: string; titulo: string; tipo: string } }>(r);
    expect(aviso).toMatchObject({ titulo: 'Novidade', tipo: 'aviso' });
    // guardado uma vez só, nos dados do Regra 3
    expect(JSON.parse(bancos.armazenamentoDe(REGRA_3).getItem(CHAVE_DOS_AVISOS_DA_PLATAFORMA)!)).toHaveLength(1);
    expect(bancos.armazenamentoDe(b.id).getItem(CHAVE_DOS_AVISOS_DA_PLATAFORMA)).toBeNull();

    for (const x of [b, c]) {
      const lida = await caixa(x.adm);
      expect(lida.festaSalva.map((a) => [a.titulo, a.texto, a.lida])).toEqual([['Novidade', 'Chegaram os modelos de Natal.', false]]);
      expect(lida.meuBuffet).toEqual([]);
      expect(lida.naoLidas).toBe(1);
    }
    // a loja Regra 3 recebe como as outras (decisão 6.4 da dona, 12/11/2026); a administradora vê também nos enviados
    expect((await caixa(dona)).festaSalva.map((a) => a.titulo)).toEqual(['Novidade']);
    const enviados = await corpo<{ avisos: { id: string }[] }>(dona.buscar('/api/plataforma/avisos'));
    expect(enviados.avisos.map((a) => a.id)).toEqual([aviso.id]);
  });

  it('o aviso só para alguns buffets (`para`, dos avisos automáticos de depois) só chega a eles', async () => {
    const { buffet, bancos } = await montar();
    const b = await buffet('b');
    const c = await buffet('c');
    bancos.armazenamentoDe(REGRA_3).setItem(
      CHAVE_DOS_AVISOS_DA_PLATAFORMA,
      JSON.stringify([{ id: 'a1', tipo: 'modelo-atualizado', titulo: 'Torta atualizada', texto: '', em: '2026-11-09T10:00:00.000Z', para: [b.id], acao: { tipo: 'atualizar' } }]),
    );
    expect((await caixa(b.adm)).festaSalva.map((a) => [a.id, a.tipo, a.acao])).toEqual([['a1', 'modelo-atualizado', { tipo: 'atualizar' }]]);
    // a lista dos buffets de destino nunca volta para um buffet (ela mostraria os outros)
    expect((await caixa(b.adm)).festaSalva[0]).not.toHaveProperty('para');
    expect((await caixa(c.adm)).festaSalva).toEqual([]);
  });

  it('a loja Regra 3 não recebe os avisos para todas de antes de 13/11/2026 (quando ela era quem escrevia); as outras lojas, sim', async () => {
    const { dona, buffet, bancos } = await montar();
    const b = await buffet('b');
    bancos.armazenamentoDe(REGRA_3).setItem(
      CHAVE_DOS_AVISOS_DA_PLATAFORMA,
      JSON.stringify([
        { id: 'novo', tipo: 'aviso', titulo: 'Depois', texto: 'Texto', em: '2026-11-13T12:00:00.000Z' },
        { id: 'antigo', tipo: 'aviso', titulo: 'Antes', texto: 'Texto', em: '2026-11-12T12:00:00.000Z' },
        { id: 'escolhido', tipo: 'aviso', titulo: 'Só para o Regra 3', texto: 'Texto', em: '2026-11-12T12:00:00.000Z', para: [REGRA_3] },
      ]),
    );
    expect((await caixa(dona)).festaSalva.map((a) => a.id)).toEqual(['novo', 'escolhido']);
    expect((await caixa(b.adm)).festaSalva.map((a) => a.id)).toEqual(['novo', 'antigo']);
  });

  it('marcar como lido vale para o buffet que marcou; "todas" marca as duas abas', async () => {
    const { dona, buffet, bancos } = await montar();
    const b = await buffet('b');
    const c = await buffet('c');
    const { aviso } = await corpo<{ aviso: { id: string } }>(enviar(dona, { titulo: 'Um', texto: 'Texto' }));
    await enviar(dona, { titulo: 'Dois', texto: 'Texto' });
    const item: ItemDoBuffet = { id: 'i1', tipo: 'pedido-novo', em: '2026-11-09T10:00:00.000Z', pedidoId: 'p1', numero: 5401 };
    bancos.armazenamentoDe(b.id).setItem(CHAVE_DA_CAIXA_DO_BUFFET, JSON.stringify({ itens: [item], lidas: [] }));

    expect((await b.adm.postar('/api/caixa-de-entrada/lidas', { ids: [aviso.id] })).status).toBe(200);
    const depois = await caixa(b.adm);
    expect(depois.festaSalva.map((a) => [a.titulo, a.lida])).toEqual([['Dois', false], ['Um', true]]);
    expect(depois.naoLidas).toBe(2);
    expect((await caixa(c.adm)).naoLidas).toBe(2);

    expect((await b.adm.postar('/api/caixa-de-entrada/lidas', { todas: true })).status).toBe(200);
    const tudo = await caixa(b.adm);
    expect(tudo.naoLidas).toBe(0);
    expect([...tudo.festaSalva, ...tudo.meuBuffet].every((x) => x.lida)).toBe(true);
    expect((await caixa(c.adm)).naoLidas).toBe(2);
  });

  it('o limite das marcas nunca faz um item lido, ainda na caixa, voltar a não lido (10/11/2026)', async () => {
    const { buffet, bancos } = await montar();
    const b = await buffet('b');
    const item = (n: number): ItemDoBuffet => ({ id: `i${n}`, tipo: 'pedido-novo', em: '2026-11-09T10:00:00.000Z', pedidoId: `p${n}`, numero: n });
    // "i1" foi lido há muito tempo e continua na caixa; as marcas mais novas são de itens que já saíram dela
    const fora = Array.from({ length: 450 }, (_, n) => `saiu${n}`);
    bancos.armazenamentoDe(b.id).setItem(CHAVE_DA_CAIXA_DO_BUFFET, JSON.stringify({ itens: [item(2), item(1)], lidas: [...fora, 'i1'] }));
    expect((await caixa(b.adm)).meuBuffet.map((i) => [i.id, i.lida])).toEqual([['i2', false], ['i1', true]]);

    expect((await b.adm.postar('/api/caixa-de-entrada/lidas', { ids: ['i2'] })).status).toBe(200);
    const depois = await caixa(b.adm);
    expect(depois.meuBuffet.map((i) => [i.id, i.lida])).toEqual([['i2', true], ['i1', true]]);
    expect(depois.naoLidas).toBe(0);
    const guardada = JSON.parse(bancos.armazenamentoDe(b.id).getItem(CHAVE_DA_CAIXA_DO_BUFFET)!) as { lidas: string[] };
    expect(guardada.lidas.length).toBeLessThanOrEqual(400);
  });

  it('só a administradora da plataforma, no endereço do Regra 3, escreve avisos; título e texto são obrigatórios', async () => {
    const { dona, buffet, em } = await montar();
    const b = await buffet('b');
    expect((await enviar(b.adm, { titulo: 'Oi', texto: 'Oi' })).status).toBe(404);
    expect((await b.adm.buscar('/api/plataforma/avisos')).status).toBe(404);
    expect((await enviar(em(HOST_R3), { titulo: 'Oi', texto: 'Oi' })).status).toBe(401);
    const semTitulo = await enviar(dona, { titulo: '  ', texto: 'Oi' });
    expect(semTitulo.status).toBe(400);
    expect((await corpo(semTitulo)).erro).toBe('Escreva o título e o texto do aviso.');
    expect((await enviar(dona, { titulo: 'Oi', texto: '' })).status).toBe(400);
    expect((await corpo<{ avisos: unknown[] }>(dona.buscar('/api/plataforma/avisos'))).avisos).toEqual([]);
  });

  it('quem não é administrador do buffet não lê nem marca a caixa', async () => {
    const { buffet } = await montar();
    const b = await buffet('b');
    expect((await b.anonimo.buscar('/api/caixa-de-entrada')).status).toBe(401);
    expect((await b.anonimo.postar('/api/caixa-de-entrada/lidas', { todas: true })).status).toBe(401);
  });
});

describe('caixa de entrada: Minha loja', () => {
  const pedido = {
    contaId: 'qualquer',
    itens: [{ produtoId: 'beef-wellington', nome: 'Beef Wellington', modo: 'unidades', quantidade: 2, precoAplicado: 0.01, valor: 0.02 }],
    subtotal: 0.02,
    total: 0.02,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento: 'Comprovante enviado',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    entrega: { tipo: 'retirada' },
    responsavelPelaRetirada: { nome: 'Ana Souza', contato: '(11) 98765-4321' },
  };

  it('a encomenda do cliente aparece na caixa do administrador, com o link; o cliente não lê a caixa', async () => {
    const app = criarAppDeTeste(criarArmazenamento());
    const ana = navegador(app);
    await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    const feito = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido));
    expect((await ana.buscar('/api/caixa-de-entrada')).status).toBe(403);
    expect((await ana.postar('/api/caixa-de-entrada/lidas', { todas: true })).status).toBe(403);

    const adm = navegador(app);
    expect((await adm.entrarComoAdm()).status).toBe(200);
    const lida = await caixa(adm);
    expect(lida.meuBuffet.map((i) => [i.tipo, i.numero, i.pedidoId, i.lida])).toEqual([['pedido-novo', feito.numero, feito.id, false]]);
    expect(lida.naoLidas).toBe(1);
    // abrir o item marca como lido
    await adm.postar('/api/caixa-de-entrada/lidas', { ids: [lida.meuBuffet[0].id] });
    expect((await caixa(adm)).naoLidas).toBe(0);
  });
});
