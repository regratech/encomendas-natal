import { describe, expect, it } from 'vitest';
import { criarAppDeTeste as criarApp } from '../../testes/autenticacao-falsa';
import { criarArmazenamento } from '../../server/armazenamento';
import {
  MENSAGEM_CONJUNTO_DESCONHECIDO,
  MENSAGEM_CONJUNTO_NAO_ENCONTRADO,
  MENSAGEM_COR_INVALIDA,
  MENSAGEM_NOME_DO_CONJUNTO,
  MENSAGEM_NOME_REPETIDO_DO_CONJUNTO,
  problemasDeContraste,
  resolverConjunto,
} from '@/dominio/identidade-visual';
import { criarRepositoriosRemotos, type Buscar } from './remotos';
import { CHAVE_DOS_CONJUNTOS_PROPRIOS, ErroDeAcesso } from './repositorios';
import { buscarComoAdm } from '../../testes/navegador';

/** O servidor inteiro em memória: as telas falam com ele como no app de verdade. */
function servidor() {
  const armazenamento = criarArmazenamento();
  const app = criarApp(armazenamento);
  const buscar: Buscar = buscarComoAdm(app); // como o administrador (quem pode o quê: server/acessos.test.ts)
  return { repos: criarRepositoriosRemotos('/api', buscar), armazenamento };
}

async function recusa(acao: Promise<unknown>, mensagem: string) {
  const erro = await acao.catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(ErroDeAcesso);
  expect((erro as Error).message).toBe(mensagem);
}

describe('conjuntos de cores próprios guardados no servidor', () => {
  it('criar guarda só o nome e a cor principal; o conjunto vem junto com a identidade e pode ser escolhido e aplicado', async () => {
    const { repos, armazenamento } = servidor();
    const { conjunto, identidade } = await repos.identidade.salvarConjunto({ nome: '  Rosa da Casa ', cor: '#B03060' });
    expect(conjunto).toEqual({ id: expect.any(String) as string, nome: 'Rosa da Casa', cor: '#b03060' });
    // criar não muda o conjunto em uso
    expect(identidade).toEqual({ conjunto: 'ocre', proprios: [conjunto] });
    expect(JSON.parse(armazenamento.getItem(CHAVE_DOS_CONJUNTOS_PROPRIOS)!)).toEqual([conjunto]);

    const aplicada = await repos.identidade.salvar({ conjunto: conjunto.id });
    expect(aplicada).toEqual({ conjunto: conjunto.id, conjuntoDoSistema: 'ocre', proprios: [conjunto] });
    expect(await repos.identidade.obter()).toEqual(aplicada);
    // as cores que as telas usam saem da cor guardada e passam no contraste
    const cores = resolverConjunto(aplicada.conjunto, aplicada.proprios);
    expect(cores.nome).toBe('Rosa da Casa');
    expect(problemasDeContraste(cores)).toEqual([]);
  });

  it('editar troca o nome e a cor do mesmo conjunto; excluir tira da lista', async () => {
    const { repos } = servidor();
    const a = (await repos.identidade.salvarConjunto({ nome: 'Rosa', cor: '#b03060' })).conjunto;
    const b = (await repos.identidade.salvarConjunto({ nome: 'Mar', cor: '#1b5e74' })).conjunto;
    const editado = await repos.identidade.salvarConjunto({ id: a.id, nome: 'Rosa Forte', cor: '#900040' });
    expect(editado.conjunto).toEqual({ id: a.id, nome: 'Rosa Forte', cor: '#900040' });
    expect(editado.identidade.proprios).toEqual([{ id: a.id, nome: 'Rosa Forte', cor: '#900040' }, b]);

    expect(await repos.identidade.removerConjunto(b.id)).toEqual({ conjunto: 'ocre', proprios: [editado.conjunto] });
    expect(await repos.identidade.removerConjunto(a.id)).toEqual({ conjunto: 'ocre' });
  });

  it('excluir o conjunto em uso devolve as telas ao padrão, mantendo o logo', async () => {
    const { repos } = servidor();
    const { conjunto } = await repos.identidade.salvarConjunto({ nome: 'Rosa', cor: '#b03060' });
    const comLogo = await repos.identidade.salvar({ conjunto: conjunto.id, logo: `data:image/png;base64,${'A'.repeat(40)}` });
    expect(comLogo.conjunto).toBe(conjunto.id);
    expect(await repos.identidade.removerConjunto(conjunto.id)).toEqual({ conjunto: 'ocre', conjuntoDoSistema: 'ocre', logo: comLogo.logo });
  });

  it('o servidor recusa conjunto inválido: sem nome, nome repetido, cor que não é HEX, edição ou exclusão de conjunto que não existe', async () => {
    const { repos, armazenamento } = servidor();
    await recusa(repos.identidade.salvarConjunto({ nome: '', cor: '#b03060' }), MENSAGEM_NOME_DO_CONJUNTO);
    await recusa(repos.identidade.salvarConjunto({ nome: 'Vinho', cor: '#b03060' }), MENSAGEM_NOME_REPETIDO_DO_CONJUNTO);
    await recusa(repos.identidade.salvarConjunto({ nome: 'Rosa', cor: 'rosa' }), MENSAGEM_COR_INVALIDA);
    await recusa(repos.identidade.salvarConjunto({ nome: 'Rosa', cor: '#b0306' }), MENSAGEM_COR_INVALIDA);
    await recusa(repos.identidade.salvarConjunto({ nome: 'Rosa', cor: 'javascript:alert(1)' }), MENSAGEM_COR_INVALIDA);
    await recusa(repos.identidade.salvarConjunto({ id: 'nao-existe', nome: 'Rosa', cor: '#b03060' }), MENSAGEM_CONJUNTO_NAO_ENCONTRADO);
    await recusa(repos.identidade.removerConjunto('nao-existe'), MENSAGEM_CONJUNTO_NAO_ENCONTRADO);
    await recusa(repos.identidade.removerConjunto('vinho'), MENSAGEM_CONJUNTO_NAO_ENCONTRADO); // conjunto pronto não se exclui
    expect(armazenamento.getItem(CHAVE_DOS_CONJUNTOS_PROPRIOS)).toBeNull();

    await repos.identidade.salvarConjunto({ nome: 'Rosa', cor: '#b03060' });
    await recusa(repos.identidade.salvarConjunto({ nome: 'rosa', cor: '#1b5e74' }), MENSAGEM_NOME_REPETIDO_DO_CONJUNTO);
    // a identidade só aceita um conjunto pronto ou um próprio guardado
    await recusa(repos.identidade.salvar({ conjunto: 'inventado' }), MENSAGEM_CONJUNTO_DESCONHECIDO);
    expect((await repos.identidade.obter()).conjunto).toBe('ocre');
  });

  it('uma cor clara demais é aceita: o que fica guardado é a cor escolhida, e as cores usadas são as ajustadas, legíveis', async () => {
    const { repos } = servidor();
    const { conjunto, identidade } = await repos.identidade.salvarConjunto({ nome: 'Amarelo', cor: '#ffe600' });
    expect(conjunto.cor).toBe('#ffe600');
    expect(problemasDeContraste(resolverConjunto(conjunto.id, identidade.proprios))).toEqual([]);
  });

  it('lista estragada no armazenamento não quebra: os conjuntos mal formados ficam de fora e o id apagado volta ao padrão', async () => {
    const { repos, armazenamento } = servidor();
    armazenamento.setItem(CHAVE_DOS_CONJUNTOS_PROPRIOS, JSON.stringify([{ id: 'ok', nome: 'Bom', cor: '#336699' }, { id: 'ruim', nome: 'Ruim', cor: 'url(x)' }]));
    armazenamento.setItem('encomendas:identidade-visual', JSON.stringify({ conjunto: 'ruim' }));
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'ocre', proprios: [{ id: 'ok', nome: 'Bom', cor: '#336699' }] });
  });
});
