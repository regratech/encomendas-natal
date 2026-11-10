import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { SITUACOES_DA_ENTREGA, type SituacaoDoPagamento } from '@/dominio/pedidos';
import { emFrase } from '@/lib/titulo';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

/** Por padrão, pagamento confirmado: só assim o pedido sai de "A preparar". */
async function preparar(situacaoDoPagamento: SituacaoDoPagamento = 'Confirmado') {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  const pedido = await repos.pedidos.criar({
    contaId: conta.id,
    itens: [{ produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
    subtotal: 164.4,
    total: 164.4,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento,
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
  });
  return { repos, pedido };
}

async function entrarNoAdm(u: ReturnType<typeof userEvent.setup>) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

// a situação guardada continua "A preparar"; na tela a coluna se chama "A Preparar"
const coluna = (nome: string) => screen.getByRole('region', { name: emFrase(nome) });

describe('ADM: entregas em Kanban', () => {
  it('mostra as 5 colunas com a contagem; o cartão tem nº, cliente, total e selo do pagamento', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar('Comprovante enviado');
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByRole('heading', { name: 'Entregas', level: 1 })).toBeInTheDocument();
    await screen.findByRole('link', { name: '#5400' });
    for (const nome of SITUACOES_DA_ENTREGA) expect(coluna(nome)).toBeInTheDocument();
    const aPreparar = coluna('A preparar');
    expect(within(aPreparar).getByText('1')).toBeInTheDocument();
    expect(within(coluna('Entregue')).getByText('0')).toBeInTheDocument();
    expect(within(aPreparar).getByText('Ana Souza')).toBeInTheDocument();
    expect(within(aPreparar).getByText(/164,40/)).toBeInTheDocument();
    expect(within(aPreparar).getByText('Comprovante enviado')).toBeInTheDocument();
    expect(within(aPreparar).queryByRole('button', { name: /^Voltar para/ })).not.toBeInTheDocument();
    expect(within(aPreparar).getByRole('link', { name: '#5400' })).toHaveAttribute('href', expect.stringMatching(/^\/adm\/pedidos\/.+/));
  });

  it('os entregadores e os veículos a um clique (proposta 13b): "Entregadores" leva a Acessos da equipe › Entrega; "Veículos" abre o cadastro', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByRole('link', { name: 'Entregadores' })).toHaveAttribute('href', '/adm/configuracoes/acessos#entregadores');
    await u.click(screen.getByRole('button', { name: 'Veículos' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('"Avançar" grava a situação da entrega e não mexe no pagamento; "Voltar" desfaz', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('link', { name: '#5400' });

    await u.click(within(coluna('A preparar')).getByRole('button', { name: 'Avançar para em preparação' }));
    expect(await within(coluna('Em preparação')).findByRole('link', { name: '#5400' })).toBeInTheDocument();
    let gravado = await repos.pedidos.obter(pedido.id);
    expect(gravado?.situacaoDaEntrega).toBe('Em preparação');
    expect(gravado?.situacaoDoPagamento).toBe('Confirmado');

    await u.click(within(coluna('Em preparação')).getByRole('button', { name: 'Voltar para a preparar' }));
    expect(await within(coluna('A preparar')).findByRole('link', { name: '#5400' })).toBeInTheDocument();
    gravado = await repos.pedidos.obter(pedido.id);
    expect(gravado?.situacaoDaEntrega).toBe('A preparar');
    expect(gravado?.situacaoDoPagamento).toBe('Confirmado');
  });

  it('antes do pagamento confirmado, o pedido não sai de "A preparar": a seta e o arrastar recusam com aviso curto e nada é gravado', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar('Comprovante enviado');
    const salvar = vi.spyOn(repos.pedidos, 'salvar');
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('link', { name: '#5400' });

    await u.click(within(coluna('A preparar')).getByRole('button', { name: 'Avançar para em preparação' }));
    expect(await screen.findByText('Aguardando confirmação do pagamento.')).toBeInTheDocument();
    expect(within(coluna('A preparar')).getByRole('link', { name: '#5400' })).toBeInTheDocument();

    const cartao = within(coluna('A preparar')).getByRole('link', { name: '#5400' }).closest('li')!;
    const dataTransfer = { setData: vi.fn(), getData: () => pedido.id, effectAllowed: '', dropEffect: '' };
    fireEvent.dragStart(cartao, { dataTransfer });
    fireEvent.dragOver(coluna('Pronto'), { dataTransfer });
    fireEvent.drop(coluna('Pronto'), { dataTransfer });
    await new Promise((r) => setTimeout(r, 50));
    expect(salvar).not.toHaveBeenCalled();
    expect((await repos.pedidos.obter(pedido.id))?.situacaoDaEntrega).toBe('A preparar');
    expect(screen.queryByRole('dialog', { name: 'Qual veículo leva?' })).not.toBeInTheDocument();
  });

  it('ao chegar em "Em transporte", o pedido aparece com essa situação em Todos os pedidos (filtro Entrega)', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('link', { name: '#5400' });
    const passos: [string, string][] = [
      ['A preparar', 'Em preparação'],
      ['Em preparação', 'Pronto'],
      ['Pronto', 'Em transporte'],
    ];
    for (const [de, para] of passos) {
      await u.click(within(coluna(de)).getByRole('button', { name: `Avançar para ${para.toLocaleLowerCase('pt-BR')}` }));
      // "Em transporte" pergunta o veículo antes de mover
      if (para === 'Em transporte') await u.click(within(await screen.findByRole('dialog', { name: 'Qual veículo leva?' })).getByRole('button', { name: /Sem veículo/ }));
      await within(coluna(para)).findByRole('link', { name: '#5400' });
    }

    await u.click(within(screen.getByRole('navigation', { name: 'Áreas da administração' })).getByRole('link', { name: 'Todos os pedidos' }));
    await u.selectOptions(await screen.findByLabelText('Entrega'), 'Em transporte'); // pelo valor: a opção mostra a contagem
    expect(await screen.findByRole('link', { name: /#5400/ })).toBeInTheDocument();
  });

  it('enquanto um movimento está sendo salvo, arrastar e soltar são ignorados', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    let liberar!: () => void;
    const salvarOriginal = repos.pedidos.salvar.bind(repos.pedidos);
    const salvar = vi.fn((p: Parameters<typeof salvarOriginal>[0]) => new Promise<void>((ok) => (liberar = () => ok(salvarOriginal(p)))));
    renderizarApp('/adm/entregas', { repositorios: { ...repos, pedidos: { ...repos.pedidos, salvar } } });
    await entrarNoAdm(u);
    await screen.findByRole('link', { name: '#5400' });

    await u.click(within(coluna('A preparar')).getByRole('button', { name: 'Avançar para em preparação' }));
    await waitFor(() => expect(salvar).toHaveBeenCalledTimes(1));

    const cartao = within(coluna('A preparar')).getByRole('link', { name: '#5400' }).closest('li')!;
    const dataTransfer = { setData: vi.fn(), getData: () => pedido.id, effectAllowed: '', dropEffect: '' };
    fireEvent.dragStart(cartao, { dataTransfer });
    fireEvent.dragOver(coluna('Pronto'), { dataTransfer });
    fireEvent.drop(coluna('Pronto'), { dataTransfer });
    await new Promise((r) => setTimeout(r, 50)); // dá tempo de um segundo movimento chegar a salvar, se não fosse ignorado
    expect(salvar).toHaveBeenCalledTimes(1);

    liberar();
    expect(await within(coluna('Em preparação')).findByRole('link', { name: '#5400' })).toBeInTheDocument();
  });

  it('arrastar para "Em transporte" também pergunta o veículo e grava o escolhido', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    await repos.veiculos.salvar({ id: 'v1', nome: 'Fiorino', placa: 'ABC1D23', motorista: 'João', whatsappMotorista: '' });
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    const cartao = (await screen.findByRole('link', { name: '#5400' })).closest('li')!;
    const dataTransfer = { setData: vi.fn(), getData: () => pedido.id, effectAllowed: '', dropEffect: '' };
    fireEvent.dragStart(cartao, { dataTransfer });
    fireEvent.dragOver(coluna('Em transporte'), { dataTransfer });
    fireEvent.drop(coluna('Em transporte'), { dataTransfer });
    await u.click(within(await screen.findByRole('dialog', { name: 'Qual veículo leva?' })).getByRole('button', { name: /Fiorino/ }));
    await within(coluna('Em transporte')).findByRole('link', { name: '#5400' });
    const gravado = await repos.pedidos.obter(pedido.id);
    expect(gravado?.situacaoDaEntrega).toBe('Em transporte');
    expect(gravado?.veiculoId).toBe('v1');
  });

  it('na última coluna não há "Avançar"', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    await repos.pedidos.salvar({ ...pedido, situacaoDaEntrega: 'Entregue' });
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('link', { name: '#5400' });
    const entregue = coluna('Entregue');
    expect(within(entregue).queryByRole('button', { name: /^Avançar para/ })).not.toBeInTheDocument();
    expect(within(entregue).getByRole('button', { name: 'Voltar para em transporte' })).toBeInTheDocument();
  });

  it('o cartão nunca é mais largo que a coluna: colunas fluidas, valor inteiro numa linha e selo numa linha; sem WhatsApp no cartão', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar('Comprovante enviado');
    await repos.pedidos.salvar({ ...pedido, total: 880.3, subtotal: 880.3 });
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('link', { name: '#5400' });
    const aPreparar = coluna('A preparar');
    for (const nome of SITUACOES_DA_ENTREGA) expect(coluna(nome).className).toMatch(/(^|\s)min-w-0(\s|$)/);
    // as colunas dividem o espaço (no mínimo 220 px cada)
    expect(aPreparar.parentElement!.className).toContain('md:grid-cols-[repeat(5,minmax(220px,1fr))]');
    const cartao = within(aPreparar).getByRole('link', { name: '#5400' }).closest('li')!;
    expect(cartao.className).toMatch(/(^|\s)w-full(\s|$)/);
    expect(cartao.className).toMatch(/(^|\s)min-w-0(\s|$)/);
    const valor = within(cartao).getByText(/880,30/);
    expect(valor.textContent!.replace(/\s/g, ' ')).toBe('R$ 880,30');
    expect(valor.className).toMatch(/whitespace-nowrap/);
    expect(within(cartao).getByText('Comprovante enviado').className).toMatch(/whitespace-nowrap/);
    // o quadro rola para o lado dentro do próprio contêiner, com barra fina
    expect(aPreparar.closest('[data-quadro]')!.className).toMatch(/overflow-x-auto/);
    expect(aPreparar.closest('[data-quadro]')!.className).toContain('[scrollbar-width:thin]');
    // o aviso no WhatsApp fica só no detalhe do pedido
    expect(within(cartao).queryByRole('link', { name: 'Avisar cliente no WhatsApp' })).not.toBeInTheDocument();
  });

  it('no celular, uma coluna por vez: pílulas com a contagem e setas trocam a coluna (as outras ficam só no computador)', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('link', { name: '#5400' });
    const pilulas = screen.getByRole('group', { name: 'Colunas' });
    expect(within(pilulas).getAllByRole('button').map((b) => b.textContent)).toEqual(SITUACOES_DA_ENTREGA.map((s) => `${emFrase(s)}${s === 'A preparar' ? 1 : 0}`));
    const visivel = (nome: string) => !coluna(nome).classList.contains('hidden');
    expect(within(pilulas).getByRole('button', { name: /A preparar/ })).toHaveAttribute('aria-pressed', 'true');
    expect(visivel('A preparar')).toBe(true);
    expect(visivel('Pronto')).toBe(false);
    for (const nome of SITUACOES_DA_ENTREGA) expect(coluna(nome).className).toMatch(/md:flex/);
    expect(screen.getByRole('button', { name: 'Coluna anterior' })).toBeDisabled();

    await u.click(screen.getByRole('button', { name: 'Próxima coluna' }));
    expect(visivel('Em preparação')).toBe(true);
    expect(visivel('A preparar')).toBe(false);
    await u.click(within(pilulas).getByRole('button', { name: /Entregue/ }));
    expect(visivel('Entregue')).toBe(true);
    expect(screen.getByRole('button', { name: 'Próxima coluna' })).toBeDisabled();
  });

  it('as pílulas rolam só de lado (scrollTo no contêiner) quando a coluna visível muda; outras ações não rolam nem a página', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    const scrollTo = vi.fn();
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: scrollTo });
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView });
    try {
      renderizarApp('/adm/entregas', { repositorios: repos });
      await entrarNoAdm(u);
      await screen.findByRole('link', { name: '#5400' });
      const antes = scrollTo.mock.calls.length;
      await u.click(screen.getByRole('button', { name: 'Próxima coluna' }));
      expect(scrollTo).toHaveBeenCalledTimes(antes + 1);
      expect(scrollTo.mock.instances[antes]).toBe(screen.getByRole('group', { name: 'Colunas' }));
      // mover um pedido (novas renderizações com a mesma coluna visível) não rola nada
      await u.click(screen.getByRole('button', { name: 'Coluna anterior' }));
      const depois = scrollTo.mock.calls.length;
      await u.click(within(coluna('A preparar')).getByRole('button', { name: 'Avançar para em preparação' }));
      await within(coluna('Em preparação')).findByRole('link', { name: '#5400' });
      expect(scrollTo).toHaveBeenCalledTimes(depois);
      expect(scrollIntoView).not.toHaveBeenCalled();
    } finally {
      delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollTo;
      delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollIntoView;
    }
  });

  it('pedido na lixeira não aparece no quadro', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    await repos.pedidos.excluir(pedido.id);
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: 'Entregas', level: 1 });
    await waitFor(() => expect(within(coluna('A preparar')).getByText('0')).toBeInTheDocument());
    expect(screen.queryByRole('link', { name: '#5400' })).not.toBeInTheDocument();
  });
});

describe('ADM: Entregas — falha ao carregar', () => {
  it('se a lista não carrega, avisa em vez de mostrar as colunas vazias', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    vi.spyOn(repos.pedidos, 'listar').mockRejectedValue(new Error('Sem conexão com o sistema.'));
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByText('Não foi possível carregar os pedidos.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /A preparar/ })).not.toBeInTheDocument();
    vi.restoreAllMocks();
  });
});
