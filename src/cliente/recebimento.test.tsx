import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { criarRepositoriosLocais, type Conta, type Repositorios } from '@/dados/repositorios';
import type { Endereco } from '@/dominio/contas';
import type { NovoPedido } from '@/dominio/pedidos';
import { renderizarApp } from '../../testes/renderizar';
import { anexarComprovanteNoFinalizar, COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

const TORTA = 'torta-mousse-de-alho-poro';
const RETIRADA = 'Rua do Buffet, 100, Centro';
const HORARIO = 'Horário para receber o pedido';
const ENDERECO: Endereco = { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' };

type Usuario = ReturnType<typeof userEvent.setup>;

/** Conta logada, configuração e sacola; `endereco`: o endereço já guardado na conta (de uma encomenda anterior). */
async function preparar(opcoes: { enderecoRetirada?: string; endereco?: Endereco } = {}) {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  if (opcoes.endereco) await repos.contas.salvar({ ...conta, endereco: opcoes.endereco });
  localStorage.setItem('encomendas:sessao-cliente', conta.id);
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678', enderecoRetirada: opcoes.enderecoRetirada ?? '' });
  localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
  return { repos, conta };
}

async function passarDosDados(u: Usuario) {
  await u.type(await screen.findByLabelText('WhatsApp'), '11987654321');
  await u.click(screen.getByRole('button', { name: 'Continuar' }));
  await screen.findByRole('heading', { name: 'Entrega' });
}

async function abrirNoPassoEntrega(opcoes: Parameters<typeof preparar>[0] = {}) {
  const u = userEvent.setup();
  const preparado = await preparar(opcoes);
  renderizarApp('/finalizar', { repositorios: preparado.repos });
  await passarDosDados(u);
  return { u, ...preparado };
}

async function concluir(u: Usuario, repos: Repositorios) {
  await u.click(screen.getByRole('button', { name: 'Continuar' }));
  await anexarComprovanteNoFinalizar(u);
  await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
  await screen.findByRole('heading', { name: 'Encomenda recebida!' });
  return (await repos.pedidos.listar())[0];
}

const pagamento = () => screen.queryByRole('radiogroup', { name: 'Forma de pagamento' });

function pedidoDe(conta: Conta, extra: Partial<NovoPedido> = {}): NovoPedido {
  return {
    contaId: conta.id,
    itens: [{ produtoId: TORTA, nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
    subtotal: 164.4,
    total: 164.4,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento: 'Comprovante enviado',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    endereco: ENDERECO,
    entrega: { tipo: 'entrega' },
    ...extra,
  };
}

describe('Finalizar: horário para receber o pedido', () => {
  it('oferece Manhã, Tarde, Horário comercial e Informar horário personalizado, e diz que é preferência (não garantia)', async () => {
    await abrirNoPassoEntrega({ endereco: ENDERECO });
    const seletor = screen.getByLabelText(HORARIO);
    expect(within(seletor).getAllByRole('option').map((o) => o.textContent)).toEqual(['Escolha uma opção', 'Manhã', 'Tarde', 'Horário comercial', 'Informar horário personalizado']);
    expect(seletor).toHaveValue('');
    expect(seletor).toHaveAccessibleDescription('É uma preferência de horário, não uma garantia.');
    // nenhuma palavra de horário confirmado ou garantido
    expect(screen.queryByText(/confirmad|garantid|agendad/i)).toBeNull();
    // as horas só aparecem no personalizado
    expect(screen.queryByLabelText('Horário inicial')).toBeNull();
  });

  it('sem escolher o horário não avança; escolhido "Tarde", o pedido guarda a preferência e a confirmação a mostra como preferência', async () => {
    const { u, repos } = await abrirNoPassoEntrega({ endereco: ENDERECO });
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Escolha o horário para receber o pedido.')).toBeInTheDocument();
    expect(screen.getByLabelText(HORARIO)).toHaveAttribute('aria-invalid', 'true');
    expect(pagamento()).toBeNull();

    await u.selectOptions(screen.getByLabelText(HORARIO), 'Tarde');
    expect(screen.queryByText('Escolha o horário para receber o pedido.')).toBeNull();
    const pedido = await concluir(u, repos);
    expect(pedido.horarioParaReceber).toEqual({ periodo: 'tarde' });
    expect(pedido.responsavelPeloRecebimento).toBeUndefined();
    const resumo = screen.getByRole('region', { name: 'Sua encomenda' });
    expect(within(resumo).getByText(HORARIO)).toBeInTheDocument();
    expect(within(resumo).getByText('Preferência:')).toHaveTextContent('Preferência: Tarde');
    expect(within(resumo).queryByText('Responsável pelo recebimento')).toBeNull();
  });

  it('horário personalizado: máscara nas horas, confere o formato e que o final vem depois do inicial; o pedido guarda a faixa', async () => {
    const { u, repos } = await abrirNoPassoEntrega({ endereco: ENDERECO });
    await u.selectOptions(screen.getByLabelText(HORARIO), 'Informar horário personalizado');
    const inicial = screen.getByLabelText('Horário inicial');
    const final = screen.getByLabelText('Horário final');

    // vazio: pede as duas horas
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findAllByText('Informe o horário no formato 13:00.')).toHaveLength(2);
    expect(pagamento()).toBeNull();

    // hora que não existe
    await u.type(inicial, '2500');
    expect(inicial).toHaveValue('25:00');
    await u.type(final, '1500');
    expect(final).toHaveValue('15:00');
    expect(screen.getAllByText('Informe o horário no formato 13:00.')).toHaveLength(1);
    expect(inicial).toHaveAttribute('aria-invalid', 'true');

    // final antes do inicial
    await u.clear(inicial);
    await u.type(inicial, '1600');
    expect(screen.getByText('O horário final precisa ser depois do inicial.')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(pagamento()).toBeNull();

    await u.clear(inicial);
    await u.type(inicial, '13:00');
    expect(screen.queryByText('O horário final precisa ser depois do inicial.')).toBeNull();
    const pedido = await concluir(u, repos);
    expect(pedido.horarioParaReceber).toEqual({ periodo: 'personalizado', de: '13:00', ate: '15:00' });
    expect(within(screen.getByRole('region', { name: 'Sua encomenda' })).getByText('Preferência:')).toHaveTextContent('Preferência: Das 13:00 às 15:00');
  });

  it('trocar o personalizado por "Manhã" não leva as horas digitadas para o pedido', async () => {
    const { u, repos } = await abrirNoPassoEntrega({ endereco: ENDERECO });
    await u.selectOptions(screen.getByLabelText(HORARIO), 'Informar horário personalizado');
    await u.type(screen.getByLabelText('Horário inicial'), '1300');
    await u.selectOptions(screen.getByLabelText(HORARIO), 'Manhã');
    expect(screen.queryByLabelText('Horário inicial')).toBeNull();
    const pedido = await concluir(u, repos);
    expect(pedido.horarioParaReceber).toEqual({ periodo: 'manha' });
  });
});

describe('Finalizar: responsável pelo recebimento', () => {
  it('"Outra pessoa vai receber" pede nome e contato (com a máscara do telefone); o pedido guarda e a confirmação mostra', async () => {
    const { u, repos } = await abrirNoPassoEntrega({ endereco: ENDERECO });
    await u.selectOptions(screen.getByLabelText(HORARIO), 'Manhã');
    const caixa = screen.getByRole('checkbox', { name: 'Outra pessoa vai receber' });
    expect(caixa).not.toBeChecked();
    expect(screen.queryByLabelText('Nome de quem vai receber')).toBeNull();

    await u.click(caixa);
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Informe o nome de quem vai receber.')).toBeInTheDocument();
    expect(screen.getByText('Contato com DDD.')).toBeInTheDocument();
    expect(pagamento()).toBeNull();

    await u.type(screen.getByLabelText('Nome de quem vai receber'), 'Maria Lima');
    await u.type(screen.getByLabelText('Contato de quem vai receber'), '1191234');
    expect(screen.getByLabelText('Contato de quem vai receber')).toHaveValue('(11) 9123-4');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByText('Contato com DDD.')).toBeInTheDocument();
    expect(pagamento()).toBeNull();

    await u.type(screen.getByLabelText('Contato de quem vai receber'), '5678');
    expect(screen.getByLabelText('Contato de quem vai receber')).toHaveValue('(11) 91234-5678');
    const pedido = await concluir(u, repos);
    expect(pedido.responsavelPeloRecebimento).toEqual({ nome: 'Maria Lima', contato: '(11) 91234-5678' });
    const resumo = screen.getByRole('region', { name: 'Sua encomenda' });
    expect(within(resumo).getByText('Responsável pelo recebimento')).toBeInTheDocument();
    expect(within(resumo).getByText('Maria Lima')).toBeInTheDocument();
    expect(within(resumo).getByText('(11) 91234-5678')).toBeInTheDocument();
  });

  it('desligar a opção de novo libera o avanço e o pedido não guarda responsável', async () => {
    const { u, repos } = await abrirNoPassoEntrega({ endereco: ENDERECO });
    await u.selectOptions(screen.getByLabelText(HORARIO), 'Manhã');
    await u.click(screen.getByRole('checkbox', { name: 'Outra pessoa vai receber' }));
    await u.type(screen.getByLabelText('Nome de quem vai receber'), 'Maria');
    await u.click(screen.getByRole('checkbox', { name: 'Outra pessoa vai receber' }));
    const pedido = await concluir(u, repos);
    expect(pedido.responsavelPeloRecebimento).toBeUndefined();
  });
});

describe('Finalizar: CEP sem escrever por cima do que o cliente digitou', () => {
  const viaCep = (corpo: Record<string, unknown>) => vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => corpo }));

  it('o que o cliente já digitou fica; o CEP só completa os campos vazios', async () => {
    viaCep({ logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' });
    const { u } = await abrirNoPassoEntrega();
    await u.type(screen.getByLabelText('Endereço'), 'Rua que Eu Digitei');
    await u.type(screen.getByLabelText('Cidade'), 'Osasco');
    await u.type(screen.getByLabelText('CEP'), '01001000');
    await waitFor(() => expect(screen.getByLabelText('Bairro')).toHaveValue('Sé'));
    expect(screen.getByLabelText('Estado')).toHaveValue('SP');
    expect(screen.getByLabelText('Endereço')).toHaveValue('Rua que Eu Digitei');
    expect(screen.getByLabelText('Cidade')).toHaveValue('Osasco');
  });

  it('vale também depois de sair do passo e voltar: trocar o CEP não troca o bairro digitado, mas atualiza o que veio do CEP anterior', async () => {
    const busca = vi.fn().mockImplementation(async (endereco: string) => ({
      ok: true,
      json: async () => (endereco.includes('01001000') ? { logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' } : { logradouro: 'Avenida Atlântica', bairro: 'Copacabana', localidade: 'Rio de Janeiro', uf: 'RJ' }),
    }));
    vi.stubGlobal('fetch', busca);
    const { u } = await abrirNoPassoEntrega();
    await u.type(screen.getByLabelText('CEP'), '01001000');
    await waitFor(() => expect(screen.getByLabelText('Endereço')).toHaveValue('Praça da Sé'));
    await u.clear(screen.getByLabelText('Bairro'));
    await u.type(screen.getByLabelText('Bairro'), 'Meu Bairro');
    await u.type(screen.getByLabelText('Número'), '5');
    await u.selectOptions(screen.getByLabelText(HORARIO), 'Manhã');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await u.click(await screen.findByRole('button', { name: 'Voltar' }));

    await u.clear(await screen.findByLabelText('CEP'));
    await u.type(screen.getByLabelText('CEP'), '22021001');
    await waitFor(() => expect(screen.getByLabelText('Endereço')).toHaveValue('Avenida Atlântica'));
    expect(screen.getByLabelText('Cidade')).toHaveValue('Rio de Janeiro');
    expect(screen.getByLabelText('Estado')).toHaveValue('RJ');
    expect(screen.getByLabelText('Bairro')).toHaveValue('Meu Bairro');
    expect(screen.getByLabelText('Número')).toHaveValue('5');
    // a preferência de horário continua escolhida ao voltar
    expect(screen.getByLabelText(HORARIO)).toHaveValue('manha');
  });

  it('campo que o cliente apagou volta a ser completado pelo CEP', async () => {
    viaCep({ logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' });
    const { u } = await abrirNoPassoEntrega();
    await u.type(screen.getByLabelText('Bairro'), 'Errado');
    await u.clear(screen.getByLabelText('Bairro'));
    await u.type(screen.getByLabelText('CEP'), '01001000');
    await waitFor(() => expect(screen.getByLabelText('Bairro')).toHaveValue('Sé'));
  });

  it('resposta só com cidade e UF (CEP de cidade pequena): o resto fica vazio e livre para digitar', async () => {
    viaCep({ logradouro: '', bairro: '', localidade: 'Cunha', uf: 'SP' });
    const { u, repos } = await abrirNoPassoEntrega();
    await u.type(screen.getByLabelText('CEP'), '12530000');
    await waitFor(() => expect(screen.getByLabelText('Cidade')).toHaveValue('Cunha'));
    expect(screen.getByLabelText('Endereço')).toHaveValue('');
    expect(screen.getByLabelText('Bairro')).toHaveValue('');
    expect(screen.queryByText('CEP não encontrado.')).toBeNull();
    await u.type(screen.getByLabelText('Endereço'), 'Rua um');
    await u.type(screen.getByLabelText('Número'), '7');
    await u.type(screen.getByLabelText('Bairro'), 'Centro');
    await u.selectOptions(screen.getByLabelText(HORARIO), 'Horário comercial');
    const pedido = await concluir(u, repos);
    expect(pedido.endereco).toEqual({ cep: '12530-000', logradouro: 'Rua um', numero: '7', complemento: '', bairro: 'Centro', cidade: 'Cunha', uf: 'SP' });
  });

  it('a busca falha (sem rede ou CEP que não existe): avisa, nada é apagado e todos os campos continuam editáveis', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ erro: true }) }));
    const { u } = await abrirNoPassoEntrega();
    await u.type(screen.getByLabelText('Endereço'), 'Rua Antes');
    await u.type(screen.getByLabelText('CEP'), '99999999');
    expect(await screen.findByText('CEP não encontrado.')).toBeInTheDocument();
    expect(screen.getByLabelText('Endereço')).toHaveValue('Rua Antes');
    for (const campo of ['CEP', 'Endereço', 'Número', 'Complemento', 'Bairro', 'Cidade', 'Estado', 'Ponto de referência']) expect(screen.getByLabelText(campo)).toBeEnabled();
    await u.type(screen.getByLabelText('Bairro'), 'Centro');
    await u.type(screen.getByLabelText('Cidade'), 'Lugar');
    await u.selectOptions(screen.getByLabelText('Estado'), 'MG');
    expect(screen.getByLabelText('Cidade')).toHaveValue('Lugar');
    expect(screen.getByLabelText('Estado')).toHaveValue('MG');
  });
});

describe('Finalizar: ponto de referência e retirada', () => {
  it('o ponto de referência é opcional: vazio não trava e o pedido não guarda o campo; preenchido, vai para o pedido, a conta e a confirmação', async () => {
    const { u, repos, conta } = await abrirNoPassoEntrega({ endereco: ENDERECO });
    expect(screen.getByLabelText('Ponto de referência')).toHaveValue('');
    await u.selectOptions(screen.getByLabelText(HORARIO), 'Manhã');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('radiogroup', { name: 'Forma de pagamento' })).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: 'Voltar' }));
    await u.type(await screen.findByLabelText('Ponto de referência'), '  Portão azul, ao lado da padaria ');
    const pedido = await concluir(u, repos);
    // o que o cliente digitou fica como digitou (sem mudar maiúsculas), só sem os espaços das pontas
    expect(pedido.endereco?.referencia).toBe('Portão azul, ao lado da padaria');
    expect((await repos.contas.obter(conta.id))?.endereco?.referencia).toBe('Portão azul, ao lado da padaria');
    expect(within(screen.getByRole('region', { name: 'Sua encomenda' })).getByText('Ponto de referência: Portão azul, ao lado da padaria')).toBeInTheDocument();
  });

  it('sem ponto de referência, o endereço do pedido não leva o campo', async () => {
    const { u, repos } = await abrirNoPassoEntrega({ endereco: ENDERECO });
    await u.selectOptions(screen.getByLabelText(HORARIO), 'Manhã');
    const pedido = await concluir(u, repos);
    expect(pedido.endereco).toEqual(ENDERECO);
    expect(screen.queryByText(/Ponto de referência/)).toBeNull();
  });

  it('retirada: mostra o endereço de retirada do buffet, não pede endereço, ponto de referência nem preferência de horário; quem retira é a cliente', async () => {
    const { u, repos, conta } = await abrirNoPassoEntrega({ enderecoRetirada: RETIRADA });
    await u.click(screen.getByRole('radio', { name: 'Retirar no local' }));
    expect(screen.getByText('Local de retirada')).toBeInTheDocument();
    expect(screen.getByText(RETIRADA)).toBeInTheDocument();
    for (const campo of ['CEP', 'Endereço', 'Número', 'Bairro', 'Cidade', 'Estado', 'Ponto de referência', HORARIO]) expect(screen.queryByLabelText(campo)).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Outra pessoa vai receber' })).toBeNull();
    expect(screen.getByText('Responsável pela retirada')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Outra pessoa vai retirar' })).not.toBeChecked();
    // sem o horário de funcionamento configurado: combinar com o buffet
    expect(screen.getByText('Combinar o horário com o buffet')).toBeInTheDocument();

    const pedido = await concluir(u, repos);
    expect(pedido.entrega).toEqual({ tipo: 'retirada', enderecoRetirada: RETIRADA });
    expect(pedido.endereco).toBeUndefined();
    expect(pedido.horarioParaReceber).toBeUndefined();
    expect(pedido.responsavelPelaRetirada).toEqual({ nome: 'Ana Souza', contato: '(11) 98765-4321' });
    expect((await repos.contas.obter(conta.id))?.endereco).toBeUndefined();
    const resumo = screen.getByRole('region', { name: 'Sua encomenda' });
    expect(within(resumo).getByRole('heading', { name: 'Local de retirada' })).toBeInTheDocument();
    expect(within(resumo).getByText(RETIRADA)).toBeInTheDocument();
    expect(within(resumo).getByText('Horário da retirada').nextSibling).toHaveTextContent('Combinar o horário com o buffet');
    expect(within(resumo).getByText('Responsável pela retirada').nextSibling).toHaveTextContent('Ana Souza');
  });
});

describe('página do pedido do cliente', () => {
  it('mostra a preferência de horário, quem recebe e o ponto de referência', async () => {
    const { repos, conta } = await preparar();
    const pedido = await repos.pedidos.criar(
      pedidoDe(conta, {
        endereco: { ...ENDERECO, referencia: 'Casa de esquina' },
        horarioParaReceber: { periodo: 'personalizado', de: '09:30', ate: '11:00' },
        responsavelPeloRecebimento: { nome: 'João Porteiro', contato: '(11) 3333-4444' },
      }),
    );
    renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    const resumo = await screen.findByRole('region', { name: 'Sua encomenda' });
    expect(within(resumo).getByText('Preferência:')).toHaveTextContent('Preferência: Das 09:30 às 11:00');
    expect(within(resumo).getByText('João Porteiro')).toBeInTheDocument();
    expect(within(resumo).getByText('(11) 3333-4444')).toBeInTheDocument();
    expect(within(resumo).getByText('Ponto de referência: Casa de esquina')).toBeInTheDocument();
  });

  it('pedido antigo, sem os campos novos, continua abrindo sem nenhum deles na tela', async () => {
    const { repos, conta } = await preparar();
    const pedido = await repos.pedidos.criar(pedidoDe(conta, { entrega: undefined }));
    renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    const resumo = await screen.findByRole('region', { name: 'Sua encomenda' });
    expect(within(resumo).getByText('Rua A, 10')).toBeInTheDocument();
    expect(within(resumo).queryByText(HORARIO)).toBeNull();
    expect(within(resumo).queryByText('Responsável pelo recebimento')).toBeNull();
    expect(within(resumo).queryByText(/Ponto de referência/)).toBeNull();
  });
});
