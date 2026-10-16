import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { ENDERECO_VAZIO } from '@/dominio/contas';
import type { NovoPedido } from '@/dominio/pedidos';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

type Usuario = ReturnType<typeof userEvent.setup>;

async function entrarNoAdm(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

/** Abre Configurações; `aba` (o fim do endereço, ex.: 'endereco-de-retirada') abre direto nessa aba. */
async function abrirConfiguracoes(repos: Repositorios = criarRepositoriosLocais(localStorage), aba?: string) {
  const u = userEvent.setup();
  renderizarApp(aba ? `/adm/configuracoes?aba=${aba}` : '/adm/configuracoes', { repositorios: repos });
  await entrarNoAdm(u);
  await screen.findByLabelText('Chave PIX');
  return { u, repos };
}

/** Escolhe uma aba das Configurações pelo título. */
const abrirAba = (u: Usuario, titulo: string) => u.click(screen.getByRole('tab', { name: titulo }));

const TITULOS_DAS_PARTES = ['Pagamento', 'Endereço de Retirada', 'Horário de Funcionamento para Retirada', 'Frete', 'Contato do Responsável pelo Buffet', 'Acessos da Equipe', 'Identidade Visual'];

const BUFFET = { cep: '01001-000', logradouro: 'Rua do Buffet', numero: '100', complemento: 'Fundos', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' };
/** Como as telas mostram o endereço (as duas linhas, lidas em sequência). */
const TEXTO_DO_BUFFET = 'Rua do Buffet, 100, Fundos Centro · São Paulo/SP · CEP 01001-000';

/** Uma parte (seção) da página de Configurações, pelo título. */
const parte = (titulo: string) => screen.getByRole('region', { name: titulo });

const viaCep = (corpo: unknown) => vi.fn().mockResolvedValue({ ok: true, json: async () => corpo });

async function preencherRetirada(u: Usuario) {
  await u.type(screen.getByLabelText('CEP'), '01001000');
  await u.type(screen.getByLabelText('Endereço'), 'Rua do Buffet');
  await u.type(screen.getByLabelText('Número'), '100');
  await u.type(screen.getByLabelText('Complemento'), 'Fundos');
  await u.type(screen.getByLabelText('Bairro'), 'Centro');
  await u.type(screen.getByLabelText('Cidade'), 'São Paulo');
  await u.selectOptions(screen.getByLabelText('Estado'), 'SP');
}

function pedidoDe(contaId: string, extra: Partial<NovoPedido> = {}): NovoPedido {
  return {
    contaId,
    itens: [{ produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
    subtotal: 164.4,
    total: 164.4,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento: 'Aguardando pagamento',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    ...extra,
  };
}

async function entrarComoCliente(repos: Repositorios) {
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  localStorage.setItem('encomendas:sessao-cliente', conta.id);
  return conta;
}

beforeEach(() => {
  // Sem resposta do ViaCEP, a não ser que o teste diga outra coisa.
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('rede')));
});
afterEach(() => vi.unstubAllGlobals());

describe('ADM: Configurações', () => {
  it('salvar o nome do buffet, a chave PIX, o WhatsApp e o endereço de retirada em campos grava na configuração', async () => {
    const { u, repos } = await abrirConfiguracoes();
    expect(screen.getByRole('heading', { name: 'Configurações', level: 1 })).toBeInTheDocument();
    await u.type(screen.getByLabelText('Nome do Buffet'), '  Buffet   da Dona ');
    await u.type(screen.getByLabelText('Chave PIX'), 'pix@buffet.com');
    await u.type(screen.getByLabelText('WhatsApp para Contato'), '11912345678');
    expect(screen.getByLabelText('WhatsApp para Contato')).toHaveValue('(11) 91234-5678');
    // cada parte tem o próprio Salvar
    await u.click(screen.getByRole('button', { name: 'Salvar Pagamento' }));
    expect(await within(parte('Pagamento')).findByText('Salvo')).toBeInTheDocument();
    await abrirAba(u, 'Endereço de Retirada');
    await preencherRetirada(u);
    expect(screen.getByLabelText('CEP')).toHaveValue('01001-000');
    await u.click(screen.getByRole('button', { name: 'Salvar Endereço' }));
    expect(await within(parte('Endereço de Retirada')).findByText('Salvo')).toBeInTheDocument();
    await waitFor(async () =>
      expect(await repos.configuracao.obter()).toEqual({
        nomeDoBuffet: 'Buffet da Dona',
        chavePix: 'pix@buffet.com',
        whatsapp: '(11) 91234-5678',
        retirada: BUFFET,
        enderecoRetirada: 'Rua do Buffet, 100, Fundos\nCentro · São Paulo/SP · CEP 01001-000',
      }),
    );
    expect(screen.queryByText(/Formas de pagamento:/)).not.toBeInTheDocument();

    // a tela do cliente passa a mostrar a chave gravada
    cleanup();
    const conta = await entrarComoCliente(repos);
    const pedido = await repos.pedidos.criar(pedidoDe(conta.id));
    renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });
    expect(await screen.findByText('pix@buffet.com')).toBeInTheDocument();
  });

  it('a página é organizada em partes, na ordem combinada, cada uma com título e o próprio Salvar, sem explicação curta', async () => {
    const { u } = await abrirConfiguracoes();
    const titulos: (string | null)[] = [];
    for (const titulo of TITULOS_DAS_PARTES) {
      await abrirAba(u, titulo);
      titulos.push(...screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent));
      // as explicações curtas abaixo do título saíram de todas as partes (pedido da dona de 16/10/2026)
      expect(parte(titulo).querySelector('[data-cabecalho-da-secao] p')).toBeNull();
    }
    expect(titulos).toEqual(TITULOS_DAS_PARTES);
    for (const [titulo, botao] of [
      ['Pagamento', 'Salvar Pagamento'],
      ['Endereço de Retirada', 'Salvar Endereço'],
      ['Contato do Responsável pelo Buffet', 'Salvar Contato'],
      ['Identidade Visual', 'Salvar Identidade Visual'],
    ]) {
      await abrirAba(u, titulo);
      expect(within(parte(titulo)).getByRole('button', { name: botao })).toBeInTheDocument();
    }
    await abrirAba(u, 'Pagamento');
    expect(within(parte('Pagamento')).getByLabelText('Chave PIX')).toBeInTheDocument();
    expect(within(parte('Pagamento')).getByLabelText('WhatsApp para Contato')).toBeInTheDocument();
    await abrirAba(u, 'Acessos da Equipe');
    expect(within(parte('Acessos da Equipe')).getByRole('link', { name: 'Gerenciar Acessos' })).toBeInTheDocument();
    // o Estado é um seletor fechado (a lista das 27 UFs só abre ao tocar)
    await abrirAba(u, 'Endereço de Retirada');
    const estado = within(parte('Endereço de Retirada')).getByRole('combobox', { name: 'Estado' });
    expect(estado.tagName).toBe('SELECT');
    expect(within(estado).getAllByRole('option')).toHaveLength(28);
  });

  it('as partes ficam em abas, na ordem combinada; a aba escolhida fica marcada e mostra só a parte dela', async () => {
    const { u } = await abrirConfiguracoes();
    const abas = within(screen.getByRole('tablist', { name: 'Partes das Configurações' })).getAllByRole('tab');
    expect(abas.map((a) => a.textContent)).toEqual(TITULOS_DAS_PARTES);
    // sem ?aba, abre em Pagamento
    expect(screen.getByRole('tab', { name: 'Pagamento' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(screen.getByRole('tabpanel')).toContainElement(parte('Pagamento'));
    await abrirAba(u, 'Identidade Visual');
    expect(screen.getByRole('tab', { name: 'Identidade Visual' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Pagamento' })).toHaveAttribute('aria-selected', 'false');
    // só o painel da aba escolhida aparece; os outros continuam na página, escondidos
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('Identidade Visual');
    expect(screen.getByRole('tabpanel')).toContainElement(parte('Identidade Visual'));
    expect(screen.queryByRole('region', { name: 'Pagamento' })).toBeNull();
    for (const titulo of TITULOS_DAS_PARTES.filter((t) => t !== 'Identidade Visual'))
      expect(document.getElementById(screen.getByRole('tab', { name: titulo }).getAttribute('aria-controls')!)).not.toBeVisible();
  });

  it('a aba escolhida fica no endereço: abrir com ?aba=frete já mostra o Frete', async () => {
    await abrirConfiguracoes(undefined, 'frete');
    expect(screen.getByRole('tab', { name: 'Frete' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Pagamento' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tabpanel')).toContainElement(parte('Frete'));
  });

  it('salvar uma parte não mexe na outra: o Salvar do pagamento não grava o endereço que ainda está sendo digitado', async () => {
    const { u, repos } = await abrirConfiguracoes(undefined, 'endereco-de-retirada');
    await u.type(screen.getByLabelText('Endereço'), 'Rua Nova');
    await abrirAba(u, 'Pagamento');
    await u.type(screen.getByLabelText('Chave PIX'), 'pix@buffet.com');
    await u.click(screen.getByRole('button', { name: 'Salvar Pagamento' }));
    expect(await within(parte('Pagamento')).findByText('Salvo')).toBeInTheDocument();
    expect(await repos.configuracao.obter()).toMatchObject({ chavePix: 'pix@buffet.com', enderecoRetirada: '' });
    // trocar de aba e voltar não perde o que estava sendo digitado
    await abrirAba(u, 'Endereço de Retirada');
    expect(within(parte('Endereço de Retirada')).queryByText('Salvo')).toBeNull();
    expect(within(parte('Endereço de Retirada')).getByLabelText('Endereço')).toHaveValue('Rua Nova');
  });

  it('os textos da tela vêm com a Primeira Letra de Cada Palavra em Maiúscula', async () => {
    await abrirConfiguracoes(undefined, 'endereco-de-retirada');
    const retirada = parte('Endereço de Retirada');
    for (const rotulo of ['CEP', 'Endereço', 'Número', 'Complemento', 'Bairro', 'Cidade', 'Estado', 'Ponto de Referência']) expect(within(retirada).getByLabelText(rotulo)).toBeInTheDocument();
    expect(screen.getByLabelText('WhatsApp para Contato')).toBeInTheDocument();
    expect(screen.queryByLabelText('Endereço de retirada')).toBeNull();
  });

  it('o ponto de referência da retirada é opcional e, preenchido, vai junto no endereço que o cliente lê', async () => {
    const { u, repos } = await abrirConfiguracoes(undefined, 'endereco-de-retirada');
    await preencherRetirada(u);
    await u.type(screen.getByLabelText('Ponto de Referência'), 'Portão azul');
    await u.click(screen.getByRole('button', { name: 'Salvar Endereço' }));
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    const gravado = await repos.configuracao.obter();
    expect(gravado.retirada).toEqual({ ...BUFFET, referencia: 'Portão azul' });
    expect(gravado.enderecoRetirada).toBe('Rua do Buffet, 100, Fundos\nCentro · São Paulo/SP · CEP 01001-000\nPonto de Referência: Portão azul');
  });

  it('ao reabrir, o endereço gravado volta em cada campo e pode ser editado', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.configuracao.salvar({ chavePix: 'k', whatsapp: '', retirada: BUFFET });
    const { u } = await abrirConfiguracoes(repos, 'endereco-de-retirada');
    await waitFor(() => expect(screen.getByLabelText('Endereço')).toHaveValue('Rua do Buffet'));
    expect(screen.getByLabelText('CEP')).toHaveValue('01001-000');
    expect(screen.getByLabelText('Número')).toHaveValue('100');
    expect(screen.getByLabelText('Complemento')).toHaveValue('Fundos');
    expect(screen.getByLabelText('Bairro')).toHaveValue('Centro');
    expect(screen.getByLabelText('Cidade')).toHaveValue('São Paulo');
    expect(screen.getByLabelText('Estado')).toHaveValue('SP');
    await u.clear(screen.getByLabelText('Número'));
    await u.type(screen.getByLabelText('Número'), '200');
    await u.clear(screen.getByLabelText('Complemento'));
    await u.click(screen.getByRole('button', { name: 'Salvar Endereço' }));
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    const lida = await repos.configuracao.obter();
    expect(lida.retirada).toEqual({ ...BUFFET, numero: '200', complemento: '' });
    expect(lida.enderecoRetirada).toBe('Rua do Buffet, 200\nCentro · São Paulo/SP · CEP 01001-000');
    expect(lida.chavePix).toBe('k');
  });

  it('apagar todos os campos desliga a retirada no local', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.configuracao.salvar({ chavePix: 'k', whatsapp: '', retirada: { ...ENDERECO_VAZIO, logradouro: 'Rua do Buffet', numero: '100' } });
    const { u } = await abrirConfiguracoes(repos, 'endereco-de-retirada');
    await waitFor(() => expect(screen.getByLabelText('Endereço')).toHaveValue('Rua do Buffet'));
    await u.clear(screen.getByLabelText('Endereço'));
    await u.clear(screen.getByLabelText('Número'));
    await u.click(screen.getByRole('button', { name: 'Salvar Endereço' }));
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    expect((await repos.configuracao.obter()).enderecoRetirada).toBe('');
  });

  it('o CEP preenche o que está vazio e não troca o que ela já digitou', async () => {
    const f = viaCep({ logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' });
    vi.stubGlobal('fetch', f);
    const { u } = await abrirConfiguracoes();
    await u.type(screen.getByLabelText('Endereço'), 'Rua do Buffet');
    await u.type(screen.getByLabelText('CEP'), '01001000');
    await waitFor(() => expect(screen.getByLabelText('Bairro')).toHaveValue('Sé'));
    expect(f).toHaveBeenCalledWith('https://viacep.com.br/ws/01001000/json/');
    expect(screen.getByLabelText('Endereço')).toHaveValue('Rua do Buffet');
    expect(screen.getByLabelText('Cidade')).toHaveValue('São Paulo');
    expect(screen.getByLabelText('Estado')).toHaveValue('SP');
    // o que o CEP trouxe continua livre para corrigir
    await u.clear(screen.getByLabelText('Bairro'));
    await u.type(screen.getByLabelText('Bairro'), 'Centro');
    expect(screen.getByLabelText('Bairro')).toHaveValue('Centro');
  });

  it('CEP sem resposta: avisa "CEP Não Encontrado.", os campos continuam livres e o endereço é salvo', async () => {
    const { u, repos } = await abrirConfiguracoes(undefined, 'endereco-de-retirada');
    await preencherRetirada(u);
    expect(await screen.findByText('CEP Não Encontrado.')).toBeInTheDocument();
    expect(screen.getByLabelText('Endereço')).toHaveValue('Rua do Buffet');
    await u.click(screen.getByRole('button', { name: 'Salvar Endereço' }));
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    expect((await repos.configuracao.obter()).retirada).toEqual(BUFFET);
  });

  it('CEP incompleto não salva; sem CEP, salva', async () => {
    const { u, repos } = await abrirConfiguracoes(undefined, 'endereco-de-retirada');
    await u.type(screen.getByLabelText('Endereço'), 'Rua do Buffet');
    await u.type(screen.getByLabelText('CEP'), '0100');
    await u.click(screen.getByRole('button', { name: 'Salvar Endereço' }));
    expect(await screen.findByText('CEP com 8 Números.')).toBeInTheDocument();
    expect(screen.queryByText('Salvo')).toBeNull();
    expect((await repos.configuracao.obter()).enderecoRetirada).toBe('');
    await u.clear(screen.getByLabelText('CEP'));
    await u.click(screen.getByRole('button', { name: 'Salvar Endereço' }));
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    expect((await repos.configuracao.obter()).enderecoRetirada).toBe('Rua do Buffet');
  });

  it('o endereço de retirada da antiga Agenda já aparece no campo Endereço; o endereço antigo /adm/pagamento abre Configurações', async () => {
    const u = userEvent.setup();
    localStorage.setItem('encomendas:agenda', JSON.stringify({ enderecoRetirada: 'Rua Antiga, 5', datas: [] }));
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/pagamento', { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByRole('heading', { name: 'Configurações', level: 1 })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Endereço')).toHaveValue('Rua Antiga, 5'));
  });

  it('o texto único gravado antes dos campos não se perde: aparece no campo Endereço e continua valendo ao salvar outra coisa', async () => {
    localStorage.setItem('encomendas:configuracao', JSON.stringify({ chavePix: '', whatsapp: '', enderecoRetirada: 'Rua do Buffet, 100 - Centro' }));
    const { u, repos } = await abrirConfiguracoes();
    await waitFor(() => expect(screen.getByLabelText('Endereço')).toHaveValue('Rua do Buffet, 100 - Centro'));
    expect(screen.getByLabelText('CEP')).toHaveValue('');
    await u.type(screen.getByLabelText('Chave PIX'), 'pix@buffet.com');
    await u.click(screen.getByRole('button', { name: 'Salvar Pagamento' }));
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    const lida = await repos.configuracao.obter();
    expect(lida.chavePix).toBe('pix@buffet.com');
    expect(lida.enderecoRetirada).toBe('Rua do Buffet, 100 - Centro');
    // e ela pode completar os campos novos depois
    await abrirAba(u, 'Endereço de Retirada');
    await u.type(screen.getByLabelText('Cidade'), 'Santos');
    await u.click(screen.getByRole('button', { name: 'Salvar Endereço' }));
    await waitFor(async () => expect((await repos.configuracao.obter()).enderecoRetirada).toBe('Rua do Buffet, 100 - Centro\nSantos'));
  });

  it('WhatsApp incompleto não salva', async () => {
    const { u, repos } = await abrirConfiguracoes();
    await u.type(screen.getByLabelText('WhatsApp para Contato'), '1191');
    await u.click(screen.getByRole('button', { name: 'Salvar Pagamento' }));
    expect(await screen.findByText('WhatsApp com DDD.')).toBeInTheDocument();
    expect(screen.queryByText('Salvo')).toBeNull();
    expect((await repos.configuracao.obter()).whatsapp).toBe('');
  });
});

describe('o cliente vê o endereço de retirada gravado em Configurações', () => {
  it('ao finalizar, "Retirar no local" mostra o endereço formatado', async () => {
    const { u, repos } = await abrirConfiguracoes();
    await u.type(screen.getByLabelText('Chave PIX'), 'pix@buffet.com');
    await u.click(screen.getByRole('button', { name: 'Salvar Pagamento' }));
    await abrirAba(u, 'Endereço de Retirada');
    await preencherRetirada(u);
    await u.click(screen.getByRole('button', { name: 'Salvar Endereço' }));
    await waitFor(() => expect(screen.getAllByText('Salvo')).toHaveLength(2));
    cleanup();

    const conta = await entrarComoCliente(repos);
    await repos.contas.salvar({ ...conta, dados: pedidoDe(conta.id).dados, endereco: pedidoDe(conta.id).endereco });
    localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: 'torta-mousse-de-alho-poro', modo: 'unidades', quantidade: 1 }]));
    renderizarApp('/finalizar', { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Continuar' }));
    await u.click(await screen.findByRole('radio', { name: 'Retirar no Local' }));
    expect(screen.getByText(TEXTO_DO_BUFFET)).toBeInTheDocument();
  });

  it('na página do pedido com retirada aparece o endereço formatado', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '', retirada: BUFFET });
    const conta = await entrarComoCliente(repos);
    const pedido = await repos.pedidos.criar(pedidoDe(conta.id, { endereco: undefined, entrega: { tipo: 'retirada' } }));
    renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });
    expect(await screen.findByText(TEXTO_DO_BUFFET)).toBeInTheDocument();
  });

  it('sem nenhum campo preenchido, o cliente não vê "Retirar no local"', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '', retirada: ENDERECO_VAZIO });
    const conta = await entrarComoCliente(repos);
    await repos.contas.salvar({ ...conta, dados: pedidoDe(conta.id).dados, endereco: pedidoDe(conta.id).endereco });
    localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: 'torta-mousse-de-alho-poro', modo: 'unidades', quantidade: 1 }]));
    const u = userEvent.setup();
    renderizarApp('/finalizar', { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Continuar' }));
    expect(await screen.findByLabelText('CEP')).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Retirar no Local' })).toBeNull();
  });
});
