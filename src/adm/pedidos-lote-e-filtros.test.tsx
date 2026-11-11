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

const lista = () => screen.getByRole('list', { name: 'Lista de pedidos' });
const numerosNaLista = () =>
  within(lista())
    .getAllByRole('link')
    .map((l) => l.getAttribute('aria-label')!.replace('Abrir pedido ', ''));
const caixa = (numero: string) => screen.getByRole('checkbox', { name: `Selecionar pedido ${numero}` });
const todos = () => screen.getByRole('checkbox', { name: 'Selecionar todos os visíveis' });
const linhaDaJanela = (janela: HTMLElement, numero: string) => within(janela).getByText(numero).closest('li') as HTMLElement;
const guardado = async (repos: Repositorios, p: Pedido) => (await repos.pedidos.obter(p.id))!;

async function abrir(repos: Repositorios, rota = '/adm/pedidos') {
  const { u } = await abrirNoAdm(rota, repos);
  await screen.findByRole('list', { name: 'Lista de pedidos' });
  return u;
}

async function selecionar(u: Usuario, ...numeros: string[]) {
  for (const n of numeros) await u.click(caixa(n));
}

/** Escolhe a opção de um filtro pelo nome (a opção mostra a contagem: "Confirmado (2)"). */
async function escolher(u: Usuario, rotulo: string, nome: string) {
  const seletor = screen.getByLabelText(rotulo);
  const opcao = within(seletor)
    .getAllByRole('option')
    .find((o) => new RegExp(`^${nome} \\(\\d+\\)$`).test(o.textContent ?? ''));
  if (!opcao) throw new Error(`Opção "${nome}" não encontrada em ${rotulo}.`);
  await u.selectOptions(seletor, opcao as HTMLOptionElement);
}

describe('ADM: Todos os pedidos, seleção', () => {
  it('cada pedido tem a caixa de seleção; "Selecionar todos os visíveis" marca e desmarca os da tela; a contagem acompanha', async () => {
    const { repos } = await preparar();
    const u = await abrir(repos);
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
    // sem seleção, as ações em lote nem aparecem
    expect(screen.queryByRole('group', { name: 'Ações em lote' })).toBeNull();
    for (const nome of ['Mudar pagamento', 'Mudar entrega', 'Cancelar os selecionados', 'Mover para a lixeira os selecionados', 'Limpar seleção'])
      expect(screen.queryByRole('button', { name: nome })).toBeNull();

    await u.click(caixa('#5400'));
    expect(screen.getByText('1 selecionado')).toBeInTheDocument();
    expect(todos()).not.toBeChecked();
    expect(todos()).toBePartiallyChecked();
    // com um selecionado, a barra aparece: a contagem, as ações e "Limpar Seleção"
    expect(screen.getByRole('group', { name: 'Ações em lote' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mudar pagamento' })).toBeEnabled();
    await u.click(screen.getByRole('button', { name: 'Limpar seleção' }));
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
    expect(caixa('#5400')).not.toBeChecked();
    expect(screen.queryByRole('group', { name: 'Ações em lote' })).toBeNull();
    await u.click(caixa('#5400'));

    await u.click(todos());
    expect(screen.getByText('4 selecionados')).toBeInTheDocument();
    for (const n of ['#5400', '#5401', '#5402', '#5403']) expect(caixa(n)).toBeChecked();
    expect(todos()).toBeChecked();

    await u.click(caixa('#5402'));
    expect(screen.getByText('3 selecionados')).toBeInTheDocument();
    await u.click(todos());
    await u.click(todos());
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
    for (const n of ['#5400', '#5401', '#5402', '#5403']) expect(caixa(n)).not.toBeChecked();
  });

  it('"Selecionar todos os visíveis" vale só para o que o filtro mostra; o que sai da tela sai da conta', async () => {
    const { repos } = await preparar();
    const u = await abrir(repos);
    await escolher(u, 'Pagamento', 'Confirmado');
    expect(numerosNaLista()).toEqual(['#5403', '#5402']);
    await u.click(todos());
    expect(screen.getByText('2 selecionados')).toBeInTheDocument();

    // sem o filtro, os outros dois aparecem desmarcados
    await escolher(u, 'Pagamento', 'Todos os pagamentos');
    expect(screen.getByText('2 selecionados')).toBeInTheDocument();
    expect(caixa('#5400')).not.toBeChecked();
    expect(caixa('#5403')).toBeChecked();

    // com outro filtro, os selecionados que saíram da tela não entram na conta nem no lote
    await escolher(u, 'Entrega', 'A preparar');
    expect(numerosNaLista()).toEqual(['#5401', '#5400']);
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mudar entrega' })).toBeNull();
  });
});

describe('ADM: Todos os pedidos, mudança em lote', () => {
  it('entrega: escolhe a situação, revisa (o que muda e o que fica de fora, com o motivo), confirma e vê o resultado de cada pedido', async () => {
    const { repos, ana, bia, caio, duda } = await preparar();
    const u = await abrir(repos);
    await u.click(todos());
    await u.click(screen.getByRole('button', { name: 'Mudar entrega' }));

    const janela = await screen.findByRole('dialog', { name: 'Mudar situação da entrega' });
    expect(within(janela).getByText('4 pedidos selecionados. Só a situação da entrega muda.')).toBeInTheDocument();
    // antes de escolher, lista os selecionados e não deixa confirmar
    const selecionados = within(janela).getByRole('list', { name: 'Pedidos selecionados' });
    expect(within(selecionados).getAllByRole('listitem')).toHaveLength(4);
    expect(within(janela).getByRole('button', { name: 'Confirmar mudança' })).toBeDisabled();
    expect(within(within(janela).getByLabelText('Nova situação da entrega')).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Escolha uma opção',
      'A preparar',
      'Em preparação',
      'Pronto',
      'Em transporte ou pronto para retirada', // Bia é retirada (16/10/2026)
      'Entregue',
    ]);

    await u.selectOptions(within(janela).getByLabelText('Nova situação da entrega'), 'Pronto');
    expect(within(janela).getByText('1 pedido será alterado · 3 não serão alterados')).toBeInTheDocument();
    expect(linhaDaJanela(janela, '#5402')).toHaveTextContent('Caio Souza');
    expect(linhaDaJanela(janela, '#5402')).toHaveTextContent('De em preparação para pronto');
    expect(linhaDaJanela(janela, '#5400')).toHaveTextContent('Não será alterado: Aguardando confirmação do pagamento.');
    expect(linhaDaJanela(janela, '#5401')).toHaveTextContent('Não será alterado: Aguardando confirmação do pagamento.');
    expect(linhaDaJanela(janela, '#5403')).toHaveTextContent('Não será alterado: O pedido já está nessa situação.');
    // nada foi gravado só por revisar
    expect((await guardado(repos, caio)).situacaoDaEntrega).toBe('Em preparação');

    await u.click(within(janela).getByRole('button', { name: 'Confirmar mudança' }));
    const resultado = await screen.findByRole('dialog', { name: 'Resultado da mudança' });
    expect(within(resultado).getByText('1 pedido alterado · 3 não alterados')).toBeInTheDocument();
    const porPedido = within(resultado).getByRole('list', { name: 'Resultado por pedido' });
    expect(within(porPedido).getAllByRole('listitem')).toHaveLength(4);
    expect(linhaDaJanela(resultado, '#5402')).toHaveTextContent('Alterado: De em preparação para pronto');
    expect(linhaDaJanela(resultado, '#5400')).toHaveTextContent('Não alterado: Aguardando confirmação do pagamento.');
    expect(linhaDaJanela(resultado, '#5403')).toHaveTextContent('Não alterado: O pedido já está nessa situação.');

    // os válidos mudaram mesmo com os outros de fora; só a entrega mudou
    expect(await guardado(repos, caio)).toEqual({ ...caio, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Pronto' });
    expect((await guardado(repos, ana)).situacaoDaEntrega).toBe('A preparar');
    expect((await guardado(repos, bia)).situacaoDaEntrega).toBe('A preparar');
    expect(await guardado(repos, duda)).toEqual({ ...duda, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Pronto', veiculoId: 'v1' });

    await u.click(within(resultado).getByRole('button', { name: 'Concluir' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // a lista já mostra a situação nova e a seleção foi limpa
    await waitFor(() => expect(within(caixa('#5402').closest('li')!).getByText('Pronto')).toBeInTheDocument());
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
  });

  it('pagamento: confirmar em lote leva os "A preparar" para "Em preparação" (a mesma regra de um pedido só) e a revisão avisa disso', async () => {
    const { repos, ana, bia, duda } = await preparar();
    const u = await abrir(repos);
    await selecionar(u, '#5400', '#5401', '#5403');
    await u.click(screen.getByRole('button', { name: 'Mudar pagamento' }));

    const janela = await screen.findByRole('dialog', { name: 'Mudar situação do pagamento' });
    expect(within(janela).getByText('3 pedidos selecionados. Só a situação do pagamento muda.')).toBeInTheDocument();
    await u.selectOptions(within(janela).getByLabelText('Nova situação do pagamento'), 'Confirmado');
    expect(within(janela).getByText('2 pedidos serão alterados · 1 não será alterado')).toBeInTheDocument();
    expect(linhaDaJanela(janela, '#5400')).toHaveTextContent('De comprovante enviado para confirmado. A entrega passa para em preparação');
    expect(linhaDaJanela(janela, '#5401')).toHaveTextContent('De aguardando pagamento para confirmado. A entrega passa para em preparação');
    expect(linhaDaJanela(janela, '#5403')).toHaveTextContent('Não será alterado: O pedido já está nessa situação.');

    await u.click(within(janela).getByRole('button', { name: 'Confirmar mudança' }));
    const resultado = await screen.findByRole('dialog', { name: 'Resultado da mudança' });
    expect(within(resultado).getByText('2 pedidos alterados · 1 não alterado')).toBeInTheDocument();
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
    await u.click(screen.getByRole('button', { name: 'Mudar entrega' }));
    const janela = await screen.findByRole('dialog', { name: 'Mudar situação da entrega' });
    await u.selectOptions(within(janela).getByLabelText('Nova situação da entrega'), 'Em transporte'); // pelo valor: com a retirada da Bia, a opção tem os dois nomes
    expect(within(janela).getByText('0 pedidos serão alterados · 2 não serão alterados')).toBeInTheDocument();
    expect(within(janela).getByRole('button', { name: 'Confirmar mudança' })).toBeDisabled();
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mudar).not.toHaveBeenCalled();
    expect((await guardado(repos, ana)).situacaoDaEntrega).toBe('A preparar');
    expect(screen.getByText('2 selecionados')).toBeInTheDocument();
  });

  it('o lote vai numa chamada só ao repositório, com os pedidos selecionados e só o campo escolhido', async () => {
    const { repos, caio, duda } = await preparar();
    const mudar = vi.spyOn(repos.pedidos, 'mudarEmLote');
    const salvar = vi.spyOn(repos.pedidos, 'salvar');
    const u = await abrir(repos);
    await selecionar(u, '#5402', '#5403');
    await u.click(screen.getByRole('button', { name: 'Mudar entrega' }));
    const janela = await screen.findByRole('dialog', { name: 'Mudar situação da entrega' });
    await u.selectOptions(within(janela).getByLabelText('Nova situação da entrega'), 'Em transporte');
    expect(within(janela).getByText('O veículo de cada pedido pode ser escolhido depois, em Entregas.')).toBeInTheDocument();
    await u.click(within(janela).getByRole('button', { name: 'Confirmar mudança' }));
    await screen.findByRole('dialog', { name: 'Resultado da mudança' });
    expect(mudar).toHaveBeenCalledTimes(1);
    expect(mudar).toHaveBeenCalledWith({ ids: [duda.id, caio.id], campo: 'situacaoDaEntrega', valor: 'Em transporte' });
    expect(salvar).not.toHaveBeenCalled();
    expect((await guardado(repos, duda)).veiculoId).toBe('v1');
  });

  it('o resultado mostrado é o que o servidor devolveu: pedido que mudou por fora entre a revisão e a confirmação aparece como não alterado', async () => {
    const { repos, caio, duda } = await preparar();
    const u = await abrir(repos);
    await selecionar(u, '#5402', '#5403');
    await u.click(screen.getByRole('button', { name: 'Mudar entrega' }));
    const janela = await screen.findByRole('dialog', { name: 'Mudar situação da entrega' });
    await u.selectOptions(within(janela).getByLabelText('Nova situação da entrega'), 'Entregue');
    expect(within(janela).getByText('2 pedidos serão alterados · 0 não serão alterados')).toBeInTheDocument();
    // enquanto a janela está aberta, outra pessoa manda o pedido da Duda para a lixeira
    await repos.pedidos.excluir(duda.id);
    await u.click(within(janela).getByRole('button', { name: 'Confirmar mudança' }));
    const resultado = await screen.findByRole('dialog', { name: 'Resultado da mudança' });
    expect(within(resultado).getByText('1 pedido alterado · 1 não alterado')).toBeInTheDocument();
    expect(linhaDaJanela(resultado, '#5403')).toHaveTextContent('Não alterado: O pedido está na lixeira.');
    expect(linhaDaJanela(resultado, '#5402')).toHaveTextContent('Alterado: De em preparação para entregue');
    expect((await guardado(repos, caio)).situacaoDaEntrega).toBe('Entregue');
    expect((await guardado(repos, duda)).situacaoDaEntrega).toBe('Pronto');
  });

  it('se o servidor falhar, avisa dentro da janela e nada muda', async () => {
    const { repos, caio } = await preparar();
    vi.spyOn(repos.pedidos, 'mudarEmLote').mockRejectedValue(new Error('Sem conexão com o sistema.'));
    const u = await abrir(repos);
    await selecionar(u, '#5402');
    await u.click(screen.getByRole('button', { name: 'Mudar entrega' }));
    const janela = await screen.findByRole('dialog', { name: 'Mudar situação da entrega' });
    await u.selectOptions(within(janela).getByLabelText('Nova situação da entrega'), 'Pronto');
    await u.click(within(janela).getByRole('button', { name: 'Confirmar mudança' }));
    expect(await within(janela).findByText('Não foi possível salvar. Nenhum pedido foi alterado.')).toBeInTheDocument();
    expect((await guardado(repos, caio)).situacaoDaEntrega).toBe('Em preparação');
  });

});

describe('ADM: Todos os pedidos, ações em lote em todo Mostrar', () => {
  const botoesDaBarra = () =>
    within(screen.getByRole('group', { name: 'Ações em lote' }))
      .getAllByRole('button')
      .map((b) => b.textContent);

  it('em todo Mostrar e em toda opção de filtro com pedidos à vista há a seleção e as ações daquele Mostrar', async () => {
    const { repos, bia, caio } = await preparar();
    // Ana e Duda ativos, Bia cancelada, Caio na lixeira, Eva entregue
    await repos.pedidos.cancelar(bia.id);
    await repos.pedidos.excluir(caio.id);
    const eva = await repos.pedidos.criar(novo('Eva'));
    await repos.pedidos.salvar({ ...eva, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Entregue' });
    const u = await abrir(repos);
    const esperado = { Ativos: ['Mudar pagamento', 'Mudar entrega', 'Cancelar', 'Mover para a lixeira'], Cancelados: ['Reabrir', 'Mover para a lixeira'], Lixeira: ['Restaurar', 'Apagar de vez'] };
    const filtros = [
      ['Pagamento', ['Todos os pagamentos', 'Aguardando pagamento', 'Comprovante enviado', 'Em análise', 'Confirmado']],
      ['Entrega', ['Todas as situações da entrega', 'A preparar', 'Em preparação', 'Pronto', 'Em transporte ou pronto para retirada', 'Entregue']],
      ['Modalidade', ['Entrega e retirada', 'Entrega', 'Retirada']],
    ] as const;
    let conferidas = 0;
    for (const aba of ['Ativos', 'Cancelados', 'Lixeira'] as const) {
      await u.selectOptions(screen.getByLabelText('Mostrar'), aba);
      for (const [rotulo, nomes] of filtros) {
        for (const nome of nomes) {
          await escolher(u, rotulo, nome);
          if (screen.queryByText(/^Nenhum pedido|^A lixeira está vazia/)) continue;
          conferidas++;
          expect(todos()).toBeInTheDocument();
          // a barra só aparece com algum selecionado
          if ((todos() as HTMLInputElement).checked || (todos() as HTMLInputElement).indeterminate) await u.click(screen.getByRole('button', { name: 'Limpar seleção' }));
          expect(screen.queryByRole('group', { name: 'Ações em lote' })).toBeNull();
          await u.click(todos());
          expect(botoesDaBarra()).toEqual([...esperado[aba], 'Limpar seleção']);
          const listaDaVez = screen.getByRole('list', { name: aba === 'Lixeira' ? 'Pedidos na lixeira' : 'Lista de pedidos' });
          for (const item of within(listaDaVez).getAllByRole('listitem')) expect(within(item).getByRole('checkbox')).toBeInTheDocument();
        }
        await escolher(u, rotulo, nomes[0]);
      }
    }
    expect(conferidas).toBeGreaterThan(15);
    // são muitas escolhas seguidas: com a suíte inteira rodando junto, passa do tempo padrão
  }, 120_000);

  it('Ativos: "Cancelar" em lote pergunta antes, aceita um motivo opcional, pula o já entregue com o motivo e mostra o resultado de cada um', async () => {
    const { repos, ana, duda } = await preparar();
    await repos.pedidos.salvar({ ...(await guardado(repos, duda)), situacaoDaEntrega: 'Entregue' });
    const u = await abrir(repos);
    await selecionar(u, '#5400', '#5403');
    await u.click(screen.getByRole('button', { name: 'Cancelar os selecionados' }));
    let janela = await screen.findByRole('dialog', { name: 'Cancelar pedidos' });
    expect(within(janela).getByRole('status')).toHaveTextContent('1 pedido será cancelado · 1 não será alterado');
    expect(linhaDaJanela(janela, '#5403')).toHaveTextContent('Não será alterado: O pedido já foi entregue.');
    // voltar não cancela nada e mantém a seleção
    await u.click(within(janela).getByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await guardado(repos, ana)).cancelamento).toBeUndefined();
    expect(screen.getByText('2 selecionados')).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: 'Cancelar os selecionados' }));
    janela = await screen.findByRole('dialog', { name: 'Cancelar pedidos' });
    await u.type(within(janela).getByLabelText('Motivo (opcional)'), 'Cliente Desistiu');
    await u.click(within(janela).getByRole('button', { name: 'Cancelar pedidos' }));
    const resultado = await screen.findByRole('dialog', { name: 'Resultado' });
    expect(linhaDaJanela(resultado, '#5400')).toHaveTextContent('Cancelado');
    expect(linhaDaJanela(resultado, '#5403')).toHaveTextContent('Não alterado: O pedido já foi entregue.');
    expect((await guardado(repos, ana)).cancelamento).toMatchObject({ motivo: 'Cliente Desistiu', por: 'Administrador' });
    expect((await guardado(repos, duda)).cancelamento).toBeUndefined();
    await u.click(within(resultado).getByRole('button', { name: 'Concluir' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
    await waitFor(() => expect(numerosNaLista()).toEqual(['#5403', '#5402', '#5401']));
  });

  it('Ativos: "Mover para a lixeira" em lote revisa, confirma e mostra o resultado de cada um', async () => {
    const { repos, ana, bia } = await preparar();
    const u = await abrir(repos);
    await selecionar(u, '#5400', '#5401');
    await u.click(screen.getByRole('button', { name: 'Mover para a lixeira os selecionados' }));
    const janela = await screen.findByRole('dialog', { name: 'Mover para a lixeira' });
    expect(within(janela).getByRole('status')).toHaveTextContent('2 pedidos vão para a lixeira · 0 não serão alterados');
    expect(linhaDaJanela(janela, '#5400')).toHaveTextContent('Vai para a lixeira');
    await u.click(within(janela).getByRole('button', { name: 'Mover para a lixeira' }));
    const resultado = await screen.findByRole('dialog', { name: 'Resultado' });
    expect(linhaDaJanela(resultado, '#5400')).toHaveTextContent('Movido para a lixeira');
    expect(linhaDaJanela(resultado, '#5401')).toHaveTextContent('Movido para a lixeira');
    expect((await guardado(repos, ana)).excluidoEm).toEqual(expect.any(String));
    expect((await guardado(repos, bia)).excluidoEm).toEqual(expect.any(String));
    await u.click(within(resultado).getByRole('button', { name: 'Concluir' }));
    await waitFor(() => expect(numerosNaLista()).toEqual(['#5403', '#5402']));
    expect(within(screen.getByLabelText('Mostrar')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Ativos (2)', 'Cancelados (0)', 'Lixeira (2)']);
  });

  it('Cancelados: "Reabrir" e "Mover para a lixeira" em lote', async () => {
    const { repos, ana, bia, caio } = await preparar();
    for (const p of [ana, bia, caio]) await repos.pedidos.cancelar(p.id);
    const u = await abrir(repos, '/adm/pedidos?aba=cancelados');
    await selecionar(u, '#5400', '#5401');
    await u.click(screen.getByRole('button', { name: 'Reabrir os selecionados' }));
    let janela = await screen.findByRole('dialog', { name: 'Reabrir pedidos' });
    expect(within(janela).getByRole('status')).toHaveTextContent('2 pedidos serão reabertos · 0 não serão alterados');
    await u.click(within(janela).getByRole('button', { name: 'Reabrir pedidos' }));
    let resultado = await screen.findByRole('dialog', { name: 'Resultado' });
    expect(linhaDaJanela(resultado, '#5401')).toHaveTextContent('Reaberto');
    await u.click(within(resultado).getByRole('button', { name: 'Concluir' }));
    expect((await guardado(repos, ana)).cancelamento).toBeUndefined();
    expect((await guardado(repos, bia)).cancelamento).toBeUndefined();

    await waitFor(() => expect(numerosNaLista()).toEqual(['#5402']));
    await u.click(todos());
    await u.click(screen.getByRole('button', { name: 'Mover para a lixeira os selecionados' }));
    janela = await screen.findByRole('dialog', { name: 'Mover para a lixeira' });
    await u.click(within(janela).getByRole('button', { name: 'Mover para a lixeira' }));
    resultado = await screen.findByRole('dialog', { name: 'Resultado' });
    expect(linhaDaJanela(resultado, '#5402')).toHaveTextContent('Movido para a lixeira');
    expect((await guardado(repos, caio)).excluidoEm).toEqual(expect.any(String));
  });

  it('Lixeira: seleção com "Selecionar todos os visíveis"; "Restaurar" em lote; "Apagar de vez" em lote pergunta antes', async () => {
    const { repos, ana, bia, caio } = await preparar();
    for (const p of [ana, bia, caio]) await repos.pedidos.excluir(p.id);
    const { u } = await abrirNoAdm('/adm/pedidos?aba=lixeira', repos);
    await screen.findByRole('list', { name: 'Pedidos na lixeira' });
    await selecionar(u, '#5400');
    expect(todos()).toBePartiallyChecked();
    await u.click(screen.getByRole('button', { name: 'Restaurar os selecionados' }));
    let janela = await screen.findByRole('dialog', { name: 'Restaurar' });
    await u.click(within(janela).getByRole('button', { name: 'Restaurar pedidos' }));
    const resultado = await screen.findByRole('dialog', { name: 'Resultado' });
    expect(linhaDaJanela(resultado, '#5400')).toHaveTextContent('Restaurado');
    await u.click(within(resultado).getByRole('button', { name: 'Concluir' }));
    expect((await guardado(repos, ana)).excluidoEm).toBeUndefined();

    await waitFor(() => expect(screen.queryByRole('checkbox', { name: 'Selecionar pedido #5400' })).toBeNull());
    await u.click(todos());
    expect(screen.getByText('2 selecionados')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Apagar de vez os selecionados' }));
    janela = await screen.findByRole('dialog', { name: 'Apagar de vez' });
    expect(janela).toHaveTextContent('Esta ação não pode ser desfeita.');
    await u.click(within(janela).getByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await repos.pedidos.obter(bia.id)).toBeDefined();

    await u.click(screen.getByRole('button', { name: 'Apagar de vez os selecionados' }));
    janela = await screen.findByRole('dialog', { name: 'Apagar de vez' });
    await u.click(within(janela).getByRole('button', { name: 'Apagar de vez' }));
    expect(linhaDaJanela(await screen.findByRole('dialog', { name: 'Resultado' }), '#5402')).toHaveTextContent('Apagado');
    expect(await repos.pedidos.obter(bia.id)).toBeUndefined();
    expect(await repos.pedidos.obter(caio.id)).toBeUndefined();
  });
});

describe('ADM: Todos os pedidos, filtros em lista', () => {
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
    // todas as opções, sempre, cada uma com quantos pedidos traria
    expect(opcoes('Pagamento')).toEqual(['Todos os pagamentos (4)', 'Aguardando pagamento (1)', 'Comprovante enviado (1)', 'Em análise (0)', 'Confirmado (2)']);
    expect(opcoes('Entrega')).toEqual(['Todas as situações da entrega (4)', 'A preparar (2)', 'Em preparação (1)', 'Pronto (1)', 'Em transporte ou pronto para retirada (0)', 'Entregue (0)']);
    expect(opcoes('Modalidade')).toEqual(['Entrega e retirada (4)', 'Entrega (3)', 'Retirada (1)']);
    expect(within(filtros).queryByRole('textbox')).toBeNull();
  });

  it('a contagem de cada opção acompanha os outros filtros e o Mostrar', async () => {
    const { repos, caio } = await preparar();
    await repos.pedidos.cancelar(caio.id);
    const u = await abrir(repos);
    const filtros = screen.getByRole('group', { name: 'Filtros' });
    const opcoes = (rotulo: string) => within(within(filtros).getByLabelText(rotulo)).getAllByRole('option').map((o) => o.textContent);
    expect(opcoes('Pagamento')).toEqual(['Todos os pagamentos (3)', 'Aguardando pagamento (1)', 'Comprovante enviado (1)', 'Em análise (0)', 'Confirmado (1)']);
    await escolher(u, 'Modalidade', 'Entrega');
    expect(opcoes('Pagamento')).toEqual(['Todos os pagamentos (2)', 'Aguardando pagamento (0)', 'Comprovante enviado (1)', 'Em análise (0)', 'Confirmado (1)']);
    // a opção escolhida não some, mesmo com zero
    await escolher(u, 'Pagamento', 'Aguardando pagamento');
    expect(screen.getByText('Nenhum pedido com estes filtros.')).toBeInTheDocument();
    expect(opcoes('Modalidade')).toEqual(['Entrega e retirada (1)', 'Entrega (0)', 'Retirada (1)']);
    await escolher(u, 'Pagamento', 'Todos os pagamentos');
    await escolher(u, 'Modalidade', 'Entrega e retirada');
    await u.selectOptions(screen.getByLabelText('Mostrar'), 'Cancelados');
    expect(opcoes('Entrega')).toEqual(['Todas as situações da entrega (1)', 'A preparar (0)', 'Em preparação (1)', 'Pronto (0)', 'Em transporte ou pronto para retirada (0)', 'Entregue (0)']);
  });

  it('cada filtro mostra só os pedidos dele; juntos, valem os dois', async () => {
    const { repos } = await preparar();
    const u = await abrir(repos);
    expect(numerosNaLista()).toEqual(['#5403', '#5402', '#5401', '#5400']);

    await escolher(u, 'Pagamento', 'Aguardando pagamento');
    expect(numerosNaLista()).toEqual(['#5401']);
    await escolher(u, 'Pagamento', 'Todos os pagamentos');

    await escolher(u, 'Entrega', 'A preparar');
    expect(numerosNaLista()).toEqual(['#5401', '#5400']);
    await escolher(u, 'Modalidade', 'Retirada');
    expect(numerosNaLista()).toEqual(['#5401']);
    await escolher(u, 'Modalidade', 'Entrega');
    expect(numerosNaLista()).toEqual(['#5400']);

    await escolher(u, 'Entrega', 'Entregue');
    expect(screen.getByText('Nenhum pedido com estes filtros.')).toBeInTheDocument();
    await escolher(u, 'Entrega', 'Todas as situações da entrega');
    await escolher(u, 'Modalidade', 'Entrega e retirada');

    await escolher(u, 'Pagamento', 'Confirmado');
    expect(numerosNaLista()).toEqual(['#5403', '#5402']);
    await escolher(u, 'Entrega', 'Pronto');
    expect(numerosNaLista()).toEqual(['#5403']);
  });

  it('os filtros ficam no endereço: abrir com eles já filtra, e ao voltar de um pedido continuam os mesmos', async () => {
    const { repos } = await preparar();
    const u = await abrir(repos, '/adm/pedidos?pagamento=confirmado&entrega=em-preparacao');
    expect(screen.getByLabelText('Pagamento')).toHaveValue('Confirmado');
    expect(screen.getByLabelText('Entrega')).toHaveValue('Em preparação');
    expect(numerosNaLista()).toEqual(['#5402']);

    await u.click(screen.getByRole('link', { name: 'Abrir pedido #5402' }));
    await u.click(await screen.findByRole('link', { name: 'Voltar' }));
    await screen.findByRole('list', { name: 'Lista de pedidos' });
    expect(screen.getByLabelText('Entrega')).toHaveValue('Em preparação');
    expect(numerosNaLista()).toEqual(['#5402']);
  });

  it('pedido antigo, sem a modalidade guardada, conta como entrega', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.pedidos.criar(novo('Zé', { entrega: undefined }));
    const u = await abrir(repos);
    await escolher(u, 'Modalidade', 'Entrega');
    expect(numerosNaLista()).toEqual(['#5400']);
    await escolher(u, 'Modalidade', 'Retirada');
    expect(screen.getByText('Nenhum pedido com estes filtros.')).toBeInTheDocument();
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
    expect(await screen.findByText('Horário para receber o pedido')).toBeInTheDocument();
    expect(screen.getByText('Preferência:')).toHaveTextContent('Preferência: Das 13:00 às 15:00');
    expect(screen.getByText('Responsável pelo recebimento')).toBeInTheDocument();
    expect(screen.getByText('Maria Lima')).toBeInTheDocument();
    expect(screen.getByText('(11) 91234-5678')).toBeInTheDocument();
    expect(screen.getByText('Rua A, 10, apto 2')).toBeInTheDocument();
    expect(screen.getByText('Ponto de referência: Portão azul')).toBeInTheDocument();
    expect(screen.queryByText(/Horário Confirmado|Horário Garantido|Horário Agendado/i)).toBeNull();

    await u.click(screen.getByRole('link', { name: 'Imprimir comanda' }));
    const comanda = within(await screen.findByRole('article', { name: 'Comanda' }));
    expect(comanda.getByRole('heading', { name: 'Horário para receber o pedido' })).toBeInTheDocument();
    expect(comanda.getByText('Preferência:')).toHaveTextContent('Preferência: Das 13:00 às 15:00');
    expect(comanda.getByRole('heading', { name: 'Responsável pelo recebimento' })).toBeInTheDocument();
    expect(comanda.getByText('Maria Lima')).toBeInTheDocument();
    expect(comanda.getByText('(11) 91234-5678')).toBeInTheDocument();
    expect(comanda.getByText('Ponto de referência: Portão azul')).toBeInTheDocument();
  });

  it('o cartão das Entregas mostra a preferência de horário e quem recebe', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.pedidos.criar(novo('Ana', { ...comTudo, horarioParaReceber: { periodo: 'manha' } }));
    await abrirNoAdm('/adm/entregas', repos);
    const cartao = within((await screen.findByRole('link', { name: '#5400' })).closest('li')!);
    expect(cartao.getByText('Preferência de horário: Manhã')).toBeInTheDocument();
    expect(cartao.getByText(/Quem recebe: Maria Lima/)).toHaveTextContent('Quem recebe: Maria Lima · (11) 91234-5678');
  });

  it('pedido antigo, sem os campos novos, abre no detalhe, na comanda e nas Entregas sem nenhum deles', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const pedido = await repos.pedidos.criar(novo('Ana', { entrega: undefined }));
    const { u, unmount } = await abrirNoAdm(`/adm/pedidos/${pedido.id}`, repos);
    expect(await screen.findByText('Rua A, 10')).toBeInTheDocument();
    for (const texto of [/Horário para Receber/, /Responsável pelo recebimento/, /Ponto de referência/, /Preferência/]) expect(screen.queryByText(texto)).toBeNull();
    await u.click(screen.getByRole('link', { name: 'Imprimir comanda' }));
    const comanda = within(await screen.findByRole('article', { name: 'Comanda' }));
    expect(comanda.getByText('Rua A, 10')).toBeInTheDocument();
    for (const texto of [/Horário para Receber/, /Responsável pelo recebimento/, /Ponto de referência/, /Preferência/]) expect(comanda.queryByText(texto)).toBeNull();
    unmount();

    // a sessão do ADM continua aberta
    renderizarApp('/adm/entregas', { repositorios: repos });
    const cartao = within((await screen.findByRole('link', { name: '#5400' })).closest('li')!);
    expect(cartao.getByText('Ana Souza')).toBeInTheDocument();
    expect(cartao.queryByText(/Preferência de horário|Quem recebe/)).toBeNull();
  });
});
