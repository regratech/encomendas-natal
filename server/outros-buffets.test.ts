/**
 * Vários buffets, F4 (28/10/2026): a aba "Outras lojas" do ADM do Regra 3, só para a administradora da plataforma.
 * De ponta a ponta, na memória: criar um buffet pela rota da plataforma (o catálogo vazio ou produtos copiados do Regra
 * 3, com as fotos), o administrador dele entrando SÓ no endereço dele e vendo SÓ os dados dele, o Regra 3 intacto,
 * "Entrar na loja" valendo só para a aba (conferido no servidor a cada pedido, registrado), "Voltar ao Regra 3",
 * suspender, reativar, excluir e desfazer, e o Regra 3 protegido.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { CABECALHO_DA_ABA, CABECALHO_DA_AREA } from '@/dominio/destinos';
import type { Insumo } from '@/dominio/insumos';
import type { Produto, Receita } from '@/dominio/produtos';
import { situacaoDaVitrine, textoDaVitrineFechada, VITRINE_ABERTA_PADRAO } from '@/dominio/vitrine-aberta';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { COMPROVANTE_DE_TESTE } from '../testes/comprovante';
import { navegador, navegadorComCaminhos, resultado } from '../testes/navegador';
import { CAMINHO_DO_CRON, criarApp, MENSAGEM_CONFIRME_O_NOME, MENSAGEM_ENTRE_DE_NOVO, MENSAGEM_SITUACAO_JA_MUDOU } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { BIBLIOTECA, configuracaoDosEnderecos, criarCatalogoNaMemoria, MENSAGEM_BUFFET_PROTEGIDO, REGRA_3 } from './buffets';
import { garantirUsuario } from './contas-de-acesso';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria, identidadeDoEmail } from './membros';
import { assinarEntrada, cookieDaEntrada, criarRegistroDaPlataformaNaMemoria, MENSAGEM_SUBDOMINIO_EM_USO, MENSAGEM_SUBDOMINIO_FORMATO, MENSAGEM_SUBDOMINIO_RESERVADO } from './plataforma';

const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
const HOST_R3 = 'regra3.exemplo.test';
const FOTO = (n: number) => `data:image/png;base64,${Buffer.from([137, 80, 78, 71, n]).toString('base64')}`;
const [P1, P2] = PRODUTOS_DA_PLANILHA;
const DONO_B = { nome: 'Bia Dona', email: 'dono@buffetb.com', senha: 'senha-do-b1' };

function montar(opcoes: { segredoDoCron?: string } = { segredoDoCron: 'segredo-de-teste' }) {
  // o relógio dos testes (o cron avança o tempo)
  let avanco = 0;
  const agora = () => Date.now() + avanco;
  const avancar = (ms: number) => {
    avanco += ms;
  };
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const membros = criarMembrosNaMemoria();
  const administradores = criarAdministradoresNaMemoria();
  const bancos = criarBancosNaMemoria();
  // o catálogo do Regra 3: os produtos da planilha, dois com fotos (a receita e a embalagem ficam na semente)
  const r3 = bancos.armazenamentoDe(REGRA_3);
  const produtos: Produto[] = PRODUTOS_DA_PLANILHA.map((p) => (p.id === P1.id ? { ...p, fotos: [{ id: 'f1', tipo: 'image/png', miniatura: 'f1p' }] } : p.id === P2.id ? { ...p, fotos: [{ id: 'f2', tipo: 'image/png' }] } : p));
  r3.setItem('encomendas:produtos', JSON.stringify(produtos));
  r3.setItem('encomendas:descricoes-semeadas', 'true');
  r3.setItem('encomendas:produto-midia:f1', JSON.stringify(FOTO(1)));
  r3.setItem('encomendas:produto-midia:f1p', JSON.stringify(FOTO(11)));
  r3.setItem('encomendas:produto-midia:f2', JSON.stringify(FOTO(2)));
  r3.setItem('encomendas:pedidos', JSON.stringify([{ id: 'p-do-r3', numero: 5410, contaId: 'c1', itens: [], subtotal: 0, total: 0, criadoEm: '2026-10-01T10:00:00.000Z' }]));
  // a biblioteca dos modelos (12/11/2026) nasce como cópia do catálogo do Regra 3, com os mesmos ids (sem os pedidos)
  const bib = bancos.armazenamentoDe(BIBLIOTECA);
  for (const chave of ['encomendas:produtos', 'encomendas:descricoes-semeadas', 'encomendas:produto-midia:f1', 'encomendas:produto-midia:f1p', 'encomendas:produto-midia:f2'])
    bib.setItem(chave, r3.getItem(chave)!);
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  // a função do banco que apaga as linhas de um buffet, na memória: tira as chaves de dados dele
  const catalogo = criarCatalogoNaMemoria(undefined, agora, { aoApagarDeVez: (id) => bancos.esquecerDados(id) });
  const registro = criarRegistroDaPlataformaNaMemoria();
  const app = criarApp(fonte, { autenticacao: falsa.servico, membros, administradoresDaPlataforma: administradores, buffets: { catalogo, configuracao: PRODUCAO }, registroDaPlataforma: registro, agora, bancos, segredoDoCron: opcoes.segredoDoCron });
  const noHost = (host: string) => ({ request: (e: string, o?: RequestInit) => app.request(`http://${host}${e}`, o) });
  const em = (host: string) => navegador(noHost(host));
  /** A dona (administradora da plataforma) no Regra 3. */
  const dona = async () => {
    administradores.incluir(falsa.usuarioPorEmail(ACESSO_ADM.email)!.id);
    const n = em(HOST_R3);
    expect((await n.entrarComoAdm()).status).toBe(200);
    return n;
  };
  return { app, falsa, membros, administradores, bancos, catalogo, registro, noHost, em, dona, r3, bib, avancar };
}

const corpo = async <T = Record<string, unknown>>(r: Response | Promise<Response>) => (await (await r).json()) as T;
const naAba = (aba: string, extra: Record<string, string> = {}) => ({ [CABECALHO_DA_ABA]: aba, [CABECALHO_DA_AREA]: 'adm', ...extra });
type Nav = ReturnType<typeof navegador>;
const chamarNaAba = (n: Nav, aba: string, grupo: string, metodo: string, ...args: unknown[]) =>
  n.buscar('/api/repositorio', { method: 'POST', headers: naAba(aba, { 'Content-Type': 'application/json' }), body: JSON.stringify({ grupo, metodo, args }) });
const postarNaAba = (n: Nav, aba: string, endereco: string, dados: unknown = {}) =>
  n.buscar(endereco, { method: 'POST', headers: naAba(aba, { 'Content-Type': 'application/json' }), body: JSON.stringify(dados) });
const sessaoNaAba = (n: Nav, aba: string) => corpo<{ adm: boolean; outrosBuffets?: boolean; dentroDoBuffet?: { id: string; nome: string } }>(n.buscar('/api/sessao', { headers: naAba(aba) }));

async function criarBuffet(n: Nav, dados: { nome: string; subdominio: string; produtos?: string[]; administrador?: typeof DONO_B }) {
  return n.postar('/api/plataforma/buffets', { nome: dados.nome, subdominio: dados.subdominio, administrador: dados.administrador ?? DONO_B, produtos: dados.produtos ?? [] });
}

describe('"Outras lojas": quem vê e quem pode', () => {
  it('o item do menu vem do servidor: só a administradora da plataforma no Regra 3', async () => {
    const { em, dona, falsa } = montar();
    // um administrador do Regra 3 fora da tabela: sem o item
    await falsa.servico.admin.criar({ email: 'outro-adm@ex.com', senha: 'senha-123', appMetadata: { papel: 'adm' } });
    const outroAdm = em(HOST_R3);
    expect((await outroAdm.postar('/api/sessao/adm', { email: 'outro-adm@ex.com', senha: 'senha-123' })).status).toBe(200);
    expect((await sessaoNaAba(outroAdm, 'a1')).outrosBuffets).toBeUndefined();
    expect((await outroAdm.buscar('/api/plataforma/buffets')).status).toBe(403);
    // a equipe do Regra 3 (cozinha): sem o item e sem as rotas
    const n = await dona();
    const repos = criarRepositoriosRemotos('/api', n.buscar);
    await repos.usuarios.salvar({ nome: 'Rita', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha-1' });
    const cozinha = em(HOST_R3);
    expect((await cozinha.postar('/api/sessao/entrar', { email: 'rita@equipe.com', senha: 'cozinha-1' })).status).toBe(200);
    expect((await corpo(cozinha.buscar('/api/sessao'))).outrosBuffets).toBeUndefined();
    expect((await cozinha.buscar('/api/plataforma/buffets')).status).toBe(403);
    // a dona: com o item
    expect((await sessaoNaAba(n, 'a1')).outrosBuffets).toBe(true);
    // sem sessão: 401
    expect((await em(HOST_R3).buscar('/api/plataforma/buffets')).status).toBe(401);
  });

  it('o subdomínio é conferido no servidor: formato, reservado, em uso, livre', async () => {
    const { dona, catalogo } = montar();
    const n = await dona();
    // um buffet que já existe (o Regra 3 agora é reservado: não serve mais para conferir "em uso")
    await catalogo.criar({ id: '00000000-0000-4000-8000-0000000000e1', nome: 'Ocupado', subdominio: 'ocupado' });
    const conferir = (nome: string) => corpo<{ disponivel: boolean; erro?: string }>(n.buscar(`/api/plataforma/subdominio?nome=${encodeURIComponent(nome)}`));
    expect(await conferir('ab')).toMatchObject({ disponivel: false, erro: MENSAGEM_SUBDOMINIO_FORMATO });
    expect(await conferir('-abc')).toMatchObject({ disponivel: false, erro: MENSAGEM_SUBDOMINIO_FORMATO });
    expect(await conferir('a'.repeat(41))).toMatchObject({ disponivel: false });
    expect(await conferir('Buffet_B')).toMatchObject({ disponivel: false });
    for (const r of ['www', 'api', 'admin', 'entrar', 'adm', 'regra3', 'finalizar', 'meus-pedidos']) expect(await conferir(r)).toMatchObject({ disponivel: false, erro: MENSAGEM_SUBDOMINIO_RESERVADO });
    expect(await conferir('ocupado')).toMatchObject({ disponivel: false, erro: MENSAGEM_SUBDOMINIO_EM_USO });
    expect(await conferir('buffet-b')).toEqual({ nome: 'buffet-b', disponivel: true });
    // a criação confere de novo
    expect(await corpo(criarBuffet(n, { nome: 'B', subdominio: 'www' }))).toMatchObject({ erro: MENSAGEM_SUBDOMINIO_RESERVADO });
    expect(await corpo(criarBuffet(n, { nome: 'B', subdominio: 'regra3' }))).toMatchObject({ erro: MENSAGEM_SUBDOMINIO_RESERVADO });
    expect(await corpo(criarBuffet(n, { nome: 'B', subdominio: 'ocupado' }))).toMatchObject({ erro: MENSAGEM_SUBDOMINIO_EM_USO });
    expect(await corpo(criarBuffet(n, { nome: ' ', subdominio: 'buffet-b' }))).toMatchObject({ erro: 'Escreva o nome da loja.' });
    expect(await corpo(criarBuffet(n, { nome: 'B', subdominio: 'buffet-b', administrador: { ...DONO_B, senha: '123' } }))).toMatchObject({ erro: 'Use pelo menos 6 caracteres.' });
  });
});

describe('criar um buffet e entrar nele pelo endereço dele', () => {
  it('o buffet novo nasce vazio, só com os insumos do Regra 3 (05/11/2026), e traz pelo botão "Produtos Festa salva" 2 produtos com as fotos: o administrador de B entra só em B, vê só os dados de B; o Regra 3 fica igual', async () => {
    const { dona, em, registro, falsa, membros, r3, bib, bancos } = montar();
    const n = await dona();
    const antesDoR3 = r3.getItem('encomendas:produtos');
    // na biblioteca (de onde vêm os insumos da loja nova desde 12/11/2026), todos os insumos marcados como "Não uso": a
    // marca não vai para o buffet (pedido da dona de 03/11/2026)
    const insumosDoR3 = await resultado<Insumo[]>(n.chamar('insumos', 'listar'));
    bib.setItem('encomendas:insumos', JSON.stringify(insumosDoR3.map((i) => ({ ...i, naoUso: true }))));

    // a escolha de produtos que vier na criação não vale mais: o buffet nasce vazio
    const r = await criarBuffet(n, { nome: 'Buffet B', subdominio: 'buffet-b', produtos: [P1.id, P2.id] });
    expect(r.status).toBe(200);
    const criado = await corpo<{ buffet: { id: string; nome: string; situacao: string; subdominios: string[] }; copiados?: unknown }>(r);
    expect(criado.buffet).toMatchObject({ nome: 'Buffet B', situacao: 'ativo', subdominios: ['buffet-b'] });
    expect(criado.copiados).toBeUndefined();
    const B = criado.buffet.id;
    expect(registro.todos().map((a) => [a.acao, a.buffetId, a.email])).toEqual([['criar', B, ACESSO_ADM.email]]);
    // a conta do administrador de B: do buffet B (a identidade interna), com o e-mail de verdade na participação
    const doB = falsa.usuarioPorEmail(identidadeDoEmail(B, DONO_B.email))!;
    expect(await membros.doUsuario(doB.id)).toMatchObject({ buffetId: B, email: DONO_B.email, papel: 'adm', ativo: true });
    expect(falsa.usuarioPorEmail(DONO_B.email)).toBeUndefined();

    // o administrador de B entra no endereço de B; no do Regra 3, não
    const admB = em('buffet-b.exemplo.test');
    expect((await admB.postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha })).status).toBe(200);
    expect((await em(HOST_R3).postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha })).status).toBe(400);
    expect((await corpo(admB.buscar('/api/sessao'))).outrosBuffets).toBeUndefined();
    expect((await admB.buscar('/api/plataforma/buffets')).status).toBe(404);
    for (const grupo of ['produtos', 'receitas', 'embalagens', 'pedidos']) expect(await resultado<unknown[]>(admB.chamar(grupo, 'listar')), grupo).toEqual([]);
    // os insumos são a única parte que vai para todo buffet novo (05/11/2026): os ativos do Regra 3, saldo zero, sem "Não uso"
    const insumosIniciais = await resultado<Insumo[]>(admB.chamar('insumos', 'listar'));
    expect(insumosIniciais.length).toBeGreaterThan(0);
    expect(insumosIniciais.map((i) => i.id).sort()).toEqual(insumosDoR3.filter((i) => i.ativo !== false).map((i) => i.id).sort());
    expect(insumosIniciais.every((i) => i.saldo === 0 && !('naoUso' in i) && !('origemNoRegra3' in i))).toBe(true);

    // B traz 2 produtos: os mesmos ids do Regra 3, as fotos, as receitas deles, os insumos com saldo zero
    const importados = await corpo<{ importados: Record<string, number> }>(admB.postar('/api/produtos-festasalva/importar', { ids: [P1.id, P2.id] }));
    expect(importados.importados).toMatchObject({ produtos: 2, arquivos: 3, embalagens: 1 });
    expect(importados.importados.receitas).toBeGreaterThanOrEqual(1);
    const produtosB = await resultado<Produto[]>(admB.chamar('produtos', 'listar'));
    expect(produtosB.map((p) => [p.id, p.origemNoRegra3])).toEqual([
      [P1.id, P1.id],
      [P2.id, P2.id],
    ]);
    const receitasB = await resultado<Receita[]>(admB.chamar('receitas', 'listar'));
    expect(receitasB.map((x) => x.id).sort()).toEqual([...new Set([P1.receitaId, P2.receitaId])].sort());
    const insumosB = await resultado<Insumo[]>(admB.chamar('insumos', 'listar'));
    expect(insumosB.length).toBeGreaterThan(0);
    expect(insumosB.every((i) => i.saldo === 0)).toBe(true);
    expect(insumosB.filter((i) => 'naoUso' in i)).toEqual([]);
    expect(await resultado<unknown[]>(admB.chamar('pedidos', 'listar'))).toEqual([]);
    expect(bancos.armazenamentoDe(B).getItem('encomendas:produto-midia:f1')).toBe(JSON.stringify(FOTO(1)));
    expect(bancos.armazenamentoDe(B).getItem('encomendas:produto-midia:f1p')).toBe(JSON.stringify(FOTO(11)));
    const foto = await admB.buscar('/api/midia/f2');
    expect(foto.status).toBe(200);
    expect(new Uint8Array(await foto.arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71, 2]));

    // mudar um produto em B não mexe no Regra 3 (os mesmos ids convivem)
    await resultado(admB.chamar('produtos', 'salvar', { ...produtosB[0], nome: 'Torta do B' }));
    expect(r3.getItem('encomendas:produtos')).toBe(antesDoR3);
    const doR3 = await resultado<Produto[]>(n.chamar('produtos', 'listar'));
    expect(doR3.find((p) => p.id === P1.id)?.nome).toBe(P1.nome);
    expect((await resultado<{ numero: number }[]>(n.chamar('pedidos', 'listar'))).map((p) => p.numero)).toEqual([5410]);
  });

  it('a loja nova nasce com o conjunto de cores "Preto e cinza"; o Regra 3 fica com o dele; cada loja troca depois (pedido da dona de 11/11/2026)', async () => {
    const { dona, em, bancos } = montar();
    const n = await dona();
    const antesDoR3 = await resultado<{ conjunto: string }>(n.chamar('identidade', 'obter'));
    const B = (await corpo<{ buffet: { id: string } }>(criarBuffet(n, { nome: 'Buffet B', subdominio: 'buffet-b' }))).buffet.id;
    expect(JSON.parse(bancos.armazenamentoDe(B).getItem('encomendas:identidade-visual') ?? 'null')).toEqual({ conjunto: 'preto-e-cinza' });
    const publica = await resultado<{ conjunto: string }>(em('buffet-b.exemplo.test').chamar('identidade', 'obter'));
    expect(publica.conjunto).toBe('preto-e-cinza');
    expect((await resultado<{ conjunto: string }>(n.chamar('identidade', 'obter'))).conjunto).toBe(antesDoR3.conjunto);
  });

  it('a loja nova nasce com a vitrine desligada (sem o horário automático), guardada na configuração dela; o ADM liga depois (pedido da dona de 11/11/2026)', async () => {
    const { dona, em, bancos } = montar();
    const n = await dona();
    const B = (await corpo<{ buffet: { id: string } }>(criarBuffet(n, { nome: 'Buffet B', subdominio: 'buffet-b' }))).buffet.id;
    const guardada = JSON.parse(bancos.armazenamentoDe(B).getItem('encomendas:configuracao') ?? 'null') as { vitrineAberta?: unknown } | null;
    expect(guardada?.vitrineAberta).toEqual({ ...VITRINE_ABERTA_PADRAO, ligada: false });
    // quem visita a loja vê a vitrine fechada
    const visitante = em('buffet-b.exemplo.test');
    const publica = await resultado<{ vitrineAberta?: unknown }>(visitante.chamar('configuracao', 'obter'));
    const situacao = situacaoDaVitrine(publica.vitrineAberta, new Date());
    expect(situacao.aberta).toBe(false);
    expect(textoDaVitrineFechada(situacao.proxima)).toBe('Vitrine fechada no momento.');
    // o administrador da loja liga a vitrine e ela abre
    const admB = em('buffet-b.exemplo.test');
    expect((await admB.postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha })).status).toBe(200);
    const config = await resultado<Record<string, unknown>>(admB.chamar('configuracao', 'obter'));
    await resultado(admB.chamar('configuracao', 'salvar', { ...config, vitrineAberta: { ...VITRINE_ABERTA_PADRAO, ligada: true } }));
    const depois = await resultado<{ vitrineAberta?: unknown }>(em('buffet-b.exemplo.test').chamar('configuracao', 'obter'));
    expect(situacaoDaVitrine(depois.vitrineAberta, new Date()).aberta).toBe(true);
  });
});

describe('"Entrar na loja": só nesta aba, conferido no servidor, registrado', () => {
  async function comBuffetB() {
    const m = montar();
    const n = await m.dona();
    const { buffet } = await corpo<{ buffet: { id: string } }>(criarBuffet(n, { nome: 'Buffet B', subdominio: 'buffet-b' }));
    // B traz um produto e muda o nome dele (para saber de onde vêm os dados)
    const admB = m.em('buffet-b.exemplo.test');
    await admB.postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha });
    expect((await admB.postar('/api/produtos-festasalva/importar', { ids: [P1.id] })).status).toBe(200);
    const [p] = await resultado<Produto[]>(admB.chamar('produtos', 'listar'));
    await resultado(admB.chamar('produtos', 'salvar', { ...p, nome: 'Torta do B' }));
    return { ...m, n, B: buffet.id, admB };
  }
  const nomesNaAba = async (n: Nav, aba: string) => (await resultado<Produto[]>(chamarNaAba(n, aba, 'produtos', 'listar'))).map((p) => p.nome);

  it('a aba que entrou vê e muda os dados de B; as outras abas continuam no Regra 3; o aviso e a volta', async () => {
    const { n, B, registro, bancos } = await comBuffetB();
    // pelo subdomínio, a aba troca de buffet no mesmo endereço (o modo de antes)
    expect(await corpo(postarNaAba(n, 'aba-b', `/api/plataforma/buffets/${B}/entrar`))).toEqual({ buffet: { id: B, nome: 'Buffet B' }, endereco: '/adm/pedidos' });
    expect(n.cookies.has(cookieDaEntrada('aba-b'))).toBe(true);
    expect(await nomesNaAba(n, 'aba-b')).toEqual(['Torta do B']);
    expect(await nomesNaAba(n, 'aba-r3')).toHaveLength(PRODUTOS_DA_PLANILHA.length);
    // o aviso no topo e o menu: dentro de B, sem "Outras lojas"; na outra aba, o Regra 3 com o item
    expect(await sessaoNaAba(n, 'aba-b')).toMatchObject({ adm: true, dentroDoBuffet: { id: B, nome: 'Buffet B' } });
    expect((await sessaoNaAba(n, 'aba-b')).outrosBuffets).toBeUndefined();
    expect(await sessaoNaAba(n, 'aba-r3')).toMatchObject({ adm: true, outrosBuffets: true });
    expect((await sessaoNaAba(n, 'aba-r3')).dentroDoBuffet).toBeUndefined();
    // gerencia tudo: muda um produto de B por dentro
    const [p] = await resultado<Produto[]>(chamarNaAba(n, 'aba-b', 'produtos', 'listar'));
    expect((await chamarNaAba(n, 'aba-b', 'produtos', 'salvar', { ...p, nome: 'Torta mudada pela plataforma' })).status).toBe(200);
    expect(JSON.parse(bancos.armazenamentoDe(B).getItem('encomendas:produtos')!)[0].nome).toBe('Torta mudada pela plataforma');
    expect(JSON.parse(bancos.armazenamentoDe(REGRA_3).getItem('encomendas:produtos')!)[0].nome).toBe(P1.nome);
    // as fotos e os logos pedidos pelo navegador (sem o cabeçalho): a vaga no endereço
    const versaoB = await bancos.doBuffet(B).versaoGeral();
    expect(await corpo(n.buscar('/api/versao?aba=aba-b'))).toEqual({ versao: versaoB });
    expect(await corpo(n.buscar('/api/versao'))).toEqual({ versao: await bancos.doBuffet(REGRA_3).versaoGeral() });
    expect((await n.buscar('/api/midia/f1?aba=aba-b')).status).toBe(200);
    // voltar ao Regra 3
    expect(await corpo(postarNaAba(n, 'aba-b', '/api/plataforma/sair'))).toEqual({ saiu: true, voltar: '/adm/geral/lojas' });
    expect(n.cookies.has(cookieDaEntrada('aba-b'))).toBe(false);
    expect(await nomesNaAba(n, 'aba-b')).toHaveLength(PRODUTOS_DA_PLANILHA.length);
    expect(registro.todos().map((a) => [a.acao, a.buffetId])).toEqual([
      ['criar', B],
      ['entrar', B],
      ['sair', B],
    ]);
    expect(registro.todos().every((a) => a.email === ACESSO_ADM.email)).toBe(true);
  });

  it('nunca pelo que a tela manda: cookie de outra aba, cookie inventado, cabeçalho, outro administrador, fora da tabela', async () => {
    const { n, B, em, falsa, administradores, noHost } = await comBuffetB();
    await postarNaAba(n, 'aba-b', `/api/plataforma/buffets/${B}/entrar`);
    const valor = n.cookies.get(cookieDaEntrada('aba-b'))!;
    // o mesmo cookie com o nome de outra aba: não vale (e sai)
    n.cookies.set(cookieDaEntrada('aba-x'), valor);
    expect(await nomesNaAba(n, 'aba-x')).toHaveLength(PRODUTOS_DA_PLANILHA.length);
    expect(n.cookies.has(cookieDaEntrada('aba-x'))).toBe(false);
    // cookie inventado (assinatura errada)
    n.cookies.set(cookieDaEntrada('aba-y'), valor.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')));
    expect(await nomesNaAba(n, 'aba-y')).toHaveLength(PRODUTOS_DA_PLANILHA.length);
    // cabeçalhos e endereço não escolhem o buffet em produção
    const comCabecalho = await resultado<Produto[]>(n.buscar('/api/repositorio', { method: 'POST', headers: naAba('aba-z', { 'Content-Type': 'application/json', 'X-Buffet': 'buffet-b' }), body: JSON.stringify({ grupo: 'produtos', metodo: 'listar', args: [] }) }));
    expect(comCabecalho).toHaveLength(PRODUTOS_DA_PLANILHA.length);
    // outro administrador do Regra 3 com o cookie da dona: não vale
    await falsa.servico.admin.criar({ email: 'outro-adm@ex.com', senha: 'senha-123', appMetadata: { papel: 'adm' } });
    const outro = em(HOST_R3);
    await outro.postar('/api/sessao/adm', { email: 'outro-adm@ex.com', senha: 'senha-123' });
    outro.cookies.set(cookieDaEntrada('0'), n.cookies.get(cookieDaEntrada('aba-b'))!);
    expect((await resultado<Produto[]>(outro.chamar('produtos', 'listar'))).length).toBe(PRODUTOS_DA_PLANILHA.length);
    expect((await outro.postar(`/api/plataforma/buffets/${B}/entrar`, {})).status).toBe(403);
    // no endereço de B, o cookie da dona não abre nada
    const cookies = [...n.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    expect(await corpo(noHost('buffet-b.exemplo.test').request('/api/sessao', { headers: { Cookie: cookies, ...naAba('aba-b') } }))).toMatchObject({ adm: false });
    // a dona sai da tabela: a entrada deixa de valer na hora
    administradores.eh = async () => false;
    expect(await nomesNaAba(n, 'aba-b')).toHaveLength(PRODUTOS_DA_PLANILHA.length);
    expect(n.cookies.has(cookieDaEntrada('aba-b'))).toBe(false);
  });

  it('sair do administrador nesta aba também tira a aba do buffet (registrado)', async () => {
    const { n, B, registro } = await comBuffetB();
    await postarNaAba(n, 'aba-b', `/api/plataforma/buffets/${B}/entrar`);
    expect(await nomesNaAba(n, 'aba-b')).toEqual(['Torta do B']);
    await postarNaAba(n, 'aba-b', '/api/sessao/sair', { tipo: 'adm' });
    expect(n.cookies.has(cookieDaEntrada('aba-b'))).toBe(false);
    expect(registro.todos().map((a) => a.acao)).toEqual(['criar', 'entrar', 'sair']);
    // a aba volta a usar a sessão do Regra 3 aberta na outra aba do navegador (como sempre): os dados do Regra 3
    expect(await nomesNaAba(n, 'aba-b')).toHaveLength(PRODUTOS_DA_PLANILHA.length);
  });
});

describe('Entrar na loja pelo endereço com barra', () => {
  const HOST = 'http://menu.festasalva.com.br';
  const B = '00000000-0000-4000-8000-0000000000b4';
  const C = '00000000-0000-4000-8000-0000000000c4';
  const SEGREDO = new Uint8Array(32).fill(7);
  const DONA = { email: 'dona@regra3.com', senha: 'senha-dona1' };
  const RUI = { email: 'rui@regra3.com', senha: 'senha-rui1' };
  const COOKIE = cookieDaEntrada('aba-1');
  type NavComCaminhos = ReturnType<typeof navegadorComCaminhos>;

  const postarComCaminhos = (n: NavComCaminhos, aba: string, endereco: string, dados: unknown = {}) =>
    n.buscar(endereco, { method: 'POST', headers: naAba(aba, { 'Content-Type': 'application/json' }), body: JSON.stringify(dados) });
  const sessaoEm = (n: NavComCaminhos, aba: string, base: string) =>
    corpo<{ adm: boolean; outrosBuffets?: boolean; dentroDoBuffet?: { id: string; nome: string } }>(n.buscar(`${base}/sessao`, { headers: naAba(aba) }));
  const entrarEmB = (n: NavComCaminhos) => postarComCaminhos(n, 'aba-1', `/regra3/api/plataforma/buffets/${B}/entrar`);

  async function montarComCaminhos() {
    const falsa = criarAutenticacaoFalsa();
    const membros = criarMembrosNaMemoria();
    const administradores = criarAdministradoresNaMemoria();
    const bancos = criarBancosNaMemoria();
    const doB = bancos.armazenamentoDe(B);
    doB.setItem('encomendas:produtos', JSON.stringify([{ ...P1, id: 'torta-do-b', nome: 'Torta do B' }]));
    doB.setItem('encomendas:descricoes-semeadas', 'true');
    const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
    const catalogo = criarCatalogoNaMemoria([
      { id: REGRA_3, subdominio: 'regra3', nome: 'Regra 3' },
      { id: B, subdominio: 'buffet-b', nome: 'Buffet B' },
      { id: C, subdominio: 'buffet-c', nome: 'Buffet C' },
    ]);
    const registro = criarRegistroDaPlataformaNaMemoria();
    const app = criarApp(fonte, {
      autenticacao: falsa.servico,
      membros,
      administradoresDaPlataforma: administradores,
      buffets: { catalogo, configuracao: configuracaoDosEnderecos({ NODE_ENV: 'production' }) },
      registroDaPlataforma: registro,
      segredoDosCookies: SEGREDO,
    });
    const adm = async (p: { email: string; senha: string }, nome: string) =>
      (await garantirUsuario(falsa.servico, { email: p.email, papel: 'adm', ativo: true, nome }, { senha: p.senha, buffet: { id: REGRA_3, membros } })).usuario;
    // a dona: administradora do Regra 3 e da plataforma
    administradores.incluir((await adm(DONA, 'Dona')).id);
    const novo = () => navegadorComCaminhos({ request: (e: string, o?: RequestInit) => app.request(e.startsWith('/') ? `${HOST}${e}` : e, o) });
    const entrarNoRegra3 = async (n: NavComCaminhos, p = DONA) => {
      expect((await postarComCaminhos(n, 'aba-1', '/regra3/api/sessao/adm', p)).status).toBe(200);
    };
    const n = novo();
    await entrarNoRegra3(n);
    return { n, novo, adm, entrarNoRegra3, registro, administradores };
  }

  it('abre /buffet-b/adm e volta ao Regra 3', async () => {
    const { n, registro } = await montarComCaminhos();
    const r = await entrarEmB(n);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ buffet: { id: B, nome: 'Buffet B' }, endereco: '/buffet-b/adm/pedidos' });
    const linha = r.headers.getSetCookie().find((l) => l.startsWith(`${COOKIE}=`)) ?? '';
    expect(linha).toMatch(/; Path=\/buffet-b\/api(;|$)/);
    expect(linha).toMatch(/; HttpOnly(;|$)/);
    expect(linha).toMatch(/; SameSite=Strict(;|$)/);
    expect(n.cookieEm('/buffet-b/api', COOKIE)).toBeDefined();
    expect(n.cookieEm('/regra3/api', COOKIE)).toBeUndefined();
    // dentro de B, pelo endereço de B: o aviso no topo e sem "Outras lojas"
    const dentro = await sessaoEm(n, 'aba-1', '/buffet-b/api');
    expect(dentro).toMatchObject({ adm: true, dentroDoBuffet: { id: B, nome: 'Buffet B' } });
    expect(dentro.outrosBuffets).toBeUndefined();
    const produtos = await resultado<Produto[]>(postarComCaminhos(n, 'aba-1', '/buffet-b/api/repositorio', { grupo: 'produtos', metodo: 'listar', args: [] }));
    expect(produtos.map((p) => p.nome)).toEqual(['Torta do B']);
    // o Regra 3 continua igual nesta aba
    const r3 = await sessaoEm(n, 'aba-1', '/regra3/api');
    expect(r3).toMatchObject({ adm: true, outrosBuffets: true });
    expect(r3.dentroDoBuffet).toBeUndefined();
    // voltar ao Regra 3
    expect(await corpo(postarComCaminhos(n, 'aba-1', '/buffet-b/api/plataforma/sair'))).toEqual({ saiu: true, voltar: '/regra3/adm/geral/lojas' });
    expect(n.cookieEm('/buffet-b/api', COOKIE)).toBeUndefined();
    expect((await sessaoEm(n, 'aba-1', '/buffet-b/api')).adm).toBe(false);
    expect(registro.todos().map((a) => [a.acao, a.buffetId, a.email])).toEqual([
      ['entrar', B, DONA.email],
      ['sair', B, DONA.email],
    ]);
  });

  it('"Sua vitrine › Abrir": a aba da vitrine leva a entrada da aba de origem, só a deste buffet (09/11/2026)', async () => {
    const { n } = await montarComCaminhos();
    expect((await entrarEmB(n)).status).toBe(200);
    expect((await sessaoEm(n, 'aba-2', '/buffet-b/api')).adm).toBe(false);
    // por outro buffet, nada vem
    expect(await corpo(postarComCaminhos(n, 'aba-2', '/buffet-c/api/sessao/usar', { de: 'aba-1', entrada: true }))).toEqual({ entrada: false });
    expect((await sessaoEm(n, 'aba-2', '/buffet-c/api')).adm).toBe(false);
    // de uma aba sem entrada, nada vem
    expect(await corpo(postarComCaminhos(n, 'aba-2', '/buffet-b/api/sessao/usar', { de: 'aba-9', entrada: true }))).toEqual({ entrada: false });
    // da aba de origem, no buffet dela: a aba da vitrine passa a estar dentro, como o administrador do buffet
    expect(await corpo(postarComCaminhos(n, 'aba-2', '/buffet-b/api/sessao/usar', { de: 'aba-1', entrada: true }))).toEqual({ entrada: true });
    expect(await sessaoEm(n, 'aba-2', '/buffet-b/api')).toMatchObject({ adm: true, dentroDoBuffet: { id: B, nome: 'Buffet B' } });
    // as outras abas continuam como estão
    expect((await sessaoEm(n, 'aba-3', '/buffet-b/api')).adm).toBe(false);
    expect(await sessaoEm(n, 'aba-1', '/buffet-b/api')).toMatchObject({ adm: true });
  });

  it('a entrada pelo caminho nunca vale fora do que o servidor assinou', async () => {
    const { n, novo, adm, entrarNoRegra3, administradores } = await montarComCaminhos();
    expect((await entrarEmB(n)).status).toBe(200);
    const valor = n.cookieEm('/buffet-b/api', COOKIE)!;
    // copiado para outra aba: não vale (e sai)
    n.definir('/buffet-b/api', cookieDaEntrada('aba-2'), valor);
    expect((await sessaoEm(n, 'aba-2', '/buffet-b/api')).adm).toBe(false);
    expect(n.cookieEm('/buffet-b/api', cookieDaEntrada('aba-2'))).toBeUndefined();
    // posto no caminho de outro buffet (C existe): não vale lá
    n.definir('/buffet-c/api', COOKIE, valor);
    expect((await sessaoEm(n, 'aba-1', '/buffet-c/api')).adm).toBe(false);
    expect(n.cookieEm('/buffet-c/api', COOKIE)).toBeUndefined();
    // o cookie da troca de antes (sem a sessão dentro), assinado pelo servidor: não vale pelo caminho
    n.definir('/buffet-b/api', COOKIE, assinarEntrada(SEGREDO, { usuarioId: 'qualquer', buffetId: B, aba: 'aba-1', ate: Date.now() + 60_000 }));
    expect((await sessaoEm(n, 'aba-1', '/buffet-b/api')).adm).toBe(false);
    // o último caractere da assinatura trocado
    n.definir('/buffet-b/api', COOKIE, valor.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')));
    expect((await sessaoEm(n, 'aba-1', '/buffet-b/api')).adm).toBe(false);
    expect(n.cookieEm('/buffet-b/api', COOKIE)).toBeUndefined();
    // depois de sair do administrador no Regra 3: a sessão acabou, a entrada também
    expect((await entrarEmB(n)).status).toBe(200);
    expect((await sessaoEm(n, 'aba-1', '/buffet-b/api')).adm).toBe(true);
    await postarComCaminhos(n, 'aba-1', '/regra3/api/sessao/sair', { tipo: 'adm' });
    expect((await sessaoEm(n, 'aba-1', '/buffet-b/api')).adm).toBe(false);
    expect(n.cookieEm('/buffet-b/api', COOKIE)).toBeUndefined();
    // fora da tabela da plataforma: deixa de valer na hora
    await entrarNoRegra3(n);
    expect((await entrarEmB(n)).status).toBe(200);
    expect((await sessaoEm(n, 'aba-1', '/buffet-b/api')).adm).toBe(true);
    administradores.eh = async () => false;
    expect((await sessaoEm(n, 'aba-1', '/buffet-b/api')).adm).toBe(false);
    // outro administrador do Regra 3, fora da tabela: não entra
    await adm(RUI, 'Rui');
    const outro = novo();
    await entrarNoRegra3(outro, RUI);
    expect((await entrarEmB(outro)).status).toBe(403);
    expect(outro.cookieEm('/buffet-b/api', COOKIE)).toBeUndefined();
    expect((await sessaoEm(outro, 'aba-1', '/buffet-b/api')).adm).toBe(false);
  });
});

describe('suspender, reativar, excluir e desfazer', () => {
  it('suspenso: o endereço responde 423 e as sessões de lá não passam; a dona ainda entra pela plataforma; reativar volta', async () => {
    const { dona, em, registro } = montar();
    const n = await dona();
    const { buffet } = await corpo<{ buffet: { id: string } }>(criarBuffet(n, { nome: 'Buffet B', subdominio: 'buffet-b' }));
    const admB = em('buffet-b.exemplo.test');
    expect((await admB.postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha })).status).toBe(200);
    // a confirmação pede o nome digitado
    expect(await corpo(n.postar(`/api/plataforma/buffets/${buffet.id}/suspender`, { confirmacao: 'buffet b' }))).toMatchObject({ erro: MENSAGEM_CONFIRME_O_NOME });
    const suspenso = await corpo<{ buffet: { situacao: string; suspensoEm?: string } }>(n.postar(`/api/plataforma/buffets/${buffet.id}/suspender`, { confirmacao: ' Buffet B ' }));
    expect(suspenso.buffet.situacao).toBe('suspenso');
    expect(suspenso.buffet.suspensoEm).toBeTruthy();
    expect((await admB.chamar('produtos', 'listar')).status).toBe(423);
    expect((await admB.buscar('/api/sessao')).status).toBe(423);
    expect((await em('buffet-b.exemplo.test').postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha })).status).toBe(423);
    // a dona entra mesmo assim (para arrumar o que precisar)
    expect((await postarNaAba(n, 'aba-b', `/api/plataforma/buffets/${buffet.id}/entrar`)).status).toBe(200);
    expect((await chamarNaAba(n, 'aba-b', 'produtos', 'listar')).status).toBe(200);
    // suspender de novo: a situação já mudou
    expect(await corpo(n.postar(`/api/plataforma/buffets/${buffet.id}/suspender`, { confirmacao: 'Buffet B' }))).toMatchObject({ acesso: true });
    expect((await corpo<{ buffet: { situacao: string } }>(n.postar(`/api/plataforma/buffets/${buffet.id}/reativar`, {}))).buffet.situacao).toBe('ativo');
    expect((await admB.chamar('produtos', 'listar')).status).toBe(200);
    expect(registro.todos().map((a) => a.acao)).toEqual(['criar', 'suspender', 'entrar', 'reativar']);
  });

  it('excluir marca "em exclusão" com a data de apagar (3 dias); desfazer volta; o Regra 3 nunca', async () => {
    const { dona, em, registro } = montar();
    const n = await dona();
    const { buffet } = await corpo<{ buffet: { id: string } }>(criarBuffet(n, { nome: 'Buffet B', subdominio: 'buffet-b' }));
    const antes = Date.now();
    expect(await corpo(n.postar(`/api/plataforma/buffets/${buffet.id}/excluir`, {}))).toMatchObject({ erro: MENSAGEM_CONFIRME_O_NOME });
    const excluido = await corpo<{ buffet: { situacao: string; apagarEm: string } }>(n.postar(`/api/plataforma/buffets/${buffet.id}/excluir`, { confirmacao: 'Buffet B' }));
    expect(excluido.buffet.situacao).toBe('em exclusao');
    const dias = (Date.parse(excluido.buffet.apagarEm) - antes) / (24 * 60 * 60 * 1000);
    expect(dias).toBeGreaterThan(2.99);
    expect(dias).toBeLessThan(3.01);
    expect((await em('buffet-b.exemplo.test').postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha })).status).toBe(423);
    const lista = await corpo<{ buffets: { id: string; situacao: string; apagarEm?: string }[] }>(n.buscar('/api/plataforma/buffets'));
    expect(lista.buffets.find((b) => b.id === buffet.id)).toMatchObject({ situacao: 'em exclusao', apagarEm: excluido.buffet.apagarEm });
    expect((await corpo<{ buffet: { situacao: string; apagarEm?: string } }>(n.postar(`/api/plataforma/buffets/${buffet.id}/desfazer-exclusao`, {}))).buffet).toEqual(
      expect.objectContaining({ situacao: 'ativo' }),
    );
    expect((await em('buffet-b.exemplo.test').postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha })).status).toBe(200);
    // o Regra 3 é protegido
    for (const acao of ['suspender', 'excluir']) expect(await corpo(n.postar(`/api/plataforma/buffets/${REGRA_3}/${acao}`, { confirmacao: 'Regra 3' }))).toMatchObject({ erro: MENSAGEM_BUFFET_PROTEGIDO });
    expect(registro.todos().map((a) => a.acao)).toEqual(['criar', 'excluir', 'desfazer exclusao']);
  });
});

describe('apagar definitivamente e o cron', () => {
  const DIA = 24 * 60 * 60 * 1000;
  const HOST_B = 'buffet-b.exemplo.test';
  const CIDA = { nome: 'Cida', sobrenome: 'Silva', email: 'cida@ex.com', senha: 'senha-da-cida1' };
  const PEDIDO_DA_CIDA = {
    contaId: 'qualquer',
    itens: [{ produtoId: P1.id, nome: P1.nome, modo: 'unidades', quantidade: 1, precoAplicado: 0.01, valor: 0.01 }],
    subtotal: 0.01,
    total: 0.01,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    dados: { nomeCompleto: 'Cida Silva', email: CIDA.email, whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua das Flores', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    entrega: { tipo: 'entrega' },
  };
  /** Todas as chaves e valores de um `Storage`. */
  const fotografia = (armazenamento: Storage) => {
    const tudo: Record<string, string | null> = {};
    for (let i = 0; i < armazenamento.length; i++) {
      const chave = armazenamento.key(i)!;
      tudo[chave] = armazenamento.getItem(chave);
    }
    return tudo;
  };
  const apagar = (n: Nav, id: string, confirmacao?: string) => n.postar(`/api/plataforma/buffets/${id}/apagar-definitivamente`, confirmacao === undefined ? {} : { confirmacao });
  const cron = (app: { request(e: string, o?: RequestInit): Response | Promise<Response> }, autorizacao?: string, host = 'encomendas-natal-abc123.vercel.app') =>
    app.request(`http://${host}${CAMINHO_DO_CRON}`, autorizacao === undefined ? {} : { headers: { Authorization: autorizacao } });
  async function comBuffetExcluido(m: ReturnType<typeof montar>) {
    const n = await m.dona();
    const { buffet } = await corpo<{ buffet: { id: string } }>(criarBuffet(n, { nome: 'Buffet B', subdominio: 'buffet-b' }));
    expect((await n.postar(`/api/plataforma/buffets/${buffet.id}/excluir`, { confirmacao: 'Buffet B' })).status).toBe(200);
    return { n, B: buffet.id };
  }

  it('a dona apaga um buffet excluído: tudo de B some, o Regra 3 fica igual e o endereço volta a servir', async () => {
    const { dona, em, bancos, membros, catalogo, registro, falsa, r3 } = montar();
    const n = await dona();
    const { buffet } = await corpo<{ buffet: { id: string } }>(criarBuffet(n, { nome: 'Buffet B', subdominio: 'buffet-b' }));
    const B = buffet.id;
    // B traz P1 e P2 (os mesmos ids do Regra 3), salva a equipe e recebe o pedido de uma cliente
    const admB = em(HOST_B);
    expect((await admB.postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha })).status).toBe(200);
    expect((await admB.postar('/api/produtos-festasalva/importar', { ids: [P1.id, P2.id] })).status).toBe(200);
    expect((await admB.chamar('usuarios', 'salvar', { nome: 'Rita Cozinha', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha-b1' })).status).toBe(200);
    // a loja nova nasce com a vitrine desligada (11/11/2026): o ADM liga antes da primeira encomenda
    const configDeB = await resultado<Record<string, unknown>>(admB.chamar('configuracao', 'obter'));
    expect((await admB.chamar('configuracao', 'salvar', { ...configDeB, vitrineAberta: { ...VITRINE_ABERTA_PADRAO, ligada: true } })).status).toBe(200);
    const cida = em(HOST_B);
    expect((await cida.criarConta(CIDA)).status).toBe(200);
    expect((await cida.chamar('pedidos', 'criar', PEDIDO_DA_CIDA)).status).toBe(200);
    expect(await resultado<unknown[]>(admB.chamar('pedidos', 'listar'))).toHaveLength(1);
    const usuariosDeB = (await membros.doBuffet(B)).map((m) => m.usuarioId);
    expect(usuariosDeB).toHaveLength(3);
    expect(bancos.armazenamentoDe(B).getItem('encomendas:produto-midia:f1')).toBe(JSON.stringify(FOTO(1)));

    // a fotografia do Regra 3
    const doRegra3 = async () => ({ dados: fotografia(r3), membros: await membros.doBuffet(REGRA_3), buffet: await catalogo.porId(REGRA_3) });
    const antesDoR3 = await doRegra3();

    expect((await n.postar(`/api/plataforma/buffets/${B}/excluir`, { confirmacao: 'Buffet B' })).status).toBe(200);
    const r = await apagar(n, B, 'Buffet B');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ apagado: true });

    expect(await doRegra3()).toEqual(antesDoR3);
    expect(bancos.armazenamentoDe(B).length).toBe(0);
    expect(await membros.doBuffet(B)).toEqual([]);
    const noAuth = new Set(falsa.todos().map((u) => u.id));
    expect(usuariosDeB.filter((id) => noAuth.has(id))).toEqual([]);
    expect(falsa.todos().filter((u) => u.appMetadata.buffet_id === B)).toEqual([]);
    const noEndereco = await em(HOST_B).buscar('/api/sessao');
    expect(noEndereco.status).toBe(404);
    expect(await noEndereco.json()).toMatchObject({ erro: 'Endereço não encontrado' });
    expect(registro.todos().map((a) => a.acao).slice(-2)).toEqual(['excluir', 'apagar definitivamente']);
    // o endereço fica livre
    expect((await criarBuffet(n, { nome: 'Buffet B2', subdominio: 'buffet-b' })).status).toBe(200);
  });

  it('só depois de excluir, com o nome digitado, nunca o Regra 3', async () => {
    const { dona, em, catalogo } = montar();
    const n = await dona();
    const { buffet } = await corpo<{ buffet: { id: string } }>(criarBuffet(n, { nome: 'Buffet B', subdominio: 'buffet-b' }));
    const B = buffet.id;
    // o administrador de B entra enquanto B está ativo
    const admB = em(HOST_B);
    expect((await admB.postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha })).status).toBe(200);
    // ativo: a situação já mudou
    const ativo = await apagar(n, B, 'Buffet B');
    expect(ativo.status).toBe(400);
    expect(await ativo.json()).toMatchObject({ erro: MENSAGEM_SITUACAO_JA_MUDOU });
    // o administrador de B, no endereço de B: como um endereço que não existe (depois de excluir, o endereço já dá 423)
    const doAdmB = await apagar(admB, B, 'Buffet B');
    expect(doAdmB.status).toBe(404);
    expect(await doAdmB.json()).toMatchObject({ erro: 'Endereço não encontrado' });
    expect((await n.postar(`/api/plataforma/buffets/${B}/excluir`, { confirmacao: 'Buffet B' })).status).toBe(200);
    // sem o nome ou com outro
    for (const confirmacao of [undefined, 'Buffet C', 'buffet b']) {
      const r = await apagar(n, B, confirmacao);
      expect(r.status, String(confirmacao)).toBe(400);
      expect(await r.json()).toMatchObject({ erro: MENSAGEM_CONFIRME_O_NOME });
    }
    // o Regra 3 nunca
    const doR3 = await apagar(n, REGRA_3, 'Regra 3');
    expect(doR3.status).toBe(400);
    expect(await doR3.json()).toMatchObject({ erro: MENSAGEM_BUFFET_PROTEGIDO });
    // um buffet que não existe
    const desconhecido = await apagar(n, '00000000-0000-4000-8000-0000000000ff', 'Buffet B');
    expect(desconhecido.status).toBe(404);
    expect(await desconhecido.json()).toEqual({ erro: 'Loja não encontrada.' });
    expect((await apagar(admB, B, 'Buffet B')).status).toBe(423);
    // sem sessão
    expect((await apagar(em(HOST_R3), B, 'Buffet B')).status).toBe(401);
    // nada foi apagado
    expect(await catalogo.porId(B)).toMatchObject({ situacao: 'em exclusao' });
  });

  it('o cron só com o segredo, em qualquer endereço', async () => {
    const m = montar();
    const { app, catalogo, registro, avancar } = m;
    // antes dos 3 dias, nada
    const { B } = await comBuffetExcluido(m);
    expect(await corpo(cron(app, 'Bearer segredo-de-teste'))).toEqual({ apagados: [], falharam: [] });
    avancar(3 * DIA + 1);
    // sem o segredo certo: 401 e nada apagado
    for (const autorizacao of [undefined, 'Bearer errado', 'segredo-de-teste', 'Bearer segredo-de-teste2']) {
      const r = await cron(app, autorizacao);
      expect(r.status, String(autorizacao)).toBe(401);
      expect(await r.json()).toEqual({ erro: MENSAGEM_ENTRE_DE_NOVO });
    }
    expect(await catalogo.porId(B)).toMatchObject({ situacao: 'em exclusao' });
    // um app sem o segredo configurado: sempre 401
    const semSegredo = montar({});
    const outro = await comBuffetExcluido(semSegredo);
    semSegredo.avancar(3 * DIA + 1);
    for (const autorizacao of ['Bearer undefined', 'Bearer ', 'Bearer']) expect((await cron(semSegredo.app, autorizacao)).status, autorizacao).toBe(401);
    expect(await semSegredo.catalogo.porId(outro.B)).toMatchObject({ situacao: 'em exclusao' });
    // com o segredo, num endereço que não é de nenhum buffet
    const r = await cron(app, 'Bearer segredo-de-teste');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ apagados: [B], falharam: [] });
    expect(await catalogo.porId(B)).toBeUndefined();
    expect(registro.todos().at(-1)).toMatchObject({ usuarioId: 'cron', buffetId: B, acao: 'apagar definitivamente' });
  });
});
