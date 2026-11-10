import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM, criarAcessoLocal } from '@/autenticacao/acesso-local';
import type { Acesso, LinkDoNome } from '@/autenticacao/acesso';
import { irParaOLinkNovo } from '@/dados/link-novo';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';

// o link novo (06/11/2026): a ida para o link novo é só conferida (o jsdom não navega)
vi.mock('@/dados/link-novo', async (original) => ({ ...(await original<typeof import('@/dados/link-novo')>()), irParaOLinkNovo: vi.fn() }));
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

/** Abre Configurações; `aba` (o fim do endereço, ex.: 'retirada') abre direto nessa página. */
async function abrirConfiguracoes(repos: Repositorios = criarRepositoriosLocais(localStorage), aba?: string) {
  const u = userEvent.setup();
  renderizarApp(aba ? `/adm/configuracoes?aba=${aba}` : '/adm/configuracoes', { repositorios: repos });
  await entrarNoAdm(u);
  await screen.findByLabelText('Chave PIX');
  return { u, repos };
}

/** Escolhe uma página das Configurações na lista da esquerda, pelo nome. */
const abrirAba = (u: Usuario, titulo: string) => u.click(screen.getByRole('tab', { name: titulo }));

/** As páginas, na ordem combinada com a dona (16/10/2026). */
const PAGINAS = ['Informações do buffet', 'Retirada', 'Frete', 'Cupons de desconto', 'Acessos da equipe', 'Identidade visual'];
/** Os cartões de cada página (os títulos das partes de outros arquivos sem olhar maiúsculas: eles mudam à parte). */
const PARTES_DE_CADA_PAGINA: [string, RegExp[]][] = [
  // as notificações por e-mail saíram de Configurações em 03/11/2026 (pedido da dona)
  // a "Vitrine aberta" saiu das páginas: fica no alto das Configurações, antes da lista (pedido da dona de 10/11/2026)
  ['Informações do buffet', [/^pagamento$/i, /^rodapé da loja$/i, /^contato do responsável pelo buffet$/i]],
  ['Retirada', [/^endereço de retirada$/i, /^horário de funcionamento para retirada$/i]],
  ['Frete', [/^frete$/i]],
  ['Cupons de desconto', [/^cupons de desconto$/i]],
  ['Acessos da equipe', [/^acessos da equipe$/i]],
  ['Identidade visual', [/^identidade visual$/i, /^produtos na loja$/i]],
];

/** O painel de uma página, pelo nome da página. */
const painelDa = (titulo: string) => document.getElementById(screen.getByRole('tab', { name: titulo }).getAttribute('aria-controls')!)!;

const BUFFET = { cep: '01001-000', logradouro: 'Rua do Buffet', numero: '100', complemento: 'Fundos', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' };
/** Como as telas mostram o endereço (as duas linhas, lidas em sequência). */
const TEXTO_DO_BUFFET = 'Rua do Buffet, 100, Fundos Centro · São Paulo/SP · CEP 01001-000';

/** Uma parte (seção) da página de Configurações, pelo título. */
const parte = (titulo: string | RegExp) => screen.getByRole('region', { name: titulo });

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
    await u.type(await screen.findByLabelText('Titular do PIX'), '  Buffet   da Dona ');
    await u.type(screen.getByLabelText('Chave PIX'), 'pix@buffet.com');
    await u.type(screen.getByLabelText('WhatsApp para contato'), '11912345678');
    expect(screen.getByLabelText('WhatsApp para contato')).toHaveValue('(11) 91234-5678');
    // cada parte tem o próprio Salvar
    await u.click(screen.getByRole('button', { name: 'Salvar pagamento' }));
    expect(await within(parte('Pagamento')).findByText('Salvo')).toBeInTheDocument();
    await abrirAba(u, 'Retirada');
    await preencherRetirada(u);
    expect(screen.getByLabelText('CEP')).toHaveValue('01001-000');
    await u.click(screen.getByRole('button', { name: 'Salvar endereço' }));
    expect(await within(parte('Endereço de retirada')).findByText('Salvo')).toBeInTheDocument();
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

  it('cada página tem os seus cartões, cada um com título e o próprio Salvar, sem explicação curta', async () => {
    const { u } = await abrirConfiguracoes();
    for (const [pagina, partes] of PARTES_DE_CADA_PAGINA) {
      await abrirAba(u, pagina);
      // só os cartões da página escolhida aparecem, na ordem combinada
      const titulos = within(painelDa(pagina)).getAllByRole('heading', { level: 2 });
      expect(titulos).toHaveLength(partes.length);
      titulos.forEach((h, i) => expect(h.textContent).toMatch(partes[i]));
      for (const titulo of partes) {
        // as explicações curtas abaixo do título saíram de todas as partes (pedido da dona de 16/10/2026)
        expect(parte(titulo).querySelector('[data-cabecalho-da-secao] p')).toBeNull();
      }
    }
    for (const [pagina, titulo, botao] of [
      ['Informações do buffet', /^pagamento$/i, 'Salvar pagamento'],
      ['Informações do buffet', /^contato do responsável pelo buffet$/i, /^salvar contato$/i],
      ['Retirada', /^endereço de retirada$/i, 'Salvar endereço'],
      ['Identidade visual', /^identidade visual$/i, /^salvar identidade visual$/i],
      ['Informações do buffet', /^rodapé da loja$/i, 'Salvar rodapé'],
      ['Identidade visual', /^produtos na loja$/i, 'Salvar produtos na loja'],
    ] as const) {
      await abrirAba(u, pagina);
      expect(within(parte(titulo)).getByRole('button', { name: botao })).toBeInTheDocument();
    }
    await abrirAba(u, 'Informações do buffet');
    expect(await within(parte('Pagamento')).findByLabelText('Chave PIX')).toBeInTheDocument();
    expect(within(parte('Pagamento')).getByLabelText('WhatsApp para contato')).toBeInTheDocument();
    await abrirAba(u, 'Acessos da equipe');
    expect(within(parte(/^acessos da equipe$/i)).getByRole('link', { name: /^gerenciar acessos$/i })).toBeInTheDocument();
    // o Estado é um seletor fechado (a lista das 27 UFs só abre ao tocar)
    await abrirAba(u, 'Retirada');
    const estado = within(parte('Endereço de retirada')).getByRole('combobox', { name: 'Estado' });
    expect(estado.tagName).toBe('SELECT');
    expect(within(estado).getAllByRole('option')).toHaveLength(28);
  });

  it('a "Vitrine aberta" fica no alto, antes da lista das páginas, e continua à vista em todas as páginas (10/11/2026)', async () => {
    const { u } = await abrirConfiguracoes();
    const vitrine = await screen.findByRole('region', { name: 'Vitrine aberta' });
    const lista = screen.getByRole('tablist', { name: 'Páginas das configurações' });
    expect(vitrine.compareDocumentPosition(lista) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(vitrine.closest('[role="tabpanel"]')).toBeNull();
    for (const pagina of PAGINAS) {
      await abrirAba(u, pagina);
      expect(screen.getByRole('region', { name: 'Vitrine aberta' })).toBeVisible();
    }
  });

  it('as páginas ficam numa lista na vertical, na ordem combinada; a escolhida fica marcada e mostra só o conteúdo dela', async () => {
    const { u } = await abrirConfiguracoes();
    const lista = screen.getByRole('tablist', { name: 'Páginas das configurações' });
    expect(lista).toHaveAttribute('aria-orientation', 'vertical');
    expect(within(lista).getAllByRole('tab').map((a) => a.textContent)).toEqual(PAGINAS);
    // sem ?aba, abre em Informações do buffet
    expect(screen.getByRole('tab', { name: 'Informações do buffet' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('Informações do buffet');
    expect(screen.getByRole('tabpanel')).toContainElement(parte('Pagamento'));
    await abrirAba(u, 'Identidade visual');
    expect(screen.getByRole('tab', { name: 'Identidade visual' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Informações do buffet' })).toHaveAttribute('aria-selected', 'false');
    // só o painel da página escolhida aparece; os outros continuam na página, escondidos
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('Identidade visual');
    expect(screen.getByRole('tabpanel')).toContainElement(parte(/^identidade visual$/i));
    expect(screen.queryByRole('region', { name: 'Pagamento' })).toBeNull();
    for (const pagina of PAGINAS.filter((t) => t !== 'Identidade visual')) expect(painelDa(pagina)).not.toBeVisible();
  });

  it('o painel escondido não leva classe de leiaute: a classe "grid" venceria o atributo hidden e mostraria todas as páginas juntas', async () => {
    const { u } = await abrirConfiguracoes();
    const conferir = (escolhida: string) => {
      for (const pagina of PAGINAS) {
        const painel = painelDa(pagina);
        if (pagina === escolhida) {
          expect(painel).not.toHaveAttribute('hidden');
          expect(painel).toHaveClass('grid');
          expect(painel).not.toHaveClass('hidden');
        } else {
          // o que o navegador usa de verdade: a classe `hidden` (display: none) e nenhuma classe que mostre o painel
          expect(painel).toHaveAttribute('hidden');
          expect(painel).toHaveClass('hidden');
          expect(painel.className).not.toMatch(/(^|\s)(grid|flex|block|inline|contents|table)(\s|$)/);
        }
      }
    };
    conferir('Informações do buffet');
    await abrirAba(u, 'Frete');
    conferir('Frete');
  });

  it('as setas do teclado andam pela lista e abrem a página', async () => {
    const { u } = await abrirConfiguracoes();
    screen.getByRole('tab', { name: 'Informações do buffet' }).focus();
    await u.keyboard('{ArrowDown}');
    expect(screen.getByRole('tab', { name: 'Retirada' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'Retirada' })).toHaveAttribute('aria-selected', 'true');
    await u.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Identidade visual' })).toHaveAttribute('aria-selected', 'true');
    await u.keyboard('{ArrowDown}');
    expect(screen.getByRole('tab', { name: 'Informações do buffet' })).toHaveAttribute('aria-selected', 'true');
    // só a página escolhida entra na ordem do Tab
    expect(screen.getAllByRole('tab').filter((t) => t.tabIndex === 0)).toHaveLength(1);
  });

  it('a página escolhida fica no endereço: abrir com ?aba=frete já mostra o Frete', async () => {
    await abrirConfiguracoes(undefined, 'frete');
    expect(screen.getByRole('tab', { name: 'Frete' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Informações do buffet' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tabpanel')).toContainElement(parte(/^frete$/i));
  });

  it('os endereços das abas antigas continuam abrindo a página certa', async () => {
    for (const [antiga, pagina, cartao] of [
      ['pagamento', 'Informações do buffet', /^pagamento$/i],
      ['contato-do-responsavel-pelo-buffet', 'Informações do buffet', /^contato do responsável pelo buffet$/i],
      ['endereco-de-retirada', 'Retirada', /^endereço de retirada$/i],
      ['horario-de-funcionamento-para-retirada', 'Retirada', /^horário de funcionamento para retirada$/i],
      ['acessos-da-equipe', 'Acessos da equipe', /^acessos da equipe$/i],
      ['nao-existe', 'Informações do buffet', /^pagamento$/i],
    ] as const) {
      localStorage.clear();
      await abrirConfiguracoes(undefined, antiga);
      expect(screen.getByRole('tab', { name: pagina }), antiga).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByRole('tabpanel')).toContainElement(parte(cartao));
      cleanup();
    }
  });

  it('salvar uma parte não mexe na outra: o Salvar do pagamento não grava o endereço que ainda está sendo digitado', async () => {
    const { u, repos } = await abrirConfiguracoes(undefined, 'retirada');
    await u.type(screen.getByLabelText('Endereço'), 'Rua Nova');
    await abrirAba(u, 'Informações do buffet');
    await u.type(screen.getByLabelText('Chave PIX'), 'pix@buffet.com');
    await u.click(screen.getByRole('button', { name: 'Salvar pagamento' }));
    expect(await within(parte('Pagamento')).findByText('Salvo')).toBeInTheDocument();
    expect(await repos.configuracao.obter()).toMatchObject({ chavePix: 'pix@buffet.com', enderecoRetirada: '' });
    // trocar de página e voltar não perde o que estava sendo digitado
    await abrirAba(u, 'Retirada');
    expect(within(parte('Endereço de retirada')).queryByText('Salvo')).toBeNull();
    expect(within(parte('Endereço de retirada')).getByLabelText('Endereço')).toHaveValue('Rua Nova');
  });

  it('os textos da tela vêm em frase: só a primeira letra em maiúscula, fora siglas e nomes', async () => {
    await abrirConfiguracoes(undefined, 'retirada');
    const retirada = parte('Endereço de retirada');
    for (const rotulo of ['CEP', 'Endereço', 'Número', 'Complemento', 'Bairro', 'Cidade', 'Estado']) expect(within(retirada).getByLabelText(rotulo)).toBeInTheDocument();
    expect(within(retirada).getByLabelText(/^ponto de referência$/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Titular do PIX')).toBeInTheDocument();
    expect(screen.getByLabelText('WhatsApp para contato')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar endereço' })).toBeInTheDocument();
  });

  it('o ponto de referência da retirada é opcional e, preenchido, vai junto no endereço que o cliente lê', async () => {
    const { u, repos } = await abrirConfiguracoes(undefined, 'retirada');
    await preencherRetirada(u);
    await u.type(screen.getByLabelText('Ponto de referência'), 'Portão azul');
    await u.click(screen.getByRole('button', { name: 'Salvar endereço' }));
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    const gravado = await repos.configuracao.obter();
    expect(gravado.retirada).toEqual({ ...BUFFET, referencia: 'Portão azul' });
    expect(gravado.enderecoRetirada).toBe('Rua do Buffet, 100, Fundos\nCentro · São Paulo/SP · CEP 01001-000\nPonto de referência: Portão azul');
  });

  it('ao reabrir, o endereço gravado volta em cada campo e pode ser editado', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.configuracao.salvar({ chavePix: 'k', whatsapp: '', retirada: BUFFET });
    const { u } = await abrirConfiguracoes(repos, 'retirada');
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
    await u.click(screen.getByRole('button', { name: 'Salvar endereço' }));
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    const lida = await repos.configuracao.obter();
    expect(lida.retirada).toEqual({ ...BUFFET, numero: '200', complemento: '' });
    expect(lida.enderecoRetirada).toBe('Rua do Buffet, 200\nCentro · São Paulo/SP · CEP 01001-000');
    expect(lida.chavePix).toBe('k');
  });

  it('apagar todos os campos desliga a retirada no local', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.configuracao.salvar({ chavePix: 'k', whatsapp: '', retirada: { ...ENDERECO_VAZIO, logradouro: 'Rua do Buffet', numero: '100' } });
    const { u } = await abrirConfiguracoes(repos, 'retirada');
    await waitFor(() => expect(screen.getByLabelText('Endereço')).toHaveValue('Rua do Buffet'));
    await u.clear(screen.getByLabelText('Endereço'));
    await u.clear(screen.getByLabelText('Número'));
    await u.click(screen.getByRole('button', { name: 'Salvar endereço' }));
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    expect((await repos.configuracao.obter()).enderecoRetirada).toBe('');
  });

  it('o CEP preenche o que está vazio e não troca o que ela já digitou', async () => {
    const f = viaCep({ logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' });
    vi.stubGlobal('fetch', f);
    const { u } = await abrirConfiguracoes(undefined, 'retirada');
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

  it('CEP sem resposta: avisa "CEP não encontrado.", os campos continuam livres e o endereço é salvo', async () => {
    const { u, repos } = await abrirConfiguracoes(undefined, 'retirada');
    await preencherRetirada(u);
    expect(await screen.findByText('CEP não encontrado.')).toBeInTheDocument();
    expect(screen.getByLabelText('Endereço')).toHaveValue('Rua do Buffet');
    await u.click(screen.getByRole('button', { name: 'Salvar endereço' }));
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    expect((await repos.configuracao.obter()).retirada).toEqual(BUFFET);
  });

  it('CEP incompleto não salva; sem CEP, salva', async () => {
    const { u, repos } = await abrirConfiguracoes(undefined, 'retirada');
    await u.type(screen.getByLabelText('Endereço'), 'Rua do Buffet');
    await u.type(screen.getByLabelText('CEP'), '0100');
    await u.click(screen.getByRole('button', { name: 'Salvar endereço' }));
    expect(await screen.findByText('CEP com 8 números.')).toBeInTheDocument();
    expect(screen.queryByText('Salvo')).toBeNull();
    expect((await repos.configuracao.obter()).enderecoRetirada).toBe('');
    await u.clear(screen.getByLabelText('CEP'));
    await u.click(screen.getByRole('button', { name: 'Salvar endereço' }));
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
    await u.click(screen.getByRole('button', { name: 'Salvar pagamento' }));
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    const lida = await repos.configuracao.obter();
    expect(lida.chavePix).toBe('pix@buffet.com');
    expect(lida.enderecoRetirada).toBe('Rua do Buffet, 100 - Centro');
    // e ela pode completar os campos novos depois
    await abrirAba(u, 'Retirada');
    await u.type(screen.getByLabelText('Cidade'), 'Santos');
    await u.click(screen.getByRole('button', { name: 'Salvar endereço' }));
    await waitFor(async () => expect((await repos.configuracao.obter()).enderecoRetirada).toBe('Rua do Buffet, 100 - Centro\nSantos'));
  });

  it('WhatsApp incompleto não salva', async () => {
    const { u, repos } = await abrirConfiguracoes();
    await u.type(screen.getByLabelText('WhatsApp para contato'), '1191');
    await u.click(screen.getByRole('button', { name: 'Salvar pagamento' }));
    expect(await screen.findByText('WhatsApp com DDD.')).toBeInTheDocument();
    expect(screen.queryByText('Salvo')).toBeNull();
    expect((await repos.configuracao.obter()).whatsapp).toBe('');
  });
});

describe('o cliente vê o endereço de retirada gravado em Configurações', () => {
  it('ao finalizar, "Retirar no local" mostra o endereço formatado', async () => {
    const { u, repos } = await abrirConfiguracoes();
    await u.type(screen.getByLabelText('Chave PIX'), 'pix@buffet.com');
    await u.click(screen.getByRole('button', { name: 'Salvar pagamento' }));
    await abrirAba(u, 'Retirada');
    await preencherRetirada(u);
    await u.click(screen.getByRole('button', { name: 'Salvar endereço' }));
    await waitFor(() => expect(screen.getAllByText('Salvo')).toHaveLength(2));
    cleanup();

    const conta = await entrarComoCliente(repos);
    await repos.contas.salvar({ ...conta, dados: pedidoDe(conta.id).dados, endereco: pedidoDe(conta.id).endereco });
    localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: 'torta-mousse-de-alho-poro', modo: 'unidades', quantidade: 1 }]));
    renderizarApp('/finalizar', { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Continuar' }));
    await u.click(await screen.findByRole('radio', { name: 'Retirar no local' }));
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
    expect(screen.queryByRole('radio', { name: 'Retirar no local' })).toBeNull();
  });
});

describe('ADM: o nome do Pagamento é só do PIX (09/11/2026)', () => {
  beforeEach(() => vi.mocked(irParaOLinkNovo).mockClear());
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('salvar o Pagamento nunca muda o nome oficial nem o link: só grava o nome, a chave PIX e o WhatsApp', async () => {
    window.history.replaceState(null, '', '/buffet-a/adm/configuracoes');
    localStorage.setItem('encomendas:sessao-adm', '1');
    const repos = criarRepositoriosLocais(localStorage);
    await repos.configuracao.salvar({ chavePix: '', whatsapp: '', nomeDoBuffet: 'Buffet A', nomeOficial: 'Buffet A' });
    const linkDoNome = vi.fn(async (): Promise<LinkDoNome> => ({ muda: true, endereco: 'https://menu.festasalva.com.br/casa-da-ana' }));
    const salvarNomeDoBuffet = vi.fn(async () => ({ ir: '/casa-da-ana' }));
    const acesso: Acesso = { ...criarAcessoLocal(repos), linkDoNome, salvarNomeDoBuffet };
    const u = userEvent.setup();
    renderizarApp('/adm/configuracoes', { repositorios: repos, acesso });
    const pagamento = await screen.findByRole('region', { name: 'Pagamento' });
    const campo = within(pagamento).getByLabelText('Titular do PIX');
    await waitFor(() => expect(campo).toHaveValue('Buffet A'));
    await u.clear(campo);
    await u.type(campo, 'Ana Souza');
    await u.type(within(pagamento).getByLabelText('Chave PIX'), 'pix@a.com');
    await u.click(within(pagamento).getByRole('button', { name: 'Salvar pagamento' }));
    expect(await within(pagamento).findByText('Salvo')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(linkDoNome).not.toHaveBeenCalled();
    expect(salvarNomeDoBuffet).not.toHaveBeenCalled();
    expect(irParaOLinkNovo).not.toHaveBeenCalled();
    expect(await repos.configuracao.obter()).toMatchObject({ nomeDoBuffet: 'Ana Souza', chavePix: 'pix@a.com', nomeOficial: 'Buffet A' });
  });
});

describe('ADM: Mudar nome do buffet (09/11/2026)', () => {
  beforeEach(() => vi.mocked(irParaOLinkNovo).mockClear());
  afterEach(() => window.history.replaceState(null, '', '/'));

  /** O ADM de outro buffet já entrado, com o servidor de mentira do nome e do link; muda o nome no cartão. */
  async function comLink(link: LinkDoNome, salvarNome: Acesso['salvarNomeDoBuffet'] = async () => ({}), caminho = '/buffet-a/adm/configuracoes') {
    window.history.replaceState(null, '', caminho);
    localStorage.setItem('encomendas:sessao-adm', '1');
    const repos = criarRepositoriosLocais(localStorage);
    // o nome oficial vem do servidor na leitura (aqui, guardado como ele mandaria); o do PIX é outro
    await repos.configuracao.salvar({ chavePix: '', whatsapp: '', nomeDoBuffet: 'Nome do PIX', nomeOficial: 'Buffet A' });
    const linkDoNome = vi.fn(async () => link);
    const salvarNomeDoBuffet = vi.fn(salvarNome);
    const acesso: Acesso = { ...criarAcessoLocal(repos), linkDoNome, salvarNomeDoBuffet };
    const u = userEvent.setup();
    renderizarApp('/adm/configuracoes', { repositorios: repos, acesso });
    await screen.findByRole('region', { name: 'Pagamento' });
    return { u, repos, linkDoNome, salvarNomeDoBuffet };
  }
  async function mudarONome(u: Usuario) {
    const cartao = await screen.findByRole('region', { name: 'Mudar nome do buffet' });
    const campo = within(cartao).getByLabelText('Nome do buffet');
    await waitFor(() => expect(campo).toHaveValue('Buffet A'));
    await u.clear(campo);
    await u.type(campo, 'Casa da Ana');
    await u.click(within(cartao).getByRole('button', { name: 'Salvar nome' }));
    return cartao;
  }

  it('o link muda: a confirmação mostra o link novo; cancelar não salva; salvar muda o nome e leva ao link novo', async () => {
    const { u, repos, linkDoNome, salvarNomeDoBuffet } = await comLink({ muda: true, endereco: 'https://menu.festasalva.com.br/casa-da-ana' }, async () => ({ ir: '/casa-da-ana' }));
    const cartao = await mudarONome(u);
    expect(linkDoNome).toHaveBeenCalledWith('Casa da Ana');
    const janela = await screen.findByRole('dialog');
    expect(within(janela).getByText('O link da vitrine vai mudar para menu.festasalva.com.br/casa-da-ana. O link antigo para de abrir na hora.')).toBeInTheDocument();
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(salvarNomeDoBuffet).not.toHaveBeenCalled();

    await u.click(within(cartao).getByRole('button', { name: 'Salvar nome' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(irParaOLinkNovo).toHaveBeenCalledWith('/casa-da-ana', false));
    expect(salvarNomeDoBuffet).toHaveBeenCalledWith('Casa da Ana');
    // o nome do PIX do Pagamento continua o mesmo
    expect((await repos.configuracao.obter()).nomeDoBuffet).toBe('Nome do PIX');
  });

  it('o link não muda: salva sem perguntar', async () => {
    const { u, salvarNomeDoBuffet } = await comLink({ muda: false });
    const cartao = await mudarONome(u);
    expect(await within(cartao).findByText('Salvo')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(salvarNomeDoBuffet).toHaveBeenCalledWith('Casa da Ana');
    expect(irParaOLinkNovo).not.toHaveBeenCalled();
  });

  it('o link de outro buffet: o erro no campo e o nome não é salvo', async () => {
    const { u, salvarNomeDoBuffet } = await comLink({ muda: false, erro: 'Este endereço já está em uso.' });
    const cartao = await mudarONome(u);
    expect(await within(cartao).findByText('Este endereço já está em uso.')).toBeInTheDocument();
    expect(salvarNomeDoBuffet).not.toHaveBeenCalled();
  });

  it('o servidor recusa o nome ao salvar: o erro no campo, sem ir ao link novo', async () => {
    const { u } = await comLink({ muda: true, endereco: 'https://menu.festasalva.com.br/casa-da-ana' }, async () => {
      throw new Error('Este endereço já está em uso.');
    });
    const cartao = await mudarONome(u);
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Salvar' }));
    expect(await within(cartao).findByText('Este endereço já está em uso.')).toBeInTheDocument();
    expect(irParaOLinkNovo).not.toHaveBeenCalled();
  });

  it('no Regra 3 e sem o servidor, o cartão não aparece', async () => {
    await comLink({ muda: false }, undefined, '/regra3/adm/configuracoes');
    expect(screen.queryByRole('region', { name: 'Mudar nome do buffet' })).toBeNull();
    cleanup();
    window.history.replaceState(null, '', '/buffet-a/adm/configuracoes');
    renderizarApp('/adm/configuracoes', { repositorios: criarRepositoriosLocais(localStorage) });
    await screen.findByRole('region', { name: 'Pagamento' });
    expect(screen.queryByRole('region', { name: 'Mudar nome do buffet' })).toBeNull();
  });
});
