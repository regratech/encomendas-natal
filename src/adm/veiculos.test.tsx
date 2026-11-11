import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import type { NovoPedido, SituacaoDaEntrega } from '@/dominio/pedidos';
import { emFrase } from '@/lib/titulo';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

const FIORINO = { id: 'v1', nome: 'Fiorino', placa: 'ABC1D23', motorista: 'João', whatsappMotorista: '(11) 91234-5678' };

const novoPedido = (contaId: string, situacaoDaEntrega: SituacaoDaEntrega, veiculoId?: string): NovoPedido => ({
  contaId,
  itens: [{ produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
  subtotal: 164.4,
  total: 164.4,
  formaDePagamento: 'pix',
  comprovante: COMPROVANTE_DE_TESTE,
  situacaoDoPagamento: 'Confirmado',
  situacaoDaEntrega,
  dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  ...(veiculoId ? { veiculoId } : {}),
});

async function preparar(situacaoDaEntrega: SituacaoDaEntrega = 'Pronto', veiculoId?: string) {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  const pedido = await repos.pedidos.criar(novoPedido(conta.id, situacaoDaEntrega, veiculoId));
  return { repos, conta, pedido };
}

async function entrarNoAdm(u: ReturnType<typeof userEvent.setup>) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

// a situação guardada continua "A preparar"; na tela a coluna se chama "A Preparar"
const coluna = (nome: string) => screen.getByRole('region', { name: emFrase(nome) });

describe('ADM: Veículos dentro de Entregas', () => {
  it('o botão Veículos de Entregas abre o cadastro; cadastra, edita e remove com confirmação (placa em maiúsculas, WhatsApp com máscara)', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: 'Entregas', level: 1 });
    await u.click(screen.getByRole('button', { name: 'Veículos' }));
    const painel = await screen.findByRole('dialog', { name: 'Veículos' });
    expect(within(painel).getByText('Nenhum veículo cadastrado.')).toBeInTheDocument();

    await u.click(within(painel).getByRole('button', { name: 'Novo veículo' }));
    const janela = await screen.findByRole('dialog', { name: 'Novo veículo' });
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(within(janela).getByText('Informe o nome ou modelo.')).toBeInTheDocument();
    expect(within(janela).getByText('Escolha moto ou carro.')).toBeInTheDocument();
    await u.type(within(janela).getByLabelText('Nome ou modelo'), 'Fiorino branca');
    expect(within(within(janela).getByLabelText('Tipo')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Escolha moto ou carro', 'Moto', 'Carro']);
    await u.selectOptions(within(janela).getByLabelText('Tipo'), 'Carro');
    await u.type(within(janela).getByLabelText('Placa'), 'abc1d23');
    expect(within(janela).getByLabelText('Placa')).toHaveValue('ABC1D23');
    await u.type(within(janela).getByLabelText('Motorista'), 'João');
    await u.type(within(janela).getByLabelText('WhatsApp do motorista'), '11912345678');
    expect(within(janela).getByLabelText('WhatsApp do motorista')).toHaveValue('(11) 91234-5678');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo veículo' })).not.toBeInTheDocument());
    expect(await within(screen.getByRole('dialog', { name: 'Veículos' })).findByText('Fiorino branca')).toBeInTheDocument();
    let gravados = await repos.veiculos.listar();
    expect(gravados).toMatchObject([{ nome: 'Fiorino branca', tipo: 'carro', placa: 'ABC1D23', motorista: 'João', whatsappMotorista: '(11) 91234-5678' }]);

    await u.click(screen.getByRole('button', { name: 'Editar Fiorino branca' }));
    const edicao = await screen.findByRole('dialog', { name: 'Editar veículo' });
    expect(within(edicao).getByLabelText('Motorista')).toHaveValue('João');
    await u.clear(within(edicao).getByLabelText('Motorista'));
    await u.type(within(edicao).getByLabelText('Motorista'), 'Pedro');
    await u.click(within(edicao).getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText(/Pedro/)).toBeInTheDocument();
    gravados = await repos.veiculos.listar();
    expect(gravados).toHaveLength(1);
    expect(gravados[0].motorista).toBe('Pedro');

    await u.click(screen.getByRole('button', { name: 'Excluir Fiorino branca' }));
    const confirmar = await screen.findByRole('dialog', { name: 'Excluir Fiorino branca?' });
    await u.click(within(confirmar).getByRole('button', { name: 'Cancelar' }));
    expect(await repos.veiculos.listar()).toHaveLength(1);
    await u.click(screen.getByRole('button', { name: 'Excluir Fiorino branca' }));
    await u.click(within(await screen.findByRole('dialog', { name: 'Excluir Fiorino branca?' })).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(screen.queryByText('Fiorino branca')).not.toBeInTheDocument());
    expect(await repos.veiculos.listar()).toEqual([]);
    // fechar o cadastro volta ao quadro
    await u.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Veículos' })).not.toBeInTheDocument());
    expect(screen.getByRole('region', { name: 'A preparar' })).toBeInTheDocument();
  });
});

describe('ADM: veículo sem tipo', () => {
  it('aparece como "Tipo pendente" em Veículos e editar exige escolher Moto ou carro (nada é adivinhado)', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    await repos.veiculos.salvar(FIORINO);
    renderizarApp('/adm/entregas?veiculos=1', { repositorios: repos });
    await entrarNoAdm(u);
    const painel = await screen.findByRole('dialog', { name: 'Veículos' });
    const cartao = (await within(painel).findByText('Fiorino')).closest('li')!;
    expect(within(cartao).getByText('Tipo pendente')).toBeInTheDocument();
    await u.click(within(cartao).getByRole('button', { name: 'Editar Fiorino' }));
    const edicao = await screen.findByRole('dialog', { name: 'Editar veículo' });
    expect(within(edicao).getByLabelText('Tipo')).toHaveValue('');
    await u.click(within(edicao).getByRole('button', { name: 'Salvar' }));
    expect(within(edicao).getByText('Escolha moto ou carro.')).toBeInTheDocument();
    expect((await repos.veiculos.listar())[0].tipo).toBeUndefined();
    await u.selectOptions(within(edicao).getByLabelText('Tipo'), 'Carro');
    await u.click(within(edicao).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar veículo' })).not.toBeInTheDocument());
    expect((await repos.veiculos.listar())[0].tipo).toBe('carro');
    await waitFor(() => expect(within(cartao).queryByText('Tipo pendente')).toBeNull());
    expect(within(cartao).getByText('Carro')).toBeInTheDocument();
  });
});

describe('ADM: veículo ao ir para "Em transporte"', () => {
  it('no Kanban, "Avançar" para em transporte pergunta o veículo; cancelar não move', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    await repos.veiculos.salvar(FIORINO);
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('link', { name: '#5400' });

    await u.click(within(coluna('Pronto')).getByRole('button', { name: 'Avançar para em transporte' }));
    let janela = await screen.findByRole('dialog', { name: 'Qual veículo leva?' });
    expect(within(janela).getByRole('button', { name: /Sem veículo/ })).toBeInTheDocument();
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(coluna('Pronto')).getByRole('link', { name: '#5400' })).toBeInTheDocument();
    expect((await repos.pedidos.obter(pedido.id))?.situacaoDaEntrega).toBe('Pronto');

    await u.click(within(coluna('Pronto')).getByRole('button', { name: 'Avançar para em transporte' }));
    janela = await screen.findByRole('dialog', { name: 'Qual veículo leva?' });
    await u.click(within(janela).getByRole('button', { name: /Fiorino/ }));
    const cartao = (await within(coluna('Em transporte')).findByRole('link', { name: '#5400' })).closest('li')!;
    await waitFor(() => expect(within(cartao).getByRole('combobox', { name: 'Veículo do pedido #5400' })).toHaveDisplayValue('Fiorino · ABC1D23'));
    const gravado = await repos.pedidos.obter(pedido.id);
    expect(gravado?.situacaoDaEntrega).toBe('Em transporte');
    expect(gravado?.veiculoId).toBe('v1');
    expect(gravado?.situacaoDoPagamento).toBe('Confirmado');
    // o cartão não tem link de WhatsApp
    expect(within(cartao).queryByRole('link', { name: /WhatsApp|Entrar em contato/ })).not.toBeInTheDocument();
  });

  it('"Sem veículo" move sem veículo; veículo removido aparece como "Veículo excluído"', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar('Em transporte', 'v-apagado');
    const outro = await repos.pedidos.criar(novoPedido(conta.id, 'Pronto'));
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    const cartao = (await within(coluna('Em transporte')).findByRole('link', { name: '#5400' })).closest('li')!;
    await waitFor(() => expect(within(cartao).getByRole('combobox', { name: 'Veículo do pedido #5400' })).toHaveDisplayValue('Veículo excluído'));

    await u.click(within(coluna('Pronto')).getByRole('button', { name: 'Avançar para em transporte' }));
    const janela = await screen.findByRole('dialog', { name: 'Qual veículo leva?' });
    expect(within(janela).getByText(/Nenhum veículo cadastrado/)).toBeInTheDocument();
    expect(within(janela).getByRole('link', { name: 'Entregas › Veículos' })).toHaveAttribute('href', '/adm/entregas?veiculos=1');
    await u.click(within(janela).getByRole('button', { name: /Sem veículo/ }));
    await within(coluna('Em transporte')).findByRole('link', { name: '#5401' });
    const gravado = await repos.pedidos.obter(outro.id);
    expect(gravado?.situacaoDaEntrega).toBe('Em transporte');
    expect(gravado).not.toHaveProperty('veiculoId');
  });

  it('no detalhe, a troca para Em transporte pede o veículo; sem aviso ao cliente; dá para trocar o veículo', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    await repos.veiculos.salvar(FIORINO);
    await repos.veiculos.salvar({ id: 'v2', nome: 'Moto', placa: 'XYZ9A87', motorista: 'Lia', whatsappMotorista: '' });
    renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByRole('link', { name: 'Entrar em contato' })).toHaveAttribute('href', 'https://wa.me/5511987654321');

    await u.selectOptions(screen.getByLabelText('Situação da entrega'), 'Em transporte');
    let janela = await screen.findByRole('dialog', { name: 'Qual veículo leva?' });
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByLabelText('Situação da entrega')).toHaveValue('Pronto');
    expect((await repos.pedidos.obter(pedido.id))?.situacaoDaEntrega).toBe('Pronto');

    await u.selectOptions(screen.getByLabelText('Situação da entrega'), 'Em transporte');
    janela = await screen.findByRole('dialog', { name: 'Qual veículo leva?' });
    await u.click(within(janela).getByRole('button', { name: /Fiorino/ }));
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    expect(screen.getByLabelText('Situação da entrega')).toHaveValue('Em transporte');
    // o aviso com mensagem pronta saiu: depois da troca só fica o "Entrar em contato"
    expect(screen.queryByRole('link', { name: 'Avisar cliente no WhatsApp' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Entrar em contato' })).toHaveLength(1);
    expect(screen.getByText('Fiorino · ABC1D23')).toBeInTheDocument();
    expect((await repos.pedidos.obter(pedido.id))?.veiculoId).toBe('v1');

    await u.click(screen.getByRole('button', { name: 'Trocar veículo' }));
    await u.click(within(await screen.findByRole('dialog', { name: 'Qual veículo leva?' })).getByRole('button', { name: /Moto/ }));
    expect(await screen.findByText('Moto · XYZ9A87')).toBeInTheDocument();
    const gravado = await repos.pedidos.obter(pedido.id);
    expect(gravado?.veiculoId).toBe('v2');
    expect(gravado?.situacaoDaEntrega).toBe('Em transporte');
  });

  it('em Entregas, cada cartão escolhe ou troca o veículo em qualquer situação; grava só o veículo', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar('A preparar');
    await repos.veiculos.salvar(FIORINO);
    await repos.veiculos.salvar({ id: 'v2', nome: 'Moto', placa: 'XYZ9A87', motorista: 'Lia', whatsappMotorista: '' });
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('link', { name: '#5400' });
    const seletor = within(coluna('A preparar')).getByRole('combobox', { name: 'Veículo do pedido #5400' });
    // sem veículo: "Sem veículo", apagado
    await waitFor(() => expect(seletor).toHaveDisplayValue('Sem veículo'));
    expect(seletor.closest('[data-seletor]')).toHaveClass('after:text-muted-foreground');
    expect(within(seletor).getAllByRole('option').map((o) => o.textContent)).toEqual(['Sem veículo', 'Fiorino · ABC1D23', 'Moto · XYZ9A87']);

    await u.selectOptions(seletor, 'v1');
    await waitFor(async () => expect((await repos.pedidos.obter(pedido.id))?.veiculoId).toBe('v1'));
    await waitFor(() => expect(within(coluna('A preparar')).getByRole('combobox', { name: 'Veículo do pedido #5400' })).toHaveDisplayValue('Fiorino · ABC1D23'));
    expect(within(coluna('A preparar')).getByRole('combobox', { name: 'Veículo do pedido #5400' }).closest('[data-seletor]')).not.toHaveClass('after:text-muted-foreground');
    let gravado = await repos.pedidos.obter(pedido.id);
    // só o veículo mudou: a situação e o resto do pedido ficam iguais
    expect(gravado).toEqual({ ...pedido, veiculoId: 'v1' });

    await u.selectOptions(within(coluna('A preparar')).getByRole('combobox', { name: 'Veículo do pedido #5400' }), 'v2');
    await waitFor(async () => expect((await repos.pedidos.obter(pedido.id))?.veiculoId).toBe('v2'));
    await u.selectOptions(within(coluna('A preparar')).getByRole('combobox', { name: 'Veículo do pedido #5400' }), 'Sem veículo');
    await waitFor(async () => expect(await repos.pedidos.obter(pedido.id)).not.toHaveProperty('veiculoId'));
    gravado = await repos.pedidos.obter(pedido.id);
    expect(gravado).toEqual(pedido);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('em Entregas, o pedido que já tem veículo vai para "Em transporte" sem perguntar; a troca também vale lá e na entregue', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar('Pronto', 'v1');
    await repos.veiculos.salvar(FIORINO);
    await repos.veiculos.salvar({ id: 'v2', nome: 'Moto', placa: 'XYZ9A87', motorista: 'Lia', whatsappMotorista: '' });
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('link', { name: '#5400' });
    await waitFor(() => expect(within(coluna('Pronto')).getByRole('combobox', { name: 'Veículo do pedido #5400' })).toHaveDisplayValue('Fiorino · ABC1D23'));

    await u.click(within(coluna('Pronto')).getByRole('button', { name: 'Avançar para em transporte' }));
    await within(coluna('Em transporte')).findByRole('link', { name: '#5400' });
    expect(screen.queryByRole('dialog', { name: 'Qual veículo leva?' })).not.toBeInTheDocument();
    expect(await repos.pedidos.obter(pedido.id)).toMatchObject({ situacaoDaEntrega: 'Em transporte', veiculoId: 'v1' });

    await u.selectOptions(within(coluna('Em transporte')).getByRole('combobox', { name: 'Veículo do pedido #5400' }), 'v2');
    await waitFor(async () => expect((await repos.pedidos.obter(pedido.id))?.veiculoId).toBe('v2'));

    await u.click(within(coluna('Em transporte')).getByRole('button', { name: 'Avançar para entregue' }));
    await within(coluna('Entregue')).findByRole('link', { name: '#5400' });
    await u.selectOptions(within(coluna('Entregue')).getByRole('combobox', { name: 'Veículo do pedido #5400' }), 'v1');
    await waitFor(async () => expect(await repos.pedidos.obter(pedido.id)).toMatchObject({ situacaoDaEntrega: 'Entregue', veiculoId: 'v1' }));
  });

  it('em Entregas, veículo removido aparece como "Veículo excluído" (apagado) e "Em transporte" pergunta de novo', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar('Pronto', 'v-apagado');
    await repos.veiculos.salvar(FIORINO);
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    const seletor = await within(coluna('Pronto')).findByRole('combobox', { name: 'Veículo do pedido #5400' });
    await waitFor(() => expect(seletor).toHaveDisplayValue('Veículo excluído'));
    expect(seletor.closest('[data-seletor]')).toHaveClass('after:text-muted-foreground');

    await u.click(within(coluna('Pronto')).getByRole('button', { name: 'Avançar para em transporte' }));
    const janela = await screen.findByRole('dialog', { name: 'Qual veículo leva?' });
    await u.click(within(janela).getByRole('button', { name: /Fiorino/ }));
    await within(coluna('Em transporte')).findByRole('link', { name: '#5400' });
    expect(await repos.pedidos.obter(pedido.id)).toMatchObject({ situacaoDaEntrega: 'Em transporte', veiculoId: 'v1' });
  });

  it('a janela "Qual veículo leva?" marca o veículo atual', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar('Pronto', 'v1');
    await repos.veiculos.salvar(FIORINO);
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('link', { name: '#5400' });
    // o pedido no detalhe pede o veículo com "Trocar veículo"; a janela destaca o atual
    await u.click(screen.getByRole('link', { name: '#5400' }));
    await u.click(await screen.findByRole('button', { name: 'Trocar veículo' }));
    const janela = await screen.findByRole('dialog', { name: 'Qual veículo leva?' });
    expect(within(janela).getByRole('button', { name: /Fiorino/ })).toHaveAttribute('aria-current', 'true');
  });
});
