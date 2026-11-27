/**
 * A venda por peso no servidor (pedido da dona de 26/11/2026), pela API como um navegador de verdade: o pedido novo
 * traz `pesoEscolhido`; o servidor refaz o item e o preço (o do kg digitado × o peso) e recusa, como produto indisponível,
 * o peso que o produto não oferece, o peso num produto por unidade, o produto por peso sem peso e o sem preço digitado.
 */
import { describe, expect, it } from 'vitest';
import type { Conta } from '@/dados/repositorios';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import type { Endereco } from '@/dominio/contas';
import { montarItem, type Pedido } from '@/dominio/pedidos';
import type { Embalagem, Produto } from '@/dominio/produtos';
import { linhaValeParaOProduto, type LinhaDaSacola } from '@/cliente/sacola';
import { criarAppDeTeste } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarArmazenamento } from './armazenamento';

const RETIRADA: Endereco = { cep: '01310-100', logradouro: 'Avenida Paulista', numero: '1000', complemento: '', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' };
const [POR_PESO, POR_UNIDADE, SEM_PRECO] = PRODUTOS_DA_PLANILHA;

const pedido = (itens: Record<string, unknown>[]) => ({
  contaId: 'qualquer',
  itens,
  subtotal: 0.01,
  total: 0.01,
  formaDePagamento: 'a-combinar',
  situacaoDoPagamento: 'Aguardando pagamento',
  situacaoDaEntrega: 'A preparar',
  dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  entrega: { tipo: 'retirada' },
  responsavelPelaRetirada: { nome: 'Ana Souza', contato: '(11) 98765-4321' },
});
const item = (produto: Produto, extra: Record<string, unknown> = {}) => ({ produtoId: produto.id, nome: produto.nome, modo: 'unidades', quantidade: 1, precoAplicado: 0.01, valor: 0.01, ...extra });

async function cenario() {
  const app = criarAppDeTeste(criarArmazenamento());
  const adm = navegador(app);
  await adm.entrarComoAdm();
  const repos = criarRepositoriosRemotos('/api', adm.buscar);
  await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), retirada: RETIRADA });
  const base = { modoDePreco: 'informado' as const, precoInformado: 288, disponibilidade: 'a-venda' as const, ativo: true };
  // por peso: 500 g, 1 kg e 2 kg (sem 1,5 kg); preço do kg digitado
  await repos.produtos.salvar({ ...POR_PESO, ...base, vendaPorPeso: { pesos: [500, 1000, 2000] } });
  await repos.produtos.salvar({ ...POR_UNIDADE, ...base, precoInformado: 40 });
  // por peso, mas com a receita calculada (sem preço digitado): não tem preço
  await repos.produtos.salvar({ ...SEM_PRECO, ...base, modoDePreco: 'calculado', precoInformado: undefined, vendaPorPeso: { pesos: [1000] } });
  const ana = navegador(app);
  ((await (await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' })).json()) as { cliente: Conta }).cliente;
  return { app, ana, repos };
}

const recusado = async (resposta: Response) => {
  expect(resposta.status).toBe(409);
  expect(await resposta.json()).toMatchObject({ foraDeVenda: true });
};

describe('venda por peso no servidor (26/11/2026)', () => {
  it('2 × 1 kg grava o preço do servidor (kg digitado × peso), mesmo se o cliente mandar outro', async () => {
    const { ana, repos } = await cenario();
    const feito = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido([item(POR_PESO, { quantidade: 2, pesoEscolhido: 1000, precoAplicado: 0.01, valor: 0.02 })])));
    expect(feito.itens[0]).toMatchObject({ produtoId: POR_PESO.id, modo: 'unidades', quantidade: 2, pesoEscolhido: 1000, precoAplicado: 288, valor: 576 });
    expect(feito.subtotal).toBe(576);
    expect((await repos.pedidos.obter(feito.id))?.itens[0]).toMatchObject({ pesoEscolhido: 1000, precoAplicado: 288, valor: 576 });
  });

  it('500 g custa a metade do kg; o modo "pessoas" mandado com peso vira unidades', async () => {
    const { ana } = await cenario();
    const feito = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido([item(POR_PESO, { modo: 'pessoas', quantidade: 3, pesoEscolhido: 500 })])));
    expect(feito.itens[0]).toMatchObject({ modo: 'unidades', quantidade: 3, pesoEscolhido: 500, precoAplicado: 144, valor: 432 });
  });

  it('peso que o produto não oferece (1,5 kg, 700 g, texto, zero) é recusado como produto indisponível e nada é gravado', async () => {
    const { ana, repos } = await cenario();
    for (const peso of [1500, 700, '1000', 0, -500, null]) await recusado(await ana.chamar('pedidos', 'criar', pedido([item(POR_PESO, { pesoEscolhido: peso })])));
    expect(await repos.pedidos.listar()).toHaveLength(0);
  });

  it('produto por unidade com peso é recusado; sem peso, igual a hoje', async () => {
    const { ana, repos } = await cenario();
    await recusado(await ana.chamar('pedidos', 'criar', pedido([item(POR_UNIDADE, { pesoEscolhido: 1000 })])));
    expect(await repos.pedidos.listar()).toHaveLength(0);
    const feito = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido([item(POR_UNIDADE, { quantidade: 2 })])));
    expect(feito.itens[0]).toMatchObject({ modo: 'unidades', quantidade: 2, precoAplicado: 40, valor: 80 });
    expect(feito.itens[0]).not.toHaveProperty('pesoEscolhido');
  });

  it('produto por peso sem peso é recusado (não cobra o kg por unidade)', async () => {
    const { ana, repos } = await cenario();
    await recusado(await ana.chamar('pedidos', 'criar', pedido([item(POR_PESO, { quantidade: 2 })])));
    expect(await repos.pedidos.listar()).toHaveLength(0);
  });

  it('produto por peso sem preço digitado válido é recusado', async () => {
    const { ana, repos } = await cenario();
    await recusado(await ana.chamar('pedidos', 'criar', pedido([item(SEM_PRECO, { pesoEscolhido: 1000 })])));
    expect(await repos.pedidos.listar()).toHaveLength(0);
  });

  it('um item ruim no meio recusa o pedido todo', async () => {
    const { ana, repos } = await cenario();
    await recusado(await ana.chamar('pedidos', 'criar', pedido([item(POR_UNIDADE), item(POR_PESO, { pesoEscolhido: 1500 })])));
    expect(await repos.pedidos.listar()).toHaveLength(0);
  });

  // revisão final (27/11/2026): a projeção da vitrine (`produtoDaVitrine`) deixava `vendaPorPeso` de fora, e fora do ADM
  // o produto por peso aparecia "/ un." e o pedido voltava 409
  it('produtos.listar leva o "Por peso" e o preço do kg ao visitante sem conta e ao cliente com conta', async () => {
    const { app, ana } = await cenario();
    const visitante = navegador(app);
    for (const quem of [visitante, ana]) {
      const lista = await resultado<Produto[]>(quem.chamar('produtos', 'listar'));
      const porPeso = lista.find((p) => p.id === POR_PESO.id)!;
      expect(porPeso).toMatchObject({ vendaPorPeso: { pesos: [500, 1000, 2000] }, modoDePreco: 'informado', precoInformado: 288 });
      expect(lista.find((p) => p.id === POR_UNIDADE.id)).not.toHaveProperty('vendaPorPeso');
    }
  });

  it('a compra inteira pelo servidor: lista, monta o item como a sacola e grava 2 × 1 kg', async () => {
    const { ana } = await cenario();
    const lista = await resultado<Produto[]>(ana.chamar('produtos', 'listar'));
    const embalagens = await resultado<Embalagem[]>(ana.chamar('embalagens', 'listar'));
    const linha: LinhaDaSacola = { produtoId: POR_PESO.id, modo: 'unidades', quantidade: 2, pesoEscolhido: 1000 };
    const p = lista.find((x) => x.id === linha.produtoId)!;
    // a sacola só monta a linha que combina com o produto que a loja recebeu
    expect(linhaValeParaOProduto(linha, p)).toBe(true);
    const montado = montarItem(p, embalagens.find((e) => e.id === p.embalagemId), linha.modo, linha.quantidade, linha.pesoEscolhido);
    expect(montado).toMatchObject({ precoAplicado: 288, valor: 576 });
    const feito = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido([{ ...montado }])));
    expect(feito.itens[0]).toMatchObject({ produtoId: POR_PESO.id, quantidade: 2, pesoEscolhido: 1000, precoAplicado: 288, valor: 576 });
    expect(feito.subtotal).toBe(576);
  });
});
