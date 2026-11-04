/**
 * Rodada 5 (15/10/2026), nas telas: a PÁGINA ÚNICA de entrar leva cada papel à própria tela; os endereços antigos de
 * entrar (do ADM, da cozinha, do entregador) trazem para ela com o `?voltar=`; cada pessoa só abre as telas do papel
 * dela; e o logo, em todas as telas, leva ao início de quem está usando (sem perder o que não foi salvo).
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { entrarComoCliente } from '../../testes/cliente';
import { renderizarApp } from '../../testes/renderizar';

type Usuario = ReturnType<typeof userEvent.setup>;

async function preparar() {
  const repos = criarRepositoriosLocais(localStorage);
  const ana = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  const rita = await repos.usuarios.salvar({ nome: 'Rita Cozinha', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha1' });
  const ze = await repos.usuarios.salvar({ nome: 'Zé Entregador', contato: '(11) 91111-1111', login: 'ze@equipe.com', perfil: 'entregador', senha: 'entrega1' });
  return { repos, ana, rita, ze };
}

async function entrar(u: Usuario, email: string, senha: string) {
  await u.type(await screen.findByLabelText('E-mail'), email);
  await u.type(screen.getByLabelText('Senha'), senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

/** Os links do logo da tela (todos levam ao mesmo lugar). */
const destinosDoLogo = () => [...new Set(screen.getAllByTitle('Início').map((l) => l.getAttribute('href')))];

describe('a página única de entrar', () => {
  it('cada papel vai para a própria tela: administrador, cozinha, entregador e cliente', async () => {
    const { repos } = await preparar();
    const casos: [string, string, () => Promise<unknown>][] = [
      [ACESSO_ADM.email, ACESSO_ADM.senha, () => screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 })],
      ['rita@equipe.com', 'cozinha1', () => screen.findByRole('heading', { name: 'Comandas', level: 1 })],
      ['ze@equipe.com', 'entrega1', () => screen.findByRole('heading', { name: 'Minhas entregas', level: 1 })],
      ['ana@ex.com', 'segredo1', () => screen.findByText('Torta Mousse de Alho Poró')],
    ];
    for (const [email, senha, chegou] of casos) {
      localStorage.removeItem('encomendas:sessao-adm');
      localStorage.removeItem('encomendas:sessao-equipe');
      localStorage.removeItem('encomendas:sessao-cliente');
      const u = userEvent.setup();
      const tela = renderizarApp('/entrar', { repositorios: repos });
      expect(await screen.findByRole('heading', { name: 'Entrar', level: 1 })).toBeInTheDocument();
      await entrar(u, email, senha);
      await chegou();
      tela.unmount();
    }
  });

  it('os rótulos pedem só o e-mail (nada de "E-mail ou Usuário")', async () => {
    renderizarApp('/entrar');
    expect(await screen.findByLabelText('E-mail')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Usuário/)).toBeNull();
    expect(document.body.textContent).not.toMatch(/E-mail ou Usuário/);
  });

  it('os endereços de antes trazem para a página única e, depois de entrar, voltam para onde a pessoa ia', async () => {
    const { repos } = await preparar();
    const u = userEvent.setup();
    renderizarApp('/adm/receitas', { repositorios: repos });
    expect(await screen.findByRole('heading', { name: 'Entrar', level: 1 })).toBeInTheDocument();
    await entrar(u, ACESSO_ADM.email, ACESSO_ADM.senha);
    expect(await screen.findByRole('heading', { name: 'Receitas', level: 1 })).toBeInTheDocument();
  });

  it('quem entra pela página que veio do ADM com a conta da cozinha vai para a cozinha (o destino do ADM não vale para ela)', async () => {
    const { repos } = await preparar();
    const u = userEvent.setup();
    renderizarApp('/adm/receitas', { repositorios: repos });
    await entrar(u, 'rita@equipe.com', 'cozinha1');
    expect(await screen.findByRole('heading', { name: 'Comandas', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Receitas', level: 1 })).toBeNull();
  });

  it('senha errada: a mesma mensagem para todos; o link "Criar conta" fica embaixo', async () => {
    const { repos } = await preparar();
    const u = userEvent.setup();
    renderizarApp('/entrar', { repositorios: repos });
    await entrar(u, 'rita@equipe.com', 'errada');
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.');
    expect(screen.getByRole('link', { name: 'Criar conta' })).toHaveAttribute('href', '/criar-conta');
  });

  it('o aviso da volta do Google aparece na página (ex.: cancelou, ou o e-mail já tem conta e entra com a senha)', async () => {
    const tela = renderizarApp('/entrar?google=cancelado');
    expect(await screen.findByRole('alert')).toHaveTextContent('Você cancelou a entrada pelo Google.');
    tela.unmount();
    renderizarApp('/entrar?google=nao-conectado');
    expect(await screen.findByRole('alert')).toHaveTextContent('Este e-mail já tem conta. Entre com o e-mail e a senha.');
  });
});

describe('cada pessoa só abre as telas do papel dela', () => {
  it('a cozinha no ADM vai para a tela dela; em /entregador ou /finalizar (outra área), para a página de entrar daquela área', async () => {
    const { repos, rita } = await preparar();
    localStorage.setItem('encomendas:sessao-equipe', rita.id);
    let tela = renderizarApp('/adm/configuracoes', { repositorios: repos });
    expect(await screen.findByRole('heading', { name: 'Comandas', level: 1 })).toBeInTheDocument();
    tela.unmount();
    for (const rota of ['/entregador', '/finalizar']) {
      tela = renderizarApp(rota, { repositorios: repos });
      expect(await screen.findByRole('heading', { name: 'Entrar', level: 1 }), rota).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Comandas', level: 1 })).toBeNull();
      tela.unmount();
    }
  });

  it('a cliente em /adm, /cozinha ou /entregador vê a página de entrar (nunca as telas da equipe)', async () => {
    const { repos, ana } = await preparar();
    localStorage.setItem('encomendas:sessao-cliente', ana.id);
    for (const rota of ['/adm/pedidos', '/cozinha', '/entregador']) {
      const tela = renderizarApp(rota, { repositorios: repos });
      expect(await screen.findByRole('heading', { name: 'Entrar', level: 1 }), rota).toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: 'Áreas da administração' })).toBeNull();
      tela.unmount();
    }
  });
});

describe('as sessões de cada área convivem no mesmo navegador (16/10/2026)', () => {
  it('o administrador dentro; a cozinha entra com outro e-mail na mesma aba e os dois continuam nas suas áreas; Sair só sai da área', async () => {
    const { repos } = await preparar();
    const u = userEvent.setup();
    let tela = renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrar(u, ACESSO_ADM.email, ACESSO_ADM.senha);
    await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
    tela.unmount();
    // a cozinha abre a tela dela: vai para a página de entrar (o administrador não abre a cozinha)
    tela = renderizarApp('/cozinha', { repositorios: repos });
    await entrar(u, 'rita@equipe.com', 'cozinha1');
    expect(await screen.findByRole('heading', { name: 'Comandas', level: 1 })).toBeInTheDocument();
    tela.unmount();
    // o administrador continua dentro
    tela = renderizarApp('/adm/pedidos', { repositorios: repos });
    expect(await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 })).toBeInTheDocument();
    // Sair do ADM não tira a cozinha
    await u.click(screen.getByRole('button', { name: 'Sair' }));
    tela.unmount();
    renderizarApp('/cozinha', { repositorios: repos });
    expect(await screen.findByRole('heading', { name: 'Comandas', level: 1 })).toBeInTheDocument();
    expect(localStorage.getItem('encomendas:sessao-adm')).toBeNull();
  });
});

describe('o logo leva ao início da interface aberta', () => {
  it('sem ninguém dentro e com a cliente: a loja (no topo e acima do cartão de entrar)', async () => {
    const { repos, ana } = await preparar();
    let tela = renderizarApp('/entrar', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Entrar', level: 1 });
    expect(screen.getAllByTitle('Início')).toHaveLength(2);
    expect(destinosDoLogo()).toEqual(['/']);
    tela.unmount();
    localStorage.setItem('encomendas:sessao-cliente', ana.id);
    tela = renderizarApp('/meus-pedidos', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Meus pedidos', level: 1 });
    expect(destinosDoLogo()).toEqual(['/']);
  });

  it('o administrador: o painel, no topo do ADM e no painel do menu do celular; na loja, a loja (16/10/2026)', async () => {
    const { repos } = await preparar();
    localStorage.setItem('encomendas:sessao-adm', '1');
    const u = userEvent.setup();
    let tela = renderizarApp('/adm/receitas', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Receitas', level: 1 });
    expect(destinosDoLogo()).toEqual(['/adm/pedidos']);
    // o painel do menu (celular): o logo leva ao painel e fecha o menu
    await u.click(screen.getByRole('button', { name: 'Menu' }));
    const painel = within(await screen.findByRole('dialog', { name: 'Menu' }));
    await u.click(painel.getByTitle('Início'));
    expect(await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull());
    tela.unmount();
    await entrarComoCliente(repos); // a loja só abre com a conta do cliente (26/10/2026)
    tela = renderizarApp('/', { repositorios: repos });
    await screen.findByText('Torta Mousse de Alho Poró');
    expect(destinosDoLogo()).toEqual(['/']);
  });

  it('a cozinha e o entregador: a própria tela', async () => {
    const { repos, rita, ze } = await preparar();
    localStorage.setItem('encomendas:sessao-equipe', rita.id);
    let tela = renderizarApp('/cozinha', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Comandas', level: 1 });
    expect(destinosDoLogo()).toEqual(['/cozinha']);
    tela.unmount();
    localStorage.setItem('encomendas:sessao-equipe', ze.id);
    tela = renderizarApp('/entregador', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Minhas entregas', level: 1 });
    expect(destinosDoLogo()).toEqual(['/entregador']);
  });

  it('com o ADM aberto no mesmo navegador, o logo da cozinha e o do entregador nunca levam ao ADM', async () => {
    const { repos, rita, ze } = await preparar();
    localStorage.setItem('encomendas:sessao-adm', '1');
    const u = userEvent.setup();
    for (const [conta, caminho, titulo] of [
      [ze, '/entregador', 'Minhas entregas'],
      [rita, '/cozinha', 'Comandas'],
    ] as const) {
      // só a sessão do ADM fica de uma volta para a outra
      for (const chave of Object.keys(localStorage)) if (/^encomendas:sess(ao|oes)-/.test(chave) && !chave.startsWith('encomendas:sessao-adm')) localStorage.removeItem(chave);
      localStorage.setItem('encomendas:sessao-equipe', conta.id);
      const tela = renderizarApp(caminho, { repositorios: repos });
      await screen.findByRole('heading', { name: titulo, level: 1 });
      expect(destinosDoLogo()).toEqual([caminho]);
      await u.click(screen.getAllByTitle('Início')[0]);
      expect(await screen.findByRole('heading', { name: titulo, level: 1 })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Todos os pedidos', level: 1 })).toBeNull();
      tela.unmount();
    }
    // e as páginas de entrar e a loja, com o ADM aberto: a loja
    for (const caminho of ['/entrar', '/meus-pedidos', '/']) {
      const tela = renderizarApp(caminho, { repositorios: repos });
      await waitFor(() => expect(screen.getAllByTitle('Início').length).toBeGreaterThan(0));
      expect(destinosDoLogo()).toEqual(['/']);
      tela.unmount();
    }
  });

  it('com mudanças não salvas, o logo pergunta antes de sair (o mesmo aviso de sempre)', async () => {
    const { repos } = await preparar();
    localStorage.setItem('encomendas:sessao-adm', '1');
    const u = userEvent.setup();
    renderizarApp('/adm/produtos/torta-mousse-de-alho-poro', { repositorios: repos });
    const campo = await screen.findByLabelText('% de venda');
    await u.clear(campo);
    await u.type(campo, '75');
    await u.click(screen.getAllByTitle('Início')[0]);
    const aviso = await screen.findByRole('alertdialog', { name: 'Deseja sair sem salvar?' });
    await u.click(within(aviso).getByRole('button', { name: 'Continuar editando' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('heading', { name: 'Torta Mousse de Alho Poró', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Todos os pedidos', level: 1 })).toBeNull();
    await u.click(screen.getAllByTitle('Início')[0]);
    await u.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Sair sem salvar' }));
    expect(await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 })).toBeInTheDocument();
  });
});

describe('a conta é pedida ao fechar a compra (03/11/2026): a vitrine abre sem login, as páginas do cliente passam antes pela página de entrar', () => {
  it('sem entrar, uma página do cliente leva à página de entrar, com "Criar conta" e "Esqueceu sua senha?" à mão, sem mostrar produto', async () => {
    renderizarApp('/meus-pedidos');
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.queryByText('Torta Mousse de Alho Poró')).toBeNull();
    expect(screen.getAllByRole('link', { name: 'Criar conta' })[0]).toHaveAttribute('href', `/criar-conta?${new URLSearchParams({ voltar: '/meus-pedidos' })}`);
    expect(screen.getByRole('link', { name: 'Esqueceu sua senha?' })).toHaveAttribute('href', '/recuperar-senha');
  });

  it('o endereço que a pessoa abriu vai junto (?voltar=) e, depois de entrar como cliente, ela volta para a página', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/meus-pedidos?filtro=abertos', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Entrar' });
    expect(screen.getAllByRole('link', { name: 'Criar conta' })[0]).toHaveAttribute('href', `/criar-conta?${new URLSearchParams({ voltar: '/meus-pedidos?filtro=abertos' })}`);
    await entrar(u, 'ana@ex.com', 'segredo1');
    expect(await screen.findByRole('heading', { name: 'Meus pedidos', level: 1 })).toBeInTheDocument();
  });

  it('o administrador que entra pela mesma página vai para o painel dele, não para a loja', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/meus-pedidos', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Entrar' });
    await entrar(u, ACESSO_ADM.email, ACESSO_ADM.senha);
    expect(await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 })).toBeInTheDocument();
  });

  it('o acompanhamento do pedido pelo link continua público (sem entrar)', async () => {
    renderizarApp('/acompanhar/nao-existe');
    expect(await screen.findByText('Pedido não encontrado.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Entrar' })).toBeNull();
  });
});
