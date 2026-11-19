/**
 * Regra+ parte 1 (17/11/2026): a ponte no servidor. Quem entrou no Regra+ chama a API com o token dele
 * (`Authorization: Bearer`, sem cookies) e é o ADM (ou leitura) da loja ligada ao buffet dele. A loja vem SÓ do vínculo
 * (nunca do endereço, do cabeçalho da loja nem de um cookie), e o Regra+ fora do ar nunca cai para os cookies.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import type { Repositorios } from '@/dados/repositorios';
import { criarAcessoNoBuffet, criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador } from '../testes/navegador';
import { criarApp, type OpcoesDoApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, MENSAGEM_BUFFET_INDISPONIVEL, REGRA_3 } from './buffets';
import { CHAVES_DE_QUEM_PEDE } from './chaves-dos-metodos';
import { criarFonteSemEstado, type FonteDeDados } from './fonte-de-dados';
import { criarMembrosNaMemoria } from './membros';
import { CABECALHO_DA_LOJA } from './prefixo-da-loja';
import {
  criarConferidorNaMemoria,
  criarVinculosNaMemoria,
  ErroDoRegramaisForaDoAr,
  MENSAGEM_LOJA_JA_LIGADA,
  MENSAGEM_REGRAMAIS_BLOQUEADO,
  MENSAGEM_REGRAMAIS_FORA_DO_AR,
  MENSAGEM_REGRAMAIS_SEM_ABA,
  MENSAGEM_REGRAMAIS_SEM_SESSAO,
  MENSAGEM_REGRAMAIS_SEM_VINCULO,
  type ConferidorDoRegramais,
  type EntradaDoRegramais,
} from './regramais';

/** As duas lojas de teste dos testes de vários buffets (a loja A é a `fulano`; a B, a `outro`). */
const LOJA_A = '00000000-0000-4000-8000-0000000000f1';
const LOJA_B = '00000000-0000-4000-8000-0000000000b2';
const PARADA = '00000000-0000-4000-8000-0000000000c3';
const SAINDO = '00000000-0000-4000-8000-0000000000c4';
const BUFFETS = [
  { id: REGRA_3, subdominio: 'regra3', nome: 'Regra 3' },
  { id: LOJA_A, subdominio: 'fulano', nome: 'Loja A' },
  { id: LOJA_B, subdominio: 'outro', nome: 'Loja B' },
  { id: PARADA, subdominio: 'parado', nome: 'Parada', situacao: 'suspenso' as const },
  { id: SAINDO, subdominio: 'saindo', nome: 'Saindo', situacao: 'em exclusao' as const },
];
const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
const ORIGEM = 'https://regramais.exemplo.test';
const API = 'https://menu.festasalva.com.br';
/** O endereço público das vitrines: o domínio principal da configuração (`DOMINIO_PRINCIPAL`). */
const VITRINE = 'https://exemplo.test';

const entrada = (e: Partial<EntradaDoRegramais> = {}): EntradaDoRegramais => ({
  usuarioId: 'u1',
  email: 'dona@a.test',
  donoId: 'd1',
  papel: 'dono',
  admin: false,
  temAba: true,
  bloqueado: null,
  ...e,
});

const TOKENS: Record<string, EntradaDoRegramais> = {
  'tk-dono': entrada(),
  'tk-leitura': entrada({ usuarioId: 'u2', papel: 'leitura' }),
  'tk-editor': entrada({ usuarioId: 'u3', papel: 'editor' }),
  'tk-bloqueado': entrada({ usuarioId: 'u4', bloqueado: 'pagamento atrasado' }),
  'tk-sem-aba': entrada({ usuarioId: 'u5', temAba: false }),
  'tk-admin': entrada({ usuarioId: 'u6', admin: true, bloqueado: 'qualquer', temAba: false }),
  'tk-sem-vinculo': entrada({ usuarioId: 'u7', donoId: 'd7' }),
  'tk-parada': entrada({ usuarioId: 'u8', donoId: 'd8' }),
  'tk-plataforma': entrada({ usuarioId: 'u9', donoId: 'd9' }),
  // o dono d3 é ligado ao Regra 3 no teste da Loja de Testes
  'tk-r3-editor': entrada({ usuarioId: 'u10', donoId: 'd3', papel: 'editor' }),
  'tk-r3-plataforma': entrada({ usuarioId: 'u9', donoId: 'd3' }),
  // a regra de 19/11/2026: admin do Regra+ (fora da lista da mão) é da plataforma
  'tk-admin-r3': entrada({ usuarioId: 'u11', donoId: 'd3', admin: true }),
  'tk-admin-sem-vinculo': entrada({ usuarioId: 'u12', donoId: 'd12', admin: true }),
};

async function montar(opcoes: { conferidor?: ConferidorDoRegramais; semPonte?: boolean; configuracao?: typeof PRODUCAO; regra3SoDaPlataforma?: boolean } = {}) {
  const bancos = criarBancosNaMemoria();
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: true });
  const falsa = criarAutenticacaoFalsa();
  const membros = criarMembrosNaMemoria();
  // a loja B tem o administrador dela (o cookie de ADM de B nos testes do Review Focus 2)
  await criarAcessoNoBuffet(falsa, membros, LOJA_B, { email: ACESSO_ADM.email, senha: ACESSO_ADM.senha });
  const catalogo = criarCatalogoNaMemoria(BUFFETS);
  const vinculos = criarVinculosNaMemoria({ lojas: BUFFETS.map((b) => b.id), administradoras: ['u9'] });
  await vinculos.ligar('d1', LOJA_A);
  await vinculos.ligar('d8', PARADA);
  const regramais: OpcoesDoApp['regramais'] = { conferidor: opcoes.conferidor ?? criarConferidorNaMemoria(TOKENS), vinculos, origens: [ORIGEM] };
  const app = criarApp(fonte, {
    autenticacao: falsa.servico,
    membros,
    buffets: { catalogo, configuracao: opcoes.configuracao ?? PRODUCAO },
    ...(!opcoes.semPonte && { regramais }),
    ...(opcoes.regra3SoDaPlataforma && { regra3SoDaPlataforma: true }),
  });
  // um veículo em cada loja, para saber de quem são os dados lidos
  await noBuffet(fonte, LOJA_A, ['encomendas:veiculos'], (r) => r.veiculos.salvar({ id: 'va', nome: 'Carro da A', placa: 'AAA1A11' } as never));
  await noBuffet(fonte, LOJA_B, ['encomendas:veiculos'], (r) => r.veiculos.salvar({ id: 'vb', nome: 'Carro da B', placa: 'BBB2B22' } as never));
  /** Um pedido como o Regra+ manda: o token no cabeçalho, sem cookies. */
  const pedir = (endereco: string, token: string | undefined, init: RequestInit & { cabecalhos?: Record<string, string> } = {}) =>
    app.request(endereco, {
      ...init,
      headers: { ...(token !== undefined && { Authorization: `Bearer ${token}` }), ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.cabecalhos },
    });
  const chamar = (endereco: string, token: string | undefined, grupo: string, metodo: string, args: unknown[] = [], cabecalhos: Record<string, string> = {}) =>
    pedir(endereco, token, { method: 'POST', body: JSON.stringify({ grupo, metodo, args }), cabecalhos });
  /** O cookie de ADM válido da loja B (entrou pelo endereço dela). */
  const cookieDeB = async () => {
    const b = navegador({ request: (e, o) => app.request(`https://outro.exemplo.test${e}`, o) });
    expect((await b.entrarComoAdm()).status).toBe(200);
    return [...b.cookies].map(([nome, valor]) => `${nome}=${valor}`).join('; ');
  };
  return { app, fonte, vinculos, catalogo, pedir, chamar, cookieDeB };
}

async function noBuffet<T>(fonte: FonteDeDados, buffet: string, chaves: string[], tarefa: (repos: Repositorios) => Promise<T>) {
  const exec = fonte.abrir(buffet);
  await exec.precarregar([...CHAVES_DE_QUEM_PEDE, ...chaves]);
  return exec.executar((repos) => tarefa(repos));
}

const corpo = async (r: Response | Promise<Response>) => {
  const resposta = await r;
  const texto = await resposta.text();
  return { status: resposta.status, corpo: (texto ? JSON.parse(texto) : null) as Record<string, unknown> | null };
};
const veiculos = async (r: Response | Promise<Response>) => {
  const { status, corpo: c } = await corpo(r);
  expect(status).toBe(200);
  return ((c?.resultado ?? []) as { nome: string }[]).map((v) => v.nome);
};

describe('a ponte do Regra+', () => {
  it('sem a opção, Bearer não muda nada', async () => {
    const { pedir, chamar } = await montar({ semPonte: true });
    // a rota não existe (o 404 de rota desconhecida do app)
    const r = await pedir(`${API}/fulano/api/regramais/entrada`, 'tk-dono');
    expect(r.status).toBe(404);
    // sem cookie: recusado como hoje
    const repo = await corpo(chamar(`${API}/fulano/api/repositorio`, 'tk-dono', 'veiculos', 'listar'));
    expect(repo.status).toBe(401);
    expect(repo.corpo?.sessao).toBe(true);
  });

  it('entrada do dono ligado', async () => {
    const { pedir } = await montar();
    const r = await corpo(pedir(`${API}/api/regramais/entrada`, 'tk-dono'));
    expect(r).toEqual({ status: 200, corpo: { loja: { id: LOJA_A, nome: 'Loja A', endereco: `${VITRINE}/fulano` }, papel: 'adm', plataforma: false } });
    // o editor do Regra+ também é ADM nas Encomendas
    expect((await corpo(pedir(`${API}/api/regramais/entrada`, 'tk-editor'))).corpo?.papel).toBe('adm');
  });

  it('membro de leitura', async () => {
    const { pedir, chamar } = await montar();
    expect((await corpo(pedir(`${API}/api/regramais/entrada`, 'tk-leitura'))).corpo?.papel).toBe('leitura');
    const salvar = await corpo(chamar(`${API}/api/repositorio`, 'tk-leitura', 'produtos', 'salvar', [{ id: 'p1', nome: 'Panetone' }]));
    expect(salvar.status).toBe(403);
    // nem o que só o ADM grava
    expect((await corpo(chamar(`${API}/api/repositorio`, 'tk-leitura', 'veiculos', 'salvar', [{ id: 'v9', nome: 'X', placa: 'ZZZ9Z99' }]))).status).toBe(403);
  });

  it('dono ADM grava na loja dele', async () => {
    const { chamar, fonte } = await montar();
    const config = await corpo(chamar(`${API}/api/repositorio`, 'tk-dono', 'configuracao', 'obter'));
    expect(config.status).toBe(200);
    expect((config.corpo?.resultado as { nomeOficial?: string }).nomeOficial).toBe('Loja A');
    expect((await corpo(chamar(`${API}/api/repositorio`, 'tk-dono', 'veiculos', 'salvar', [{ id: 'v2', nome: 'Outro da A', placa: 'CCC3C33' }]))).status).toBe(200);
    expect((await noBuffet(fonte, LOJA_A, ['encomendas:veiculos'], (r) => r.veiculos.listar())).map((v) => v.nome).sort()).toEqual(['Carro da A', 'Outro da A']);
    expect((await noBuffet(fonte, LOJA_B, ['encomendas:veiculos'], (r) => r.veiculos.listar())).map((v) => v.nome)).toEqual(['Carro da B']);
  });

  it('a loja vem só do vínculo', async () => {
    const { chamar } = await montar();
    expect(await veiculos(chamar(`${API}/outro/api/repositorio`, 'tk-dono', 'veiculos', 'listar'))).toEqual(['Carro da A']);
    expect(await veiculos(chamar(`${API}/api/repositorio`, 'tk-dono', 'veiculos', 'listar', [], { [CABECALHO_DA_LOJA]: 'outro' }))).toEqual(['Carro da A']);
    expect(await veiculos(chamar('https://outro.exemplo.test/api/repositorio', 'tk-dono', 'veiculos', 'listar'))).toEqual(['Carro da A']);
    // na Vercel, o x-forwarded-host de B também não leva a B
    const naVercel = await montar({ configuracao: { ...PRODUCAO, naVercel: true } });
    expect(await veiculos(naVercel.chamar('https://qualquer.vercel.internal/api/repositorio', 'tk-dono', 'veiculos', 'listar', [], { 'X-Forwarded-Host': 'outro.exemplo.test' }))).toEqual([
      'Carro da A',
    ]);
  });

  it('cookie de outra loja é ignorado', async () => {
    const { chamar, cookieDeB } = await montar();
    const cookie = await cookieDeB();
    // o cookie vale (sem o token, ele abre a loja B)
    expect(await veiculos(chamar('https://outro.exemplo.test/api/repositorio', undefined, 'veiculos', 'listar', [], { Cookie: cookie }))).toEqual(['Carro da B']);
    // com o token, vale o Regra+
    expect(await veiculos(chamar('https://outro.exemplo.test/api/repositorio', 'tk-dono', 'veiculos', 'listar', [], { Cookie: cookie }))).toEqual(['Carro da A']);
    expect(await veiculos(chamar(`${API}/outro/api/repositorio`, 'tk-dono', 'veiculos', 'listar', [], { Cookie: cookie }))).toEqual(['Carro da A']);
    // o de leitura com o cookie de ADM de B continua só leitura, e lê a loja ligada (a A)
    expect(await veiculos(chamar('https://outro.exemplo.test/api/repositorio', 'tk-leitura', 'veiculos', 'listar', [], { Cookie: cookie }))).toEqual(['Carro da A']);
    expect((await corpo(chamar('https://outro.exemplo.test/api/repositorio', 'tk-leitura', 'veiculos', 'salvar', [{ id: 'v8', nome: 'Y', placa: 'YYY8Y88' }], { Cookie: cookie }))).status).toBe(403);
  });

  it('loja suspensa ou em exclusão', async () => {
    const { pedir, chamar, vinculos } = await montar();
    expect(await corpo(chamar(`${API}/api/repositorio`, 'tk-parada', 'veiculos', 'listar'))).toEqual({ status: 423, corpo: { erro: MENSAGEM_BUFFET_INDISPONIVEL, indisponivel: true } });
    await vinculos.ligar('d8', SAINDO);
    expect((await corpo(pedir(`${API}/api/regramais/entrada`, 'tk-parada'))).status).toBe(423);
  });

  it('Regra+ fora do ar', async () => {
    const conferidor: ConferidorDoRegramais = {
      async conferir() {
        throw new ErroDoRegramaisForaDoAr('fora');
      },
    };
    const { chamar, pedir, cookieDeB } = await montar({ conferidor });
    const cookie = await cookieDeB();
    expect(await corpo(chamar('https://outro.exemplo.test/api/repositorio', 'tk-dono', 'veiculos', 'listar', [], { Cookie: cookie }))).toEqual({
      status: 503,
      corpo: { erro: MENSAGEM_REGRAMAIS_FORA_DO_AR },
    });
    expect((await corpo(pedir(`${API}/api/regramais/entrada`, 'tk-dono'))).status).toBe(503);
  });

  it('token que não vale, bloqueado e sem aba', async () => {
    const { pedir, chamar } = await montar();
    expect(await corpo(pedir(`${API}/api/regramais/entrada`, 'tk-inventado'))).toEqual({ status: 401, corpo: { erro: MENSAGEM_REGRAMAIS_SEM_SESSAO } });
    expect(await corpo(pedir(`${API}/api/regramais/entrada`, ''))).toEqual({ status: 401, corpo: { erro: MENSAGEM_REGRAMAIS_SEM_SESSAO } });
    expect(await corpo(chamar(`${API}/api/repositorio`, 'tk-bloqueado', 'veiculos', 'listar'))).toEqual({ status: 403, corpo: { erro: MENSAGEM_REGRAMAIS_BLOQUEADO, motivo: 'bloqueado' } });
    expect(await corpo(pedir(`${API}/api/regramais/entrada`, 'tk-sem-aba'))).toEqual({ status: 403, corpo: { erro: MENSAGEM_REGRAMAIS_SEM_ABA, motivo: 'sem-aba' } });
    // o admin do Regra+ não é barrado por isso
    expect((await corpo(pedir(`${API}/api/regramais/entrada`, 'tk-admin'))).corpo?.papel).toBe('adm');
  });

  it('sem vínculo', async () => {
    const { pedir, chamar } = await montar();
    expect(await corpo(pedir(`${API}/api/regramais/entrada`, 'tk-sem-vinculo'))).toEqual({
      status: 404,
      corpo: { erro: MENSAGEM_REGRAMAIS_SEM_VINCULO, motivo: 'sem-vinculo', plataforma: false },
    });
    expect(await corpo(chamar(`${API}/api/repositorio`, 'tk-sem-vinculo', 'veiculos', 'listar'))).toEqual({
      status: 404,
      corpo: { erro: MENSAGEM_REGRAMAIS_SEM_VINCULO, motivo: 'sem-vinculo' },
    });
    // a administradora sem loja ligada fica sabendo que é da plataforma (a tela leva aos vínculos)
    expect((await corpo(pedir(`${API}/api/regramais/entrada`, 'tk-plataforma'))).corpo).toEqual({ erro: MENSAGEM_REGRAMAIS_SEM_VINCULO, motivo: 'sem-vinculo', plataforma: true });
  });

  it('origem estranha, Bearer nas sessões e na plataforma, CORS', async () => {
    const { pedir, chamar } = await montar();
    expect(await corpo(pedir(`${API}/api/regramais/entrada`, 'tk-dono', { cabecalhos: { Origin: 'https://estranho.test' } }))).toEqual({
      status: 403,
      corpo: { erro: 'Pedido inválido ao sistema.' },
    });
    for (const caminho of ['/api/sessao', '/api/sessao/adm', '/regra3/api/plataforma/buffets']) {
      expect(await corpo(pedir(`${API}${caminho}`, 'tk-dono')), caminho).toEqual({ status: 400, corpo: { erro: 'Pedido inválido ao sistema.' } });
    }
    // da origem do Regra+: a resposta leva o cabeçalho do CORS, sem credenciais
    const r = await chamar(`${API}/api/repositorio`, 'tk-dono', 'veiculos', 'listar', [], { Origin: ORIGEM });
    expect(r.status).toBe(200);
    expect(r.headers.get('access-control-allow-origin')).toBe(ORIGEM);
    expect(r.headers.get('access-control-allow-credentials')).toBeNull();
    const preflight = await pedir(`${API}/api/repositorio`, undefined, {
      method: 'OPTIONS',
      cabecalhos: { Origin: ORIGEM, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' },
    });
    expect(preflight.status).toBeLessThan(300);
    expect(preflight.headers.get('access-control-allow-origin')).toBe(ORIGEM);
    expect(preflight.headers.get('access-control-allow-headers')?.toLowerCase()).toContain('authorization');
    expect(preflight.headers.get('access-control-allow-headers')?.toLowerCase()).toContain('x-sessao-da-aba');
    expect(preflight.headers.get('access-control-allow-methods')).toContain('DELETE');
    expect(preflight.headers.get('access-control-allow-credentials')).toBeNull();
    // de outra origem: sem a liberação
    const outra = await pedir(`${API}/api/repositorio`, undefined, { method: 'OPTIONS', cabecalhos: { Origin: 'https://estranho.test', 'Access-Control-Request-Method': 'POST' } });
    expect(outra.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('vínculos só para a administradora', async () => {
    const { pedir, vinculos } = await montar();
    const lista = await corpo(pedir(`${API}/api/regramais/vinculos`, 'tk-plataforma'));
    expect(lista.status).toBe(200);
    expect(lista.corpo?.vinculos).toEqual([
      { donoId: 'd1', buffetId: LOJA_A },
      { donoId: 'd8', buffetId: PARADA },
    ]);
    expect(lista.corpo?.lojas).toEqual([
      { id: REGRA_3, nome: 'Regra 3', endereco: `${VITRINE}/regra3` },
      { id: LOJA_A, nome: 'Loja A', endereco: `${VITRINE}/fulano` },
      { id: LOJA_B, nome: 'Loja B', endereco: `${VITRINE}/outro` },
      { id: PARADA, nome: 'Parada', endereco: `${VITRINE}/parado` },
    ]);
    const ligar = (dono: string, buffetId: string, token = 'tk-plataforma') => pedir(`${API}/api/regramais/vinculos/${dono}`, token, { method: 'PUT', body: JSON.stringify({ buffetId }) });
    expect((await ligar('d2', LOJA_B)).status).toBe(204);
    expect(await vinculos.lojaDoDono('d2')).toBe(LOJA_B);
    expect(await corpo(ligar('d3', LOJA_A))).toEqual({ status: 400, corpo: { erro: MENSAGEM_LOJA_JA_LIGADA } });
    expect((await pedir(`${API}/api/regramais/vinculos/d2`, 'tk-plataforma', { method: 'DELETE' })).status).toBe(204);
    expect(await vinculos.lojaDoDono('d2')).toBeUndefined();
    // o dono comum: recusado
    const recusa = { status: 403, corpo: { erro: 'Pedido inválido ao sistema.' } };
    expect(await corpo(pedir(`${API}/api/regramais/vinculos`, 'tk-dono'))).toEqual(recusa);
    expect(await corpo(ligar('d1', LOJA_B, 'tk-dono'))).toEqual(recusa);
    expect(await corpo(pedir(`${API}/api/regramais/vinculos/d1`, 'tk-dono', { method: 'DELETE' }))).toEqual(recusa);
    expect(await vinculos.lojaDoDono('d1')).toBe(LOJA_A);
    // sem o token: não entra
    expect((await pedir(`${API}/fulano/api/regramais/vinculos`, undefined)).status).toBe(401);
  });

  it('a Loja de Testes: ligada ao Regra 3, com a opção, só a administradora entra', async () => {
    const { pedir, vinculos } = await montar({ regra3SoDaPlataforma: true });
    await vinculos.ligar('d3', REGRA_3);
    expect(await corpo(pedir(`${API}/api/regramais/entrada`, 'tk-r3-editor'))).toEqual({ status: 403, corpo: { erro: MENSAGEM_REGRAMAIS_SEM_ABA, motivo: 'sem-aba' } });
    expect(await corpo(pedir(`${API}/api/regramais/entrada`, 'tk-r3-plataforma'))).toEqual({
      status: 200,
      corpo: { loja: { id: REGRA_3, nome: 'Regra 3', endereco: `${VITRINE}/regra3` }, papel: 'adm', plataforma: true },
    });
    // sem a opção, a equipe do dono entra no Regra 3 como em qualquer loja
    const semOpcao = await montar();
    await semOpcao.vinculos.ligar('d3', REGRA_3);
    expect((await corpo(semOpcao.pedir(`${API}/api/regramais/entrada`, 'tk-r3-editor'))).status).toBe(200);
  });

  it('o admin do Regra+ (fora da lista da mão) é da plataforma: vínculos, entrada e Loja de Testes', async () => {
    const { pedir, vinculos } = await montar({ regra3SoDaPlataforma: true });
    expect((await corpo(pedir(`${API}/api/regramais/vinculos`, 'tk-admin'))).status).toBe(200);
    const ligar = (dono: string, buffetId: string, token: string) => pedir(`${API}/api/regramais/vinculos/${dono}`, token, { method: 'PUT', body: JSON.stringify({ buffetId }) });
    expect((await ligar('d2', LOJA_B, 'tk-admin')).status).toBe(204);
    expect(await vinculos.lojaDoDono('d2')).toBe(LOJA_B);
    expect((await pedir(`${API}/api/regramais/vinculos/d2`, 'tk-admin', { method: 'DELETE' })).status).toBe(204);
    expect(await vinculos.lojaDoDono('d2')).toBeUndefined();
    // a entrada, com loja ligada e sem vínculo, diz plataforma: true
    expect((await corpo(pedir(`${API}/api/regramais/entrada`, 'tk-admin'))).corpo?.plataforma).toBe(true);
    expect(await corpo(pedir(`${API}/api/regramais/entrada`, 'tk-admin-sem-vinculo'))).toEqual({
      status: 404,
      corpo: { erro: MENSAGEM_REGRAMAIS_SEM_VINCULO, motivo: 'sem-vinculo', plataforma: true },
    });
    // a Loja de Testes com a opção: o admin entra; a equipe do dono, não
    await vinculos.ligar('d3', REGRA_3);
    expect((await corpo(pedir(`${API}/api/regramais/entrada`, 'tk-admin-r3'))).status).toBe(200);
    expect((await corpo(pedir(`${API}/api/regramais/entrada`, 'tk-r3-editor'))).status).toBe(403);
    // o dono e o editor comuns seguem recusados nos vínculos
    expect((await pedir(`${API}/api/regramais/vinculos`, 'tk-editor')).status).toBe(403);
    expect((await pedir(`${API}/api/regramais/vinculos`, 'tk-dono')).status).toBe(403);
  });

  it('sem o domínio principal configurado, o endereço da vitrine sai da origem do pedido', async () => {
    const { pedir } = await montar({ configuracao: configuracaoDosEnderecos({ NODE_ENV: 'production' }) });
    expect(((await corpo(pedir(`${API}/api/regramais/entrada`, 'tk-dono'))).corpo?.loja as { endereco: string }).endereco).toBe(`${API}/fulano`);
  });
});
