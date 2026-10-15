import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { cabeNoCelular } from '../../testes/celular';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';
import { abastecer, INSUMOS_DA_BASE, LIMAO, pedidoDeLimao } from '../../testes/cozinha';
import { abrirNoAdm } from '../../testes/estoque';
import { renderizarApp } from '../../testes/renderizar';

const SENHA = 'celular1';
const numero = (n: number) => `#${String(n).padStart(4, '0')}`;

async function entrarNaEquipe(u: ReturnType<typeof userEvent.setup>, login: string) {
  await u.type(await screen.findByLabelText('E-mail'), login);
  await u.type(screen.getByLabelText('Senha'), SENHA);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

/**
 * Cozinha e Entregador no celular (360 px). A comanda aberta tinha a página mais larga que a tela: a tabela "O que Usa"
 * de cada etapa empurrava as grades de cima (no navegador, 374 px numa tela de 360). Agora a tabela fica numa caixa que
 * não alarga a comanda e rola dentro dela.
 */
describe('cozinha e entregador no celular (360 px)', () => {
  it('ADM › Produção › Cozinha: os cartões das comandas e a comanda aberta cabem na tela', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await abastecer(repos, Object.fromEntries(INSUMOS_DA_BASE.map((n) => [n, 5000])));
    const pedido = await pedidoDeLimao(repos, 2);
    const { u } = await abrirNoAdm('/adm/cozinha', repos);
    const cartao = await screen.findByRole('button', { name: `Abrir a Comanda do Pedido ${numero(pedido.numero)}` });
    cabeNoCelular(screen.getByRole('main'));
    // os cartões empilham numa coluna no celular
    expect(cartao.closest('ul,ol')).toHaveClass('grid');
    expect(cartao.closest('ul,ol')!.getAttribute('class')).not.toMatch(/(^|\s)grid-cols-[2-9]/);

    await u.click(cartao);
    const etapas = await screen.findByRole('list', { name: `Etapas: ${LIMAO.nome}` });
    expect(within(etapas).getAllByRole('table').length).toBeGreaterThan(0);
    cabeNoCelular(screen.getByRole('main'));
  });

  it('/cozinha: as comandas e a comanda aberta cabem na tela', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await repos.usuarios.salvar({ nome: 'Cozinha Central', contato: '(11) 91234-5678', login: 'cozinha@equipe.com', perfil: 'cozinha', senha: SENHA });
    await pedidoDeLimao(repos, 1);
    renderizarApp('/cozinha', { repositorios: repos });
    await entrarNaEquipe(u, 'cozinha@equipe.com');
    const cartao = await screen.findByRole('button', { name: /Abrir a Comanda do Pedido/ });
    cabeNoCelular(screen.getByRole('main'));
    await u.click(cartao);
    await screen.findByRole('list', { name: `Etapas: ${LIMAO.nome}` });
    cabeNoCelular(screen.getByRole('main'));
  });

  it('/entregador: as entregas são cartões numa coluna e a comanda aberta cabe na tela', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    const joao = await repos.usuarios.salvar({ nome: 'João Entregador', contato: '(11) 91234-5678', login: 'joao@equipe.com', perfil: 'entregador', senha: SENHA });
    const pedido = await repos.pedidos.criar({
      contaId: conta.id,
      itens: [{ produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 2, precoAplicado: 164.4, valor: 328.8 }],
      subtotal: 328.8,
      total: 328.8,
      formaDePagamento: 'pix',
      comprovante: COMPROVANTE_DE_TESTE,
      situacaoDoPagamento: 'Confirmado',
      situacaoDaEntrega: 'Em transporte',
      dados: { nomeCompleto: 'Maria Aparecida dos Santos Oliveira', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
      endereco: { cep: '01234-567', logradouro: 'Avenida Brigadeiro Faria Lima Extremamente Comprida', numero: '1234', complemento: 'Bloco B Apartamento 2201', bairro: 'Jardim Paulistano', cidade: 'São Paulo', uf: 'SP' },
      entrega: { tipo: 'entrega' },
    });
    await repos.pedidos.atribuirEntrega(pedido.id, { modalidade: 'entregador', entregadorId: joao.id });
    renderizarApp('/entregador', { repositorios: repos });
    await entrarNaEquipe(u, 'joao@equipe.com');
    const lista = await screen.findByRole('list', { name: 'Entregas em Transporte' });
    cabeNoCelular(screen.getByRole('main'));
    expect(lista.getAttribute('class') ?? '').not.toMatch(/(^|\s)grid-cols-[2-9]/);
    await u.click(within(lista).getByRole('button', { name: new RegExp(`^Abrir a Comanda do Pedido ${numero(pedido.numero)}`) }));
    expect(await screen.findByRole('heading', { name: `Comanda ${numero(pedido.numero)}` })).toBeInTheDocument();
    cabeNoCelular(screen.getByRole('main'));
  });
});
