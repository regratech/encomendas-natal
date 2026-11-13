/**
 * As avaliações dos pedidos (pedido da dona de 12/11/2026), pela API como um navegador de verdade: o cliente avalia o
 * PRÓPRIO pedido, uma vez, só depois de entregue ou retirado; a nota é inteira de 1 a 5 e o comentário é texto simples
 * de até 500 letras. A loja mostra a qualquer visitante só as visíveis, com o mínimo (nada de pedido, e-mail ou
 * telefone). O administrador vê todas, responde e esconde; ele não avalia por ninguém. Uma loja não vê as de outra.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import type { Endereco } from '@/dominio/contas';
import {
  MENSAGEM_AVALIACAO_JA_FEITA,
  MENSAGEM_AVALIACOES_DESLIGADAS,
  MENSAGEM_COMENTARIO_LONGO,
  MENSAGEM_NOTA_INVALIDA,
  MENSAGEM_PEDIDO_AINDA_NAO_FINALIZADO,
  type AvaliacaoNoAdm,
  type AvaliacoesDaLoja,
} from '@/dominio/avaliacoes';
import { MENSAGEM_PEDIDO_NAO_ENCONTRADO, type Pedido } from '@/dominio/pedidos';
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

const RETIRADA: Endereco = { cep: '01310-100', logradouro: 'Avenida Paulista', numero: '1000', complemento: '', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' };

const novoPedido = {
  contaId: 'qualquer',
  itens: [{ produtoId: 'beef-wellington', nome: 'Beef Wellington', modo: 'unidades', quantidade: 2, precoAplicado: 0.01, valor: 0.02 }],
  subtotal: 0.02,
  total: 0.02,
  formaDePagamento: 'pix',
  comprovante: COMPROVANTE_DE_TESTE,
  situacaoDoPagamento: 'Comprovante enviado',
  situacaoDaEntrega: 'A preparar',
  dados: { nomeCompleto: 'Ana Maria Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  entrega: { tipo: 'retirada' },
  responsavelPelaRetirada: { nome: 'Ana Souza', contato: '(11) 98765-4321' },
};

const erro = async (r: Response | Promise<Response>) => {
  const resposta = await r;
  return { status: resposta.status, erro: ((await resposta.json()) as { erro?: string }).erro };
};

async function cenario() {
  const app = criarAppDeTeste(criarArmazenamento());
  const adm = navegador(app);
  await adm.entrarComoAdm();
  const repos = criarRepositoriosRemotos('/api', adm.buscar);
  // as avaliações ligadas na loja (13/11/2026: sem a chave, desligadas)
  await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), retirada: RETIRADA, avaliacoesLigadas: true });
  const ana = navegador(app);
  await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  const bia = navegador(app);
  await bia.criarConta({ nome: 'Bia', sobrenome: 'Lima', email: 'bia@ex.com', senha: 'segredo1' });
  /** Um pedido da Ana, levado pelo administrador até "Entregue" (ou outra situação). */
  const pedidoDaAna = async (ate: Pedido['situacaoDaEntrega'] = 'Entregue') => {
    const feito = await resultado<Pedido>(ana.chamar('pedidos', 'criar', novoPedido));
    await repos.pedidos.salvar({ ...feito, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: ate });
    return feito;
  };
  return { app, adm, repos, ana, bia, visitante: navegador(app), pedidoDaAna };
}

describe('o cliente avalia o pedido (12/11/2026)', () => {
  it('o próprio pedido entregue: de 1 a 5 estrelas e o comentário em texto simples; a loja mostra com o primeiro nome', async () => {
    const { ana, visitante, pedidoDaAna } = await cenario();
    const p = await pedidoDaAna();
    const avaliacao = await resultado<{ nota: number; comentario?: string }>(ana.chamar('avaliacoes', 'avaliar', p.id, 'x', 5, '  Tudo perfeito!\u0007 '));
    expect(avaliacao).toMatchObject({ nota: 5, comentario: 'Tudo perfeito!' });
    expect((await resultado<Pedido>(ana.chamar('pedidos', 'obter', p.id))).avaliacao?.nota).toBe(5);
    const loja = await resultado<AvaliacoesDaLoja>(visitante.chamar('avaliacoes', 'daLoja'));
    expect(loja.media).toBe(4.5);
    expect(loja.total).toBe(1);
    expect(loja.avaliacoes).toEqual([{ nota: 5, comentario: 'Tudo perfeito!', cliente: 'Ana', em: expect.any(String) }]);
    expect(JSON.stringify(loja)).not.toMatch(new RegExp(`${p.id}|ana@ex|98765|Souza|${p.numero}`));
  });

  it('uma vez só; nota fora de 1 a 5, comentário longo e pedido ainda não entregue são recusados', async () => {
    const { ana, pedidoDaAna } = await cenario();
    const emPreparo = await pedidoDaAna('Pronto');
    expect(await erro(ana.chamar('avaliacoes', 'avaliar', emPreparo.id, 'x', 5))).toEqual({ status: 400, erro: MENSAGEM_PEDIDO_AINDA_NAO_FINALIZADO });
    const p = await pedidoDaAna();
    for (const nota of [0, 6, 4.5, '5']) expect(await erro(ana.chamar('avaliacoes', 'avaliar', p.id, 'x', nota))).toEqual({ status: 400, erro: MENSAGEM_NOTA_INVALIDA });
    expect(await erro(ana.chamar('avaliacoes', 'avaliar', p.id, 'x', 4, 'a'.repeat(501)))).toEqual({ status: 400, erro: MENSAGEM_COMENTARIO_LONGO });
    await resultado(ana.chamar('avaliacoes', 'avaliar', p.id, 'x', 4));
    expect(await erro(ana.chamar('avaliacoes', 'avaliar', p.id, 'x', 1, 'mudei de ideia'))).toEqual({ status: 400, erro: MENSAGEM_AVALIACAO_JA_FEITA });
  });

  it('o pedido de outra conta responde como um pedido que não existe; sem conta, entre de novo', async () => {
    const { bia, visitante, pedidoDaAna } = await cenario();
    const p = await pedidoDaAna();
    expect(await erro(bia.chamar('avaliacoes', 'avaliar', p.id, 'x', 1, 'Ruim'))).toEqual({ status: 400, erro: MENSAGEM_PEDIDO_NAO_ENCONTRADO });
    expect((await visitante.chamar('avaliacoes', 'avaliar', p.id, 'x', 1)).status).toBe(401);
  });

  it('nem o administrador avalia pelo cliente; e salvar o pedido não muda a avaliação', async () => {
    const { adm, repos, ana, pedidoDaAna } = await cenario();
    const p = await pedidoDaAna();
    expect((await adm.chamar('avaliacoes', 'avaliar', p.id, 'x', 5)).status).toBe(403);
    await resultado(ana.chamar('avaliacoes', 'avaliar', p.id, 'x', 2, 'Atrasou.'));
    const guardado = (await repos.pedidos.obter(p.id))!;
    await repos.pedidos.salvar({ ...guardado, avaliacao: { nota: 5, em: guardado.avaliacao!.em } });
    expect((await repos.pedidos.obter(p.id))?.avaliacao).toMatchObject({ nota: 2, comentario: 'Atrasou.' });
    await repos.pedidos.salvar({ ...guardado, avaliacao: undefined });
    expect((await repos.pedidos.obter(p.id))?.avaliacao?.nota).toBe(2);
  });
});

describe('o administrador cuida das avaliações', () => {
  it('vê todas, responde em público e esconde (fora da loja e da média) ou mostra de novo', async () => {
    const { ana, repos, visitante, pedidoDaAna } = await cenario();
    const p1 = await pedidoDaAna();
    const p2 = await pedidoDaAna();
    await resultado(ana.chamar('avaliacoes', 'avaliar', p1.id, 'x', 5, 'Ótimo'));
    await resultado(ana.chamar('avaliacoes', 'avaliar', p2.id, 'x', 1, 'Péssimo'));
    expect((await resultado<AvaliacoesDaLoja>(visitante.chamar('avaliacoes', 'daLoja'))).media).toBe(3.3);
    const todas = await repos.avaliacoes.listar();
    expect(todas.map((a: AvaliacaoNoAdm) => [a.numero, a.cliente, a.avaliacao.nota]).sort()).toEqual([
      [p1.numero, 'Ana Maria Souza', 5],
      [p2.numero, 'Ana Maria Souza', 1],
    ].sort());
    await repos.avaliacoes.responder(p1.id, '  Obrigada, Ana!  ');
    await repos.avaliacoes.esconder(p2.id, true);
    const loja = await resultado<AvaliacoesDaLoja>(visitante.chamar('avaliacoes', 'daLoja'));
    expect(loja).toEqual({ media: 4.5, total: 1, avaliacoes: [{ nota: 5, comentario: 'Ótimo', cliente: 'Ana', em: expect.any(String), resposta: { texto: 'Obrigada, Ana!', em: expect.any(String) } }] });
    expect((await repos.avaliacoes.listar()).find((a) => a.pedidoId === p2.id)?.avaliacao.escondida).toBe(true);
    await repos.avaliacoes.esconder(p2.id, false);
    await repos.avaliacoes.responder(p1.id, '');
    const deNovo = await resultado<AvaliacoesDaLoja>(visitante.chamar('avaliacoes', 'daLoja'));
    expect(deNovo.total).toBe(2);
    expect(deNovo.avaliacoes.every((a) => !a.resposta)).toBe(true);
  });

  it('listar, responder e esconder são só do administrador', async () => {
    const { ana, visitante, pedidoDaAna } = await cenario();
    const p = await pedidoDaAna();
    await resultado(ana.chamar('avaliacoes', 'avaliar', p.id, 'x', 5));
    for (const [metodo, ...args] of [['listar'], ['responder', p.id, 'Oi'], ['esconder', p.id, true]] as const) {
      expect((await ana.chamar('avaliacoes', metodo, ...args)).status).toBe(403);
      expect((await visitante.chamar('avaliacoes', metodo, ...args)).status).toBe(401);
    }
  });
});

describe('uma loja não vê as avaliações de outra', () => {
  it('a vitrine de cada buffet só mostra as dela', async () => {
    const falsa = criarAutenticacaoFalsa();
    void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
    const membros = criarMembrosNaMemoria();
    const administradores = criarAdministradoresNaMemoria();
    const bancos = criarBancosNaMemoria();
    bancos.armazenamentoDe(REGRA_3).setItem('encomendas:produtos', JSON.stringify(PRODUTOS_DA_PLANILHA));
    bancos.armazenamentoDe(REGRA_3).setItem('encomendas:descricoes-semeadas', 'true');
    const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
    const app = criarApp(fonte, {
      autenticacao: falsa.servico,
      membros,
      administradoresDaPlataforma: administradores,
      buffets: { catalogo: criarCatalogoNaMemoria(), configuracao: configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' }) },
      registroDaPlataforma: criarRegistroDaPlataformaNaMemoria(),
    });
    const em = (host: string) => navegador({ request: (e: string, o?: RequestInit) => app.request(`http://${host}${e}`, o) });
    administradores.incluir(falsa.usuarioPorEmail(ACESSO_ADM.email)!.id);
    const dona = em('regra3.exemplo.test');
    expect((await dona.entrarComoAdm()).status).toBe(200);
    const criado = await dona.postar('/api/plataforma/buffets', { nome: 'Buffet B', subdominio: 'buffet-b', administrador: { nome: 'Dono B', email: 'dono@b.com', senha: 'senha-do-b1' } });
    const { buffet } = (await criado.json()) as { buffet: { id: string } };
    // uma avaliação visível no Regra 3
    bancos.armazenamentoDe(REGRA_3).setItem(
      'encomendas:pedidos',
      JSON.stringify([{ ...novoPedido, id: 'r3', numero: 5400, criadoEm: '2026-11-01T00:00:00.000Z', situacaoDaEntrega: 'Entregue', avaliacao: { nota: 1, em: '2026-11-02T00:00:00.000Z' } }]),
    );
    const doB = await resultado<AvaliacoesDaLoja>(em('buffet-b.exemplo.test').chamar('avaliacoes', 'daLoja'));
    expect(doB).toEqual({ media: 4, total: 0, avaliacoes: [] });
    expect(buffet.id).not.toBe(REGRA_3);
  });
});

describe('as avaliações desligadas na loja (13/11/2026)', () => {
  it('sem a chave (o padrão de todas as lojas): o servidor recusa a avaliação nova e a vitrine não mostra nenhuma; o administrador continua vendo as de antes', async () => {
    const { ana, repos, visitante, pedidoDaAna } = await cenario();
    const p1 = await pedidoDaAna();
    await resultado(ana.chamar('avaliacoes', 'avaliar', p1.id, 'x', 5, 'Ótimo'));
    const { avaliacoesLigadas: _ligadas, ...semAChave } = await repos.configuracao.obter();
    await repos.configuracao.salvar(semAChave);
    expect((await resultado<{ avaliacoesLigadas?: boolean }>(visitante.chamar('configuracao', 'obter'))).avaliacoesLigadas).toBeUndefined();
    const p2 = await pedidoDaAna();
    expect(await erro(ana.chamar('avaliacoes', 'avaliar', p2.id, 'x', 4))).toEqual({ status: 400, erro: MENSAGEM_AVALIACOES_DESLIGADAS });
    expect((await repos.pedidos.obter(p2.id))?.avaliacao).toBeUndefined();
    expect(await resultado<AvaliacoesDaLoja>(visitante.chamar('avaliacoes', 'daLoja'))).toEqual({ media: 4, total: 0, avaliacoes: [] });
    expect((await repos.avaliacoes.listar()).map((a) => a.pedidoId)).toEqual([p1.id]);
    // ligadas de novo: a chave sai pública e a avaliação volta a ser aceita
    await repos.configuracao.salvar({ ...semAChave, avaliacoesLigadas: true });
    expect((await resultado<{ avaliacoesLigadas?: boolean }>(visitante.chamar('configuracao', 'obter'))).avaliacoesLigadas).toBe(true);
    await resultado(ana.chamar('avaliacoes', 'avaliar', p2.id, 'x', 4));
    expect(await resultado<AvaliacoesDaLoja>(visitante.chamar('avaliacoes', 'daLoja'))).toMatchObject({ media: 4.3, total: 2 });
  });
});
