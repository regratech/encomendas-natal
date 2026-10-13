import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import type { NovoPedido, Pedido } from '@/dominio/pedidos';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';
import { abrirNoAdm, type Usuario } from '../../testes/estoque';
import { renderizarApp } from '../../testes/renderizar';

const TORTA = 'torta-mousse-de-alho-poro';

function novo(nome: string, extra: Partial<NovoPedido> = {}): NovoPedido {
  return {
    contaId: `conta-${nome}`,
    itens: [{ produtoId: TORTA, nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
    subtotal: 164.4,
    total: 164.4,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento: 'Comprovante enviado',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: `${nome} Souza`, email: `${nome.toLowerCase()}@ex.com`, whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    entrega: { tipo: 'entrega' },
    ...extra,
  };
}

/**
 * Quatro pedidos: Ana (#5400, comprovante enviado, a preparar), Bia (#5401, a combinar, aguardando pagamento, retirada),
 * Caio (#5402, pago, em preparação) e Duda (#5403, pago, pronto).
 */
async function preparar() {
  const repos = criarRepositoriosLocais(localStorage);
  const ana = await repos.pedidos.criar(novo('Ana'));
  const bia = await repos.pedidos.criar(novo('Bia', { formaDePagamento: 'a-combinar', comprovante: undefined, situacaoDoPagamento: 'Aguardando pagamento', endereco: undefined, entrega: { tipo: 'retirada', enderecoRetirada: 'Rua do Buffet, 100' } }));
  const caio = await repos.pedidos.criar(novo('Caio'));
  await repos.pedidos.salvar({ ...caio, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' });
  const duda = await repos.pedidos.criar(novo('Duda'));
  await repos.pedidos.salvar({ ...duda, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Pronto', veiculoId: 'v1' });
  return { repos, ana, bia, caio, duda };
}

const lista = () => screen.getByRole('list', { name: 'Lista De Pedidos' });
const numerosNaLista = () =>
  within(lista())
    .getAllByRole('link')
    .map((l) => l.getAttribute('aria-label')!.replace('Abrir Pedido ', ''));
const caixa = (numero: string) => screen.getByRole('checkbox', { name: `Selecionar Pedido ${numero}` });
const todos = () => screen.getByRole('checkbox', { name: 'Selecionar Todos Os Visíveis' });
const linhaDaJanela = (janela: HTMLElement, numero: string) => within(janela).getByText(numero).closest('li') as HTMLElement;
const guardado = async (repos: Repositorios, p: Pedido) => (await repos.pedidos.obter(p.id))!;

async function abrir(repos: Repositorios, rota = '/adm/pedidos') {
  const { u } = await abrirNoAdm(rota, repos);
  await screen.findByRole('list', { name: 'Lista De Pedidos' });
  return u;
}

async function selecionar(u: Usuario, ...numeros: string[]) {
  for (const n of numeros) await u.click(caixa(n));
}

describe('ADM: Todos Os Pedidos, seleção', () => {
  it('cada pedido tem a caixa de seleção; "Selecionar Todos Os Visíveis" marca e desmarca os da tela; a contagem acompanha', async () => {
    const { repos } = await preparar();
    const u = await abrir(repos);
    expect(screen.getByText('Nenhum Selecionado')).toBeInTheDocument();
    // sem seleção, as ações em lote ficam desligadas
    expect(screen.getByRole('button', { name: 'Mudar Pagamento' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mudar Entrega' })).toBeDisabled();

    await u.click(caixa('#5400'));
    expect(screen.getByText('1 Selecionado')).toBeInTheDocument();
    expect(todos()).not.toBeChecked();
    expect(todos()).toBePartiallyChecked();
    expect(screen.getByRole('button', { name: 'Mudar Pagamento' })).toBeEnabled();

    await u.click(todos());
    expect(screen.getByText('4 Selecionados')).toBeInTheDocument();
    for (const n of ['#5400', '#5401', '#5402', '#5403']) expect(caixa(n)).toBeChecked();
    expect(todos()).toBeChecked();

    await u.click(caixa('#5402'));
    expect(screen.getByText('3 Selecionados')).toBeInTheDocument();
    await u.click(todos());
    await u.click(todos());
    expect(screen.getByText('Nenhum Selecionado')).toBeInTheDocument();
    for (const n of ['#5400', '#5401', '#5402', '#5403']) expect(caixa(n)).not.toBeChecked();
  });

  it('"Selecionar Todos Os Visíveis" vale só para o que o filtro mostra; o que sai da tela sai da conta', async () => {
    const { repos } = await preparar();
    const u = await abrir(repos);
    await u.selectOptions(screen.getByLabelText('Pagamento'), 'Confirmado');
    expect(numerosNaLista()).toEqual(['#5403', '#5402']);
    await u.click(todos());
    expect(screen.getByText('2 Selecionados')).toBeInTheDocument();

    // sem o filtro, os outros dois aparecem desmarcados
    await u.selectOptions(screen.getByLabelText('Pagamento'), 'Todos Os Pagamentos');
    expect(screen.getByText('2 Selecionados')).toBeInTheDocument();
    expect(caixa('#5400')).not.toBeChecked();
    expect(caixa('#5403')).toBeChecked();

    // com outro filtro, os selecionados que saíram da tela não entram na conta nem no lote
    await u.selectOptions(screen.getByLabelText('Entrega'), 'A Preparar');
    expect(numerosNaLista()).toEqual(['#5401', '#5400']);
    expect(screen.getByText('Nenhum Selecionado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mudar Entrega' })).toBeDisabled();
  });
});

describe('ADM: Todos Os Pedidos, mudança em lote', () => {
  it('entrega: escolhe a situação, revisa (o que muda e o que fica de fora, com o motivo), confirma e vê o resultado de cada pedido', async () => {
    const { repos, ana, bia, caio, duda } = await preparar();
    const u = await abrir(repos);
    await u.click(todos());
    await u.click(screen.getByRole('button', { name: 'Mudar Entrega' }));

    const janela = await screen.findByRole('dialog', { name: 'Mudar Situação Da Entrega' });
    expect(within(janela).getByText('4 Pedidos Selecionados. Só A Situação Da Entrega Muda.')).toBeInTheDocument();
    // antes de escolher, lista os selecionados e não deixa confirmar
    const selecionados = within(janela).getByRole('list', { name: 'Pedidos Selecionados' });
    expect(within(selecionados).getAllByRole('listitem')).toHaveLength(4);
    expect(within(janela).getByRole('button', { name: 'Confirmar Mudança' })).toBeDisabled();
    expect(within(within(janela).getByLabelText('Nova Situação Da Entrega')).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Escolha Uma Opção',
      'A Preparar',
      'Em Preparação',
      'Pronto',
      'Em Transporte',
      'Entregue',
    ]);

    await u.selectOptions(within(janela).getByLabelText('Nova Situação Da Entrega'), 'Pronto');
    expect(within(janela).getByText('1 Pedido Será Alterado · 3 Não Serão Alterados')).toBeInTheDocument();
    expect(linhaDaJanela(janela, '#5402')).toHaveTextContent('Caio Souza');
    expect(linhaDaJanela(janela, '#5402')).toHaveTextContent('De Em Preparação Para Pronto');
    expect(linhaDaJanela(janela, '#5400')).toHaveTextContent('Não Será Alterado: Aguardando Confirmação Do Pagamento.');
    expect(linhaDaJanela(janela, '#5401')).toHaveTextContent('Não Será Alterado: Aguardando Confirmação Do Pagamento.');
    expect(linhaDaJanela(janela, '#5403')).toHaveTextContent('Não Será Alterado: O Pedido Já Está Nessa Situação.');
    // nada foi gravado só por revisar
    expect((await guardado(repos, caio)).situacaoDaEntrega).toBe('Em preparação');

    await u.click(within(janela).getByRole('button', { name: 'Confirmar Mudança' }));
    const resultado = await screen.findByRole('dialog', { name: 'Resultado Da Mudança' });
    expect(within(resultado).getByText('1 Pedido Alterado · 3 Não Alterados')).toBeInTheDocument();
    const porPedido = within(resultado).getByRole('list', { name: 'Resultado Por Pedido' });
    expect(within(porPedido).getAllByRole('listitem')).toHaveLength(4);
    expect(linhaDaJanela(resultado, '#5402')).toHaveTextContent('Alterado: De Em Preparação Para Pronto');
    expect(linhaDaJanela(resultado, '#5400')).toHaveTextContent('Não Alterado: Aguardando Confirmação Do Pagamento.');
    expect(linhaDaJanela(resultado, '#5403')).toHaveTextContent('Não Alterado: O Pedido Já Está Nessa Situação.');

    // os válidos mudaram mesmo com os outros de fora; só a entrega mudou
    expect(await guardado(repos, caio)).toEqual({ ...caio, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Pronto' });
    expect((await guardado(repos, ana)).situacaoDaEntrega).toBe('A preparar');
    expect((await guardado(repos, bia)).situacaoDaEntrega).toBe('A preparar');
    expect(await guardado(repos, duda)).toEqual({ ...duda, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Pronto', veiculoId: 'v1' });

    await u.click(within(resultado).getByRole('button', { name: 'Concluir' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // a lista já mostra a situação nova e a seleção foi limpa
    await waitFor(() => expect(within(caixa('#5402').closest('li')!).getByText('Pronto')).toBeInTheDocument());
    expect(screen.getByText('Nenhum Selecionado')).toBeInTheDocument();
  });

  it('pagamento: confirmar em lote leva os "A Preparar" para "Em Preparação" (a mesma regra de um pedido só) e a revisão avisa disso', async () => {
    const { repos, ana, bia, duda } = await preparar();
    const u = await abrir(repos);
    await selecionar(u, '#5400', '#5401', '#5403');
    await u.click(screen.getByRole('button', { name: 'Mudar Pagamento' }));

    const janela = await screen.findByRole('dialog', { name: 'Mudar Situação Do Pagamento' });
    expect(within(janela).getByText('3 Pedidos Selecionados. Só A Situação Do Pagamento Muda.')).toBeInTheDocument();
    await u.selectOptions(within(janela).getByLabelText('Nova Situação Do Pagamento'), 'Confirmado');
    expect(within(janela).getByText('2 Pedidos Serão Alterados · 1 Não Será Alterado')).toBeInTheDocument();
    expect(linhaDaJanela(janela, '#5400')).toHaveTextContent('De Comprovante Enviado Para Confirmado. A Entrega Passa Para Em Preparação');
    expect(linhaDaJanela(janela, '#5401')).toHaveTextContent('De Aguardando Pagamento Para Confirmado. A Entrega Passa Para Em Preparação');
    expect(linhaDaJanela(janela, '#5403')).toHaveTextContent('Não Será Alterado: O Pedido Já Está Nessa Situação.');

    await u.click(within(janela).getByRole('button', { name: 'Confirmar Mudança' }));
    const resultado = await screen.findByRole('dialog', { name: 'Resultado Da Mudança' });
    expect(within(resultado).getByText('2 Pedidos Alterados · 1 Não Alterado')).toBeInTheDocument();
    expect(await guardado(repos, ana)).toEqual({ ...ana, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' });
    expect(await guardado(repos, bia)).toMatchObject({ situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação', formaDePagamento: 'a-combinar' });
    // o que já estava adiante não volta
    expect((await guardado(repos, duda)).situacaoDaEntrega).toBe('Pronto');
  });

  it('se nenhum dos selecionados pode mudar, não deixa confirmar; "Cancelar" fecha sem gravar e mantém a seleção', async () => {
    const { repos, ana } = await preparar();
    const mudar = vi.spyOn(repos.pedidos, 'mudarEmLote');
    const u = await abrir(repos);
    await selecionar(u, '#5400', '#5401');
    await u.click(screen.getByRole('button', { name: 'Mudar Entrega' }));
    const janela = await screen.findByRole('dialog', { name: 'Mudar Situação Da Entrega' });
    await u.selectOptions(within(janela).getByLabelText('Nova Situação Da Entrega'), 'Em Transporte');
    expect(within(janela).getByText('0 Pedidos Serão Alterados · 2 Não Serão Alterados')).toBeInTheDocument();
    expect(within(janela).getByRole('button', { name: 'Confirmar Mudança' })).toBeDisabled();
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mudar).not.toHaveBeenCalled();
    expect((await guardado(repos, ana)).situacaoDaEntrega).toBe('A preparar');
    expect(screen.getByText('2 Selecionados')).toBeInTheDocument();
  });

  it('o lote vai numa chamada só ao repositório, com os pedidos selecionados e só o campo escolhido', async () => {
    const { repos, caio, duda } = await preparar();
    const mudar = vi.spyOn(repos.pedidos, 'mudarEmLote');
    const salvar = vi.spyOn(repos.pedidos, 'salvar');
    const u = await abrir(repos);
    await selecionar(u, '#5402', '#5403');
    await u.click(screen.getByRole('button', { name: 'Mudar Entrega' }));
    const janela = await screen.findByRole('dialog', { name: 'Mudar Situação Da Entrega' });
    await u.selectOptions(within(janela).getByLabelText('Nova Situação Da Entrega'), 'Em Transporte');
    expect(within(janela).getByText('O Veículo De Cada Pedido Pode Ser Escolhido Depois, Em Entregas.')).toBeInTheDocument();
    await u.click(within(janela).getByRole('button', { name: 'Confirmar Mudança' }));
    await screen.findByRole('dialog', { name: 'Resultado Da Mudança' });
    expect(mudar).toHaveBeenCalledTimes(1);
    expect(mudar).toHaveBeenCalledWith({ ids: [duda.id, caio.id], campo: 'situacaoDaEntrega', valor: 'Em transporte' });
    expect(salvar).not.toHaveBeenCalled();
    expect((await guardado(repos, duda)).veiculoId).toBe('v1');
  });

  it('o resultado mostrado é o que o servidor devolveu: pedido que mudou por fora entre a revisão e a confirmação aparece como não alterado', async () => {
    const { repos, caio, duda } = await preparar();
    const u = await abrir(repos);
    await selecionar(u, '#5402', '#5403');
    await u.click(screen.getByRole('button', { name: 'Mudar Entrega' }));
    const janela = await screen.findByRole('dialog', { name: 'Mudar Situação Da Entrega' });
    await u.selectOptions(within(janela).getByLabelText('Nova Situação Da Entrega'), 'Entregue');
    expect(within(janela).getByText('2 Pedidos Serão Alterados · 0 Não Serão Alterados')).toBeInTheDocument();
    // enquanto a janela está aberta, outra pessoa manda o pedido da Duda para a lixeira
    await repos.pedidos.excluir(duda.id);
    await u.click(within(janela).getByRole('button', { name: 'Confirmar Mudança' }));
    const resultado = await screen.findByRole('dialog', { name: 'Resultado Da Mudança' });
    expect(within(resultado).getByText('1 Pedido Alterado · 1 Não Alterado')).toBeInTheDocument();
    expect(linhaDaJanela(resultado, '#5403')).toHaveTextContent('Não Alterado: O Pedido Está Na Lixeira.');
    expect(linhaDaJanela(resultado, '#5402')).toHaveTextContent('Alterado: De Em Preparação Para Entregue');
    expect((await guardado(repos, caio)).situacaoDaEntrega).toBe('Entregue');
    expect((await guardado(repos, duda)).situacaoDaEntrega).toBe('Pronto');
  });

  it('se o servidor falhar, avisa dentro da janela e nada muda', async () => {
    const { repos, caio } = await preparar();
    vi.spyOn(repos.pedidos, 'mudarEmLote').mockRejectedValue(new Error('Sem conexão com o sistema.'));
    const u = await abrir(repos);
    await selecionar(u, '#5402');
    await u.click(screen.getByRole('button', { name: 'Mudar Entrega' }));
    const janela = await screen.findByRole('dialog', { name: 'Mudar Situação Da Entrega' });
    await u.selectOptions(within(janela).getByLabelText('Nova Situação Da Entrega'), 'Pronto');
    await u.click(within(janela).getByRole('button', { name: 'Confirmar Mudança' }));
    expect(await within(janela).findByText('Não Foi Possível Salvar. Nenhum Pedido Foi Alterado.')).toBeInTheDocument();
    expect((await guardado(repos, caio)).situacaoDaEntrega).toBe('Em preparação');
  });

  it('na Lixeira não há seleção nem ações em lote', async () => {
    const { repos, ana } = await preparar();
    await repos.pedidos.excluir(ana.id);
    const u = await abrir(repos);
    await u.click(within(screen.getByRole('group', { name: 'Grupos De Pedidos' })).getByRole('button', { name: /Lixeira/ }));
    await screen.findByRole('button', { name: 'Restaurar' });
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mudar Pagamento' })).toBeNull();
  });
});

describe('ADM: Todos Os Pedidos, filtros em lista', () => {
  it('pagamento, entrega e modalidade são listas de seleção (o Seletor do sistema), com as opções em Title Case', async () => {
    const { repos } = await preparar();
    await abrir(repos);
    const filtros = screen.getByRole('group', { name: 'Filtros' });
    const opcoes = (rotulo: string) => within(within(filtros).getByLabelText(rotulo)).getAllByRole('option').map((o) => o.textContent);
    for (const rotulo of ['Pagamento', 'Entrega', 'Modalidade']) {
      const campo = within(filtros).getByLabelText(rotulo);
      expect(campo.tagName).toBe('SELECT');
      expect(campo).toHaveClass('appearance-none', 'h-11'); // o visual do Seletor
      expect(campo).toHaveValue('');
    }
    expect(opcoes('Pagamento')).toEqual(['Todos Os Pagamentos', 'Aguardando Pagamento', 'Comprovante Enviado', 'Em Análise', 'Confirmado']);
    expect(opcoes('Entrega')).toEqual(['Todas As Situações Da Entrega', 'A Preparar', 'Em Preparação', 'Pronto', 'Em Transporte', 'Entregue']);
    expect(opcoes('Modalidade')).toEqual(['Entrega E Retirada', 'Entrega', 'Retirada']);
    expect(within(filtros).queryByRole('textbox')).toBeNull();
  });

  it('cada filtro mostra só os pedidos dele; juntos, valem os dois; com a pílula do grupo também', async () => {
    const { repos } = await preparar();
    const u = await abrir(repos);
    expect(numerosNaLista()).toEqual(['#5403', '#5402', '#5401', '#5400']);

    await u.selectOptions(screen.getByLabelText('Pagamento'), 'Aguardando Pagamento');
    expect(numerosNaLista()).toEqual(['#5401']);
    await u.selectOptions(screen.getByLabelText('Pagamento'), 'Todos Os Pagamentos');

    await u.selectOptions(screen.getByLabelText('Entrega'), 'A Preparar');
    expect(numerosNaLista()).toEqual(['#5401', '#5400']);
    await u.selectOptions(screen.getByLabelText('Modalidade'), 'Retirada');
    expect(numerosNaLista()).toEqual(['#5401']);
    await u.selectOptions(screen.getByLabelText('Modalidade'), 'Entrega');
    expect(numerosNaLista()).toEqual(['#5400']);

    await u.selectOptions(screen.getByLabelText('Entrega'), 'Entregue');
    expect(screen.getByText('Nenhum Pedido Com Estes Filtros.')).toBeInTheDocument();
    await u.selectOptions(screen.getByLabelText('Entrega'), 'Todas As Situações Da Entrega');
    await u.selectOptions(screen.getByLabelText('Modalidade'), 'Entrega E Retirada');

    await u.click(within(screen.getByRole('group', { name: 'Grupos De Pedidos' })).getByRole('button', { name: /Pagamento Feito/ }));
    expect(numerosNaLista()).toEqual(['#5403', '#5402']);
    await u.selectOptions(screen.getByLabelText('Entrega'), 'Pronto');
    expect(numerosNaLista()).toEqual(['#5403']);
  });

  it('os filtros ficam no endereço: abrir com eles já filtra, e ao voltar de um pedido continuam os mesmos', async () => {
    const { repos } = await preparar();
    const u = await abrir(repos, '/adm/pedidos?pagamento=confirmado&entrega=em-preparacao');
    expect(screen.getByLabelText('Pagamento')).toHaveValue('Confirmado');
    expect(screen.getByLabelText('Entrega')).toHaveValue('Em preparação');
    expect(numerosNaLista()).toEqual(['#5402']);

    await u.click(screen.getByRole('link', { name: 'Abrir Pedido #5402' }));
    await u.click(await screen.findByRole('link', { name: 'Voltar' }));
    await screen.findByRole('list', { name: 'Lista De Pedidos' });
    expect(screen.getByLabelText('Entrega')).toHaveValue('Em preparação');
    expect(numerosNaLista()).toEqual(['#5402']);
  });

  it('pedido antigo, sem a modalidade guardada, conta como entrega', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.pedidos.criar(novo('Zé', { entrega: undefined }));
    const u = await abrir(repos);
    await u.selectOptions(screen.getByLabelText('Modalidade'), 'Entrega');
    expect(numerosNaLista()).toEqual(['#5400']);
    await u.selectOptions(screen.getByLabelText('Modalidade'), 'Retirada');
    expect(screen.getByText('Nenhum Pedido Com Estes Filtros.')).toBeInTheDocument();
  });
});

describe('ADM: preferência de horário, responsável e ponto de referência do pedido', () => {
  const comTudo: Partial<NovoPedido> = {
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: 'apto 2', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP', referencia: 'Portão azul' },
    horarioParaReceber: { periodo: 'personalizado', de: '13:00', ate: '15:00' },
    responsavelPeloRecebimento: { nome: 'Maria Lima', contato: '(11) 91234-5678' },
  };

  it('o detalhe do pedido e a comanda mostram os três; o horário aparece como preferência', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const pedido = await repos.pedidos.criar(novo('Ana', comTudo));
    const { u } = await abrirNoAdm(`/adm/pedidos/${pedido.id}`, repos);
    expect(await screen.findByText('Horário Para Receber O Pedido')).toBeInTheDocument();
    expect(screen.getByText('Preferência:')).toHaveTextContent('Preferência: Das 13:00 Às 15:00');
    expect(screen.getByText('Responsável Pelo Recebimento')).toBeInTheDocument();
    expect(screen.getByText('Maria Lima')).toBeInTheDocument();
    expect(screen.getByText('(11) 91234-5678')).toBeInTheDocument();
    expect(screen.getByText('Rua A, 10, apto 2')).toBeInTheDocument();
    expect(screen.getByText('Ponto De Referência: Portão azul')).toBeInTheDocument();
    expect(screen.queryByText(/Horário Confirmado|Horário Garantido|Horário Agendado/i)).toBeNull();

    await u.click(screen.getByRole('link', { name: 'Imprimir Comanda' }));
    const comanda = within(await screen.findByRole('article', { name: 'Comanda' }));
    expect(comanda.getByRole('heading', { name: 'Horário Para Receber O Pedido' })).toBeInTheDocument();
    expect(comanda.getByText('Preferência:')).toHaveTextContent('Preferência: Das 13:00 Às 15:00');
    expect(comanda.getByRole('heading', { name: 'Responsável Pelo Recebimento' })).toBeInTheDocument();
    expect(comanda.getByText('Maria Lima')).toBeInTheDocument();
    expect(comanda.getByText('(11) 91234-5678')).toBeInTheDocument();
    expect(comanda.getByText('Ponto De Referência: Portão azul')).toBeInTheDocument();
  });

  it('o cartão das Entregas mostra a preferência de horário e quem recebe', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.pedidos.criar(novo('Ana', { ...comTudo, horarioParaReceber: { periodo: 'manha' } }));
    await abrirNoAdm('/adm/entregas', repos);
    const cartao = within((await screen.findByRole('link', { name: '#5400' })).closest('li')!);
    expect(cartao.getByText('Preferência De Horário: Manhã')).toBeInTheDocument();
    expect(cartao.getByText(/Quem Recebe: Maria Lima/)).toHaveTextContent('Quem Recebe: Maria Lima · (11) 91234-5678');
  });

  it('pedido antigo, sem os campos novos, abre no detalhe, na comanda e nas Entregas sem nenhum deles', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const pedido = await repos.pedidos.criar(novo('Ana', { entrega: undefined }));
    const { u, unmount } = await abrirNoAdm(`/adm/pedidos/${pedido.id}`, repos);
    expect(await screen.findByText('Rua A, 10')).toBeInTheDocument();
    for (const texto of [/Horário Para Receber/, /Responsável Pelo Recebimento/, /Ponto De Referência/, /Preferência/]) expect(screen.queryByText(texto)).toBeNull();
    await u.click(screen.getByRole('link', { name: 'Imprimir Comanda' }));
    const comanda = within(await screen.findByRole('article', { name: 'Comanda' }));
    expect(comanda.getByText('Rua A, 10')).toBeInTheDocument();
    for (const texto of [/Horário Para Receber/, /Responsável Pelo Recebimento/, /Ponto De Referência/, /Preferência/]) expect(comanda.queryByText(texto)).toBeNull();
    unmount();

    // a sessão do ADM continua aberta
    renderizarApp('/adm/entregas', { repositorios: repos });
    const cartao = within((await screen.findByRole('link', { name: '#5400' })).closest('li')!);
    expect(cartao.getByText('Ana Souza')).toBeInTheDocument();
    expect(cartao.queryByText(/Preferência De Horário|Quem Recebe/)).toBeNull();
  });
});
