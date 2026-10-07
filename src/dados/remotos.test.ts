import { describe, expect, it } from 'vitest';
import { criarApp } from '../../server/app';
import { criarArmazenamento } from '../../server/armazenamento';
import type { NovoPedido } from '@/dominio/pedidos';
import { CHAVE_DA_MIGRACAO, dadosAntigosDoNavegador } from './migracao';
import { criarRepositoriosRemotos, enviarDadosAntigos, versaoDoServidor, type Buscar } from './remotos';
import { ErroDeAcesso } from './repositorios';

/** O app inteiro do servidor, em memória: o "fetch" das telas vai direto para ele. */
function servidor() {
  const app = criarApp(criarArmazenamento());
  const buscar: Buscar = async (endereco, opcoes) => app.request(endereco, opcoes);
  return { repos: criarRepositoriosRemotos('/api', buscar), buscar };
}

const novoPedido = (contaId: string, produtoId = 'beef-wellington'): NovoPedido => ({
  contaId,
  itens: [{ produtoId, nome: 'Item', modo: 'unidades', quantidade: 1, precoAplicado: 100, valor: 100 }],
  subtotal: 100,
  total: 100,
  formaDePagamento: 'pix',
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
    expect([p1.numero, p2.numero]).toEqual([1, 2]);
    await repos.pedidos.apagar(p2.id);
    expect((await repos.pedidos.criar(novoPedido(conta.id))).numero).toBe(3);
    expect((await repos.pedidos.daConta(conta.id)).map((p) => p.numero)).toEqual([3, 1]);
    expect(await repos.pedidos.obter('nao-existe')).toBeUndefined();
    await expect(repos.contas.entrar('ana@ex.com', 'segredo1')).resolves.toMatchObject({ id: conta.id });
  });

  it('produto esgotado: o servidor recusa com a mesma mensagem, como ErroDeAcesso', async () => {
    const { repos } = servidor();
    const beef = (await repos.produtos.listar()).find((p) => p.id === 'beef-wellington')!;
    await repos.produtos.salvar({ ...beef, ativo: false });
    const falha = await repos.pedidos.criar(novoPedido('c1')).catch((e: unknown) => e);
    expect(falha).toBeInstanceOf(ErroDeAcesso);
    expect((falha as Error).message).toBe('Alguns itens esgotaram. Confira a sacola.');
    expect(await repos.pedidos.listar()).toEqual([]);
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

  it('argumento opcional vazio continua vazio do outro lado (compras.removerOrigem sem unidade)', async () => {
    const { repos } = servidor();
    await repos.compras.adicionar({ nome: 'Farinha', unidade: 'kg', quantidade: 2 }, 'producao-1');
    const [item] = await repos.compras.listar();
    expect(Object.keys(await repos.compras.faltas())).toEqual(['producao-1']);
    await repos.compras.removerOrigem(item.chave, 'producao-1');
    expect(await repos.compras.faltas()).toEqual({});
  });

  it('migração pelo cliente não troca o que o servidor já tem', async () => {
    const { repos, buscar } = servidor();
    await repos.configuracao.salvar({ chavePix: 'do-servidor', whatsapp: '' });
    const importadas = await enviarDadosAntigos(
      { 'encomendas:configuracao': JSON.stringify({ chavePix: 'antiga', whatsapp: '' }), 'encomendas:ultimo-numero': '41' },
      '/api',
      buscar,
    );
    expect(importadas).toEqual(['encomendas:ultimo-numero']);
    expect((await repos.configuracao.obter()).chavePix).toBe('do-servidor');
    expect((await repos.pedidos.criar(novoPedido('c1', 'torta-mousse-de-alho-poro'))).numero).toBe(42);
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
