import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import { criarRepositoriosLocais, type Conta, type Repositorios } from '@/dados/repositorios';
import { numeroDoPedido, type SituacaoDoPagamento } from '@/dominio/pedidos';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

const TORTA = 'torta-mousse-de-alho-poro';

async function preparar(situacaoDoPagamento: SituacaoDoPagamento = 'Comprovante enviado') {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  const pedido = await criarPedido(repos, conta, situacaoDoPagamento);
  return { repos, conta, pedido };
}

function criarPedido(repos: Repositorios, conta: Conta, situacaoDoPagamento: SituacaoDoPagamento = 'Comprovante enviado') {
  return repos.pedidos.criar({
    contaId: conta.id,
    itens: [{ produtoId: TORTA, nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
    subtotal: 164.4,
    total: 164.4,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento,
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
  it('sem sessão, qualquer tela do ADM mostra o formulário "Acesso Administrativo"', async () => {
    renderizarApp('/adm/pedidos');
    expect(await screen.findByRole('heading', { name: 'Acesso Administrativo' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Áreas Da Administração' })).not.toBeInTheDocument();
    expect(screen.getAllByAltText('Regra 3')).toHaveLength(1); // só a do topo; a de cima do cartão é decorativa
  });

  it('senha errada mostra o erro; com o acesso de teste entra no painel em Pedidos', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/adm', { repositorios: repos });
    await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
    await u.type(screen.getByLabelText('Senha'), 'errada');
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('E-mail, Usuário Ou Senha Incorretos.')).toBeInTheDocument();

    await u.clear(screen.getByLabelText('Senha'));
    await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { name: 'Todos Os Pedidos' })).toBeInTheDocument();
    const menu = screen.getByRole('navigation', { name: 'Áreas Da Administração' });
    for (const nome of ['Todos Os Pedidos', 'Entregas', 'Relatório', 'Configurações']) {
      expect(within(menu).getByRole('link', { name: nome })).toBeInTheDocument();
    }
  });

  it('a lista mostra o pedido "#5400" com o cliente e "R$ 164,40"', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    const link = await screen.findByRole('link', { name: 'Abrir Pedido #5400' });
    expect(link).toHaveAttribute('href', `/adm/pedidos/${pedido.id}`);
    const cartao = within(link.closest('li')!);
    expect(cartao.getByText('#5400')).toBeInTheDocument();
    expect(cartao.getByText('Ana Souza')).toBeInTheDocument();
    expect(cartao.getByText(/164,40/)).toBeInTheDocument();
  });

  it('sem pedidos, a lista diz "Nenhum pedido ainda."', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/pedidos');
    await entrarNoAdm(u);
    expect(await screen.findByText('Nenhum Pedido Ainda.')).toBeInTheDocument();
  });

  it('confirmar o pagamento grava, mostra "Salvo" e já leva o pedido "A preparar" para "Em preparação"', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('link', { name: /#5400/ }));
    expect(await screen.findByText('Rua A, 10')).toBeInTheDocument();
    // o número é só texto; o link da conversa é o "Entrar em contato"
    expect(screen.getByText('(11) 98765-4321').closest('a')).toBeNull();
    expect(screen.getByRole('link', { name: 'Entrar Em Contato' })).toHaveAttribute('href', 'https://wa.me/5511987654321');
    expect(screen.getByText('comprovante.png')).toBeInTheDocument();
    // antes de confirmar, a entrega não sai de "A preparar"
    expect(screen.getByLabelText('Situação Da Entrega')).toBeDisabled();
    expect(screen.getByText('Aguardando Confirmação Do Pagamento.')).toBeInTheDocument();

    // "Em análise" não começa o preparo
    await u.selectOptions(screen.getByLabelText('Situação Do Pagamento'), 'Em Análise');
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    expect((await repos.pedidos.obter(pedido.id))?.situacaoDaEntrega).toBe('A preparar');

    await u.selectOptions(screen.getByLabelText('Situação Do Pagamento'), 'Confirmado');
    await waitFor(() => expect(screen.getByLabelText('Situação Da Entrega')).toHaveValue('Em preparação'));
    const gravado = await repos.pedidos.obter(pedido.id);
    expect(gravado?.situacaoDoPagamento).toBe('Confirmado');
    expect(gravado?.situacaoDaEntrega).toBe('Em preparação');
    expect(screen.getByLabelText('Situação Da Entrega')).toBeEnabled();
    expect(screen.queryByText('Aguardando Confirmação Do Pagamento.')).not.toBeInTheDocument();
  });

  it('pedido antigo sem comprovante abre e mostra "Ainda não enviado"', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    // dado antigo: o pedido foi gravado antes da regra do comprovante obrigatório
    const lista = JSON.parse(localStorage.getItem('encomendas:pedidos')!) as Record<string, unknown>[];
    localStorage.setItem('encomendas:pedidos', JSON.stringify(lista.map(({ comprovante: _c, ...p }) => ({ ...p, situacaoDoPagamento: 'Aguardando pagamento' }))));
    renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByText('Ainda Não Enviado')).toBeInTheDocument();
  });

  it('"Entrar em contato" abre a conversa com o WhatsApp do cliente, sem mensagem pronta; sem "Avisar cliente" e sem Observações', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar('Confirmado');
    // pedido antigo com observação: ela não aparece mais
    await repos.pedidos.salvar({ ...pedido, observacoes: 'Sem lactose' });
    renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    const contato = await screen.findByRole('link', { name: 'Entrar Em Contato' });
    expect(contato).toHaveAttribute('href', 'https://wa.me/5511987654321');
    expect(contato).toHaveAttribute('target', '_blank');
    expect(screen.queryByRole('link', { name: /Avisar cliente/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Sem lactose')).not.toBeInTheDocument();
    expect(screen.queryByText(/Observações/)).not.toBeInTheDocument();
    // mudar a entrega não traz aviso com mensagem pronta
    await u.selectOptions(screen.getByLabelText('Situação Da Entrega'), 'Pronto');
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Avisar cliente/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Entrar Em Contato' })).toHaveLength(1);
  });

  it('sem telefone válido, "Entrar em contato" não aparece', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    await repos.pedidos.salvar({ ...pedido, dados: { ...pedido.dados, whatsapp: '123' } });
    renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByText('Rua A, 10')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Entrar Em Contato' })).not.toBeInTheDocument();
  });

  it('o "Salvo" some depois de 2 segundos', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar('Confirmado');
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('link', { name: /#5400/ }));
    await u.selectOptions(await screen.findByLabelText('Situação Da Entrega'), 'Pronto');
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
    await u.click(screen.getByRole('button', { name: 'Ver Comprovante' }));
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
    await u.click(await screen.findByRole('button', { name: 'Ver Comprovante' }));
    expect(await screen.findByText('Arquivo De Comprovante Inválido.')).toBeInTheDocument();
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
    await u.click(await screen.findByRole('button', { name: 'Ver Comprovante' }));
    expect(await screen.findByText('Permita Pop-ups Para Ver O Comprovante.')).toBeInTheDocument();
  });

  it('as pílulas mostram a contagem e filtram por grupo (padrão: Todos; Cancelados e Lixeira por último)', async () => {
    const u = userEvent.setup();
    const { repos, conta, pedido } = await preparar();
    const pago = await criarPedido(repos, conta, 'Confirmado');
    const indo = await criarPedido(repos, conta, 'Confirmado');
    await repos.pedidos.salvar({ ...indo, situacaoDaEntrega: 'Em transporte' });
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);

    const grupo = async () => screen.findByRole('group', { name: 'Grupos De Pedidos' });
    const pilula = (nome: string) => within(screen.getByRole('group', { name: 'Grupos De Pedidos' })).getByRole('button', { name: new RegExp(nome) });
    const linha = (n: number) => screen.queryByRole('link', { name: new RegExp(numeroDoPedido(n)) });
    const nomes = within(await grupo()).getAllByRole('button').map((b) => b.textContent!.replace(/\d+$/, ''));
    expect(nomes).toEqual(['Todos', 'Aguardando Pagamento', 'Pagamento Feito', 'Em Transporte', 'Finalizado', 'Cancelados', 'Lixeira']);
    expect(pilula('Todos')).toHaveAttribute('aria-pressed', 'true');
    expect(within(pilula('Todos')).getByText('3')).toBeInTheDocument();
    expect(within(pilula('Aguardando Pagamento')).getByText('1')).toBeInTheDocument();
    expect(within(pilula('Pagamento Feito')).getByText('1')).toBeInTheDocument();
    expect(within(pilula('Em Transporte')).getByText('1')).toBeInTheDocument();
    expect(within(pilula('Finalizado')).getByText('0')).toBeInTheDocument();
    expect(within(pilula('Lixeira')).getByText('0')).toBeInTheDocument();
    for (const n of [pedido.numero, pago.numero, indo.numero]) expect(linha(n)).toBeInTheDocument();

    await u.click(pilula('Aguardando Pagamento'));
    expect(pilula('Aguardando Pagamento')).toHaveAttribute('aria-pressed', 'true');
    expect(pilula('Todos')).toHaveAttribute('aria-pressed', 'false');
    expect(linha(pedido.numero)).toBeInTheDocument();
    expect(linha(pago.numero)).not.toBeInTheDocument();

    await u.click(pilula('Pagamento Feito'));
    expect(pilula('Pagamento Feito')).toHaveAttribute('aria-pressed', 'true');
    expect(pilula('Aguardando Pagamento')).toHaveAttribute('aria-pressed', 'false');
    expect(linha(pago.numero)).toBeInTheDocument();
    expect(linha(pedido.numero)).not.toBeInTheDocument();

    await u.click(pilula('Em Transporte'));
    expect(linha(indo.numero)).toBeInTheDocument();
    expect(linha(pago.numero)).not.toBeInTheDocument();

    await u.click(pilula('Finalizado'));
    expect(screen.getByText('Nenhum Pedido Aqui.')).toBeInTheDocument();
  });

  it('"Excluir" no detalhe manda o pedido para a Lixeira; lá, "Restaurar" o devolve', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Excluir' }));

    const pilula = (nome: string) => within(screen.getByRole('group', { name: 'Grupos De Pedidos' })).getByRole('button', { name: new RegExp(nome) });
    await screen.findByRole('group', { name: 'Grupos De Pedidos' });
    expect((await repos.pedidos.obter(pedido.id))?.excluidoEm).toEqual(expect.any(String));
    expect(within(pilula('Todos')).getByText('0')).toBeInTheDocument();
    expect(within(pilula('Aguardando Pagamento')).getByText('0')).toBeInTheDocument();
    expect(within(pilula('Lixeira')).getByText('1')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /#5400/ })).not.toBeInTheDocument();

    await u.click(pilula('Lixeira'));
    const item = (await screen.findByRole('link', { name: /#5400/ })).closest('li')!;
    await u.click(within(item).getByRole('button', { name: 'Restaurar' }));
    await waitFor(() => expect(within(pilula('Lixeira')).getByText('0')).toBeInTheDocument());
    expect(within(pilula('Todos')).getByText('1')).toBeInTheDocument();
    expect((await repos.pedidos.obter(pedido.id))?.excluidoEm).toBeUndefined();
  });

  it('na lixeira o detalhe do pedido é só leitura: situações, veículo, WhatsApp e comanda ficam desligados', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar('Confirmado');
    await repos.veiculos.salvar({ id: 'v1', nome: 'Fiorino', placa: 'ABC1D23', motorista: 'Zé', whatsappMotorista: '' });
    await repos.pedidos.salvar({ ...pedido, veiculoId: 'v1' });
    await repos.pedidos.excluir(pedido.id);
    renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByText(/Pedido Na Lixeira Desde/)).toBeInTheDocument();
    expect(screen.getByLabelText('Situação Do Pagamento')).toBeDisabled();
    expect(screen.getByLabelText('Situação Da Entrega')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Trocar Veículo' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: 'Entrar Em Contato' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimir Comanda' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: 'Imprimir Comanda' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '(11) 98765-4321' })).not.toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: 'Restaurar' }));
    await waitFor(() => expect(screen.getByLabelText('Situação Da Entrega')).toBeEnabled());
    expect(screen.getByRole('link', { name: 'Imprimir Comanda' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Entrar Em Contato' })).toHaveAttribute('href', 'https://wa.me/5511987654321');
    expect(screen.queryByText(/Pedido Na Lixeira Desde/)).not.toBeInTheDocument();
  });

  it('se "Apagar de vez" falhar, o erro aparece dentro da janela e o pedido continua', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    await repos.pedidos.excluir(pedido.id);
    const falha = { ...repos, pedidos: { ...repos.pedidos, apagar: async () => { throw new Error('sem espaço'); } } };
    renderizarApp('/adm/pedidos', { repositorios: falha });
    await entrarNoAdm(u);
    await screen.findByRole('group', { name: 'Grupos De Pedidos' });
    await u.click(within(screen.getByRole('group', { name: 'Grupos De Pedidos' })).getByRole('button', { name: /Lixeira/ }));
    const item = (await screen.findByRole('link', { name: /#5400/ })).closest('li')!;
    await u.click(within(item).getByRole('button', { name: 'Apagar De Vez' }));
    const janela = await screen.findByRole('dialog', { name: 'Apagar O Pedido #5400 Para Sempre?' });
    await u.click(within(janela).getByRole('button', { name: 'Apagar De Vez' }));
    expect(await within(janela).findByText(/Não Foi Possível Apagar/)).toBeInTheDocument();
    expect(await repos.pedidos.obter(pedido.id)).toBeDefined();
  });

  it('"Apagar de vez" pergunta antes e apaga o pedido e o comprovante; "Cancelar" não apaga', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    await repos.pedidos.salvar({
      ...pedido,
      comprovante: { nomeDoArquivo: 'pix.png', tipo: 'image/png', conteudo: 'data:image/png;base64,eA==', enviadoEm: '2026-10-06T12:00:00.000Z' },
    });
    await repos.pedidos.excluir(pedido.id);
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    const pilula = (nome: string) => within(screen.getByRole('group', { name: 'Grupos De Pedidos' })).getByRole('button', { name: new RegExp(nome) });
    await screen.findByRole('group', { name: 'Grupos De Pedidos' });
    await u.click(pilula('Lixeira'));
    const item = () => screen.getByRole('link', { name: /#5400/ }).closest('li')!;
    await screen.findByRole('link', { name: /#5400/ });

    await u.click(within(item()).getByRole('button', { name: 'Apagar De Vez' }));
    let janela = await screen.findByRole('dialog', { name: 'Apagar O Pedido #5400 Para Sempre?' });
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await repos.pedidos.obter(pedido.id)).toBeDefined();

    await u.click(within(item()).getByRole('button', { name: 'Apagar De Vez' }));
    janela = await screen.findByRole('dialog', { name: 'Apagar O Pedido #5400 Para Sempre?' });
    await u.click(within(janela).getByRole('button', { name: 'Apagar De Vez' }));
    await waitFor(() => expect(screen.queryByRole('link', { name: /#5400/ })).not.toBeInTheDocument());
    expect(await repos.pedidos.obter(pedido.id)).toBeUndefined();
    expect(localStorage.getItem(`encomendas:comprovante:${pedido.id}`)).toBeNull();
    expect(screen.getByText('Nenhum Pedido Ainda.')).toBeInTheDocument();
  });

  it('"Sair" volta para o formulário de acesso', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('link', { name: /#5400/ });
    await u.click(screen.getByRole('button', { name: 'Sair' }));
    expect(await screen.findByRole('heading', { name: 'Acesso Administrativo' })).toBeInTheDocument();
  });
});

describe('ADM: Pedidos — filtro no endereço e falha ao carregar', () => {
  it('cada pílula fica no endereço (?aba=): ao voltar de um pedido, o filtro continua o mesmo', async () => {
    const u = userEvent.setup();
    const { repos, conta, pedido } = await preparar();
    const pago = await criarPedido(repos, conta);
    await repos.pedidos.salvar({ ...pago, situacaoDoPagamento: 'Confirmado' });
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    const pilula = (nome: string) => within(screen.getByRole('group', { name: 'Grupos De Pedidos' })).getByRole('button', { name: new RegExp(nome) });
    await screen.findByRole('group', { name: 'Grupos De Pedidos' });

    await u.click(pilula('Pagamento Feito'));
    await u.click(screen.getByRole('link', { name: new RegExp(numeroDoPedido(pago.numero)) }));
    await u.click(await screen.findByRole('link', { name: 'Voltar' }));

    await screen.findByRole('group', { name: 'Grupos De Pedidos' });
    expect(pilula('Pagamento Feito')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('link', { name: new RegExp(numeroDoPedido(pago.numero)) })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: new RegExp(numeroDoPedido(pedido.numero)) })).not.toBeInTheDocument();
  });

  it('abrir o endereço de uma pílula já mostra o filtro dela', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/adm/pedidos?aba=aguardando-pagamento', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('group', { name: 'Grupos De Pedidos' });
    expect(within(screen.getByRole('group', { name: 'Grupos De Pedidos' })).getByRole('button', { name: /Aguardando Pagamento/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('se a lista não carrega (sem conexão com o servidor), avisa em vez de dizer que não há pedidos', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    vi.spyOn(repos.pedidos, 'listar').mockRejectedValue(new Error('Sem conexão com o sistema.'));
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByText('Não Foi Possível Carregar Os Pedidos.')).toBeInTheDocument();
    expect(screen.queryByText('Nenhum Pedido Ainda.')).not.toBeInTheDocument();
  });
});
