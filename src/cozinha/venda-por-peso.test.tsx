import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { abastecer, INSUMOS_DA_BASE, LIMAO, pedidoDeLimao } from '../../testes/cozinha';
import { renderizarApp } from '../../testes/renderizar';
import { ComandaImpressa } from './imprimir-comanda';

/**
 * A cozinha e o item por peso (revisão final de 27/11/2026): a contagem continua em unidades de produção (500 g) e,
 * ao lado, entre parênteses, o que o cliente pediu ("5 × Torta (2 × 1 kg, 1 × 500 g)"). O item por unidade não muda.
 */
const SENHA = 'cozinha1';
const numero = (n: number) => `#${String(n).padStart(4, '0')}`;

async function abrirACozinha() {
  const u = userEvent.setup();
  const repos = criarRepositoriosLocais(localStorage);
  await abastecer(repos, Object.fromEntries(INSUMOS_DA_BASE.map((n) => [n, 5000])));
  const torta = (await repos.produtos.listar()).find((p) => p.id === LIMAO.produtoId)!;
  await repos.produtos.salvar({ ...torta, vendaPorPeso: { pesos: [500, 1000] }, modoDePreco: 'informado', precoInformado: 200 });
  await repos.usuarios.salvar({ nome: 'Cozinha Central', contato: '(11) 91234-5678', login: 'cozinha@equipe.com', perfil: 'cozinha', senha: SENHA });
  const pedido = await pedidoDeLimao(repos, 0, {
    itens: [
      { ...LIMAO, modo: 'unidades', quantidade: 2, pesoEscolhido: 1000, precoAplicado: 200, valor: 400 },
      { ...LIMAO, modo: 'unidades', quantidade: 1, pesoEscolhido: 500, precoAplicado: 100, valor: 100 },
    ],
    subtotal: 500,
    total: 500,
  });
  renderizarApp('/cozinha', { repositorios: repos });
  await u.type(await screen.findByLabelText('E-mail'), 'cozinha@equipe.com');
  await u.type(screen.getByLabelText('Senha'), SENHA);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  return { u, pedido };
}

describe('a cozinha e o item por peso', () => {
  it('o cartão, a comanda aberta e a impressão contam 5 unidades e mostram o pedido "(2 × 1 kg, 1 × 500 g)"', async () => {
    const { u, pedido } = await abrirACozinha();
    const n = numero(pedido.numero);
    const lista = within(await screen.findByRole('list', { name: 'Comandas para fazer' }));
    const cartao = lista.getByRole('button', { name: `Abrir a comanda do pedido ${n}` });
    expect(cartao).toHaveTextContent(`5 × ${LIMAO.nome} (2 × 1 kg, 1 × 500 g)`);

    await u.click(cartao);
    const item = await screen.findByRole('region', { name: LIMAO.nome });
    expect(item).toHaveTextContent('5 unidades (2 × 1 kg, 1 × 500 g)');

    await u.click(await screen.findByRole('button', { name: `Imprimir comanda ${n}` }));
    const janela = within(await screen.findByRole('dialog', { name: `Imprimir comanda ${n}` }));
    expect(janela.getByRole('article', { name: `Comanda impressa do pedido ${n}` })).toHaveTextContent(`5 × ${LIMAO.nome} (2 × 1 kg, 1 × 500 g)`);
  }, 30_000);

  it('na comanda impressa, o item por unidade fica como era (sem parênteses)', () => {
    render(
      <ComandaImpressa
        largura="80"
        comanda={{
          pedidoId: 'p',
          numero: 7,
          cliente: 'Ana',
          situacao: 'em-producao',
          situacaoDaEntrega: 'Em preparação',
          tipo: 'retirada',
          itens: [
            { produtoId: 'a', nome: 'Costela', unidades: 4, pessoas: 0, pesosDoPedido: ['2 × 1 kg'], situacao: 'A Fazer', etapas: [] },
            { produtoId: 'b', nome: 'Beef Wellington', unidades: 2, pessoas: 0, situacao: 'A Fazer', etapas: [] },
          ],
          pronta: false,
        }}
      />,
    );
    const comanda = screen.getByRole('article', { name: 'Comanda impressa do pedido #0007' });
    expect(comanda).toHaveTextContent('4 × Costela (2 × 1 kg)');
    expect(comanda).toHaveTextContent('2 × Beef Wellington');
    expect(comanda.textContent).not.toContain('Beef Wellington (');
  });
});
