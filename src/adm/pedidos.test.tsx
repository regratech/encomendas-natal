import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import { criarRepositoriosLocais, type Conta, type Repositorios } from '@/dados/repositorios';
import { numeroDoPedido } from '@/dominio/pedidos';
import { renderizarApp } from '../../testes/renderizar';

const TORTA = 'torta-mousse-de-alho-poro';

async function preparar() {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  const pedido = await criarPedido(repos, conta);
  return { repos, conta, pedido };
}

function criarPedido(repos: Repositorios, conta: Conta) {
  return repos.pedidos.criar({
    contaId: conta.id,
    itens: [{ produtoId: TORTA, nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
    subtotal: 164.4,
    total: 164.4,
    formaDePagamento: 'pix',
    situacaoDoPagamento: 'Aguardando pagamento',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
  });
}

async function entrarNoAdm(u: ReturnType<typeof userEvent.setup>) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

afterEach(() => vi.restoreAllMocks());

describe('ADM: acesso, painel e pedidos', () => {
  it('sem sessão, qualquer tela do ADM mostra o formulário "Acesso administrativo"', async () => {
    renderizarApp('/adm/pedidos');
    expect(await screen.findByRole('heading', { name: 'Acesso administrativo' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Áreas da administração' })).not.toBeInTheDocument();
  });

  it('senha errada mostra o erro; com o acesso de teste entra no painel em Pedidos', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/adm', { repositorios: repos });
    await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
    await u.type(screen.getByLabelText('Senha'), 'errada');
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('E-mail ou senha incorretos.')).toBeInTheDocument();

    await u.clear(screen.getByLabelText('Senha'));
    await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { name: 'Pedidos' })).toBeInTheDocument();
    const abas = screen.getByRole('navigation', { name: 'Áreas da administração' });
    for (const nome of ['Pedidos', 'Entregas', 'Produtos', 'Embalagens', 'Receitas', 'Pagamento']) {
      expect(within(abas).getByRole('link', { name: nome })).toBeInTheDocument();
    }
  });

  it('a lista mostra o pedido "#0001" com o cliente e "R$ 164,40"', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    const link = await screen.findByRole('link', { name: /#0001/ });
    expect(within(link).getByText('Ana Souza')).toBeInTheDocument();
    expect(within(link).getByText(/164,40/)).toBeInTheDocument();
  });

  it('sem pedidos, a lista diz "Nenhum pedido ainda."', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/pedidos');
    await entrarNoAdm(u);
    expect(await screen.findByText('Nenhum pedido ainda.')).toBeInTheDocument();
  });

  it('trocar "Situação do pagamento" grava, mostra "Salvo" e não mexe na situação da entrega', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('link', { name: /#0001/ }));
    expect(await screen.findByText('Rua A, 10')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '(11) 98765-4321' })).toHaveAttribute('href', expect.stringContaining('https://wa.me/5511987654321'));
    expect(screen.getByText('Ainda não enviado')).toBeInTheDocument();

    await u.selectOptions(screen.getByLabelText('Situação do pagamento'), 'Confirmado');
    expect(await screen.findByText('Salvo')).toBeInTheDocument();

    const gravado = await repos.pedidos.obter(pedido.id);
    expect(gravado?.situacaoDoPagamento).toBe('Confirmado');
    expect(gravado?.situacaoDaEntrega).toBe('A preparar');
    expect(screen.getByLabelText('Situação da entrega')).toHaveValue('A preparar');
  });

  it('o "Salvo" some depois de 2 segundos', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('link', { name: /#0001/ }));
    await u.selectOptions(await screen.findByLabelText('Situação da entrega'), 'Em preparação');
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Salvo')).not.toBeInTheDocument(), { timeout: 3500 });
  });

  it('com comprovante, "Ver comprovante" abre o arquivo numa nova aba', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    await repos.pedidos.salvar({
      ...pedido,
      comprovante: { nomeDoArquivo: 'pix.png', tipo: 'image/png', conteudo: 'data:image/png;base64,eA==', enviadoEm: '2026-10-06T12:00:00.000Z' },
    });
    const abrir = vi.spyOn(window, 'open').mockReturnValue(null);
    URL.createObjectURL = vi.fn(() => 'blob:teste');
    renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByText('pix.png')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Ver comprovante' }));
    expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(abrir).toHaveBeenCalledWith('blob:teste', '_blank', 'noopener');
  });

  it('comprovante de tipo estranho ou que não confere com o arquivo não abre', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    await repos.pedidos.salvar({
      ...pedido,
      comprovante: { nomeDoArquivo: 'x.html', tipo: 'text/html', conteudo: 'data:text/html;base64,eA==', enviadoEm: '2026-10-06T12:00:00.000Z' },
    });
    const abrir = vi.spyOn(window, 'open').mockReturnValue(null);
    renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Ver comprovante' }));
    expect(await screen.findByText('Arquivo de comprovante inválido.')).toBeInTheDocument();
    expect(abrir).not.toHaveBeenCalled();
  });

  it('janela bloqueada mostra o aviso de pop-ups', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    await repos.pedidos.salvar({
      ...pedido,
      comprovante: { nomeDoArquivo: 'pix.png', tipo: 'image/png', conteudo: 'data:image/png;base64,eA==', enviadoEm: '2026-10-06T12:00:00.000Z' },
    });
    vi.spyOn(window, 'open').mockReturnValue(null);
    URL.createObjectURL = vi.fn(() => 'blob:teste');
    URL.revokeObjectURL = vi.fn();
    renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Ver comprovante' }));
    expect(await screen.findByText('Permita pop-ups para ver o comprovante.')).toBeInTheDocument();
  });

  it('as pílulas mostram a contagem e filtram por grupo (padrão: Aguardando pagamento)', async () => {
    const u = userEvent.setup();
    const { repos, conta, pedido } = await preparar();
    const pago = await criarPedido(repos, conta);
    await repos.pedidos.salvar({ ...pago, situacaoDoPagamento: 'Confirmado' });
    const indo = await criarPedido(repos, conta);
    await repos.pedidos.salvar({ ...indo, situacaoDaEntrega: 'Em transporte' });
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);

    const pilula = (nome: string) => within(screen.getByRole('group', { name: 'Grupos de pedidos' })).getByRole('button', { name: new RegExp(nome) });
    const linha = (n: number) => screen.queryByRole('link', { name: new RegExp(numeroDoPedido(n)) });
    expect(await screen.findByRole('button', { name: /Aguardando pagamento/ })).toHaveAttribute('aria-pressed', 'true');
    expect(within(pilula('Aguardando pagamento')).getByText('1')).toBeInTheDocument();
    expect(within(pilula('Pagamento feito')).getByText('1')).toBeInTheDocument();
    expect(within(pilula('Em transporte')).getByText('1')).toBeInTheDocument();
    expect(within(pilula('Finalizado')).getByText('0')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: new RegExp(numeroDoPedido(pedido.numero)) })).toBeInTheDocument();
    expect(linha(pago.numero)).not.toBeInTheDocument();

    await u.click(pilula('Pagamento feito'));
    expect(pilula('Pagamento feito')).toHaveAttribute('aria-pressed', 'true');
    expect(pilula('Aguardando pagamento')).toHaveAttribute('aria-pressed', 'false');
    expect(linha(pago.numero)).toBeInTheDocument();
    expect(linha(pedido.numero)).not.toBeInTheDocument();

    await u.click(pilula('Em transporte'));
    expect(linha(indo.numero)).toBeInTheDocument();
    expect(linha(pago.numero)).not.toBeInTheDocument();

    await u.click(pilula('Finalizado'));
    expect(screen.getByText('Nenhum pedido aqui.')).toBeInTheDocument();
  });

  it('"Sair" volta para o formulário de acesso', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('link', { name: /#0001/ });
    await u.click(screen.getByRole('button', { name: 'Sair' }));
    expect(await screen.findByRole('heading', { name: 'Acesso administrativo' })).toBeInTheDocument();
  });
});
