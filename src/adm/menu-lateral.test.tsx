import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

type Usuario = ReturnType<typeof userEvent.setup>;

async function entrarNoAdm(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

/** O menu fixo (o que está sempre na página; o painel do ☰ é outro). */
const menu = () => within(screen.getAllByRole('navigation', { name: 'Áreas da administração' })[0]);

describe('ADM: menu lateral', () => {
  it('grupos Pedidos, Produção, Estoque e Cardápio, e os links Relatório e Configurações (sem Usuários e Acessos, que foi para dentro de Configurações); sem Agenda, Veículos nem Pagamento', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/pedidos');
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
    expect(menu().getAllByRole('button').map((b) => b.textContent)).toEqual(['Pedidos', 'Produção', 'Estoque', 'Cardápio']);
    expect(menu().getByRole('link', { name: 'Relatório' })).toHaveAttribute('href', '/adm/relatorio');
    expect(menu().getByRole('link', { name: 'Configurações' })).toHaveAttribute('href', '/adm/configuracoes');
    for (const fora of [/Agenda/, /Veículos/, /Pagamento/]) expect(menu().queryByRole('link', { name: fora })).toBeNull();

    // o grupo da página atual vem aberto, com o item destacado; os outros fechados
    expect(menu().getByRole('button', { name: 'Pedidos' })).toHaveAttribute('aria-expanded', 'true');
    expect(menu().getByRole('button', { name: 'Produção' })).toHaveAttribute('aria-expanded', 'false');
    expect(menu().getByRole('button', { name: 'Cardápio' })).toHaveAttribute('aria-expanded', 'false');
    expect(menu().getAllByRole('link').map((l) => l.textContent)).toEqual(['Todos os pedidos', 'Entregas', 'Avaliações', 'Relatório', 'Configurações']);
    expect(menu().getByRole('link', { name: 'Todos os pedidos' })).toHaveAttribute('aria-current', 'page');

    // abrir Cardápio mostra Produtos, Receitas e Embalagens
    await u.click(menu().getByRole('button', { name: 'Cardápio' }));
    expect(menu().getByRole('button', { name: 'Cardápio' })).toHaveAttribute('aria-expanded', 'true');
    for (const [nome, rota] of [
      // pedido da dona de 11/11/2026: Modelos festa salva é o 1º item de Cardápio
      ['Modelos festa salva', '/adm/nossos-modelos'],
      ['Produtos', '/adm/produtos'],
      ['Receitas', '/adm/receitas'],
      ['Embalagens', '/adm/embalagens'],
    ]) {
      expect(menu().getByRole('link', { name: nome })).toHaveAttribute('href', rota);
    }
    expect(menu().getAllByRole('link').map((l) => l.textContent).slice(3, 7)).toEqual(['Modelos festa salva', 'Produtos', 'Receitas', 'Embalagens']);

    // fechar um grupo esconde os subitens
    await u.click(menu().getByRole('button', { name: 'Cardápio' }));
    expect(menu().queryByRole('link', { name: 'Produtos' })).toBeNull();
  });

  it('Produção é um grupo com Ordem de produção, Lista de compras e Cozinha (Planejar Evento saiu): cada item abre a sua página, sem abas repetidas dentro dela', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/pedidos');
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
    await u.click(menu().getByRole('button', { name: 'Produção' }));
    const producao = () => within(menu().getByRole('button', { name: 'Produção' }).parentElement!);
    expect(producao().getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Ordem de produção', '/adm/producao'],
      ['Lista de compras', '/adm/compras'],
      ['Cozinha', '/adm/cozinha'],
    ]);
    for (const [item, titulo] of [
      ['Ordem de produção', 'Ordem de produção'],
      ['Lista de compras', 'Lista de compras'],
      ['Cozinha', 'Cozinha'],
    ]) {
      await u.click(producao().getByRole('link', { name: item }));
      expect(await screen.findByRole('heading', { name: titulo, level: 1 })).toBeInTheDocument();
      // o item da página aberta fica destacado (só ele) e o grupo continua aberto; as abas de antes saíram da página
      expect(producao().getByRole('link', { name: item })).toHaveAttribute('aria-current', 'page');
      expect(producao().getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page')).toHaveLength(1);
      expect(menu().getByRole('button', { name: 'Produção' })).toHaveAttribute('aria-expanded', 'true');
      expect(screen.queryByRole('navigation', { name: 'Produção' })).toBeNull();
    }
    // no painel do ☰ (celular), o mesmo grupo
    await u.click(screen.getByRole('button', { name: 'Menu' }));
    const painel = within(await screen.findByRole('dialog', { name: 'Menu' }));
    await u.click(painel.getByRole('link', { name: 'Lista de compras' }));
    expect(await screen.findByRole('heading', { name: 'Lista de compras', level: 1 })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument());
  });

  it('grupo recolhido esconde os subitens de verdade (fora da árvore de acessibilidade); abrir mostra', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/pedidos');
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
    expect(menu().getByRole('button', { name: 'Estoque' })).toHaveAttribute('aria-expanded', 'false');
    for (const nome of ['Produtos', 'Receitas', 'Embalagens', 'Insumos', 'Preparos prontos']) {
      expect(menu().queryByRole('link', { name: nome })).toBeNull();
      expect(menu().queryByText(nome)).toBeNull();
    }
    await u.click(menu().getByRole('button', { name: 'Estoque' }));
    expect(menu().getByRole('link', { name: 'Insumos' })).toBeVisible();
    await u.click(menu().getByRole('button', { name: 'Estoque' }));
    expect(menu().queryByRole('link', { name: 'Insumos' })).toBeNull();
  });

  it('o ☰ tem aria-expanded e o foco volta a ele ao fechar o painel com Esc', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/pedidos');
    await entrarNoAdm(u);
    const botao = await screen.findByRole('button', { name: 'Menu' });
    await u.click(botao);
    await screen.findByRole('dialog', { name: 'Menu' });
    expect(screen.getAllByRole('button', { name: 'Menu', hidden: true })[0]).toHaveAttribute('aria-expanded', 'true');
    await u.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument());
    await waitFor(() => expect(botao).toHaveFocus());
    expect(botao).toHaveAttribute('aria-expanded', 'false');
  });

  it('o menu não tem Lixeira; ?aba=lixeira ainda abre a Lixeira (na lista "Mostrar") e o menu destaca "Todos os pedidos"', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    const pedido = await repos.pedidos.criar({
      contaId: conta.id,
      itens: [{ produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
      subtotal: 164.4,
      total: 164.4,
      formaDePagamento: 'pix',
      comprovante: COMPROVANTE_DE_TESTE,
      situacaoDoPagamento: 'Aguardando pagamento',
      situacaoDaEntrega: 'A preparar',
      dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    });
    await repos.pedidos.excluir(pedido.id);
    renderizarApp('/adm/pedidos?aba=lixeira', { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByLabelText('Mostrar')).toHaveValue('Lixeira');
    expect(menu().queryByRole('link', { name: /Lixeira/ })).toBeNull();
    expect(menu().getByRole('link', { name: 'Todos os pedidos' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Restaurar' })).toBeInTheDocument();
    await u.selectOptions(screen.getByLabelText('Mostrar'), 'Ativos');
    expect(menu().getByRole('link', { name: 'Todos os pedidos' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByLabelText('Mostrar')).toHaveValue('Ativos');
    expect(screen.queryByRole('button', { name: /Restaurar/ })).toBeNull();
  });

  it('o ☰ abre o menu como painel; escolher um item navega e fecha o painel', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/pedidos');
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Menu' }));
    const painel = await screen.findByRole('dialog', { name: 'Menu' });
    expect(within(painel).queryByText('Administração')).toBeNull(); // sem o selo ao lado da logo, também no painel
    await u.click(within(painel).getByRole('button', { name: 'Cardápio' }));
    await u.click(within(painel).getByRole('link', { name: 'Receitas' }));
    expect(await screen.findByRole('heading', { name: 'Receitas', level: 1 })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument());
  });

  it('endereços antigos: /adm/agenda volta a Pedidos e /adm/veiculos abre Entregas com os Veículos', async () => {
    const u = userEvent.setup();
    const { unmount } = renderizarApp('/adm/agenda');
    await entrarNoAdm(u);
    expect(await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 })).toBeInTheDocument();
    unmount();
    renderizarApp('/adm/veiculos');
    expect(await screen.findByRole('heading', { name: 'Entregas', level: 1, hidden: true })).toBeInTheDocument(); // atrás da janela aberta
    expect(await screen.findByRole('dialog', { name: 'Veículos' })).toBeInTheDocument();
  });
});

describe('Voltar', () => {
  it('volta para a página anterior do app; aberta direto, vai para o destino padrão', async () => {
    const u = userEvent.setup();
    // aberta direto: sem página anterior, "Voltar" leva à lista de Receitas
    const { unmount } = renderizarApp('/adm/receitas/torta-de-limao-e-merengue');
    await entrarNoAdm(u);
    const voltar = await screen.findByRole('link', { name: 'Voltar' });
    expect(voltar).toHaveAttribute('href', '/adm/receitas');
    await u.click(voltar);
    expect(await screen.findByRole('heading', { name: 'Receitas', level: 1 })).toBeInTheDocument();
    unmount();

    // vindo de Entregas: "Voltar" do pedido volta para Entregas (e não para a lista de pedidos)
    const repos = criarRepositoriosLocais(localStorage);
    const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    await repos.pedidos.criar({
      contaId: conta.id,
      itens: [{ produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
      subtotal: 164.4,
      total: 164.4,
      formaDePagamento: 'pix',
      comprovante: COMPROVANTE_DE_TESTE,
      situacaoDoPagamento: 'Aguardando pagamento',
      situacaoDaEntrega: 'A preparar',
      dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    });
    renderizarApp('/adm/entregas', { repositorios: repos });
    await u.click(await screen.findByRole('link', { name: '#5400' }));
    const voltarDoPedido = await screen.findByRole('link', { name: 'Voltar' });
    expect(voltarDoPedido).toHaveAttribute('href', '/adm/pedidos');
    await u.click(voltarDoPedido);
    expect(await screen.findByRole('heading', { name: 'Entregas', level: 1 })).toBeInTheDocument();
  });
});
