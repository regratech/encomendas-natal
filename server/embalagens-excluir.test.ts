/**
 * Excluir uma embalagem na loja (pedido da dona de 16/11/2026, como já fazia a biblioteca), pela API em memória: só o
 * administrador da loja; a embalagem que algum produto da loja usa é recusada no servidor; a imagem sai junto; a outra
 * loja (com os mesmos ids) não muda.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import { MENSAGEM_EMBALAGEM_EM_USO_NA_LOJA, MENSAGEM_EMBALAGEM_NAO_ENCONTRADA } from '@/dados/repositorios';
import { criarAcessoNoBuffet, criarAppDeTeste, criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarApp, MENSAGEM_ENTRE_DE_NOVO, MENSAGEM_SEM_PERMISSAO } from './app';
import { criarArmazenamento } from './armazenamento';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarMembrosNaMemoria } from './membros';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const CAIXA = { id: 'caixa', nome: 'Caixa kraft', custo: 3, imagem: PNG };

async function status(resposta: Promise<Response>) {
  const r = await resposta;
  return { status: r.status, corpo: (await r.json()) as { erro?: string } };
}

describe('embalagens.excluir na loja', () => {
  it('o administrador exclui a embalagem dele: a lista e a imagem saem; a que não existe é recusada', async () => {
    const armazenamento = criarArmazenamento();
    const adm = navegador(criarAppDeTeste(armazenamento));
    await adm.entrarComoAdm();
    const repos = criarRepositoriosRemotos('/api', adm.buscar);
    await repos.embalagens.salvar(CAIXA);
    expect((await adm.buscar('/api/midia/embalagem/caixa')).status).toBe(200);

    await repos.embalagens.excluir('caixa');
    expect((await repos.embalagens.listar()).some((e) => e.id === 'caixa')).toBe(false);
    expect(armazenamento.getItem('encomendas:embalagem-imagem:caixa')).toBeNull();
    expect((await adm.buscar('/api/midia/embalagem/caixa')).status).toBe(404);
    // as outras ficam
    expect((await repos.embalagens.listar()).map((e) => e.id)).toEqual(['embalagem-da-planilha']);

    await expect(repos.embalagens.excluir('caixa')).rejects.toThrow(MENSAGEM_EMBALAGEM_NAO_ENCONTRADA);
  });

  it('a embalagem que um produto da loja usa é recusada no servidor, sem gravar; trocada a do produto, sai', async () => {
    const armazenamento = criarArmazenamento();
    const adm = navegador(criarAppDeTeste(armazenamento));
    await adm.entrarComoAdm();
    const repos = criarRepositoriosRemotos('/api', adm.buscar);
    await repos.embalagens.salvar(CAIXA);
    const torta = (await repos.produtos.listar()).find((p) => p.id === 'torta-de-limao-com-merengue-tostado-20cm')!;
    await repos.produtos.salvar({ ...torta, embalagemId: 'caixa' });

    const versao = armazenamento.versao();
    expect(await status(adm.chamar('embalagens', 'excluir', 'caixa'))).toEqual({ status: 400, corpo: { erro: MENSAGEM_EMBALAGEM_EM_USO_NA_LOJA, acesso: true } });
    expect(armazenamento.versao()).toBe(versao);
    expect((await repos.embalagens.listar()).some((e) => e.id === 'caixa')).toBe(true);
    expect(armazenamento.getItem('encomendas:embalagem-imagem:caixa')).not.toBeNull();

    await repos.produtos.salvar({ ...torta, embalagemId: '' });
    await repos.embalagens.excluir('caixa');
    expect((await repos.embalagens.listar()).some((e) => e.id === 'caixa')).toBe(false);
  });

  it('quem não entrou, o cliente, a cozinha e o entregador são recusados sem gravar', async () => {
    const armazenamento = criarArmazenamento();
    const app = criarAppDeTeste(armazenamento);
    const adm = navegador(app);
    await adm.entrarComoAdm();
    const repos = criarRepositoriosRemotos('/api', adm.buscar);
    await repos.embalagens.salvar(CAIXA);
    await repos.usuarios.salvar({ nome: 'Rita Cozinha', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha1' });
    await repos.entregadores.salvar({ nome: 'Edu Entregas', telefones: ['(11) 91111-1111'], vinculo: 'particular', login: 'edu@equipe.com', senha: 'entrega1' });

    const anonimo = navegador(app);
    const cliente = navegador(app);
    await cliente.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    const cozinha = navegador(app);
    expect((await cozinha.entrarDaEquipe('rita@equipe.com', 'cozinha1')).status).toBe(200);
    const entregador = navegador(app);
    expect((await entregador.entrarDaEquipe('edu@equipe.com', 'entrega1')).status).toBe(200);

    const versao = armazenamento.versao();
    expect(await status(anonimo.chamar('embalagens', 'excluir', 'caixa'))).toEqual({ status: 401, corpo: { erro: MENSAGEM_ENTRE_DE_NOVO, sessao: true } });
    for (const quem of [cliente, cozinha, entregador]) {
      expect(await status(quem.chamar('embalagens', 'excluir', 'caixa'))).toEqual({ status: 403, corpo: { erro: MENSAGEM_SEM_PERMISSAO, acesso: true } });
    }
    expect(armazenamento.versao()).toBe(versao);
    expect((await repos.embalagens.listar()).some((e) => e.id === 'caixa')).toBe(true);
    expect(armazenamento.getItem('encomendas:embalagem-imagem:caixa')).not.toBeNull();
  });

  it('excluir numa loja não mexe na outra loja com a mesma embalagem (nem na imagem dela)', async () => {
    const OUTRO = '00000000-0000-4000-8000-0000000000b2';
    const catalogo = criarCatalogoNaMemoria([
      { id: REGRA_3, subdominio: 'regra3' },
      { id: OUTRO, subdominio: 'outro' },
    ]);
    const configuracao = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production', BUFFET_PELO_PEDIDO: '1' });
    const fonte = criarFonteSemEstado(criarBancosNaMemoria(), { esperar: async () => undefined, avisar: () => undefined });
    const falsa = criarAutenticacaoFalsa();
    void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
    const membros = criarMembrosNaMemoria();
    await criarAcessoNoBuffet(falsa, membros, OUTRO, { email: ACESSO_ADM.email, senha: ACESSO_ADM.senha });
    const app = criarApp(fonte, { autenticacao: falsa.servico, membros, buffets: { catalogo, configuracao } });
    const noHost = (host: string) => ({ request: (e: string, o?: RequestInit) => app.request(`http://${host}${e}`, o) });

    const a = navegador(noHost('regra3.exemplo.test'));
    const b = navegador(noHost('outro.exemplo.test'));
    expect((await a.entrarComoAdm()).status).toBe(200);
    expect((await b.entrarComoAdm()).status).toBe(200);
    const reposA = criarRepositoriosRemotos('/api', a.buscar);
    const reposB = criarRepositoriosRemotos('/api', b.buscar);
    await reposA.embalagens.salvar(CAIXA);
    await reposB.embalagens.salvar(CAIXA);

    const versaoDeA = await fonte.versao(REGRA_3);
    await resultado(b.chamar('embalagens', 'excluir', 'caixa'));
    expect((await reposB.embalagens.listar()).some((e) => e.id === 'caixa')).toBe(false);
    expect((await b.buscar('/api/midia/embalagem/caixa')).status).toBe(404);
    // a loja A continua com a embalagem e a imagem, e a versão dela não mudou
    expect(await fonte.versao(REGRA_3)).toBe(versaoDeA);
    expect((await reposA.embalagens.listar()).find((e) => e.id === 'caixa')?.imagem).toBe('/api/midia/embalagem/caixa');
    expect((await a.buscar('/api/midia/embalagem/caixa')).status).toBe(200);
  });
});
