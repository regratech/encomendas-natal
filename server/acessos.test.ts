/**
 * Quem pode o quê no servidor (rodada de segurança de 14/10/2026), sempre pela API em memória, como um navegador de
 * verdade: cada `navegador(app)` é um aparelho com os próprios cookies.
 */
import { describe, expect, it } from 'vitest';
import { aoPerderASessao, criarAcessoRemoto, criarRepositoriosRemotos, ErroDeSessao } from '@/dados/remotos';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import type { Conta } from '@/dados/repositorios';
import type { PainelDoEntregador } from '@/dominio/atribuicao';
import { MENSAGEM_ENTREGA_DE_OUTRO } from '@/dominio/atribuicao';
import type { Pedido } from '@/dominio/pedidos';
import type { Produto } from '@/dominio/produtos';
import { precoDaVitrine } from '@/dominio/vitrine';
import { COMPROVANTE_DE_TESTE } from '../testes/comprovante';
import { navegador, resultado } from '../testes/navegador';
import { MENSAGEM_ENTRE_DE_NOVO, MENSAGEM_SEM_PERMISSAO } from './app';
import { criarAppDeTeste as criarApp } from '../testes/autenticacao-falsa';
import { criarArmazenamento } from './armazenamento';
import { DURACAO_DA_SESSAO } from './sessoes';

type Navegador = ReturnType<typeof navegador>;

const ITEM = { produtoId: 'beef-wellington', nome: 'Beef Wellington', modo: 'unidades', quantidade: 2, precoAplicado: 0.01, valor: 0.02 };
const pedidoDoSite = (contaId: string, nome: string) => ({
  contaId,
  itens: [ITEM],
  subtotal: 0.02,
  total: 0.02,
  formaDePagamento: 'pix',
  comprovante: COMPROVANTE_DE_TESTE,
  situacaoDoPagamento: 'Confirmado', // a tela não decide isto
  situacaoDaEntrega: 'Entregue',
  dados: { nomeCompleto: nome, email: `${nome.split(' ')[0].toLowerCase()}@ex.com`, whatsapp: '(11) 98765-4321' },
  endereco: { cep: '01234-567', logradouro: 'Rua das Flores', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
  entrega: { tipo: 'entrega' },
  atribuicao: { modalidade: 'aplicativo', aplicativo: 'Lalamove' },
});

async function status(resposta: Promise<Response>) {
  const r = await resposta;
  return { status: r.status, corpo: (await r.json()) as { erro?: string; resultado?: unknown } };
}

/** Um buffet com dois clientes, cinco entregadores, uma conta da cozinha e um pedido Em Transporte para cada entregador. */
async function cenario() {
  let agora = Date.parse('2026-10-14T10:00:00.000Z');
  const relogio = { avancar: (ms: number) => (agora += ms) };
  const app = criarApp(criarArmazenamento(), { agora: () => agora });
  const adm = navegador(app);
  expect((await adm.entrarComoAdm()).status).toBe(200);
  const repos = criarRepositoriosRemotos('/api', adm.buscar);
  await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), nomeDoBuffet: 'Buffet da Dona' });

  const ana = navegador(app);
  const bruno = navegador(app);
  const contaDaAna = ((await (await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' })).json()) as { cliente: Conta }).cliente;
  const contaDoBruno = ((await (await bruno.criarConta({ nome: 'Bruno', sobrenome: 'Lima', email: 'bruno@ex.com', senha: 'segredo2' })).json()) as { cliente: Conta }).cliente;

  const nomes = ['Entregador A', 'Entregador B', 'Entregador C', 'Entregador D', 'Entregador E'];
  const entregadores = [];
  for (const [i, nome] of nomes.entries())
    entregadores.push(await repos.entregadores.salvar({ nome, telefones: [`(11) 9111${i}-1111`], vinculo: 'particular', login: `e${i}@equipe.com`, senha: `entrega${i}` }));
  const aparelhos: Navegador[] = [];
  for (const [i] of nomes.entries()) {
    const n = navegador(app);
    expect((await n.entrarDaEquipe(`e${i}@equipe.com`, `entrega${i}`)).status).toBe(200);
    aparelhos.push(n);
  }
  await repos.usuarios.salvar({ nome: 'Rita Cozinha', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha1' });
  const cozinha = navegador(app);
  expect((await cozinha.entrarDaEquipe('rita@equipe.com', 'cozinha1')).status).toBe(200);

  // cada entregador com um pedido Em Transporte (os pedidos são da Ana e do Bruno, alternados)
  const pedidos: Pedido[] = [];
  for (const [i, e] of entregadores.entries()) {
    const quem = i % 2 === 0 ? ana : bruno;
    const p = await resultado<Pedido>(quem.chamar('pedidos', 'criar', pedidoDoSite('qualquer', i % 2 === 0 ? 'Ana Souza' : 'Bruno Lima')));
    await repos.pedidos.mudarEmLote({ ids: [p.id], campo: 'situacaoDoPagamento', valor: 'Confirmado' });
    await repos.pedidos.atribuirEntrega(p.id, { modalidade: 'entregador', entregadorId: e.id });
    await repos.pedidos.mudarEmLote({ ids: [p.id], campo: 'situacaoDaEntrega', valor: 'Em transporte' });
    pedidos.push(p);
  }
  return { app, relogio, adm, repos, ana, bruno, contaDaAna, contaDoBruno, entregadores, aparelhos, cozinha, pedidos };
}

describe('sessões do servidor', () => {
  it('o cookie é HttpOnly, SameSite=Strict e só vale para /api', async () => {
    const app = criarApp(criarArmazenamento());
    const resposta = await navegador(app).entrarComoAdm();
    const cookie = resposta.headers.getSetCookie().join('\n');
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Path=\/api/i);
    expect(cookie).toMatch(/Max-Age=43200/);
  });

  it('acesso de administrador errado não abre sessão', async () => {
    const app = criarApp(criarArmazenamento());
    const n = navegador(app);
    expect((await n.postar('/api/sessao/adm', { email: ACESSO_ADM.email, senha: 'errada' })).status).toBe(400);
    expect(n.cookies.size).toBe(0);
    expect((await status(n.chamar('pedidos', 'listar'))).status).toBe(401);
  });

  it('código inventado ou vencido: 401, com a mensagem para entrar de novo, e o cookie é apagado', async () => {
    const { app, relogio, adm, ana } = await cenario();
    const falso = navegador(app);
    falso.cookies.set('ens_adm_0', 'inventado');
    const r = await status(falso.chamar('pedidos', 'listar'));
    expect(r).toEqual({ status: 401, corpo: { erro: MENSAGEM_ENTRE_DE_NOVO, sessao: true } });
    expect(falso.cookies.has('ens_adm_0')).toBe(false);

    // 12 h depois a sessão do administrador vence; a do cliente (90 dias sem voltar, 1 ano no máximo) continua
    relogio.avancar(DURACAO_DA_SESSAO.adm + 1);
    expect((await status(adm.chamar('pedidos', 'listar'))).status).toBe(401);
    expect((await status(ana.chamar('pedidos', 'daConta', 'x'))).status).toBe(200);
    relogio.avancar(DURACAO_DA_SESSAO.cliente);
    expect((await status(ana.chamar('pedidos', 'daConta', 'x'))).status).toBe(401);
  });

  it('sair: o código deixa de valer no servidor (mesmo copiado antes)', async () => {
    const { app, adm, aparelhos } = await cenario();
    const copiaDoAdm = navegador(app);
    for (const [nome, valor] of adm.cookies) copiaDoAdm.cookies.set(nome, valor);
    const copiaDoA = navegador(app);
    for (const [nome, valor] of aparelhos[0].cookies) copiaDoA.cookies.set(nome, valor);

    await adm.sair('adm');
    expect(adm.cookies.size).toBe(0);
    expect((await status(copiaDoAdm.chamar('pedidos', 'listar'))).status).toBe(401);
    await aparelhos[0].sair();
    expect((await status(copiaDoA.chamar('entregador', 'painel', 'x'))).status).toBe(401);
    expect(await (await aparelhos[0].buscar('/api/sessao')).json()).toMatchObject({ adm: false, equipe: null, cliente: null });
  });

  it('GET /api/sessao diz quem entrou neste navegador, sem o resumo da senha', async () => {
    const { ana, aparelhos, entregadores } = await cenario();
    const daAna = (await (await ana.buscar('/api/sessao')).json()) as { cliente: Conta };
    expect(daAna.cliente.email).toBe('ana@ex.com');
    expect(daAna.cliente.resumoDaSenha).toBe('');
    const doA = (await (await aparelhos[0].buscar('/api/sessao')).json()) as { equipe: { id: string; perfil: string } };
    expect(doA.equipe).toMatchObject({ id: entregadores[0].contaId, perfil: 'entregador' });
  });
});

describe('isolamento dos entregadores', () => {
  it('cada um dos cinco vê só o próprio pedido, mesmo mandando o id de outra conta', async () => {
    const { aparelhos, entregadores, pedidos } = await cenario();
    for (const [i, aparelho] of aparelhos.entries()) {
      for (const contaId of [entregadores[i].contaId, entregadores[(i + 1) % 5].contaId, 'qualquer', undefined]) {
        const painel = await resultado<PainelDoEntregador>(aparelho.chamar('entregador', 'painel', contaId));
        expect(painel.entregas.map((e) => e.id)).toEqual([pedidos[i].id]);
      }
    }
  });

  it('A não marca o pedido de B por nenhum caminho; o de B continua Em transporte', async () => {
    const { repos, aparelhos, entregadores, pedidos } = await cenario();
    const [a] = aparelhos;
    const doB = pedidos[1];
    for (const contaId of [entregadores[1].contaId, entregadores[0].contaId, 'x']) {
      const r = await status(a.chamar('entregador', 'marcarComoEntregue', contaId, doB.id));
      expect(r).toEqual({ status: 400, corpo: { erro: MENSAGEM_ENTREGA_DE_OUTRO, acesso: true } });
    }
    // os métodos do administrador que mudariam o pedido também não
    for (const [grupo, metodo, ...args] of [
      ['pedidos', 'mudarEmLote', { ids: [doB.id], campo: 'situacaoDaEntrega', valor: 'Entregue' }],
      ['pedidos', 'salvar', { ...doB, situacaoDaEntrega: 'Entregue' }],
      ['pedidos', 'atribuirEntrega', doB.id, { modalidade: 'entregador', entregadorId: entregadores[0].id }],
    ] as [string, string, ...unknown[]][])
      expect((await status(a.chamar(grupo, metodo, ...args))).status).toBe(403);
    expect((await repos.pedidos.obter(doB.id))?.situacaoDaEntrega).toBe('Em transporte');

    // o dele, sim; com o id de outra conta nos argumentos, vale a conta da sessão
    const feito = await resultado<{ situacaoDaEntrega: string }>(a.chamar('entregador', 'marcarComoEntregue', entregadores[1].contaId, pedidos[0].id));
    expect(feito.situacaoDaEntrega).toBe('Entregue');
    expect((await repos.pedidos.obter(pedidos[0].id))?.entregaConfirmada?.porNome).toBe('Entregador A');
  });

  it('o entregador não chama nada do administrador nem lê dados de outros', async () => {
    const { aparelhos, pedidos, contaDaAna } = await cenario();
    const [a] = aparelhos;
    const proibidos: [string, string, ...unknown[]][] = [
      ['pedidos', 'listar'],
      ['pedidos', 'daConta', contaDaAna.id],
      ['pedidos', 'excluir', pedidos[1].id],
      ['produtos', 'salvar', { id: 'beef-wellington' }],
      ['produtos', 'criar', { nome: 'X' }],
      ['insumos', 'listar'],
      ['insumos', 'salvar', { nome: 'X' }],
      ['estoque', 'movimentacoes'],
      ['usuarios', 'listar'],
      ['usuarios', 'obter', 'x'],
      ['usuarios', 'salvar', { nome: 'X' }],
      ['entregadores', 'listar'],
      ['entregadores', 'salvar', { nome: 'X' }],
      ['contas', 'obter', contaDaAna.id],
      ['contas', 'entrar', 'ana@ex.com', 'segredo1'],
      ['contatoDoBuffet', 'salvar', null],
      ['configuracao', 'salvar', { chavePix: 'golpe' }],
      ['identidade', 'salvar', { conjunto: 'x' }],
      ['tarefas', 'comandas'],
      ['veiculos', 'listar'],
      ['notificacoes', 'listar'],
      ['compras', 'listar'],
    ];
    for (const [grupo, metodo, ...args] of proibidos) {
      const r = await status(a.chamar(grupo, metodo, ...args));
      expect({ grupo, metodo, ...r }).toEqual({ grupo, metodo, status: 403, corpo: { erro: MENSAGEM_SEM_PERMISSAO, acesso: true } });
    }
    // um pedido pelo id (26/10/2026): nem o andamento público (o primeiro nome e o pagamento), nem o dele mesmo
    for (const pedido of [pedidos[0], pedidos[1]]) expect(await status(a.chamar('pedidos', 'obter', pedido.id))).toEqual({ status: 200, corpo: { resultado: null, vazio: true } });
  });

  it('o painel do entregador não traz telefone, e-mail nem conta do cliente (varredura de todo o JSON)', async () => {
    const { repos, ana, contaDaAna, entregadores, aparelhos } = await cenario();
    // mais um pedido do entregador A, com outra pessoa recebendo (com telefone)
    const comResponsavel = await resultado<Pedido>(
      ana.chamar('pedidos', 'criar', { ...pedidoDoSite('qualquer', 'Ana Souza'), responsavelPeloRecebimento: { nome: 'Carlos Porteiro', contato: '(11) 97777-6666' } }),
    );
    await repos.pedidos.mudarEmLote({ ids: [comResponsavel.id], campo: 'situacaoDoPagamento', valor: 'Confirmado' });
    await repos.pedidos.atribuirEntrega(comResponsavel.id, { modalidade: 'entregador', entregadorId: entregadores[0].id });
    await repos.pedidos.mudarEmLote({ ids: [comResponsavel.id], campo: 'situacaoDaEntrega', valor: 'Em transporte' });

    const resposta = await aparelhos[0].chamar('entregador', 'painel');
    const texto = await resposta.text();
    const painel = (JSON.parse(texto) as { resultado: PainelDoEntregador }).resultado;
    expect(painel.entregas.map((e) => e.quemRecebe).sort()).toEqual(['Ana Souza', 'Carlos Porteiro']);

    // os valores conhecidos do cliente e de quem recebe: em lugar nenhum da resposta
    for (const proibido of ['ana@ex.com', contaDaAna.id, '98765-4321', '97777-6666', 'Lalamove']) expect(texto, proibido).not.toContain(proibido);
    expect(texto).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    // nenhuma chave de contato ou de conta em nenhuma entrega, em nenhum nível; nenhum valor com o telefone (em qualquer formato)
    const chaves = new Set<string>();
    const valores: string[] = [];
    const varrer = (v: unknown): void => {
      if (typeof v === 'string') valores.push(v);
      else if (Array.isArray(v)) v.forEach(varrer);
      else if (v && typeof v === 'object')
        for (const [k, filho] of Object.entries(v)) {
          chaves.add(k);
          varrer(filho);
        }
    };
    varrer(painel.entregas);
    for (const valor of valores) for (const numero of ['987654321', '977776666']) expect(valor.replace(/\D/g, ''), valor).not.toContain(numero);
    for (const proibida of ['contato', 'telefone', 'telefones', 'whatsapp', 'email', 'cpf', 'contaId', 'cliente', 'dados', 'responsavelPeloRecebimento', 'atribuicao', 'total', 'comprovante'])
      expect([...chaves], proibida).not.toContain(proibida);
  });

  it('desativado ou com a senha redefinida pelo administrador: a sessão acaba na hora', async () => {
    const { repos, aparelhos, entregadores } = await cenario();
    const [a, b] = aparelhos;
    await repos.entregadores.salvar({ ...entregadores[0], ativo: false });
    expect(await status(a.chamar('entregador', 'painel', 'x'))).toEqual({ status: 401, corpo: { erro: MENSAGEM_ENTRE_DE_NOVO, sessao: true } });
    expect((await a.entrarDaEquipe('e0@equipe.com', 'entrega0')).status).toBe(400);

    await repos.entregadores.salvar({ ...entregadores[1], senha: 'nova-senha' });
    expect((await status(b.chamar('entregador', 'painel', 'x'))).status).toBe(401);
    expect((await b.entrarDaEquipe('e1@equipe.com', 'nova-senha')).status).toBe(200);
    expect((await status(b.chamar('entregador', 'painel', 'x'))).status).toBe(200);
  });

  it('o painel traz o nome oficial e o logo do buffet desta sessão, nunca o nome do PIX do Pagamento (09/11/2026)', async () => {
    const { aparelhos } = await cenario();
    const painel = await resultado<PainelDoEntregador>(aparelhos[2].chamar('entregador', 'painel'));
    expect(painel.buffet).toEqual({ nome: 'Regra 3' });
  });
});

describe('cozinha', () => {
  it('só as comandas e as ações da etapa; nada de preço, contato ou cliente além do primeiro nome', async () => {
    const { cozinha, contaDaAna, pedidos } = await cenario();
    const comandas = await resultado<unknown[]>(cozinha.chamar('tarefas', 'comandas'));
    const texto = JSON.stringify(comandas);
    for (const proibido of ['ana@ex.com', '98765-4321', 'Rua das Flores', 'precoAplicado', 'total', 'Souza', 'comprovante']) expect(texto).not.toContain(proibido);
    for (const [grupo, metodo, ...args] of [
      ['pedidos', 'listar'],
      ['pedidos', 'daConta', contaDaAna.id],
      ['contas', 'obter', contaDaAna.id],
      ['tarefas', 'listar'],
      ['tarefas', 'planejar', {}],
      ['insumos', 'listar'],
      ['preparos', 'listar'],
      ['entregador', 'painel', 'x'],
      ['usuarios', 'listar'],
    ] as [string, string, ...unknown[]][])
      expect((await status(cozinha.chamar(grupo, metodo, ...args))).status).toBe(403);
    // um pedido pelo id: só o andamento público
    expect(await resultado<Pedido>(cozinha.chamar('pedidos', 'obter', pedidos[0].id))).toMatchObject({ itens: [], total: 0 });
  });

  it('"Concluir tudo da Comanda" vale para a cozinha (e o cliente e o entregador não chamam)', async () => {
    const { cozinha, ana, aparelhos, pedidos } = await cenario();
    for (const quem of [ana, aparelhos[0]])
      expect((await status(quem.chamar('tarefas', 'concluirComanda', { pedidoId: pedidos[0].id }))).status).toBe(403);
    // a cozinha conclui as etapas abertas da comanda (sem saldo no estoque vazio: baixa o que existe)
    const feitas = await resultado<{ estado: string; responsavel?: string }[]>(
      cozinha.chamar('tarefas', 'concluirComanda', { pedidoId: pedidos[0].id, responsavel: 'Rita Cozinha', seFaltar: 'baixar-o-que-existe' }),
    );
    expect(feitas.length).toBeGreaterThan(0);
    expect(feitas.every((t) => t.estado === 'Concluída')).toBe(true);
  });
});

describe('cozinha: o responsável de cada etapa (15/10/2026)', () => {
  it('a cozinha lista só as pessoas ativas da equipe (nome e função) e escolhe o responsável da etapa; cliente e entregador não', async () => {
    const { cozinha, ana, aparelhos, repos, pedidos } = await cenario();
    const bia = await repos.equipeDaCozinha.salvar({ nome: 'Bia Lima', funcao: 'Confeiteira' });
    await repos.equipeDaCozinha.salvar({ nome: 'Davi Fora', funcao: 'Auxiliar', ativo: false });
    expect(await resultado(cozinha.chamar('equipeDaCozinha', 'listar'))).toEqual([{ id: bia.id, nome: 'Bia Lima', funcao: 'Confeiteira', ativo: true }]);

    const comandas = await resultado<{ pedidoId: string; itens: { produtoId: string; etapas: { bloco: number; situacao: string }[] }[] }[]>(cozinha.chamar('tarefas', 'comandas'));
    const comanda = comandas.find((c) => c.pedidoId === pedidos[0].id)!;
    const item = comanda.itens.find((i) => i.etapas.some((e) => e.situacao === 'A Fazer'))!;
    const etapa = { pedidoId: comanda.pedidoId, produtoId: item.produtoId, bloco: item.etapas.find((e) => e.situacao === 'A Fazer')!.bloco };
    for (const quem of [ana, aparelhos[0]]) {
      expect((await status(quem.chamar('tarefas', 'atribuirEtapa', { ...etapa, membroId: bia.id }))).status).toBe(403);
      expect((await status(quem.chamar('equipeDaCozinha', 'listar'))).status).toBe(403);
    }
    expect(await resultado(cozinha.chamar('tarefas', 'atribuirEtapa', { ...etapa, membroId: bia.id }))).toEqual({ id: bia.id, nome: 'Bia Lima', funcao: 'Confeiteira' });
    // a cozinha não cadastra nem muda a equipe
    expect((await status(cozinha.chamar('equipeDaCozinha', 'salvar', { nome: 'X', funcao: 'Y' }))).status).toBe(403);
  });
});

describe('os métodos novos do administrador (insumos, Lista de compras)', () => {
  it('cliente, entregador e cozinha recebem 403; quem não entrou, 401', async () => {
    const { app, ana, aparelhos, cozinha } = await cenario();
    const novos: [string, string, ...unknown[]][] = [
      ['insumos', 'usos', 'x'],
      ['insumos', 'excluir', 'x'],
      ['insumos', 'definirAtivo', 'x', false],
      ['compras', 'apagarComprado', 'x'],
      ['compras', 'limparComprados'],
      ['compras', 'desfazerCompra', 'x'],
      ['compras', 'definirTotal', 'x', 1, 'g'],
      ['preparos', 'salvar', { nome: 'X' }],
      ['estoque', 'lancar', { insumoId: 'x' }],
    ];
    for (const quem of [ana, aparelhos[0], cozinha])
      for (const [grupo, metodo, ...args] of novos) {
        const r = await status(quem.chamar(grupo, metodo, ...args));
        expect({ grupo, metodo, ...r }).toEqual({ grupo, metodo, status: 403, corpo: { erro: MENSAGEM_SEM_PERMISSAO, acesso: true } });
      }
    const anonimo = navegador(app);
    for (const [grupo, metodo, ...args] of novos) expect((await status(anonimo.chamar(grupo, metodo, ...args))).status).toBe(401);
  });
});

describe('clientes', () => {
  it('cada cliente vê só os próprios pedidos e a própria conta', async () => {
    const { ana, bruno, contaDaAna, contaDoBruno, pedidos } = await cenario();
    const daAna = await resultado<Pedido[]>(ana.chamar('pedidos', 'daConta', contaDoBruno.id));
    expect(daAna.length).toBe(3);
    expect(daAna.every((p) => p.contaId === contaDaAna.id)).toBe(true);
    // o pedido do Bruno, pelo id: só o andamento público
    const doBruno = await resultado<Pedido>(ana.chamar('pedidos', 'obter', pedidos[1].id));
    expect(doBruno).toMatchObject({ itens: [], total: 0, contaId: '', dados: { email: '', whatsapp: '' } });
    // o próprio, inteiro
    expect(await resultado<Pedido>(ana.chamar('pedidos', 'obter', pedidos[0].id))).toMatchObject({ contaId: contaDaAna.id, itens: [{ produtoId: 'beef-wellington' }] });
    expect(await resultado(ana.chamar('contas', 'obter', contaDoBruno.id))).toBeNull();
    expect((await status(ana.chamar('pedidos', 'listar'))).status).toBe(403);

    // salvar "a conta do Bruno" muda só a dela; o e-mail e a senha continuam os guardados
    await resultado(ana.chamar('contas', 'salvar', { ...contaDoBruno, nome: 'Invasora', email: 'outro@ex.com', resumoDaSenha: 'x' }));
    expect(await resultado<Conta>(bruno.chamar('contas', 'obter', contaDoBruno.id))).toMatchObject({ nome: 'Bruno', email: 'bruno@ex.com' });
    const propria = await resultado<Conta>(ana.chamar('contas', 'obter', contaDaAna.id));
    expect(propria).toMatchObject({ nome: 'Invasora', email: 'ana@ex.com', resumoDaSenha: '' });
    expect((await ana.entrarComoCliente('ana@ex.com', 'segredo1')).status).toBe(200);

    // o comprovante só no próprio pedido
    expect((await status(ana.chamar('pedidos', 'salvar', { ...pedidos[1], comprovante: COMPROVANTE_DE_TESTE }))).status).toBe(400);
  });

  it('o pedido nasce com a conta da sessão, os preços do catálogo e aguardando a confirmação', async () => {
    const { ana, repos, contaDaAna, contaDoBruno } = await cenario();
    const criado = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedidoDoSite(contaDoBruno.id, 'Ana Souza')));
    const guardado = (await repos.pedidos.obter(criado.id))!;
    const [produtos, receitas, precos, embalagens] = await Promise.all([repos.produtos.listar(), repos.receitas.listar(), repos.precos.obter(), repos.embalagens.listar()]);
    const preco = Math.round(precoDaVitrine(produtos.find((p) => p.id === 'beef-wellington')!, receitas, precos, embalagens)! * 100) / 100;
    expect(guardado).toMatchObject({ contaId: contaDaAna.id, situacaoDoPagamento: 'Comprovante enviado', situacaoDaEntrega: 'A preparar', total: Math.round(preco * 2 * 100) / 100 });
    expect(guardado.itens[0]).toMatchObject({ precoAplicado: preco, quantidade: 2 });
    expect(guardado).not.toHaveProperty('atribuicao');
  });
});

describe('quem não entrou', () => {
  it('o cliente que entrou vê a vitrine sem custo (o preço é o mesmo do ADM)', async () => {
    const { ana, repos } = await cenario();
    const vitrine = await resultado<Produto[]>(ana.chamar('produtos', 'listar'));
    const [produtos, receitas, precos, embalagens] = await Promise.all([repos.produtos.listar(), repos.receitas.listar(), repos.precos.obter(), repos.embalagens.listar()]);
    expect(vitrine).toHaveLength(produtos.length);
    for (const p of vitrine) {
      expect(p).toMatchObject({ custo: 0, percentualVenda: 0, pesoReceita: 0, pesoUnitario: 0, porPax: 0, modoDePreco: 'informado' });
      expect(p).not.toHaveProperty('receitaId');
      expect(p.precoInformado ?? null).toBe(precoDaVitrine(produtos.find((x) => x.id === p.id)!, receitas, precos, embalagens));
    }
    expect((await resultado<{ custo: number }[]>(ana.chamar('embalagens', 'listar'))).every((e) => e.custo === 0)).toBe(true);
    expect(await resultado(ana.chamar('receitas', 'listar'))).toEqual([]);
    expect(await resultado(ana.chamar('precos', 'obter'))).toEqual({});
  });

  it('a vitrine abre sem login (03/11/2026); o resto continua pedindo a conta; a identidade e a configuração continuam públicas', async () => {
    const { app } = await cenario();
    const anonimo = navegador(app);
    expect(await resultado(anonimo.chamar('configuracao', 'obter'))).toMatchObject({ nomeDoBuffet: 'Buffet da Dona' });
    expect(await resultado(anonimo.chamar('identidade', 'obter'))).toBeDefined();
    expect((await anonimo.buscar('/api/logo-do-buffet')).status).not.toBe(401);

    // a vitrine: receitas e preços saem vazios (o preço já vem pronto)
    expect((await anonimo.chamar('produtos', 'listar')).status).toBe(200);
    expect((await anonimo.chamar('embalagens', 'listar')).status).toBe(200);
    expect(await resultado(anonimo.chamar('receitas', 'listar'))).toEqual([]);
    expect(await resultado(anonimo.chamar('precos', 'obter'))).toEqual({});

    for (const [grupo, metodo, ...args] of [
      ['pedidos', 'listar'],
      ['pedidos', 'criar', pedidoDoSite('x', 'X')],
      ['pedidos', 'daConta', 'x'],
      ['insumos', 'listar'],
      ['usuarios', 'listar'],
      ['entregador', 'painel', 'x'],
      ['tarefas', 'comandas'],
      ['contas', 'criar', { nome: 'X', sobrenome: 'Y', email: 'x@ex.com', senha: 'segredo' }],
    ] as [string, string, ...unknown[]][])
      expect(await status(anonimo.chamar(grupo, metodo, ...args))).toEqual({ status: 401, corpo: { erro: MENSAGEM_ENTRE_DE_NOVO, sessao: true } });
  });

  it('a vitrine leva o que o cliente lê para comprar: a unidade de venda do produto e o tamanho da embalagem (sem o valor)', async () => {
    const { ana, repos } = await cenario();
    const beef = (await repos.produtos.listar()).find((p) => p.id === 'beef-wellington')!;
    const embalagem = (await repos.embalagens.listar()).find((e) => e.id === beef.embalagemId)!;
    await repos.embalagens.salvar({ ...embalagem, tamanho: '30 x 20 cm' });
    await repos.produtos.salvar({ ...beef, unidadeDeVenda: 'bandeja', pesoOuQuantidade: '1,5 kg', servePessoas: 8 });
    const vitrine = await resultado<Produto[]>(ana.chamar('produtos', 'listar'));
    expect(vitrine.find((p) => p.id === 'beef-wellington')).toMatchObject({ unidadeDeVenda: 'bandeja', pesoOuQuantidade: '1,5 kg', servePessoas: 8 });
    const daLoja = (await resultado<{ id: string }[]>(ana.chamar('embalagens', 'listar'))).find((e) => e.id === embalagem.id);
    expect(daLoja).toEqual({ id: embalagem.id, nome: embalagem.nome, custo: 0, tamanho: '30 x 20 cm' });
  });

  it('a migração dos dados antigos só com o administrador; a versão continua pública', async () => {
    const { app, adm, ana } = await cenario();
    const dados = { dados: { 'encomendas:qualquer': '1' } };
    expect((await navegador(app).postar('/api/migrar', dados)).status).toBe(401);
    expect((await ana.postar('/api/migrar', dados)).status).toBe(403);
    expect((await adm.postar('/api/migrar', dados)).status).toBe(200);
    expect((await navegador(app).buscar('/api/versao')).status).toBe(200);
  });
});

describe('o acesso das telas pelo servidor (criarAcessoRemoto)', () => {
  it('entra, diz quem entrou, avisa quando a sessão acaba e sai', async () => {
    const app = criarApp(criarArmazenamento());
    const n = navegador(app);
    const acesso = criarAcessoRemoto('/api', n.buscar);
    const repos = criarRepositoriosRemotos('/api', n.buscar);
    expect(await acesso.estado()).toMatchObject({ adm: false, equipe: null, cliente: null });
    expect(await acesso.entrarAdm(ACESSO_ADM.email, 'errada')).toBe(false);

    let avisos = 0;
    const parar = aoPerderASessao(() => avisos++);
    await expect(repos.pedidos.listar()).rejects.toBeInstanceOf(ErroDeSessao);
    expect(avisos).toBe(1);

    const conta = await acesso.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    expect(conta.resumoDaSenha).toBe('');
    // com a sessão do cliente, o método do administrador é recusado (403) e as telas perguntam de novo quem entrou
    await expect(repos.pedidos.listar()).rejects.toThrow(MENSAGEM_SEM_PERMISSAO);
    expect(avisos).toBe(2);
    expect((await acesso.estado()).cliente?.email).toBe('ana@ex.com');

    expect(await acesso.entrarAdm(ACESSO_ADM.email, ACESSO_ADM.senha)).toBe(true);
    expect(await repos.pedidos.listar()).toEqual([]);
    await acesso.sair('adm');
    expect(await acesso.estado()).toMatchObject({ adm: false, cliente: { email: 'ana@ex.com' } });
    await acesso.sair('cliente');
    expect(await acesso.estado()).toMatchObject({ adm: false, equipe: null, cliente: null });
    parar();
  });
});
