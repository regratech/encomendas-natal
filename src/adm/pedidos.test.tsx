import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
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
  it('sem sessão, qualquer tela do ADM leva à página única de entrar', async () => {
    renderizarApp('/adm/pedidos');
    expect(await screen.findByRole('heading', { name: 'Entrar', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Áreas da administração' })).not.toBeInTheDocument();
    // a página de entrar tem a própria moldura (16/10/2026): sem o topo da loja; os logos dela são decorativos (o link diz "Início")
    expect(screen.queryByRole('banner')).toBeNull();
    expect(screen.queryAllByAltText('Regra 3')).toHaveLength(0);
    expect(document.querySelectorAll('[data-tela-de-acesso] img[aria-hidden="true"]').length).toBeGreaterThan(0);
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
    expect(await screen.findByRole('heading', { name: 'Todos os pedidos' })).toBeInTheDocument();
    const menu = screen.getByRole('navigation', { name: 'Áreas da administração' });
    for (const nome of ['Todos os pedidos', 'Entregas', 'Relatório', 'Configurações']) {
      expect(within(menu).getByRole('link', { name: nome })).toBeInTheDocument();
    }
  });

  it('a lista mostra o pedido "#5400" com o cliente e "R$ 164,40"', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    const link = await screen.findByRole('link', { name: 'Abrir pedido #5400' });
    expect(link).toHaveAttribute('href', `/adm/pedidos/${pedido.id}`);
    const cartao = within(link.closest('li')!);
    expect(cartao.getByText('#5400')).toBeInTheDocument();
    expect(cartao.getByText('Ana Souza')).toBeInTheDocument();
    expect(cartao.getByText(/164,40/)).toBeInTheDocument();
  });

  it('sem pedidos, a lista diz "Nenhum pedido registrado."', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/pedidos');
    await entrarNoAdm(u);
    expect(await screen.findByText('Nenhum pedido registrado.')).toBeInTheDocument();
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
    expect(screen.getByRole('link', { name: 'Entrar em contato' })).toHaveAttribute('href', 'https://wa.me/5511987654321');
    // o botão do WhatsApp de todo o sistema (26/10/2026): o logo oficial, em outra aba
    expect(screen.getByRole('link', { name: 'Entrar em contato' }).querySelector('svg[data-icone="whatsapp"]')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Entrar em contato' })).toHaveAttribute('target', '_blank');
    expect(screen.getByText('comprovante.png')).toBeInTheDocument();
    // antes de confirmar, a entrega não sai de "A preparar"
    expect(screen.getByLabelText('Situação da entrega')).toBeDisabled();
    expect(screen.getByText('Aguardando confirmação do pagamento.')).toBeInTheDocument();

    // "Em análise" não começa o preparo
    await u.selectOptions(screen.getByLabelText('Situação do pagamento'), 'Em análise');
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    expect((await repos.pedidos.obter(pedido.id))?.situacaoDaEntrega).toBe('A preparar');

    await u.selectOptions(screen.getByLabelText('Situação do pagamento'), 'Confirmado');
    await waitFor(() => expect(screen.getByLabelText('Situação da entrega')).toHaveValue('Em preparação'));
    const gravado = await repos.pedidos.obter(pedido.id);
    expect(gravado?.situacaoDoPagamento).toBe('Confirmado');
    expect(gravado?.situacaoDaEntrega).toBe('Em preparação');
    expect(screen.getByLabelText('Situação da entrega')).toBeEnabled();
    expect(screen.queryByText('Aguardando confirmação do pagamento.')).not.toBeInTheDocument();
  });

  it('pedido antigo sem comprovante abre e mostra "Ainda não enviado"', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    // dado antigo: o pedido foi gravado antes da regra do comprovante obrigatório
    const lista = JSON.parse(localStorage.getItem('encomendas:pedidos')!) as Record<string, unknown>[];
    localStorage.setItem('encomendas:pedidos', JSON.stringify(lista.map(({ comprovante: _c, ...p }) => ({ ...p, situacaoDoPagamento: 'Aguardando pagamento' }))));
    renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByText('Ainda não enviado')).toBeInTheDocument();
  });

  it('"Entrar em contato" abre a conversa com o WhatsApp do cliente, sem mensagem pronta; sem "Avisar cliente"', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar('Confirmado');
    renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    const contato = await screen.findByRole('link', { name: 'Entrar em contato' });
    expect(contato).toHaveAttribute('href', 'https://wa.me/5511987654321');
    expect(contato).toHaveAttribute('target', '_blank');
    expect(screen.queryByRole('link', { name: /Avisar cliente/ })).not.toBeInTheDocument();
    // mudar a entrega não traz aviso com mensagem pronta
    await u.selectOptions(screen.getByLabelText('Situação da entrega'), 'Pronto');
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Avisar cliente/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Entrar em contato' })).toHaveLength(1);
  });

  it('a observação do cliente (10/11/2026): no detalhe, com as quebras de linha; na lista, um sinal com o texto ao passar o mouse; sem ela, nada', async () => {
    const u = userEvent.setup();
    const { repos, conta, pedido } = await preparar();
    const OBSERVACAO = 'Sem lactose.\nTocar o interfone 2x';
    await repos.pedidos.salvar({ ...pedido, observacoes: OBSERVACAO });
    const semObservacao = await criarPedido(repos, conta);
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    const linha = (await screen.findByRole('link', { name: `Abrir pedido ${numeroDoPedido(pedido.numero)}` })).closest('li')!;
    expect(within(linha).getByRole('img', { name: 'Tem observação' })).toHaveAttribute('title', OBSERVACAO);
    const outra = screen.getByRole('link', { name: `Abrir pedido ${numeroDoPedido(semObservacao.numero)}` }).closest('li')!;
    expect(within(outra).queryByRole('img', { name: 'Tem observação' })).toBeNull();

    await u.click(within(linha).getByRole('link', { name: /Abrir pedido/ }));
    expect(await screen.findByRole('heading', { name: 'Observação' })).toBeInTheDocument();
    const texto = screen.getByText(/Sem lactose\./);
    expect(texto.textContent).toBe(OBSERVACAO);
    expect(texto).toHaveClass('whitespace-pre-line');
  });

  it('o pedido sem observação não mostra o campo no detalhe', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByText('Rua A, 10')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Observação' })).toBeNull();
  });
  it('sem telefone válido, "Entrar em contato" não aparece', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    await repos.pedidos.salvar({ ...pedido, dados: { ...pedido.dados, whatsapp: '123' } });
    renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByText('Rua A, 10')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Entrar em contato' })).not.toBeInTheDocument();
  });

  it('o "Salvo" some depois de 2 segundos', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar('Confirmado');
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('link', { name: /#5400/ }));
    await u.selectOptions(await screen.findByLabelText('Situação da entrega'), 'Pronto');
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

  it('não há pílulas de situação no topo: só listas de escolha (Mostrar, Pagamento, Entrega e Modalidade); "Mostrar" traz a contagem e o padrão é Ativos', async () => {
    const u = userEvent.setup();
    const { repos, conta, pedido } = await preparar();
    const pago = await criarPedido(repos, conta, 'Confirmado');
    const indo = await criarPedido(repos, conta, 'Confirmado');
    await repos.pedidos.salvar({ ...indo, situacaoDaEntrega: 'Em transporte' });
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);

    const filtros = await screen.findByRole('group', { name: 'Filtros' });
    const linha = (n: number) => screen.queryByRole('link', { name: new RegExp(numeroDoPedido(n)) });
    expect(screen.queryByRole('group', { name: 'Grupos de Pedidos' })).toBeNull();
    for (const nome of [/^Todos/, /Aguardando pagamento/, /Pagamento feito/, /Em transporte/, /Finalizado/, /Cancelados/, /^Lixeira/]) expect(screen.queryByRole('button', { name: nome })).toBeNull();
    expect(within(filtros).getAllByRole('combobox').map((c) => (c as HTMLSelectElement).labels[0]?.textContent)).toEqual(['Mostrar', 'Pagamento', 'Entrega', 'Modalidade']);
    const mostrar = within(filtros).getByLabelText('Mostrar');
    expect(mostrar).toHaveValue('Ativos');
    expect(within(mostrar).getAllByRole('option').map((o) => o.textContent)).toEqual(['Ativos (3)', 'Cancelados (0)', 'Lixeira (0)']);
    for (const n of [pedido.numero, pago.numero, indo.numero]) expect(linha(n)).toBeInTheDocument();

    await u.selectOptions(screen.getByLabelText('Pagamento'), 'Comprovante enviado');
    expect(linha(pedido.numero)).toBeInTheDocument();
    expect(linha(pago.numero)).not.toBeInTheDocument();

    await u.selectOptions(screen.getByLabelText('Pagamento'), 'Confirmado');
    expect(linha(pago.numero)).toBeInTheDocument();
    expect(linha(pedido.numero)).not.toBeInTheDocument();

    await u.selectOptions(screen.getByLabelText('Entrega'), 'Em transporte');
    expect(linha(indo.numero)).toBeInTheDocument();
    expect(linha(pago.numero)).not.toBeInTheDocument();

    await u.selectOptions(screen.getByLabelText('Entrega'), 'Entregue');
    expect(screen.getByText('Nenhum pedido com estes filtros.')).toBeInTheDocument();

    await u.selectOptions(screen.getByLabelText('Pagamento'), '');
    await u.selectOptions(screen.getByLabelText('Entrega'), '');
    await u.selectOptions(mostrar, 'Cancelados');
    expect(screen.getByText('Nenhum pedido cancelado.')).toBeInTheDocument();
  });

  it('"Excluir" no detalhe manda o pedido para a Lixeira; lá, "Restaurar" o devolve', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Excluir' }));

    const opcoes = () => within(screen.getByLabelText('Mostrar')).getAllByRole('option').map((o) => o.textContent);
    await screen.findByLabelText('Mostrar');
    expect((await repos.pedidos.obter(pedido.id))?.excluidoEm).toEqual(expect.any(String));
    expect(opcoes()).toEqual(['Ativos (0)', 'Cancelados (0)', 'Lixeira (1)']);
    expect(screen.queryByRole('link', { name: /#5400/ })).not.toBeInTheDocument();

    await u.selectOptions(screen.getByLabelText('Mostrar'), 'Lixeira');
    const item = (await screen.findByRole('link', { name: /#5400/ })).closest('li')!;
    await u.click(within(item).getByRole('button', { name: 'Restaurar' }));
    await waitFor(() => expect(opcoes()).toEqual(['Ativos (1)', 'Cancelados (0)', 'Lixeira (0)']));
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
    expect(await screen.findByText(/Pedido na lixeira desde/)).toBeInTheDocument();
    expect(screen.getByLabelText('Situação do pagamento')).toBeDisabled();
    expect(screen.getByLabelText('Situação da entrega')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Trocar veículo' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: 'Entrar em contato' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimir comanda' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: 'Imprimir comanda' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '(11) 98765-4321' })).not.toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: 'Restaurar' }));
    await waitFor(() => expect(screen.getByLabelText('Situação da entrega')).toBeEnabled());
    expect(screen.getByRole('link', { name: 'Imprimir comanda' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Entrar em contato' })).toHaveAttribute('href', 'https://wa.me/5511987654321');
    expect(screen.queryByText(/Pedido na lixeira desde/)).not.toBeInTheDocument();
  });

  it('se "Apagar de vez" falhar, o erro aparece dentro da janela e o pedido continua', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    await repos.pedidos.excluir(pedido.id);
    const falha = { ...repos, pedidos: { ...repos.pedidos, apagar: async () => { throw new Error('sem espaço'); } } };
    renderizarApp('/adm/pedidos', { repositorios: falha });
    await entrarNoAdm(u);
    await u.selectOptions(await screen.findByLabelText('Mostrar'), 'Lixeira');
    const item = (await screen.findByRole('link', { name: /#5400/ })).closest('li')!;
    await u.click(within(item).getByRole('button', { name: 'Apagar de vez' }));
    const janela = await screen.findByRole('dialog', { name: 'Apagar o pedido #5400 para sempre?' });
    await u.click(within(janela).getByRole('button', { name: 'Apagar de vez' }));
    expect(await within(janela).findByText(/Não foi possível apagar/)).toBeInTheDocument();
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
    await u.selectOptions(await screen.findByLabelText('Mostrar'), 'Lixeira');
    const item = () => screen.getByRole('link', { name: /#5400/ }).closest('li')!;
    await screen.findByRole('link', { name: /#5400/ });

    await u.click(within(item()).getByRole('button', { name: 'Apagar de vez' }));
    let janela = await screen.findByRole('dialog', { name: 'Apagar o pedido #5400 para sempre?' });
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await repos.pedidos.obter(pedido.id)).toBeDefined();

    await u.click(within(item()).getByRole('button', { name: 'Apagar de vez' }));
    janela = await screen.findByRole('dialog', { name: 'Apagar o pedido #5400 para sempre?' });
    await u.click(within(janela).getByRole('button', { name: 'Apagar de vez' }));
    await waitFor(() => expect(screen.queryByRole('link', { name: /#5400/ })).not.toBeInTheDocument());
    expect(await repos.pedidos.obter(pedido.id)).toBeUndefined();
    expect(localStorage.getItem(`encomendas:comprovante:${pedido.id}`)).toBeNull();
    expect(screen.getByText('Nenhum pedido registrado.')).toBeInTheDocument();
  });

  it('"Sair" volta para a página de entrar geral, na raiz do site (06/11/2026)', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('link', { name: /#5400/ });
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, origin: window.location.origin, assign });
    await u.click(screen.getByRole('button', { name: 'Sair' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith(`${window.location.origin}/`));
  });
});

describe('ADM: Pedidos — filtro no endereço e falha ao carregar', () => {
  it('a escolha de "Mostrar" fica no endereço (?aba=): ao voltar de um pedido, continua a mesma', async () => {
    const u = userEvent.setup();
    const { repos, conta, pedido } = await preparar();
    const cancelado = await criarPedido(repos, conta);
    await repos.pedidos.cancelar(cancelado.id);
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);

    await u.selectOptions(await screen.findByLabelText('Mostrar'), 'Cancelados');
    await u.click(screen.getByRole('link', { name: new RegExp(numeroDoPedido(cancelado.numero)) }));
    await u.click(await screen.findByRole('link', { name: 'Voltar' }));

    expect(await screen.findByLabelText('Mostrar')).toHaveValue('Cancelados');
    expect(screen.getByRole('link', { name: new RegExp(numeroDoPedido(cancelado.numero)) })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: new RegExp(numeroDoPedido(pedido.numero)) })).not.toBeInTheDocument();
  });

  it('abrir o endereço ?aba=lixeira ou ?aba=cancelados já mostra essa escolha; um endereço antigo de pílula (?aba=aguardando-pagamento) cai em Ativos', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    await repos.pedidos.excluir(pedido.id);
    renderizarApp('/adm/pedidos?aba=lixeira', { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByLabelText('Mostrar')).toHaveValue('Lixeira');
    expect(screen.getByRole('button', { name: 'Restaurar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apagar de vez' })).toBeInTheDocument();
    cleanup();

    renderizarApp('/adm/pedidos?aba=cancelados', { repositorios: repos });
    expect(await screen.findByLabelText('Mostrar')).toHaveValue('Cancelados');
    cleanup();

    renderizarApp('/adm/pedidos?aba=aguardando-pagamento', { repositorios: repos });
    expect(await screen.findByLabelText('Mostrar')).toHaveValue('Ativos');
  });

  it('se a lista não carrega (sem conexão com o servidor), avisa em vez de dizer que não há pedidos', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    vi.spyOn(repos.pedidos, 'listar').mockRejectedValue(new Error('Sem conexão com o sistema.'));
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByText('Não foi possível carregar os pedidos.')).toBeInTheDocument();
    expect(screen.queryByText('Nenhum pedido registrado.')).not.toBeInTheDocument();
  });
});
