import { describe, expect, it } from 'vitest';
import { criarAppDeTeste as criarApp } from '../../testes/autenticacao-falsa';
import { criarArmazenamento } from '../../server/armazenamento';
import { origemDoProduto } from '@/dominio/compras';
import type { NovoPedido } from '@/dominio/pedidos';
import { CHAVE_DA_MIGRACAO, dadosAntigosDoNavegador } from './migracao';
import { criarRepositoriosRemotos, enviarDadosAntigos, versaoDoServidor, type Buscar } from './remotos';
import { ErroDeAcesso, ErroForaDeVenda } from './repositorios';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';
import { buscarComoAdm } from '../../testes/navegador';

/** O app inteiro do servidor, em memória: o "fetch" das telas vai direto para ele. */
function servidor() {
  const app = criarApp(criarArmazenamento());
  const buscar: Buscar = buscarComoAdm(app); // como o administrador (quem pode o quê: server/acessos.test.ts)
  return { repos: criarRepositoriosRemotos('/api', buscar), buscar };
}

const novoPedido = (contaId: string, produtoId = 'beef-wellington'): NovoPedido => ({
  contaId,
  itens: [{ produtoId, nome: 'Item', modo: 'unidades', quantidade: 1, precoAplicado: 100, valor: 100 }],
  subtotal: 100,
  total: 100,
  formaDePagamento: 'pix',
  comprovante: COMPROVANTE_DE_TESTE,
  situacaoDoPagamento: 'Aguardando pagamento',
  situacaoDaEntrega: 'A preparar',
  dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
});

describe('repositórios remotos (servidor local)', () => {
  it('cria pedidos com número que nunca repete, mesmo depois de apagar', async () => {
    const { repos } = servidor();
    const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    const p1 = await repos.pedidos.criar(novoPedido(conta.id));
    const p2 = await repos.pedidos.criar(novoPedido(conta.id));
    expect([p1.numero, p2.numero]).toEqual([5400, 5401]);
    await repos.pedidos.apagar(p2.id);
    expect((await repos.pedidos.criar(novoPedido(conta.id))).numero).toBe(5402);
    expect((await repos.pedidos.daConta(conta.id)).map((p) => p.numero)).toEqual([5402, 5400]);
    expect(await repos.pedidos.obter('nao-existe')).toBeUndefined();
    await expect(repos.contas.entrar('ana@ex.com', 'segredo1')).resolves.toMatchObject({ id: conta.id });
  });

  it('produto esgotado ou fora do catálogo: o servidor recusa como ErroForaDeVenda (não como erro de acesso)', async () => {
    const { repos } = servidor();
    const beef = (await repos.produtos.listar()).find((p) => p.id === 'beef-wellington')!;
    await repos.produtos.salvar({ ...beef, ativo: false });
    for (const produtoId of ['beef-wellington', 'nao-existe']) {
      const falha = await repos.pedidos.criar(novoPedido('c1', produtoId)).catch((e: unknown) => e);
      expect(falha).toBeInstanceOf(ErroForaDeVenda);
      expect(falha).not.toBeInstanceOf(ErroDeAcesso);
      expect((falha as Error).message).toBe('Este produto não está mais à venda.');
    }
    expect(await repos.pedidos.listar()).toEqual([]);
    // o erro de acesso continua chegando como tal
    await expect(repos.contas.entrar('ninguem@ex.com', 'x')).rejects.toBeInstanceOf(ErroDeAcesso);
  });

  it('o que um navegador grava, o outro lê (mesmo servidor), e a versão muda', async () => {
    const { buscar } = servidor();
    const adm = criarRepositoriosRemotos('/api', buscar);
    const loja = criarRepositoriosRemotos('/api', buscar);
    const antes = await versaoDoServidor('/api', buscar);
    await adm.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678', enderecoRetirada: '' });
    expect((await loja.configuracao.obter()).chavePix).toBe('pix@buffet.com');
    expect(await versaoDoServidor('/api', buscar)).toBeGreaterThan(antes);
  });

  it('argumento opcional vazio continua vazio do outro lado (compras.removerOrigem sem unidade tira todas as unidades)', async () => {
    const { repos } = servidor();
    const bolo = origemDoProduto('bolo');
    await repos.compras.adicionar({ nome: 'Farinha', unidade: 'kg', quantidade: 2 }, bolo);
    await repos.compras.adicionar({ nome: 'Farinha', unidade: 'g', quantidade: 300 }, bolo);
    expect(await repos.compras.faltas()).toEqual({ [bolo]: ['farinha|kg', 'farinha|g'] });

    // com a unidade: só a linha dela sai
    await repos.compras.removerOrigem('farinha', bolo, 'g');
    expect(await repos.compras.faltas()).toEqual({ [bolo]: ['farinha|kg'] });
    await repos.compras.adicionar({ nome: 'Farinha', unidade: 'g', quantidade: 300 }, bolo);

    // sem a unidade (undefined, que não pode virar null no caminho): saem as duas linhas do ingrediente nessa origem
    await repos.compras.removerOrigem('farinha', bolo, undefined);
    expect(await repos.compras.faltas()).toEqual({});
    expect(await repos.compras.listar()).toEqual([]);
  });

  it('todos os métodos de compras funcionam pelo servidor: comprar, desfazer a compra e remover', async () => {
    const { repos } = servidor();
    const bolo = origemDoProduto('bolo');
    await repos.compras.adicionar({ nome: 'Ovos', unidade: 'un', quantidade: 6 }, bolo);
    await repos.compras.comprar('ovos');
    expect(await repos.compras.listar()).toEqual([
      { chave: 'ovos', nome: 'Ovos', partes: [{ origem: bolo, unidade: 'un', quantidade: 6, comprada: 6 }], antesDaCompra: [{ origem: bolo, unidade: 'un' }] },
    ]);

    await repos.compras.desfazerCompra('ovos');
    expect(await repos.compras.listar()).toEqual([{ chave: 'ovos', nome: 'Ovos', partes: [{ origem: bolo, unidade: 'un', quantidade: 6 }] }]);
    expect(await repos.compras.faltas()).toEqual({ [bolo]: ['ovos|un'] });
    await expect(repos.compras.desfazerCompra('nao-existe')).resolves.toBeUndefined();

    await repos.compras.remover('ovos');
    expect(await repos.compras.listar()).toEqual([]);
    expect(await repos.compras.faltas()).toEqual({});
  });

  it('apagar dos concluídos (um item ou todos) tira o comprado e desmarca a falta só do que saiu; o pendente fica', async () => {
    const { repos } = servidor();
    const bolo = origemDoProduto('bolo');
    const torta = origemDoProduto('torta');
    await repos.compras.adicionar({ nome: 'Ovos', unidade: 'un', quantidade: 6 }, bolo);
    await repos.compras.comprar('ovos');
    await repos.compras.adicionar({ nome: 'Ovos', unidade: 'un', quantidade: 4 }, torta);
    await repos.compras.adicionar({ nome: 'Leite', unidade: 'L', quantidade: 2 }, bolo);
    await repos.compras.comprar('leite');
    await repos.compras.adicionar({ nome: 'Sal', unidade: 'g', quantidade: 10 }, bolo);

    await repos.compras.apagarComprado('ovos');
    expect((await repos.compras.listar()).find((i) => i.chave === 'ovos')!.partes).toEqual([{ origem: torta, unidade: 'un', quantidade: 4 }]);
    expect(await repos.compras.faltas()).toEqual({ [bolo]: ['leite|l', 'sal|g'], [torta]: ['ovos|un'] });

    await repos.compras.limparComprados();
    expect((await repos.compras.listar()).map((i) => i.chave)).toEqual(['ovos', 'sal']);
    expect(await repos.compras.faltas()).toEqual({ [bolo]: ['sal|g'], [torta]: ['ovos|un'] });
    await expect(repos.compras.apagarComprado('nao-existe')).resolves.toBeUndefined();
  });

  it('migração pelo cliente não troca o que o servidor já tem', async () => {
    const { repos, buscar } = servidor();
    await repos.configuracao.salvar({ chavePix: 'do-servidor', whatsapp: '' });
    const importadas = await enviarDadosAntigos(
      { 'encomendas:configuracao': JSON.stringify({ chavePix: 'antiga', whatsapp: '' }), 'encomendas:ultimo-numero': '5441' },
      '/api',
      buscar,
    );
    expect(importadas).toEqual(['encomendas:ultimo-numero']);
    expect((await repos.configuracao.obter()).chavePix).toBe('do-servidor');
    expect((await repos.pedidos.criar(novoPedido('c1', 'torta-mousse-de-alho-poro'))).numero).toBe(5442);
  });

  it('do navegador saem só os dados (sem sessão, sacola nem menu), e só uma vez', () => {
    const navegador = criarArmazenamento();
    for (const chave of ['encomendas:pedidos', 'encomendas:sacola', 'encomendas:sessao-cliente', 'encomendas:menu-recolhido', 'outro-app']) navegador.setItem(chave, '[]');
    expect(Object.keys(dadosAntigosDoNavegador(navegador))).toEqual(['encomendas:pedidos']);
    navegador.setItem(CHAVE_DA_MIGRACAO, 'feito');
    expect(dadosAntigosDoNavegador(navegador)).toEqual({});
  });

  it('sem conexão: mensagem clara', async () => {
    const repos = criarRepositoriosRemotos('/api', () => Promise.reject(new TypeError('failed to fetch')));
    await expect(repos.produtos.listar()).rejects.toThrow('Sem conexão com o sistema.');
  });
});
