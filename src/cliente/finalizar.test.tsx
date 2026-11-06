import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { criarRepositoriosLocais, type Conta, type Repositorios } from '@/dados/repositorios';
import { TAMANHO_MAXIMO_DO_COMPROVANTE, type Pedido } from '@/dominio/pedidos';
import { renderizarApp } from '../../testes/renderizar';
import { anexarComprovanteNoFinalizar, COMPROVANTE_DE_TESTE, comoPedidoAntigoSemComprovante } from '../../testes/comprovante';

const TORTA = 'torta-mousse-de-alho-poro'; // 1 unidade = R$ 164,40 (planilha)

/** Conta logada, configuração e sacola gravadas antes de abrir o app. */
async function preparar(opcoes: { configuracao?: { chavePix: string; whatsapp: string; enderecoRetirada?: string }; sacola?: boolean } = {}) {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  localStorage.setItem('encomendas:sessao-cliente', conta.id);
  await repos.configuracao.salvar(opcoes.configuracao ?? { chavePix: 'pix@buffet.com', whatsapp: '11912345678' });
  if (opcoes.sacola !== false) localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
  return { repos, conta };
}

/**
 * Pedido já registrado, para abrir direto a tela de encomenda recebida. Fica como os pedidos antigos (de antes do
 * comprovante obrigatório): sem comprovante e aguardando pagamento, para o cliente ainda poder enviar um.
 */
async function pedidoRegistrado(repos: Repositorios, conta: Conta): Promise<Pedido> {
  const criado = await repos.pedidos.criar({
    contaId: conta.id,
    itens: [{ produtoId: TORTA, nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
    subtotal: 164.4,
    total: 164.4,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento: 'Aguardando pagamento',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
  });
  comoPedidoAntigoSemComprovante(criado.id);
  return (await repos.pedidos.obter(criado.id))!;
}

describe('finalizar encomenda', () => {
  it('fluxo completo até a confirmação: no PIX, o comprovante é obrigatório; o pedido nasce "Comprovante enviado", sem marcar como pago', async () => {
    const u = userEvent.setup();
    const escrever = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText: escrever } });
    const { repos } = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });

    expect(await screen.findByRole('heading', { name: 'Finalizar encomenda' })).toBeInTheDocument();
    expect(await screen.findByLabelText('Nome completo')).toHaveValue('Ana Souza');
    expect(screen.getByLabelText('E-mail')).toHaveValue('ana@ex.com');
    await u.type(screen.getByLabelText('WhatsApp'), '11987654321');
    expect(screen.getByLabelText('WhatsApp')).toHaveValue('(11) 98765-4321');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));

    await u.type(await screen.findByLabelText('CEP'), '01234567');
    expect(screen.getByLabelText('CEP')).toHaveValue('01234-567');
    await u.type(screen.getByLabelText('Endereço'), 'Rua das Flores');
    await u.type(screen.getByLabelText('Número'), '120');
    await u.type(screen.getByLabelText('Bairro'), 'Centro');
    await u.type(screen.getByLabelText('Cidade'), 'São Paulo');
    await u.selectOptions(screen.getByLabelText('Estado'), 'SP');
    await u.selectOptions(screen.getByLabelText('Horário para receber o pedido'), 'Manhã');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(await screen.findByRole('radio', { name: /PIX/ })).toHaveAttribute('aria-checked', 'true');
    // duas escolhas legítimas, sem a linha antiga "Precisa de outra forma…" e sem o campo Observações
    const formas = screen.getByRole('radiogroup', { name: 'Forma de pagamento' });
    expect(within(formas).getAllByRole('radio')).toHaveLength(2);
    expect(within(formas).getByRole('radio', { name: /Outras formas de pagamento/ })).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByText(/Precisa de outra forma/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Fale conosco' })).toBeNull();
    expect(screen.queryByLabelText('Observações')).toBeNull();
    // com o PIX escolhido, o contato do WhatsApp só aparece se o cliente escolher "Outras formas"
    expect(screen.queryByRole('link', { name: 'Entre em contato conosco' })).toBeNull();

    // com o PIX, o valor, a chave com "Copiar chave" e o comprovante ficam no próprio passo
    expect(screen.getByText('pix@buffet.com')).toBeInTheDocument();
    expect(screen.getByText('Valor a pagar')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Copiar chave' }));
    expect(escrever).toHaveBeenCalledWith('pix@buffet.com');
    expect(await screen.findByText('Chave copiada')).toBeInTheDocument();
    // sem comprovante não confirma
    const confirmar = screen.getByRole('button', { name: 'Confirmar encomenda' });
    expect(confirmar).toBeDisabled();
    expect(screen.getByText('Anexe o comprovante do PIX para confirmar.')).toBeInTheDocument();
    // arquivo que não serve: o erro em português e o botão continua desligado
    await userEvent.setup({ applyAccept: false }).upload(screen.getByLabelText('Enviar comprovante'), new File(['x'], 'nota.txt', { type: 'text/plain' }));
    expect(await screen.findByText('Envie uma foto ou PDF.')).toBeInTheDocument();
    const grande = new File([new Uint8Array(TAMANHO_MAXIMO_DO_COMPROVANTE + 1)], 'grande.png', { type: 'image/png' });
    await u.upload(screen.getByLabelText('Enviar comprovante'), grande);
    expect(await screen.findByText('Arquivo maior que 2 MB.')).toBeInTheDocument();
    expect(confirmar).toBeDisabled();
    expect(await repos.pedidos.listar()).toEqual([]);

    await anexarComprovanteNoFinalizar(u, 'pix.png');
    expect(screen.queryByText('Anexe o comprovante do PIX para confirmar.')).toBeNull();
    expect(confirmar).toBeEnabled();
    await u.click(confirmar);

    expect(await screen.findByRole('heading', { name: 'Encomenda recebida!' })).toBeInTheDocument();
    expect(screen.getByText('#5400')).toBeInTheDocument();
    expect(screen.getAllByText('Pagamento em análise').length).toBeGreaterThan(0);
    expect(screen.queryByText('Aguardamos a confirmação do pagamento.')).toBeNull();
    const resumo = screen.getByRole('region', { name: 'Sua encomenda' });
    expect(within(resumo).getByText('Torta Mousse de Alho Poró')).toBeInTheDocument();
    expect(within(resumo).getByText(/1 unidade/)).toBeInTheDocument();
    expect(within(resumo).getByText('Rua das Flores, 120')).toBeInTheDocument();
    const pedido = (await repos.pedidos.listar())[0];
    expect(pedido.situacaoDoPagamento).toBe('Comprovante enviado');
    expect(pedido.situacaoDaEntrega).toBe('A preparar');
    expect(pedido.formaDePagamento).toBe('pix');
    expect(pedido.comprovante?.nomeDoArquivo).toBe('pix.png');
    expect(pedido.comprovante?.conteudo).toMatch(/^data:image\/png;base64,/);
    // o arquivo fica na chave própria, como no envio depois
    expect(localStorage.getItem(`encomendas:comprovante:${pedido.id}`)).toContain('base64');
    expect(localStorage.getItem('encomendas:pedidos')).not.toContain('base64');
    expect(pedido.total).toBe(164.4);
    expect(pedido.endereco?.uf).toBe('SP');
    const conta = await repos.contas.obter(pedido.contaId);
    expect(conta?.dados?.whatsapp).toBe('(11) 98765-4321');
    expect(conta?.endereco?.logradouro).toBe('Rua das Flores');
    expect(JSON.parse(localStorage.getItem('encomendas:sacola') ?? '[]')).toEqual([]);
  });

  it('sem chave PIX configurada, o PIX não fecha: mostra o aviso e "Confirmar encomenda" fica desligado; "Outras formas" continua', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar({ configuracao: { chavePix: '', whatsapp: '11912345678' } });
    renderizarApp('/finalizar', { repositorios: repos });
    await u.type(await screen.findByLabelText('WhatsApp'), '11987654321');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await u.type(await screen.findByLabelText('CEP'), '01234567');
    await u.type(screen.getByLabelText('Endereço'), 'Rua das Flores');
    await u.type(screen.getByLabelText('Número'), '120');
    await u.type(screen.getByLabelText('Bairro'), 'Centro');
    await u.type(screen.getByLabelText('Cidade'), 'São Paulo');
    await u.selectOptions(screen.getByLabelText('Estado'), 'SP');
    await u.selectOptions(screen.getByLabelText('Horário para receber o pedido'), 'Manhã');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Os dados de pagamento serão informados em breve.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Enviar comprovante')).toBeNull();
    expect(screen.getByRole('button', { name: 'Confirmar encomenda' })).toBeDisabled();
    await u.click(screen.getByRole('radio', { name: /Outras formas de pagamento/ }));
    expect(screen.getByRole('button', { name: 'Confirmar encomenda' })).toBeEnabled();
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    expect(await screen.findByRole('heading', { name: 'Encomenda recebida!' })).toBeInTheDocument();
    const [pedido] = await repos.pedidos.listar();
    expect(pedido.formaDePagamento).toBe('a-combinar');
    expect(pedido.situacaoDoPagamento).toBe('Aguardando pagamento');
    expect(pedido.comprovante).toBeUndefined();
  });

  it('a confirmação mostra o resumo do que foi comprado e o endereço de entrega', async () => {
    const { repos, conta } = await preparar({ sacola: false });
    const pedido = await repos.pedidos.criar({
      contaId: conta.id,
      itens: [
        { produtoId: TORTA, nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 2, precoAplicado: 100, valor: 200 },
        { produtoId: 'beef-wellington', nome: 'Bolo de Nozes', modo: 'pessoas', quantidade: 12, precoAplicado: 10, valor: 120 },
      ],
      subtotal: 320,
      total: 320,
      formaDePagamento: 'pix',
      comprovante: COMPROVANTE_DE_TESTE,
      situacaoDoPagamento: 'Aguardando pagamento',
      situacaoDaEntrega: 'A preparar',
      dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
      endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: 'Apto 5', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    });
    renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });
    const resumo = await screen.findByRole('region', { name: 'Sua encomenda' });
    const itens = within(resumo).getAllByRole('listitem');
    expect(itens).toHaveLength(2);
    expect(itens[0]).toHaveTextContent('Torta Mousse de Alho Poró');
    expect(itens[0]).toHaveTextContent('2 unidades');
    expect(itens[0]).toHaveTextContent('R$ 200,00');
    expect(itens[1]).toHaveTextContent('Bolo de Nozes');
    expect(itens[1]).toHaveTextContent('12 pessoas');
    expect(itens[1]).toHaveTextContent('R$ 120,00');
    expect(within(resumo).getByText('Subtotal')).toBeInTheDocument();
    expect(within(resumo).getByText('A combinar')).toBeInTheDocument();
    expect(within(resumo).getByRole('heading', { name: 'Endereço de entrega' })).toBeInTheDocument();
    expect(within(resumo).getByText('Rua A, 10, Apto 5')).toBeInTheDocument();
    expect(within(resumo).getByText('Centro · São Paulo/SP · CEP 01234-567')).toBeInTheDocument();
    // o quadro Pedido/Total/Forma continua acima do resumo
    const quadro = screen.getByText('Forma de pagamento').closest('dl')!;
    expect(quadro.compareDocumentPosition(resumo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('"Outras formas de pagamento": explica, abre o WhatsApp do administrador com o valor e registra a encomenda sem marcar como paga', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });
    await u.type(await screen.findByLabelText('WhatsApp'), '11987654321');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await u.type(await screen.findByLabelText('CEP'), '01234567');
    await u.type(screen.getByLabelText('Endereço'), 'Rua das Flores');
    await u.type(screen.getByLabelText('Número'), '120');
    await u.type(screen.getByLabelText('Bairro'), 'Centro');
    await u.type(screen.getByLabelText('Cidade'), 'São Paulo');
    await u.selectOptions(screen.getByLabelText('Estado'), 'SP');
    await u.selectOptions(screen.getByLabelText('Horário para receber o pedido'), 'Manhã');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));

    const outras = await screen.findByRole('radio', { name: /Outras formas de pagamento/ });
    expect(outras).toHaveTextContent('Combine com a gente pelo WhatsApp');
    await u.click(outras);
    expect(outras).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /PIX/ })).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByRole('alert')).toBeNull(); // sem cara de erro
    const contato = screen.getByRole('link', { name: 'Entre em contato conosco' });
    const href = contato.getAttribute('href') ?? '';
    expect(href).toContain('https://wa.me/5511912345678');
    expect(decodeURIComponent(href)).toContain('outra forma de pagamento');
    expect(href).toContain('164%2C40');
    expect(contato).toHaveAttribute('target', '_blank');
    expect(contato.querySelector('svg[data-icone="whatsapp"]')).not.toBeNull(); // o logo oficial do WhatsApp (26/10/2026)

    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    expect(await screen.findByRole('heading', { name: 'Encomenda recebida!' })).toBeInTheDocument();
    expect(screen.getByText('A combinar (WhatsApp)')).toBeInTheDocument();
    const contatoDoPedido = screen.getByRole('link', { name: 'Entre em contato conosco' });
    expect(contatoDoPedido.getAttribute('href')).toContain(encodeURIComponent('#5400'));
    expect(contatoDoPedido.querySelector('svg[data-icone="whatsapp"]')).not.toBeNull();
    expect(screen.getByText('Ou pague por PIX')).toBeInTheDocument();
    const [pedido] = await repos.pedidos.listar();
    expect(pedido.formaDePagamento).toBe('a-combinar');
    expect(pedido.situacaoDoPagamento).toBe('Aguardando pagamento');
    expect(pedido.situacaoDaEntrega).toBe('A preparar');

    // recarregar a tela de encomenda recebida (sem o estado da navegação) mantém a forma e o contato primeiro
    cleanup();
    renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });
    expect(await screen.findByText('A combinar (WhatsApp)')).toBeInTheDocument();
    expect(screen.getByText('Ou pague por PIX')).toBeInTheDocument();
    cleanup();

    // e o pedido do cliente mostra a forma
    renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    expect(await screen.findByText('Pagamento: A combinar (WhatsApp)')).toBeInTheDocument();
  });

  it('sem WhatsApp em Configurações, "Outras formas de pagamento" não aparece e o PIX segue sozinho', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar({ configuracao: { chavePix: 'pix@buffet.com', whatsapp: '' } });
    renderizarApp('/finalizar', { repositorios: repos });
    await u.type(await screen.findByLabelText('WhatsApp'), '11987654321');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await u.type(await screen.findByLabelText('CEP'), '01234567');
    await u.type(screen.getByLabelText('Endereço'), 'Rua das Flores');
    await u.type(screen.getByLabelText('Número'), '120');
    await u.type(screen.getByLabelText('Bairro'), 'Centro');
    await u.type(screen.getByLabelText('Cidade'), 'São Paulo');
    await u.selectOptions(screen.getByLabelText('Estado'), 'SP');
    await u.selectOptions(screen.getByLabelText('Horário para receber o pedido'), 'Manhã');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));

    const formas = await screen.findByRole('radiogroup', { name: 'Forma de pagamento' });
    expect(within(formas).getAllByRole('radio')).toHaveLength(1);
    expect(within(formas).getByRole('radio', { name: /PIX/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByText(/Outras formas de pagamento/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Entre em contato conosco' })).toBeNull();
  });

  it('o link do WhatsApp leva o número do pedido e o valor', async () => {
    const { repos, conta } = await preparar({ sacola: false });
    const pedido = await pedidoRegistrado(repos, conta);
    renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });
    expect(await screen.findByText('Outras formas de pagamento')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Entre em contato conosco' });
    const href = link.getAttribute('href') ?? '';
    expect(href).toContain('https://wa.me/5511912345678');
    expect(href).toContain(encodeURIComponent('#5400'));
    expect(href).toContain('R%24');
    expect(href).toContain('164%2C40');
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('enviar comprovante muda o pagamento para "Comprovante enviado"', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar({ sacola: false });
    const pedido = await pedidoRegistrado(repos, conta);
    renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });

    const grande = new File([new Uint8Array(TAMANHO_MAXIMO_DO_COMPROVANTE + 1)], 'grande.png', { type: 'image/png' });
    await u.upload(await screen.findByLabelText('Enviar comprovante'), grande);
    expect(await screen.findByText('Arquivo maior que 2 MB.')).toBeInTheDocument();
    expect((await repos.pedidos.obter(pedido.id))?.situacaoDoPagamento).toBe('Aguardando pagamento');

    await u.upload(screen.getByLabelText('Enviar comprovante'), new File(['x'], 'pix.png', { type: 'image/png' }));
    expect(await screen.findByText(/^Pagamento em análise. Recebemos seu comprovante/)).toBeInTheDocument();
    expect(screen.queryByText('Aguardamos a confirmação do pagamento.')).toBeNull();
    expect(screen.getByText('pix.png')).toBeInTheDocument();
    expect(screen.getByLabelText('Trocar arquivo')).toBeInTheDocument();
    const salvo = await repos.pedidos.obter(pedido.id);
    expect(salvo?.situacaoDoPagamento).toBe('Comprovante enviado');
    expect(salvo?.situacaoDaEntrega).toBe('A preparar');
    expect(salvo?.comprovante?.conteudo).toMatch(/^data:image\/png;base64,/);
  });

  it('se a ADM já mexeu no pedido, o comprovante é recusado e nada é sobrescrito', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar({ sacola: false });
    const pedido = await pedidoRegistrado(repos, conta);
    renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });
    const campo = await screen.findByLabelText('Enviar comprovante');
    const mexido = { ...pedido, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' } as Pedido;
    await repos.pedidos.salvar(mexido);
    await u.upload(campo, new File(['x'], 'pix.png', { type: 'image/png' }));
    expect(await screen.findByText('O pagamento deste pedido já foi confirmado.')).toBeInTheDocument();
    expect(await repos.pedidos.obter(pedido.id)).toEqual(mexido);
  });

  it('sem espaço no navegador o comprovante mostra a mensagem em português', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar({ sacola: false });
    const pedido = await pedidoRegistrado(repos, conta);
    renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });
    const campo = await screen.findByLabelText('Enviar comprovante');
    const setItem = Storage.prototype.setItem;
    const espiao = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k.startsWith('encomendas:comprovante:')) throw new DOMException('cheio', 'QuotaExceededError');
      setItem.call(this, k, v);
    });
    await u.upload(campo, new File(['x'], 'pix.png', { type: 'image/png' }));
    expect(await screen.findByText('Sem espaço no navegador para guardar o arquivo. Tente uma imagem menor.')).toBeInTheDocument();
    espiao.mockRestore();
  });

  it('sem chave PIX configurada avisa que os dados virão em breve', async () => {
    const { repos, conta } = await preparar({ sacola: false, configuracao: { chavePix: '', whatsapp: '' } });
    const pedido = await pedidoRegistrado(repos, conta);
    renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });
    expect(await screen.findByText('Os dados de pagamento serão informados em breve.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copiar chave' })).toBeNull();
    // sem WhatsApp, "Outras formas de pagamento" não aparece
    expect(screen.queryByText('Outras formas de pagamento')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Entre em contato conosco' })).toBeNull();
    expect(screen.queryByLabelText('Enviar comprovante')).toBeNull();
  });

  it('o Resumo fica do lado nos passos 1 e 2 e, no Pagamento, entra no quadro do pagamento, antes das formas (pedido da dona de 04/11/2026)', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });

    // passo 1: do lado, fora de qualquer quadro de passo
    await screen.findByLabelText('Nome completo');
    const lado1 = screen.getByRole('complementary', { name: 'Resumo' });
    expect(within(lado1).getByText('Subtotal')).toBeInTheDocument();
    await u.type(screen.getByLabelText('WhatsApp'), '11987654321');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));

    // passo 2: continua do lado
    await u.type(await screen.findByLabelText('CEP'), '01234567');
    expect(screen.getAllByRole('complementary', { name: 'Resumo' })).toHaveLength(1);
    expect(screen.getByRole('complementary', { name: 'Resumo' })).toHaveClass('sticky');
    await u.type(screen.getByLabelText('Endereço'), 'Rua das Flores');
    await u.type(screen.getByLabelText('Número'), '120');
    await u.type(screen.getByLabelText('Bairro'), 'Centro');
    await u.type(screen.getByLabelText('Cidade'), 'São Paulo');
    await u.selectOptions(screen.getByLabelText('Estado'), 'SP');
    await u.selectOptions(screen.getByLabelText('Horário para receber o pedido'), 'Manhã');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));

    // passo 3: um só Resumo, dentro do quadro do pagamento e antes das formas de pagamento
    const formas = await screen.findByRole('radiogroup', { name: 'Forma de pagamento' });
    const resumo = screen.getByRole('complementary', { name: 'Resumo' });
    expect(screen.getAllByRole('complementary', { name: 'Resumo' })).toHaveLength(1);
    expect(resumo).not.toHaveClass('sticky');
    const quadro = formas.parentElement!;
    expect(quadro).toContainElement(resumo);
    expect(resumo.compareDocumentPosition(formas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(resumo).getByText('Subtotal')).toBeInTheDocument();
    expect(within(resumo).getByText('Entrega')).toBeInTheDocument();
    expect(within(resumo).getByText('Total')).toBeInTheDocument();
    expect(within(resumo).getByText('Torta Mousse de Alho Poró')).toBeInTheDocument();
    // sem o Resumo do lado, o quadro do pagamento fica no meio da página, com a mesma largura (06/11/2026)
    const coluna = quadro.parentElement!;
    expect(coluna).toHaveClass('lg:mx-auto', 'lg:max-w-[652px]');
    expect(coluna.parentElement).not.toHaveClass('lg:grid');
  });

  it('campos obrigatórios bloqueiam o avanço', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });
    await screen.findByLabelText('Nome completo');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByText('WhatsApp com DDD.')).toBeInTheDocument();
    expect(screen.queryByLabelText('CEP')).toBeNull();
  });

  it('itens esgotados saem da sacola ao finalizar, com um aviso curto', async () => {
    const { repos } = await preparar({ sacola: false });
    const beef = (await repos.produtos.listar()).find((p) => p.id === 'beef-wellington')!;
    await repos.produtos.salvar({ ...beef, ativo: false });
    localStorage.setItem(
      'encomendas:sacola',
      JSON.stringify([
        { produtoId: TORTA, modo: 'unidades', quantidade: 1 },
        { produtoId: 'beef-wellington', modo: 'unidades', quantidade: 2 },
      ]),
    );
    renderizarApp('/finalizar', { repositorios: repos });
    expect(await screen.findByText('Alguns itens esgotaram e saíram da sacola.')).toBeInTheDocument();
    expect(await screen.findByLabelText('Nome completo')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('encomendas:sacola') ?? '[]')).toEqual([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]);
  });

  it('se todos os itens esgotaram, avisa e oferece voltar à loja', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    const torta = (await repos.produtos.listar()).find((p) => p.id === TORTA)!;
    await repos.produtos.salvar({ ...torta, ativo: false });
    renderizarApp('/finalizar', { repositorios: repos });
    expect(await screen.findByText('Alguns itens esgotaram e saíram da sacola.')).toBeInTheDocument();
    await u.click(screen.getByRole('link', { name: 'Voltar à loja' }));
    expect(await screen.findByRole('heading', { name: 'Produtos', level: 1 })).toBeInTheDocument();
  });

  it('sacola vazia volta para a loja', async () => {
    const { repos } = await preparar({ sacola: false });
    renderizarApp('/finalizar', { repositorios: repos });
    expect(await screen.findByRole('heading', { name: 'Produtos', level: 1 })).toBeInTheDocument();
  });

  describe('escolha de entrega vinda da sacola', () => {
    async function irAoPasso2(estado?: { tipoDeEntrega: 'entrega' | 'retirada' }) {
      const u = userEvent.setup();
      const { repos } = await preparar({ configuracao: { chavePix: 'pix@buffet.com', whatsapp: '11912345678', enderecoRetirada: 'Rua da Retirada, 9' } });
      renderizarApp(estado ? { pathname: '/finalizar', state: estado } : '/finalizar', { repositorios: repos });
      await u.type(await screen.findByLabelText('WhatsApp'), '11987654321');
      await u.click(screen.getByRole('button', { name: 'Continuar' }));
      await screen.findByRole('heading', { name: 'Entrega' });
    }

    it('vindo da sacola com Retirada: não pergunta de novo, mostra "Retirar no local" com "Trocar" para a sacola', async () => {
      await irAoPasso2({ tipoDeEntrega: 'retirada' });
      expect(screen.queryByRole('radio', { name: 'Receber em casa' })).toBeNull();
      expect(screen.queryByRole('radio', { name: 'Retirar no local' })).toBeNull();
      expect(screen.getByText('Retirar no local')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Trocar' })).toHaveAttribute('href', '/sacola');
      expect(screen.getByText('Rua da Retirada, 9')).toBeInTheDocument();
    });

    it('vindo da sacola com Entrega: mostra "Receber em casa" com "Trocar" e o endereço de entrega', async () => {
      await irAoPasso2({ tipoDeEntrega: 'entrega' });
      expect(screen.queryByRole('radio', { name: 'Receber em casa' })).toBeNull();
      expect(screen.queryByRole('radio', { name: 'Retirar no local' })).toBeNull();
      expect(screen.getByText('Receber em casa')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Trocar' })).toHaveAttribute('href', '/sacola');
      expect(screen.getByLabelText('CEP')).toBeInTheDocument();
    });

    it('sem a escolha da sacola (recarregou ou veio por link): os dois botões continuam', async () => {
      await irAoPasso2();
      expect(screen.getByRole('radio', { name: 'Receber em casa' })).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'Retirar no local' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Trocar' })).toBeNull();
    });
  });
});
