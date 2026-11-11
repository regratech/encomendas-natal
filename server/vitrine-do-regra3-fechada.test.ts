/**
 * A vitrine do Regra 3 só para os administradores (05/11/2026): com a opção ligada (na Vercel), o servidor recusa a
 * lista, o cadastro, a entrada do cliente e as encomendas de quem não é administrador do Regra 3. A equipe do Regra 3
 * continua, os outros buffets continuam públicos e o "Produtos Festa salva" continua lendo o Regra 3. Nada é apagado.
 * Sem a opção (os testes antigos e o computador), nada muda.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { CABECALHO_DA_ABA, CABECALHO_DA_AREA } from '@/dominio/destinos';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarApp, MENSAGEM_ENTRE_DE_NOVO, MENSAGEM_SEM_PERMISSAO } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { garantirUsuario } from './contas-de-acesso';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarMembrosNaMemoria } from './membros';
import { cookieDaSessao, criarCofresNaMemoria, criarRegistroNaMemoria } from './sessoes';

const FULANO = '00000000-0000-4000-8000-0000000000f1';
const BUFFETS = [
  { id: REGRA_3, subdominio: 'regra3' },
  { id: FULANO, subdominio: 'fulano' },
];
const SEGREDO = new Uint8Array(32).fill(7);
const PRODUCAO = configuracaoDosEnderecos({ NODE_ENV: 'production' });
const HOST = 'http://menu.festasalva.com.br';
const CLIENTE = { nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' };

const json = async (r: Response | Promise<Response>) => {
  const resposta = await r;
  return { status: resposta.status, corpo: (await resposta.json()) as Record<string, unknown> };
};

/**
 * Dois apps com os mesmos dados, as mesmas contas e as mesmas sessões: `aberto` (sem a opção, como antes) prepara as
 * contas; `fechado` (com a opção ligada, como na Vercel) é o que se confere. `ligado` escolhe o app de cada navegador.
 */
async function montar() {
  const bancos = criarBancosNaMemoria();
  bancos.armazenamentoDe(REGRA_3).setItem('encomendas:produtos', JSON.stringify(PRODUTOS_DA_PLANILHA));
  bancos.armazenamentoDe(REGRA_3).setItem('encomendas:descricoes-semeadas', 'true');
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const membros = criarMembrosNaMemoria();
  const comuns = {
    autenticacao: falsa.servico,
    membros,
    buffets: { catalogo: criarCatalogoNaMemoria(BUFFETS), configuracao: PRODUCAO },
    segredoDosCookies: SEGREDO,
    registroDeSessoes: criarRegistroNaMemoria(),
    cofreDeSessoes: criarCofresNaMemoria(),
  };
  const aberto = criarApp(fonte, comuns);
  const fechado = criarApp(fonte, { ...comuns, vitrineDoRegra3SoParaAdministradores: true });
  const estado = { ligado: true };
  /** Um navegador num buffet (pelo caminho, no endereço principal). */
  const em = (nome: 'regra3' | 'fulano') =>
    navegador({ request: (e: string, o?: RequestInit) => (estado.ligado ? fechado : aberto).request(`${HOST}/${nome}${e}`, o) });
  return { bancos, falsa, membros, estado, em, fechado };
}

describe('a vitrine do Regra 3 fechada ao público', () => {
  it('anônimo no Regra 3: lista de produtos, categorias, configuração, embalagens, andamento do pedido e frete → 401; identidade.obter → 200', async () => {
    const { em } = await montar();
    const anonimo = em('regra3');
    for (const [grupo, metodo, ...args] of [
      ['produtos', 'listar'],
      ['categorias', 'listar'],
      ['configuracao', 'obter'],
      ['embalagens', 'listar'],
      ['pedidos', 'obter', 'qualquer'],
      ['frete', 'ligado'],
    ]) {
      expect(await json(anonimo.chamar(grupo, metodo, ...args)), `${grupo}.${metodo}`).toEqual({ status: 401, corpo: { erro: MENSAGEM_ENTRE_DE_NOVO, sessao: true } });
    }
    expect(MENSAGEM_ENTRE_DE_NOVO).toBe('Sua sessão expirou. Entre novamente para continuar.');
    expect((await json(anonimo.chamar('identidade', 'obter'))).status).toBe(200);
  });

  it('cliente do Regra 3 não entra nem se cadastra', async () => {
    const { em, estado, falsa } = await montar();
    // a conta e a sessão de antes (sem a opção): ficam guardadas
    estado.ligado = false;
    const antiga = em('regra3');
    expect((await antiga.criarConta(CLIENTE)).status).toBe(200);
    expect(antiga.cookies.has(cookieDaSessao('cliente'))).toBe(true);
    estado.ligado = true;

    const n = em('regra3');
    expect(await json(n.entrarComoCliente(CLIENTE.email, CLIENTE.senha))).toEqual({ status: 403, corpo: { erro: MENSAGEM_SEM_PERMISSAO, acesso: true } });
    expect(await json(n.postar('/api/sessao/entrar', { email: CLIENTE.email, senha: CLIENTE.senha }))).toEqual({ status: 403, corpo: { erro: MENSAGEM_SEM_PERMISSAO, acesso: true } });
    expect(n.cookies.has(cookieDaSessao('cliente'))).toBe(false);
    expect(cookieDaSessao('cliente')).toBe('ens_cliente_0');

    const usuariosAntes = (await falsa.servico.admin.listar()).length;
    expect(await json(n.criarConta({ ...CLIENTE, email: 'nova@ex.com' }))).toEqual({ status: 403, corpo: { erro: MENSAGEM_SEM_PERMISSAO, acesso: true } });
    expect((await falsa.servico.admin.listar()).length).toBe(usuariosAntes);
    expect(n.cookies.has(cookieDaSessao('cliente'))).toBe(false);

    // o cookie de cliente antigo não encomenda nem vê as encomendas
    expect(await json(antiga.chamar('pedidos', 'criar', { itens: [] }))).toEqual({ status: 403, corpo: { erro: MENSAGEM_SEM_PERMISSAO, acesso: true } });
    expect(await json(antiga.chamar('pedidos', 'daConta'))).toEqual({ status: 403, corpo: { erro: MENSAGEM_SEM_PERMISSAO, acesso: true } });

    expect(await json(n.postar('/api/sessao/google/concluir', { nome: 'Nina', sobrenome: 'Nova', whatsapp: '(11) 98888-7777' }))).toEqual({
      status: 403,
      corpo: { erro: MENSAGEM_SEM_PERMISSAO, acesso: true },
    });
  });

  it('o administrador do Regra 3 continua vendo a vitrine', async () => {
    const { em } = await montar();
    const adm = em('regra3');
    expect((await adm.entrarComoAdm()).status).toBe(200);
    const r = await json(adm.buscar('/api/repositorio', { method: 'POST', headers: { 'Content-Type': 'application/json', [CABECALHO_DA_AREA]: 'cliente' }, body: JSON.stringify({ grupo: 'produtos', metodo: 'listar', args: [] }) }));
    expect(r.status).toBe(200);
    expect((r.corpo.resultado as unknown[]).length).toBeGreaterThan(0);
  });

  it('a aba nova da vitrine passa a usar a sessão de administrador aberta em outras abas (como uma aba nova do ADM)', async () => {
    const { em } = await montar();
    const n = em('regra3');
    const daAba = (vaga: string, area: string) => ({ [CABECALHO_DA_ABA]: vaga, [CABECALHO_DA_AREA]: area });
    const sessao = async (vaga: string, area: string) => (await json(n.buscar('/api/sessao', { headers: daAba(vaga, area) }))).corpo;
    const listar = (vaga: string) =>
      json(n.buscar('/api/repositorio', { method: 'POST', headers: { 'Content-Type': 'application/json', ...daAba(vaga, 'cliente') }, body: JSON.stringify({ grupo: 'produtos', metodo: 'listar', args: [] }) }));
    // a dona entrou duas vezes (duas abas do ADM, duas sessões)
    for (const vaga of ['aba-adm-1', 'aba-adm-2'])
      expect((await n.buscar('/api/sessao/entrar', { method: 'POST', headers: { 'Content-Type': 'application/json', ...daAba(vaga, 'adm') }, body: JSON.stringify({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha }) })).status).toBe(200);
    // a aba nova da vitrine (área do cliente) não usa nenhuma das duas sozinha: o servidor recusa
    expect((await sessao('aba-loja', 'cliente')).adm).toBe(false);
    expect((await listar('aba-loja')).status).toBe(401);
    // o que a aba nova do ADM faz: pergunta pela área do ADM e usa a primeira conta aberta
    const contas = (await sessao('aba-loja', 'adm')).contas as { aba: string }[];
    expect(contas.length).toBe(2);
    expect((await json(n.buscar('/api/sessao/usar', { method: 'POST', headers: { 'Content-Type': 'application/json', ...daAba('aba-loja', 'adm') }, body: JSON.stringify({ de: contas[0].aba }) }))).corpo).toEqual({ usados: ['adm'] });
    expect((await sessao('aba-loja', 'cliente')).adm).toBe(true);
    expect((await listar('aba-loja')).status).toBe(200);
  });

  it('a equipe do Regra 3 continua', async () => {
    const { em } = await montar();
    const adm = em('regra3');
    expect((await adm.entrarComoAdm()).status).toBe(200);
    await resultado(adm.chamar('usuarios', 'salvar', { nome: 'Rita', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha1' }));
    await resultado(adm.chamar('usuarios', 'salvar', { nome: 'Zé', contato: '(11) 92222-3334', login: 'ze@equipe.com', perfil: 'entregador', senha: 'entrega1' }));
    const cozinha = em('regra3');
    expect((await cozinha.entrarDaEquipe('rita@equipe.com', 'cozinha1')).status).toBe(200);
    expect((await json(cozinha.chamar('tarefas', 'comandas'))).status).toBe(200);
    const entregador = em('regra3');
    expect((await entregador.entrarDaEquipe('ze@equipe.com', 'entrega1')).status).toBe(200);
    expect((await json(entregador.chamar('entregador', 'painel'))).status).toBe(200);
  });

  it('os outros buffets continuam públicos e o Produtos Festa salva lê o Regra 3', async () => {
    const { em, falsa, membros } = await montar();
    const anonimo = em('fulano');
    expect((await json(anonimo.chamar('produtos', 'listar'))).status).toBe(200);
    expect((await json(em('fulano').criarConta(CLIENTE))).status).toBe(200);

    await garantirUsuario(falsa.servico, { email: 'dono@fulano.com', papel: 'adm', ativo: true, nome: 'Dono' }, { senha: 'senha-do-dono1', buffet: { id: FULANO, membros } });
    const dono = em('fulano');
    expect((await dono.postar('/api/sessao/entrar', { email: 'dono@fulano.com', senha: 'senha-do-dono1' })).status).toBe(200);
    const lista = await json(dono.buscar('/api/produtos-festasalva'));
    expect(lista.status).toBe(200);
    expect((lista.corpo.produtos as { id: string }[]).map((p) => p.id).sort()).toEqual(PRODUTOS_DA_PLANILHA.map((p) => p.id).sort());
  });

  it('sem a opção (os testes antigos e o computador), nada muda', async () => {
    const { em, estado } = await montar();
    estado.ligado = false;
    expect((await json(em('regra3').chamar('produtos', 'listar'))).status).toBe(200);
  });

  it('na Vercel, a opção vem ligada', () => {
    expect(readFileSync(new URL('./sem-estado.ts', import.meta.url), 'utf8')).toContain('vitrineDoRegra3SoParaAdministradores: true');
  });
});
