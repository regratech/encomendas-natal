import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import type { PerfilDaEquipe } from '@/dominio/usuarios';
import type { NovoPedido } from '@/dominio/pedidos';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

type Usuario = ReturnType<typeof userEvent.setup>;
const SENHA = 'entrega1';

const pedidoDe = (contaId: string, nome: string): NovoPedido => ({
  contaId,
  itens: [
    { produtoId: 'beef-wellington', nome: 'Beef Wellington', modo: 'pessoas', quantidade: 8, precoAplicado: 123.45, valor: 987.6 },
    { produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 2, precoAplicado: 164.4, valor: 328.8 },
  ],
  subtotal: 1316.4,
  total: 1316.4,
  formaDePagamento: 'pix',
  comprovante: COMPROVANTE_DE_TESTE,
  situacaoDoPagamento: 'Confirmado',
  situacaoDaEntrega: 'Em transporte',
  dados: { nomeCompleto: nome, email: `${nome.split(' ')[0].toLowerCase()}@ex.com`, whatsapp: '(11) 98765-4321' },
  endereco: { cep: '01234-567', logradouro: 'Rua Das Flores', numero: '10', complemento: 'Apto 22', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP', referencia: 'Ao Lado Da Padaria' },
  entrega: { tipo: 'entrega' },
  horarioParaReceber: { periodo: 'personalizado', de: '13:00', ate: '15:00' },
  responsavelPeloRecebimento: { nome: 'Carlos Porteiro', contato: '(11) 97777-6666' },
});

const membro = (repos: Repositorios, nome: string, login: string, perfil: PerfilDaEquipe = 'entregador') =>
  repos.usuarios.salvar({ nome, contato: '(11) 91234-5678', login, perfil, senha: SENHA });

async function preparar() {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  const joao = await membro(repos, 'João Entregador', 'joao');
  const maria = await membro(repos, 'Maria Entregadora', 'maria@equipe.com');
  const doJoao = await repos.pedidos.criar(pedidoDe(conta.id, 'Ana Souza'));
  const daMaria = await repos.pedidos.criar(pedidoDe(conta.id, 'Bruno Lima'));
  await repos.pedidos.criar(pedidoDe(conta.id, 'Clara Dias'));
  await repos.pedidos.atribuirEntrega(doJoao.id, { modalidade: 'entregador', entregadorId: joao.id });
  await repos.pedidos.atribuirEntrega(daMaria.id, { modalidade: 'entregador', entregadorId: maria.id });
  return { repos, joao, maria, doJoao, daMaria };
}

async function entrar(u: Usuario, login: string, senha = SENHA) {
  await u.type(await screen.findByLabelText('E-mail Ou Usuário'), login);
  await u.type(screen.getByLabelText('Senha'), senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('tela do entregador', () => {
  it('sem conta, /entregador mostra o acesso próprio (fora do ADM e da loja); senha errada avisa', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/entregador', { repositorios: repos });
    expect(await screen.findByRole('heading', { name: 'Acesso Do Entregador' })).toBeInTheDocument();
    expect(screen.queryByText('Administração')).toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
    await entrar(u, 'joao', 'errada');
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail, Usuário Ou Senha Incorretos.');
    expect(screen.queryByRole('heading', { name: 'Minhas Entregas' })).toBeNull();
  });

  it('o entregador entra e vê só as entregas dele, com o que precisa para entregar; sem valores, pagamento nem outros clientes', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'JOAO');
    expect(await screen.findByRole('heading', { name: 'Minhas Entregas', level: 1 })).toBeInTheDocument();
    const cartoes = screen.getAllByRole('article');
    expect(cartoes).toHaveLength(1);
    const cartao = within(screen.getByRole('article', { name: 'Pedido #5400' }));
    expect(cartao.getByText('Número Do Pedido')).toBeInTheDocument();
    expect(cartao.getByRole('heading', { name: '#5400' })).toBeInTheDocument();
    expect(cartao.getByText('Nome Do Cliente')).toBeInTheDocument();
    expect(cartao.getByText('Ana Souza')).toBeInTheDocument();
    expect(cartao.getByText('Contato Do Cliente')).toBeInTheDocument();
    // um toque liga ou abre o WhatsApp
    expect(cartao.getByRole('link', { name: 'Ligar Para Ana Souza' })).toHaveAttribute('href', 'tel:+5511987654321');
    expect(cartao.getByRole('link', { name: 'WhatsApp De Ana Souza' })).toHaveAttribute('href', 'https://wa.me/5511987654321');
    // endereço completo, com complemento e ponto de referência
    expect(cartao.getByText('Rua Das Flores, 10, Apto 22')).toBeInTheDocument();
    expect(cartao.getByText('Centro · São Paulo/SP · CEP 01234-567')).toBeInTheDocument();
    expect(cartao.getByText('Ponto De Referência: Ao Lado Da Padaria')).toBeInTheDocument();
    expect(cartao.getByText('Horário Para Receber')).toBeInTheDocument();
    expect(cartao.getByText('Das 13:00 Às 15:00')).toBeInTheDocument();
    expect(cartao.getByText('Responsável Pelo Recebimento')).toBeInTheDocument();
    expect(cartao.getByText('Carlos Porteiro')).toBeInTheDocument();
    expect(cartao.getByRole('link', { name: 'Ligar Para Carlos Porteiro' })).toHaveAttribute('href', 'tel:+5511977776666');
    // itens e quantidades
    expect(cartao.getByText('Beef Wellington')).toBeInTheDocument();
    expect(cartao.getByText('8 Pessoas')).toBeInTheDocument();
    expect(cartao.getByText('Torta Mousse de Alho Poró')).toBeInTheDocument();
    expect(cartao.getByText('2 Unidades')).toBeInTheDocument();
    expect(cartao.getByText('Em Transporte')).toBeInTheDocument();

    const pagina = document.body.textContent ?? '';
    for (const proibido of ['R$', '1.316', '987,6', '164,4', '123,45', 'PIX', 'Pagamento', 'Confirmado', 'ana@ex.com', 'Bruno Lima', 'Clara Dias', 'Comprovante', 'Administração'])
      expect(pagina, proibido).not.toContain(proibido);
    // nada além de entregar: a única ação do cartão é "Marcar Como Entregue"
    expect(cartao.getAllByRole('button').map((b) => b.textContent)).toEqual(['Marcar Como Entregue']);
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('"Marcar Como Entregue" pede confirmação; cancelar não grava; confirmar grava quando e quem e o pedido vai para "Entregues"', async () => {
    const u = userEvent.setup();
    const { repos, joao, doJoao } = await preparar();
    renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'joao');
    await u.click(await screen.findByRole('button', { name: 'Marcar Como Entregue' }));
    let janela = await screen.findByRole('dialog', { name: 'Marcar O Pedido #5400 Como Entregue?' });
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await repos.pedidos.obter(doJoao.id))?.situacaoDaEntrega).toBe('Em transporte');

    await u.click(screen.getByRole('button', { name: 'Marcar Como Entregue' }));
    janela = await screen.findByRole('dialog', { name: 'Marcar O Pedido #5400 Como Entregue?' });
    await u.click(within(janela).getByRole('button', { name: 'Confirmar Entrega' }));
    expect(await screen.findByText('Pedido #5400 Marcado Como Entregue.')).toBeInTheDocument();
    const guardado = (await repos.pedidos.obter(doJoao.id))!;
    expect(guardado.situacaoDaEntrega).toBe('Entregue');
    expect(guardado.entregaConfirmada).toMatchObject({ porId: joao.id, porNome: 'João Entregador' });
    expect(Number.isNaN(new Date(guardado.entregaConfirmada!.em).getTime())).toBe(false);

    // sai da lista de entregas a fazer e aparece em "Entregues", sem endereço nem contato
    expect(await screen.findByText('Nenhuma Entrega Atribuída A Você No Momento.')).toBeInTheDocument();
    const entregues = within(screen.getByRole('region', { name: 'Entregues' }));
    expect(entregues.getByText('#5400')).toBeInTheDocument();
    expect(entregues.getByText(/^Entregue Em /)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Marcar Como Entregue' })).toBeNull();
    expect(screen.queryByText(/Rua Das Flores/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Ligar Para Ana Souza' })).toBeNull();
  });

  it('se o pedido mudou de mãos enquanto a tela estava aberta, o servidor recusa e a tela avisa; nada é gravado', async () => {
    const u = userEvent.setup();
    const { repos, maria, doJoao } = await preparar();
    renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'joao');
    await screen.findByRole('article', { name: 'Pedido #5400' });
    await repos.pedidos.atribuirEntrega(doJoao.id, { modalidade: 'entregador', entregadorId: maria.id });
    await u.click(screen.getByRole('button', { name: 'Marcar Como Entregue' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirmar Entrega' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Este Pedido Não Está Atribuído A Você.');
    expect(await repos.pedidos.obter(doJoao.id)).toMatchObject({ situacaoDaEntrega: 'Em transporte' });
    expect((await repos.pedidos.obter(doJoao.id))?.entregaConfirmada).toBeUndefined();
    // a lista é relida: o pedido some
    await waitFor(() => expect(screen.queryByRole('article')).toBeNull());
  });

  it('mostra o "Contato Do Responsável Pelo Buffet" configurado; sem configurar, avisa que não está configurado', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    const primeira = renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'joao');
    let contato = within(await screen.findByRole('region', { name: 'Contato Do Responsável Pelo Buffet' }));
    expect(contato.getByText('Contato Não Configurado. Peça Ao Administrador Para Cadastrar Em Configurações.')).toBeInTheDocument();
    expect(contato.queryByRole('link')).toBeNull();
    primeira.unmount();

    await repos.contatoDoBuffet.salvar({ nome: 'Regina', telefone: '(11) 95555-4444' });
    // a sessão continua neste aparelho
    renderizarApp('/entregador', { repositorios: repos });
    contato = within(await screen.findByRole('region', { name: 'Contato Do Responsável Pelo Buffet' }));
    expect(contato.getByText('Regina')).toBeInTheDocument();
    expect(contato.getByText('(11) 95555-4444')).toBeInTheDocument();
    expect(contato.getByRole('link', { name: 'Ligar Para Regina' })).toHaveAttribute('href', 'tel:+5511955554444');
    expect(contato.getByRole('link', { name: 'WhatsApp De Regina' })).toHaveAttribute('href', 'https://wa.me/5511955554444');
  });

  it('sem entregas, diz que não há nenhuma; "Sair" volta para o acesso', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    await membro(repos, 'Zeca Novo', 'zeca');
    renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'zeca');
    expect(await screen.findByText('Nenhuma Entrega Atribuída A Você No Momento.')).toBeInTheDocument();
    expect(screen.queryByRole('article')).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Sair' }));
    expect(await screen.findByRole('heading', { name: 'Acesso Do Entregador' })).toBeInTheDocument();
    expect(localStorage.getItem('encomendas:sessao-equipe')).toBeNull();
  });

  it('conta desativada não entra; desativada com a tela aberta, perde o acesso ao recarregar', async () => {
    const u = userEvent.setup();
    const { repos, joao } = await preparar();
    const dados = { id: joao.id, nome: joao.nome, contato: joao.contato, login: joao.login, perfil: joao.perfil };
    const primeira = renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'joao');
    await screen.findByRole('article', { name: 'Pedido #5400' });
    primeira.unmount();

    await repos.usuarios.salvar({ ...dados, ativo: false });
    renderizarApp('/entregador', { repositorios: repos });
    expect(await screen.findByRole('heading', { name: 'Acesso Do Entregador' })).toBeInTheDocument();
    await entrar(u, 'joao');
    expect(await screen.findByRole('alert')).toHaveTextContent('Esta Conta Está Desativada. Fale Com O Responsável Pelo Buffet.');
    expect(screen.queryByRole('article')).toBeNull();
  });
});

describe('rotas por perfil', () => {
  it('conta da cozinha não abre a tela do entregador', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    await membro(repos, 'Rita Cozinha', 'rita', 'cozinha');
    renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'rita');
    expect(await screen.findByRole('alert')).toHaveTextContent('Você Não Tem Acesso A Esta Área.');
    expect(screen.queryByRole('heading', { name: 'Minhas Entregas' })).toBeNull();
    expect(screen.queryByRole('article')).toBeNull();
  });

  it('o entregador que entra pelo ADM não vê nada do ADM: vai para a tela das entregas dele', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    for (const rota of ['/adm/pedidos', '/adm/usuarios', '/adm/equipe', '/adm/configuracoes/acessos', '/adm/cozinha', '/adm/configuracoes']) {
      const tela = renderizarApp(rota, { repositorios: repos });
      if (rota === '/adm/pedidos') {
        await u.type(await screen.findByLabelText('E-mail'), 'joao');
        await u.type(screen.getByLabelText('Senha'), SENHA);
        await u.click(screen.getByRole('button', { name: 'Entrar' }));
      }
      expect(await screen.findByRole('heading', { name: 'Minhas Entregas', level: 1 })).toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: 'Áreas Da Administração' })).toBeNull();
      expect(screen.queryByText('Bruno Lima')).toBeNull();
      tela.unmount();
    }
  });

  it('a conta da cozinha entra no ADM, cai na Cozinha e só vê a Cozinha no menu; Pedidos, Entregas, Usuários E Acessos e Configurações levam de volta a ela', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    await membro(repos, 'Rita Cozinha', 'rita', 'cozinha');
    for (const rota of ['/adm', '/adm/pedidos', '/adm/entregas', '/adm/usuarios', '/adm/equipe', '/adm/configuracoes/acessos', '/adm/relatorio', '/adm/configuracoes', '/adm/cozinha?aba=equipe']) {
      const tela = renderizarApp(rota, { repositorios: repos });
      if (rota === '/adm') {
        await u.type(await screen.findByLabelText('E-mail'), 'rita');
        await u.type(screen.getByLabelText('Senha'), SENHA);
        await u.click(screen.getByRole('button', { name: 'Entrar' }));
      }
      expect(await screen.findByRole('heading', { name: 'Cozinha', level: 1 })).toBeInTheDocument();
      const menu = within(screen.getAllByRole('navigation', { name: 'Áreas Da Administração' })[0]);
      expect(menu.getAllByRole('link').map((l) => l.textContent)).toEqual(['Cozinha']);
      expect(menu.queryAllByRole('button')).toEqual([]);
      for (const titulo of ['Todos Os Pedidos', 'Entregas', 'Acessos Da Equipe', 'Relatório', 'Configurações']) expect(screen.queryByRole('heading', { name: titulo, level: 1 })).toBeNull();
      expect(screen.queryByText('Ana Souza')).toBeNull();
      expect(document.body.textContent).not.toContain('R$');
      tela.unmount();
    }
  });

  it('o administrador entra e vê o menu inteiro, na ordem combinada; os endereços antigos /adm/equipe e /adm/usuarios levam a Configurações › Acessos Da Equipe', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/adm/equipe', { repositorios: repos });
    await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
    await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { name: 'Acessos Da Equipe', level: 1 })).toBeInTheDocument();
    const menu = within(screen.getAllByRole('navigation', { name: 'Áreas Da Administração' })[0]);
    expect(menu.queryByRole('link', { name: /Usuários/ })).toBeNull();
    expect(menu.getByRole('link', { name: 'Configurações' })).toHaveAttribute('aria-current', 'page');
    expect(menu.getAllByRole('button').map((b) => b.textContent)).toEqual(['Pedidos', 'Produção', 'Estoque', 'Cardápio']);
    expect(menu.getAllByRole('link').map((l) => l.textContent)).toEqual(['Cozinha', 'Relatório', 'Configurações']);
    cleanup();

    renderizarApp('/adm/usuarios', { repositorios: repos });
    expect(await screen.findByRole('heading', { name: 'Acessos Da Equipe', level: 1 })).toBeInTheDocument();
  });

  it('o administrador não tem conta de entregador: em /entregador vê o acesso, não as entregas de alguém', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    const adm = renderizarApp('/adm/pedidos', { repositorios: repos });
    await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
    await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    await screen.findByRole('heading', { name: 'Todos Os Pedidos', level: 1 });
    adm.unmount();
    renderizarApp('/entregador', { repositorios: repos });
    expect(await screen.findByRole('heading', { name: 'Acesso Do Entregador' })).toBeInTheDocument();
    expect(screen.queryByRole('article')).toBeNull();
  });
});

describe('logo do buffet nas telas da equipe', () => {
  it('o logo enviado em Configurações aparece no acesso e na tela do entregador e no acesso da equipe pelo ADM; sem logo, vale o do sistema', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    const semLogo = renderizarApp('/entregador', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Acesso Do Entregador' });
    expect(within(screen.getByRole('banner')).getByRole('img')).toHaveAttribute('src', '/logo-regra3-escuro.png');
    expect(document.querySelector('img[data-logo-do-buffet]')).toBeNull();
    semLogo.unmount();

    const guardada = await repos.identidade.salvar({ conjunto: 'ocre', logo: `data:image/png;base64,${'A'.repeat(40)}` });
    const endereco = `/api/logo-do-buffet?v=${guardada.logo!.versao}`;
    const doBuffet = () => document.querySelectorAll(`img[data-logo-do-buffet][src="${endereco}"]`);

    // acesso do entregador (sem sessão) e, depois de entrar, a tela das entregas
    const entregador = renderizarApp('/entregador', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Acesso Do Entregador' });
    // no topo e acima do cartão de acesso
    await waitFor(() => expect(doBuffet()).toHaveLength(2));
    expect(within(screen.getByRole('banner')).getByRole('img', { name: 'Logo Do Buffet' })).toHaveAttribute('src', endereco);
    await entrar(u, 'joao');
    await screen.findByRole('heading', { name: 'Minhas Entregas', level: 1 });
    expect(within(screen.getAllByRole('banner')[0]).getByRole('img', { name: 'Logo Do Buffet' })).toHaveAttribute('src', endereco);
    entregador.unmount();

    // acesso da equipe pelo ADM (o mesmo formulário do administrador): no topo e acima do cartão
    localStorage.removeItem('encomendas:sessao-equipe');
    renderizarApp('/adm', { repositorios: repos });
    await screen.findByLabelText('E-mail');
    await waitFor(() => expect(doBuffet()).toHaveLength(2));
  });
});
