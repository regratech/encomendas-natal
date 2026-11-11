/**
 * Nada feito dentro de outro buffet muda o Regra 3 (pedido da dona de 05/11/2026). Cada caminho que grava, de ponta a
 * ponta e na memória: o administrador de B (e a administradora da plataforma que entrou em B pela aba) grava produtos,
 * receitas, insumos, embalagens, configurações, identidade, categorias, cupons, equipe, fotos, encomendas, traz e tira os
 * "Produtos Festa salva", e a dona apaga B de vez. Em cada um, a fotografia do Regra 3 (todos os dados guardados, a versão
 * geral, as participações, as contas do Auth e a linha do buffet) fica igual. E os e-mails de B não dizem "Regra 3".
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { CABECALHO_DA_ABA, CABECALHO_DA_AREA } from '@/dominio/destinos';
import type { EnviadorDeEmail } from '@/dominio/notificacoes';
import type { Insumo } from '@/dominio/insumos';
import type { Pedido } from '@/dominio/pedidos';
import type { Produto } from '@/dominio/produtos';
import { VITRINE_ABERTA_PADRAO } from '@/dominio/vitrine-aberta';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { COMPROVANTE_DE_TESTE } from '../testes/comprovante';
import { navegador, resultado } from '../testes/navegador';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { criarCarteiroResend } from './carteiro-de-senha';
import { criarEnviadoresResend } from './enviador-de-email';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria, usuariosDoBuffet } from './membros';
import { criarRegistroDaPlataformaNaMemoria } from './plataforma';

const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
const HOST_R3 = 'regra3.exemplo.test';
const HOST_B = 'buffet-b.exemplo.test';
const FOTO = (n: number) => `data:image/png;base64,${Buffer.from([137, 80, 78, 71, n]).toString('base64')}`;
/** Um PNG de verdade (1x1), para os envios de arquivo, que conferem o conteúdo. */
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const [P1, P2] = PRODUTOS_DA_PLANILHA;
const DONO_B = { nome: 'Bia Dona', email: 'dono@buffetb.com', senha: 'senha-do-b1' };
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

/** O corpo de cada pedido mandado ao Resend (um `fetch` falso que guarda). */
function resendFalso() {
  const corpos: { from: string; subject: string; text: string; html: string }[] = [];
  const buscar = (async (_url: string, init: RequestInit) => (corpos.push(JSON.parse(String(init.body))), new Response('{}', { status: 200 }))) as unknown as typeof fetch;
  return { corpos, buscar };
}

/**
 * Como o `montar()` de `outros-buffets.test.ts` (o relógio, o segredo do cron, o catálogo que apaga as linhas de um
 * buffet), com o Regra 3 cheio de dados e, se pedido, o enviador dos avisos ao administrador.
 */
function montar(opcoes: { enviadorDoAdm?: (buffetId: string) => EnviadorDeEmail } = {}) {
  let avanco = 0;
  const agora = () => Date.now() + avanco;
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const membros = criarMembrosNaMemoria();
  const administradores = criarAdministradoresNaMemoria();
  const bancos = criarBancosNaMemoria();
  const r3 = bancos.armazenamentoDe(REGRA_3);
  const produtos: Produto[] = PRODUTOS_DA_PLANILHA.map((p) => (p.id === P1.id ? { ...p, fotos: [{ id: 'f1', tipo: 'image/png', miniatura: 'f1p' }] } : p.id === P2.id ? { ...p, fotos: [{ id: 'f2', tipo: 'image/png' }] } : p));
  r3.setItem('encomendas:produtos', JSON.stringify(produtos));
  r3.setItem('encomendas:descricoes-semeadas', 'true');
  r3.setItem('encomendas:produto-midia:f1', JSON.stringify(FOTO(1)));
  r3.setItem('encomendas:produto-midia:f1p', JSON.stringify(FOTO(11)));
  r3.setItem('encomendas:produto-midia:f2', JSON.stringify(FOTO(2)));
  r3.setItem('encomendas:pedidos', JSON.stringify([{ id: 'p-do-r3', numero: 5410, contaId: 'c1', itens: [], subtotal: 0, total: 0, criadoEm: '2026-10-01T10:00:00.000Z' }]));
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  const catalogo = criarCatalogoNaMemoria(undefined, agora, { aoApagarDeVez: (id) => bancos.esquecerDados(id) });
  const app = criarApp(fonte, {
    autenticacao: falsa.servico,
    membros,
    administradoresDaPlataforma: administradores,
    buffets: { catalogo, configuracao: PRODUCAO },
    registroDaPlataforma: criarRegistroDaPlataformaNaMemoria(),
    agora,
    bancos,
    segredoDoCron: 'segredo-de-teste',
    ...(opcoes.enviadorDoAdm && { enviadorDoAdm: opcoes.enviadorDoAdm }),
  });
  const em = (host: string) => navegador({ request: (e: string, o?: RequestInit) => app.request(`http://${host}${e}`, o) });

  /** Tudo o que é do Regra 3: os dados guardados, a versão geral, as participações, as contas e a linha do buffet. */
  async function fotografiaDoRegra3(): Promise<unknown> {
    const entradas: [string, string | null][] = [];
    for (let i = 0; i < r3.length; i++) {
      const chave = r3.key(i)!;
      entradas.push([chave, r3.getItem(chave)]);
    }
    return {
      chaves: entradas.sort(([a], [b]) => a.localeCompare(b)),
      versao: await bancos.doBuffet(REGRA_3).versaoGeral(),
      membros: await membros.doBuffet(REGRA_3),
      usuarios: (await usuariosDoBuffet(falsa.servico, membros, REGRA_3)).usuarios,
      buffet: await catalogo.porId(REGRA_3),
    };
  }

  /** A dona cria B pela plataforma e o administrador de B entra no endereço de B; depois, a fotografia do Regra 3. */
  async function comBuffetB() {
    administradores.incluir(falsa.usuarioPorEmail(ACESSO_ADM.email)!.id);
    const dona = em(HOST_R3);
    expect((await dona.entrarComoAdm()).status).toBe(200);
    const r = await dona.postar('/api/plataforma/buffets', { nome: 'Buffet B', subdominio: 'buffet-b', administrador: DONO_B, produtos: [] });
    expect(r.status).toBe(200);
    const B = ((await r.json()) as { buffet: { id: string } }).buffet.id;
    const admB = em(HOST_B);
    expect((await admB.postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha })).status).toBe(200);
    // a loja nova nasce com a vitrine desligada (11/11/2026): o ADM de B liga, para as encomendas dos testes
    const configDeB = await resultado<Record<string, unknown>>(admB.chamar('configuracao', 'obter'));
    expect((await admB.chamar('configuracao', 'salvar', { ...configDeB, vitrineAberta: { ...VITRINE_ABERTA_PADRAO, ligada: true } })).status).toBe(200);
    const antes = await fotografiaDoRegra3();
    return { dona, B, admB, reposB: criarRepositoriosRemotos('/api', admB.buscar), antes };
  }
  return { app, falsa, membros, bancos, catalogo, em, r3, fotografiaDoRegra3, comBuffetB, avancar: (ms: number) => void (avanco += ms) };
}

const naAba = (aba: string) => ({ [CABECALHO_DA_ABA]: aba, [CABECALHO_DA_AREA]: 'adm', 'Content-Type': 'application/json' });

describe('nada feito em outro buffet muda o Regra 3', () => {
  it('produtos (criar, salvar, com o id de um produto do Regra 3)', async () => {
    const { comBuffetB, fotografiaDoRegra3, r3 } = montar();
    const { reposB, antes } = await comBuffetB();
    const novo = await reposB.produtos.criar({ nome: 'Torta Nova', categoria: 'Tortas', disponibilidade: 'oculto', embalagemId: '', modoDePreco: 'calculado' });
    await reposB.produtos.salvar({ ...novo, nome: 'Torta Nova do B' });
    // um produto de B com o mesmo id de um do Regra 3 (sem ter vindo de lá)
    await reposB.produtos.salvar({ ...P1, nome: 'Torta do B com o id do Regra 3', fotos: [] });
    expect((await reposB.produtos.listar()).map((p) => p.id).sort()).toEqual([novo.id, P1.id].sort());
    expect((JSON.parse(r3.getItem('encomendas:produtos')!) as Produto[]).find((p) => p.id === P1.id)?.nome).toBe(P1.nome);
    expect(await fotografiaDoRegra3()).toEqual(antes);
  });

  it('receitas (criar, salvar, excluir)', async () => {
    const { comBuffetB, fotografiaDoRegra3 } = montar();
    const { reposB, antes } = await comBuffetB();
    const [insumo] = await reposB.insumos.listar();
    const nova = await reposB.receitas.criar({ titulo: 'Massa do B', categoria: 'Bases', componentes: [{ tipo: 'insumo', id: insumo.id, quantidade: 500, unidade: 'g' }], rendimento: { quantidade: 1, unidade: 'kg' } });
    await reposB.receitas.salvar({ ...nova, titulo: 'Massa do B (nova)' });
    await reposB.receitas.excluir(nova.id);
    expect(await reposB.receitas.listar()).toEqual([]);
    expect(await fotografiaDoRegra3()).toEqual(antes);
  });

  it('insumos (salvar; insumos.excluir com o id de um insumo do Regra 3)', async () => {
    const { comBuffetB, fotografiaDoRegra3 } = montar();
    const { reposB, antes } = await comBuffetB();
    await reposB.insumos.salvar({ nome: 'Farinha do B', categoria: 'Teste', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir' } as Parameters<typeof reposB.insumos.salvar>[0]);
    // os insumos de B nasceram com os ids do Regra 3: excluir um deles em B
    const [doR3] = (await reposB.insumos.listar()).filter((i: Insumo) => i.nome !== 'Farinha do B');
    await reposB.insumos.excluir(doR3.id);
    expect((await reposB.insumos.listar()).some((i) => i.id === doR3.id)).toBe(false);
    expect(await fotografiaDoRegra3()).toEqual(antes);
  });

  it('embalagens', async () => {
    const { comBuffetB, fotografiaDoRegra3 } = montar();
    const { reposB, antes } = await comBuffetB();
    await reposB.embalagens.salvar({ id: 'caixa-b', nome: 'Caixa do B', custo: 3, unidade: 'unidade', imagem: PNG } as Parameters<typeof reposB.embalagens.salvar>[0]);
    await reposB.embalagens.salvar({ id: 'caixa-b', nome: 'Caixa do B (nova)', custo: 4, unidade: 'unidade' } as Parameters<typeof reposB.embalagens.salvar>[0]);
    expect((await reposB.embalagens.listar()).map((e) => e.nome)).toEqual(['Caixa do B (nova)']);
    expect(await fotografiaDoRegra3()).toEqual(antes);
  });

  it('configuração, contatos e frete (configuracao.salvar, contatoDoBuffet.salvar, frete.salvar)', async () => {
    const { comBuffetB, fotografiaDoRegra3 } = montar();
    const { reposB, antes } = await comBuffetB();
    const config = await reposB.configuracao.obter();
    await reposB.configuracao.salvar({ chavePix: 'pix@buffetb.com', whatsapp: '', retirada: { ...config.retirada, logradouro: 'Rua do B', numero: '7' } });
    await reposB.contatoDoBuffet.salvar({ nome: 'Bia', telefones: ['(11) 95555-4444'] });
    const frete = await reposB.frete.obter();
    await reposB.frete.salvar({ ...frete, calcularPorDistancia: false });
    expect((await reposB.configuracao.obter()).chavePix).toBe('pix@buffetb.com');
    expect(await fotografiaDoRegra3()).toEqual(antes);
  });

  it('identidade visual e logos (identidade.salvar com logo em dataURL, salvarConjunto)', async () => {
    const { comBuffetB, fotografiaDoRegra3 } = montar();
    const { reposB, antes } = await comBuffetB();
    await reposB.identidade.salvar({ conjunto: 'ocre', logo: PNG } as Parameters<typeof reposB.identidade.salvar>[0]);
    const { conjunto } = await reposB.identidade.salvarConjunto({ nome: 'Rosa', cor: '#b03060' });
    await reposB.identidade.salvar({ conjunto: conjunto.id } as Parameters<typeof reposB.identidade.salvar>[0]);
    expect(await fotografiaDoRegra3()).toEqual(antes);
  });

  it('categorias (criar, renomear, excluir) e cupons.salvar', async () => {
    const { comBuffetB, fotografiaDoRegra3 } = montar();
    const { reposB, antes } = await comBuffetB();
    await reposB.categorias.criar('Doces do B');
    await reposB.categorias.renomear('Doces do B', 'Doces B');
    expect(await reposB.categorias.excluir('Doces B')).not.toContain('Doces B');
    await reposB.cupons.salvar({ id: 'c1', codigo: 'BUFFETB', tipo: 'porcentagem', desconto: 10, ativo: true, usos: 0 });
    expect(await fotografiaDoRegra3()).toEqual(antes);
  });

  it('equipe (usuarios.salvar, entregadores.salvar)', async () => {
    const { comBuffetB, fotografiaDoRegra3 } = montar();
    const { reposB, antes } = await comBuffetB();
    await reposB.usuarios.salvar({ nome: 'Rita Cozinha', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha-b1' });
    await reposB.entregadores.salvar({ nome: 'Paulo Moto', telefones: ['(11) 95555-4444'], vinculo: 'buffet', tipoDeVeiculo: 'moto', login: 'paulo@equipe.com', senha: 'moto-b123' });
    expect(await fotografiaDoRegra3()).toEqual(antes);
  });

  it('fotos e mídias (/api/envios + PUT + produtos.salvar com a foto)', async () => {
    const { comBuffetB, fotografiaDoRegra3, bancos } = montar();
    const { admB, reposB, antes, B } = await comBuffetB();
    // o envio direto, pedido a pedido
    const destino = (await (await admB.postar('/api/envios', { tipo: 'image/png', tamanho: 100 })).json()) as { referencia: string; url: string };
    expect(destino.referencia).toMatch(/^envio:/);
    const bytes = Buffer.from(PNG.split(',')[1], 'base64');
    expect((await admB.buscar(destino.url, { method: 'PUT', headers: { 'Content-Type': 'image/png', 'Content-Length': String(bytes.length) }, body: bytes })).status).toBe(204);
    // e pelos repositórios das telas (o envio e o PUT por baixo), num produto com o id de um do Regra 3
    await reposB.produtos.salvar({ ...P2, fotos: [{ id: 'f2', tipo: 'image/png', conteudo: PNG }] });
    const [salvo] = await reposB.produtos.listar();
    expect(salvo.fotos?.length).toBe(1);
    expect(bancos.armazenamentoDe(B).getItem(`encomendas:produto-midia:${salvo.fotos![0].id}`)).not.toBeNull();
    expect(await fotografiaDoRegra3()).toEqual(antes);
  });

  it('encomendas (o cliente de B: cliente/nova, pedidos.criar; o ADM de B: pedidos.salvar)', async () => {
    const { comBuffetB, fotografiaDoRegra3, em } = montar();
    const { admB, antes } = await comBuffetB();
    expect((await admB.postar('/api/produtos-festasalva/importar', { ids: [P1.id] })).status).toBe(200);
    const cida = em(HOST_B);
    expect((await cida.criarConta(CIDA)).status).toBe(200);
    const feito = await resultado<Pedido>(cida.chamar('pedidos', 'criar', PEDIDO_DA_CIDA));
    expect(feito.numero).toBe(1);
    await resultado(admB.chamar('pedidos', 'salvar', { ...feito, situacaoDoPagamento: 'Confirmado' }));
    expect(await fotografiaDoRegra3()).toEqual(antes);
  });

  it('Produtos Festa salva (importar P1 e P2, depois excluir)', async () => {
    const { comBuffetB, fotografiaDoRegra3 } = montar();
    const { admB, reposB, antes } = await comBuffetB();
    expect((await admB.postar('/api/produtos-festasalva/importar', { ids: [P1.id, P2.id] })).status).toBe(200);
    expect((await reposB.produtos.listar()).map((p) => p.id)).toEqual([P1.id, P2.id]);
    expect(await fotografiaDoRegra3()).toEqual(antes);
    const excluidos = (await (await admB.postar('/api/produtos-festasalva/excluir', { ids: [P1.id, P2.id] })).json()) as { excluidos: { produtos: number } };
    expect(excluidos.excluidos.produtos).toBe(2);
    expect(await reposB.produtos.listar()).toEqual([]);
    expect(await fotografiaDoRegra3()).toEqual(antes);
  });

  it('a dona entra em B pela plataforma e grava lá (produtos.salvar na aba)', async () => {
    const { comBuffetB, fotografiaDoRegra3 } = montar();
    const { dona, B, reposB, antes } = await comBuffetB();
    expect((await dona.buscar(`/api/plataforma/buffets/${B}/entrar`, { method: 'POST', headers: naAba('aba-b'), body: '{}' })).status).toBe(200);
    const naAbaB = (metodo: string, ...args: unknown[]) => dona.buscar('/api/repositorio', { method: 'POST', headers: naAba('aba-b'), body: JSON.stringify({ grupo: 'produtos', metodo, args }) });
    await resultado(naAbaB('salvar', { ...P1, nome: 'Torta salva pela dona em B', fotos: [] }));
    expect((await reposB.produtos.listar()).map((p) => p.nome)).toEqual(['Torta salva pela dona em B']);
    expect(await fotografiaDoRegra3()).toEqual(antes);
  });

  it('apagar B de vez (excluir + apagar-definitivamente)', async () => {
    const { comBuffetB, fotografiaDoRegra3, bancos } = montar();
    const { dona, admB, B, reposB, antes } = await comBuffetB();
    expect((await admB.postar('/api/produtos-festasalva/importar', { ids: [P1.id, P2.id] })).status).toBe(200);
    await reposB.usuarios.salvar({ nome: 'Rita Cozinha', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha-b1' });
    expect((await dona.postar(`/api/plataforma/buffets/${B}/excluir`, { confirmacao: 'Buffet B' })).status).toBe(200);
    expect((await dona.postar(`/api/plataforma/buffets/${B}/apagar-definitivamente`, { confirmacao: 'Buffet B' })).status).toBe(200);
    expect(bancos.armazenamentoDe(B).length).toBe(0);
    expect(await fotografiaDoRegra3()).toEqual(antes);
  });
});

describe('os e-mails de outro buffet não dizem Regra 3', () => {
  const semRegra3 = (corpos: { from: string; subject: string; text: string; html: string }[]) => {
    expect(corpos.length).toBeGreaterThan(0);
    for (const c of corpos) for (const campo of [c.from, c.subject, c.text, c.html]) expect(campo).not.toContain('Regra 3');
  };
  const B = '00000000-0000-4000-8000-0000000000b1';

  it('o enviador do Resend de B, com o nome "Buffet B" e sem nome', async () => {
    const { corpos, buscar } = resendFalso();
    const comNome = criarEnviadoresResend(async () => 'Buffet B', { EMAIL_CHAVE_DA_API: 're_teste' }, buscar)!;
    const semNome = criarEnviadoresResend(async () => undefined, { EMAIL_CHAVE_DA_API: 're_teste' }, buscar)!;
    const mensagem = { para: 'ana@ex.com', nome: 'Ana', assunto: 'Seu pedido #1', texto: 'Seu pedido foi recebido.' };
    expect(await comNome(B).enviar(mensagem)).toEqual({ enviado: true });
    expect(await semNome(B).enviar({ ...mensagem, botao: { rotulo: 'Abrir pedido', link: 'https://x/adm/pedidos/1' } })).toEqual({ enviado: true });
    expect(corpos[0].from).toContain('Buffet B');
    // sem nome, o remetente é o geral
    expect(corpos[1].from).toBe('Encomendas <nao-responda@mail.regra3.com.br>');
    semRegra3(corpos);
  });

  it('o carteiro de senha de B (convite e troca)', async () => {
    const { corpos, buscar } = resendFalso();
    const carteiro = criarCarteiroResend({ EMAIL_CHAVE_DA_API: 're_teste' }, buscar)!;
    await carteiro.enviar({ para: 'dono@buffetb.com', nomeDoBuffet: 'Buffet B', link: `http://${HOST_B}/criar-senha?token_hash=t1&type=invite`, tipo: 'convite' });
    await carteiro.enviar({ para: 'dono@buffetb.com', nomeDoBuffet: 'Buffet B', link: `http://${HOST_B}/criar-senha?token_hash=t2&type=recovery`, tipo: 'troca' });
    expect(corpos).toHaveLength(2);
    semRegra3(corpos);
  });

  it('o aviso de pedido novo ao administrador de B', async () => {
    const { corpos, buscar } = resendFalso();
    const nomes = { atual: async (_id: string): Promise<string | undefined> => undefined };
    const enviadores = criarEnviadoresResend((id) => nomes.atual(id), { EMAIL_CHAVE_DA_API: 're_teste' }, buscar)!;
    const m = montar({ enviadorDoAdm: enviadores });
    nomes.atual = async (id) => (await m.catalogo.porId(id))?.nome;
    const { admB, antes } = await m.comBuffetB();
    expect((await admB.postar('/api/produtos-festasalva/importar', { ids: [P1.id] })).status).toBe(200);
    const cida = m.em(HOST_B);
    expect((await cida.criarConta(CIDA)).status).toBe(200);
    await resultado(cida.chamar('pedidos', 'criar', PEDIDO_DA_CIDA));
    // o aviso ao administrador de B (o único administrador ativo dele)
    expect(corpos).toHaveLength(1);
    expect(corpos[0].from).toContain('Buffet B');
    semRegra3(corpos);
    expect(await m.fotografiaDoRegra3()).toEqual(antes);
  });
});
