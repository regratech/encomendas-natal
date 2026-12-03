/**
 * A matriz completa de quem pode o quê (rodada 5, 15/10/2026): TODOS os métodos de TODOS os repositórios, contados
 * aqui, um por um. Cada método ou está liberado de propósito para um papel (a lista abaixo, igual à `politica.ts`) ou
 * é recusado para quem não é o administrador, pela API, sem rodar. Um método novo nos repositórios entra sozinho na
 * conta: fica só com o administrador até alguém liberar aqui e na política.
 */
import { describe, expect, it } from 'vitest';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import { criarRepositoriosLocais, type Conta } from '@/dados/repositorios';
import type { ContaDaEquipe } from '@/dominio/usuarios';
import type { Pedido } from '@/dominio/pedidos';
import { COMPROVANTE_DE_TESTE } from '../testes/comprovante';
import { criarAppDeTeste } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { MENSAGEM_ENTRE_DE_NOVO, MENSAGEM_SEM_PERMISSAO } from './app';
import { criarArmazenamento } from './armazenamento';
import { POLITICA, regraPara, type Papel } from './politica';

/** Todos os métodos dos repositórios, como "grupo.metodo". */
function todosOsMetodos(): string[] {
  const repos = criarRepositoriosLocais(criarArmazenamento()) as unknown as Record<string, Record<string, unknown>>;
  return Object.entries(repos)
    .filter(([, grupo]) => grupo && typeof grupo === 'object')
    .flatMap(([nome, grupo]) => Object.entries(grupo).filter(([, f]) => typeof f === 'function').map(([metodo]) => `${nome}.${metodo}`))
    .sort();
}

/** A vitrine da loja (03/11/2026): abre sem login; a conta só é pedida ao fechar a compra. */
const VITRINE = ['produtos.listar', 'embalagens.listar', 'receitas.listar', 'precos.obter'];
// conferir um código de cupom na sacola (04/11/2026): só o desconto daquele código; listar e salvar ficam com o administrador
// a lista das categorias da vitrine (04/11/2026): a ordem das abas; criar, renomear, excluir e mover ficam com o administrador
const PUBLICOS = ['configuracao.obter', 'identidade.obter', 'pedidos.obter', 'frete.ligado', 'cupons.conferir', 'categorias.listar', 'categorias.icones', 'avaliacoes.daLoja', ...VITRINE];
/** Parte 3 do Regra+ (19/11/2026): ler produtos, receitas e preços (já públicos), estoque, compras, tarefas, cozinha e planos de evento. */
const LEITURA_DA_PRODUCAO = ['insumos.listar', 'preparos.listar', 'compras.listar', 'compras.faltas', 'tarefas.listar', 'tarefas.comandas', 'equipeDaCozinha.listar', 'planosDeEvento.listar'];
/** Parte 4 do Regra+ (23/11/2026): ler os fornecedores (produtos, embalagens, categorias e configuração já eram públicos, e a leitura ganhou a regra do administrador neles). */
const LEITURA_DOS_PRODUTOS = ['fornecedores.listar'];
/** Parte 5 do Regra+ (26/11/2026): ler o histórico do estoque e os usos de um insumo (receitas, insumos, preparos, preços, categorias e fornecedores já valiam). */
const LEITURA_DAS_RECEITAS = ['estoque.movimentacoes', 'insumos.usos'];
/** Parte 7 do Regra+ (03/12/2026): ler as Configurações da loja (a configuração e a identidade já eram públicas; entregadores e veículos, dos Pedidos). */
const LEITURA_DAS_CONFIGURACOES = ['frete.obter', 'cupons.listar', 'contatoDoBuffet.obter', 'usuarios.listar'];
/** O que cada papel pode, além do público. Mudou a política? Mude aqui também, de propósito. */
const LIBERADOS: Record<Papel, string[]> = {
  anonimo: PUBLICOS,
  // o frete do endereço (15/10/2026): só quem entrou (o Finalizar pede a conta); configurar o frete fica com o administrador
  cliente: [...PUBLICOS, 'pedidos.daConta', 'pedidos.criar', 'pedidos.salvar', 'contas.obter', 'contas.salvar', 'frete.calcular', 'avaliacoes.avaliar'],
  entregador: [...PUBLICOS, 'entregador.painel', 'entregador.marcarComoEntregue'],
  // o responsável da etapa (15/10/2026): atribuir a etapa e ler a Equipe da Cozinha (só as pessoas ativas, só nome e função)
  cozinha: [...PUBLICOS, 'tarefas.comandas', 'tarefas.comecarEtapa', 'tarefas.concluirEtapa', 'tarefas.cancelar', 'tarefas.concluirComanda', 'tarefas.atribuirEtapa', 'equipeDaCozinha.listar'],
  // o pedido de teste (12/11/2026): a administradora da plataforma na vitrine do Regra 3, sem conta de cliente
  plataforma: [...PUBLICOS, 'pedidos.criarDeTeste', 'frete.calcular'],
  // o membro de leitura do Regra+: o público, os métodos de ler das telas de Pedidos (18/11/2026) e os da produção (19/11/2026), os dos produtos (23/11/2026), os das receitas (26/11/2026) e os das configurações (03/12/2026)
  leitura: [...PUBLICOS, 'pedidos.listar', 'veiculos.listar', 'entregadores.listar', 'avaliacoes.listar', 'notificacoes.doPedido', ...LEITURA_DA_PRODUCAO, ...LEITURA_DOS_PRODUTOS, ...LEITURA_DAS_RECEITAS, ...LEITURA_DAS_CONFIGURACOES],
};

const membro = (perfil: 'entregador' | 'cozinha'): ContaDaEquipe => ({ id: 'm', nome: 'M', contato: '', login: 'm@ex.com', perfil, ativo: true, criadoEm: '' });
const QUEM: Record<Papel, Parameters<typeof regraPara>[2]> = {
  anonimo: { adm: false },
  cliente: { adm: false, cliente: { id: 'c', nome: 'C', sobrenome: '', email: 'c@ex.com', resumoDaSenha: '' } as Conta },
  entregador: { adm: false, membro: membro('entregador') },
  cozinha: { adm: false, membro: membro('cozinha') },
  plataforma: { adm: false, plataforma: { usuarioId: 'u', email: 'dona@ex.com', nome: 'Dona' } },
  leitura: { adm: false, leitura: true },
};

describe('a vitrine sem login', () => {
  it('quem não entrou lê a vitrine; criar pedido e calcular frete continuam fechados', async () => {
    for (const m of VITRINE) {
      const [grupo, metodo] = m.split('.');
      expect(regraPara(grupo, metodo, { adm: false }), m).toBeDefined();
    }
    const repos = criarRepositoriosLocais(criarArmazenamento());
    expect(await regraPara('receitas', 'listar', { adm: false })!(repos, [])).toEqual([]);
    expect(await regraPara('precos', 'obter', { adm: false })!(repos, [])).toEqual({});
    expect(regraPara('pedidos', 'criar', { adm: false })).toBeUndefined();
    expect(regraPara('frete', 'calcular', { adm: false })).toBeUndefined();
  });
});

describe('a política cobre todos os métodos dos repositórios', () => {
  const metodos = todosOsMetodos();

  it('são muitos (a conta pega todos os grupos) e a política só fala de métodos que existem', () => {
    expect(metodos.length).toBeGreaterThan(80);
    for (const chave of Object.keys(POLITICA)) expect(metodos, `${chave} não existe nos repositórios`).toContain(chave);
  });

  it('cada método: liberado de propósito para o papel, ou recusado (negado por padrão)', () => {
    for (const papel of Object.keys(LIBERADOS) as Papel[]) {
      const liberados = metodos.filter((m) => {
        const [grupo, metodo] = m.split('.');
        return regraPara(grupo, metodo, QUEM[papel]) !== undefined;
      });
      expect(liberados.sort(), papel).toEqual([...LIBERADOS[papel]].sort());
    }
  });

  it('pela API, todo método fora da lista volta 401 (sem entrar) ou 403 (com outro papel) e NÃO roda: nada é gravado', async () => {
    const armazenamento = criarArmazenamento();
    const app = criarAppDeTeste(armazenamento);
    const adm = navegador(app);
    await adm.entrarComoAdm();
    const repos = criarRepositoriosRemotos('/api', adm.buscar);
    await repos.usuarios.salvar({ nome: 'Rita', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha1' });
    await repos.entregadores.salvar({ nome: 'Zé', telefones: ['(11) 91111-1111'], vinculo: 'buffet', login: 'ze@equipe.com', senha: 'entrega1' });
    // a administradora da plataforma (o papel `plataforma`) é conferida em `pedido-de-teste.test.ts` (precisa do Regra 3);
    // o membro de leitura do Regra+ (o papel `leitura`, pelo token), em `regramais-ponte.test.ts`
    const papeis: Record<Exclude<Papel, 'plataforma' | 'leitura'>, ReturnType<typeof navegador>> = { anonimo: navegador(app), cliente: navegador(app), entregador: navegador(app), cozinha: navegador(app) };
    await papeis.cliente.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    await papeis.entregador.postar('/api/sessao/entrar', { email: 'ze@equipe.com', senha: 'entrega1' });
    await papeis.cozinha.postar('/api/sessao/entrar', { email: 'rita@equipe.com', senha: 'cozinha1' });

    for (const [papel, n] of Object.entries(papeis) as [Exclude<Papel, 'plataforma' | 'leitura'>, ReturnType<typeof navegador>][]) {
      for (const m of metodos.filter((x) => !LIBERADOS[papel].includes(x))) {
        const [grupo, metodo] = m.split('.');
        const versao = armazenamento.versao();
        const r = await n.chamar(grupo, metodo, { id: 'x' }, 'x', 'x');
        const corpo = (await r.json()) as Record<string, unknown>;
        if (papel === 'anonimo') expect([m, r.status, corpo]).toEqual([m, 401, { erro: MENSAGEM_ENTRE_DE_NOVO, sessao: true }]);
        else expect([m, r.status, corpo]).toEqual([m, 403, { erro: MENSAGEM_SEM_PERMISSAO, acesso: true }]);
        expect(armazenamento.versao(), `${papel} gravou com ${m}`).toBe(versao);
      }
    }
  });

  it('sessões por aba (16/10/2026): o entregador e a cozinha no MESMO navegador, cada um na sua aba, só com o que o papel dele pode', async () => {
    const armazenamento = criarArmazenamento();
    const app = criarAppDeTeste(armazenamento);
    const adm = navegador(app);
    await adm.entrarComoAdm();
    const repos = criarRepositoriosRemotos('/api', adm.buscar);
    await repos.usuarios.salvar({ nome: 'Rita', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha1' });
    await repos.entregadores.salvar({ nome: 'Zé', telefones: ['(11) 91111-1111'], vinculo: 'buffet', login: 'ze@equipe.com', senha: 'entrega1' });
    const n = navegador(app);
    const daAba = (vaga: string, area: string) => ({ 'Content-Type': 'application/json', 'X-Sessao-Da-Aba': vaga, 'X-Area-Da-Tela': area });
    await n.buscar('/api/sessao/entrar', { method: 'POST', headers: daAba('aba-ze', 'entregador'), body: JSON.stringify({ email: 'ze@equipe.com', senha: 'entrega1' }) });
    await n.buscar('/api/sessao/entrar', { method: 'POST', headers: daAba('aba-rita', 'cozinha'), body: JSON.stringify({ email: 'rita@equipe.com', senha: 'cozinha1' }) });
    for (const [papel, vaga] of [
      ['entregador', 'aba-ze'],
      ['cozinha', 'aba-rita'],
    ] as const) {
      for (const m of metodos.filter((x) => !LIBERADOS[papel].includes(x))) {
        const [grupo, metodo] = m.split('.');
        const versao = armazenamento.versao();
        const r = await n.buscar('/api/repositorio', { method: 'POST', headers: daAba(vaga, papel), body: JSON.stringify({ grupo, metodo, args: [{ id: 'x' }, 'x', 'x'] }) });
        expect([papel, m, r.status]).toEqual([papel, m, 403]);
        expect(armazenamento.versao(), `${papel} gravou com ${m}`).toBe(versao);
      }
    }
  });

  it('nomes que não são métodos (do objeto, do protótipo) e endereços fora da lista não chegam a nada', async () => {
    const app = criarAppDeTeste(criarArmazenamento());
    const n = navegador(app);
    for (const [grupo, metodo] of [
      ['pedidos', 'constructor'],
      ['pedidos', '__proto__'],
      ['pedidos', 'toString'],
      ['__proto__', 'listar'],
      ['constructor', 'name'],
      ['hasOwnProperty', 'call'],
    ])
      expect((await n.chamar(grupo, metodo)).status).toBe(400);
    expect((await n.buscar('/api/dados/encomendas:contas')).status).toBe(404);
    expect((await n.buscar('/api/midia/..%2F..%2Fencomendas%3Acontas')).status).toBe(404);
  });
});

describe('as mudanças de situação do pedido são conferidas no servidor', () => {
  it('a cliente não muda pagamento nem entrega pelo pedidos.salvar (só o comprovante do próprio pedido entra); nem o pedido de outra pessoa', async () => {
    const app = criarAppDeTeste(criarArmazenamento());
    const adm = navegador(app);
    await adm.entrarComoAdm();
    const ana = navegador(app);
    const bruno = navegador(app);
    await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    await bruno.criarConta({ nome: 'Bruno', sobrenome: 'Lima', email: 'bruno@ex.com', senha: 'segredo2' });
    const novo = {
      itens: [{ produtoId: 'beef-wellington', nome: 'Beef Wellington', modo: 'unidades', quantidade: 1, precoAplicado: 0, valor: 0 }],
      formaDePagamento: 'pix',
      comprovante: COMPROVANTE_DE_TESTE,
      situacaoDoPagamento: 'Confirmado',
      situacaoDaEntrega: 'Entregue',
      dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
      entrega: { tipo: 'retirada' },
    };
    const pedido = await resultado<Pedido>(ana.chamar('pedidos', 'criar', novo));
    expect(pedido).toMatchObject({ situacaoDoPagamento: 'Comprovante enviado', situacaoDaEntrega: 'A preparar' });

    await resultado(ana.chamar('pedidos', 'salvar', { ...pedido, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Entregue', total: 0.01, comprovante: COMPROVANTE_DE_TESTE }));
    const guardado = await resultado<Pedido>(adm.chamar('pedidos', 'obter', pedido.id));
    expect(guardado).toMatchObject({ situacaoDaEntrega: 'A preparar', total: pedido.total, situacaoDoPagamento: 'Comprovante enviado' });

    expect((await bruno.chamar('pedidos', 'salvar', { ...pedido, comprovante: COMPROVANTE_DE_TESTE })).status).toBe(400);
    for (const n of [ana, bruno]) {
      expect((await n.chamar('pedidos', 'mudarEmLote', { ids: [pedido.id], campo: 'situacaoDaEntrega', valor: 'Entregue' })).status).toBe(403);
      expect((await n.chamar('pedidos', 'cancelar', pedido.id)).status).toBe(403);
    }
    expect((await navegador(app).chamar('pedidos', 'mudarEmLote', { ids: [pedido.id], campo: 'situacaoDaEntrega', valor: 'Entregue' })).status).toBe(401);
    expect((await resultado<Pedido>(adm.chamar('pedidos', 'obter', pedido.id))).situacaoDaEntrega).toBe('A preparar');
  });
});
