import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { criarRepositoriosLocais, type Conta, type Repositorios } from '@/dados/repositorios';
import { TAMANHO_MAXIMO_DO_COMPROVANTE, type Pedido } from '@/dominio/pedidos';
import { renderizarApp } from '../../testes/renderizar';
import { anexarComprovanteNoFinalizar, COMPROVANTE_DE_TESTE, comoPedidoAntigoSemComprovante } from '../../testes/comprovante';

const TORTA = 'torta-mousse-de-alho-poro'; // 1 unidade = R$ 164,40 (planilha)

/** Conta logada, configuração e sacola gravadas antes de abrir o app. */
async function preparar(opcoes: { configuracao?: { chavePix: string; whatsapp: string }; sacola?: boolean } = {}) {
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

    expect(await screen.findByRole('heading', { name: 'Finalizar Encomenda' })).toBeInTheDocument();
    expect(await screen.findByLabelText('Nome Completo')).toHaveValue('Ana Souza');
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
    await u.selectOptions(screen.getByLabelText('Horário para Receber o Pedido'), 'Manhã');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(await screen.findByRole('radio', { name: /PIX/ })).toHaveAttribute('aria-checked', 'true');
    // duas escolhas legítimas, sem a linha antiga "Precisa de outra forma…" e sem o campo Observações
    const formas = screen.getByRole('radiogroup', { name: 'Forma de Pagamento' });
    expect(within(formas).getAllByRole('radio')).toHaveLength(2);
    expect(within(formas).getByRole('radio', { name: /Outras Formas de Pagamento/ })).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByText(/Precisa de outra forma/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Fale conosco' })).toBeNull();
    expect(screen.queryByLabelText('Observações')).toBeNull();
    // com o PIX escolhido, o contato do WhatsApp só aparece se o cliente escolher "Outras formas"
    expect(screen.queryByRole('link', { name: 'Entre em Contato Conosco' })).toBeNull();

    // com o PIX, o valor, a chave com "Copiar chave" e o comprovante ficam no próprio passo
    expect(screen.getByText('pix@buffet.com')).toBeInTheDocument();
    expect(screen.getByText('Valor a Pagar')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Copiar Chave' }));
    expect(escrever).toHaveBeenCalledWith('pix@buffet.com');
    expect(await screen.findByText('Chave Copiada')).toBeInTheDocument();
    // sem comprovante não confirma
    const confirmar = screen.getByRole('button', { name: 'Confirmar Encomenda' });
    expect(confirmar).toBeDisabled();
    expect(screen.getByText('Anexe o Comprovante do PIX para Confirmar.')).toBeInTheDocument();
    // arquivo que não serve: o erro em português e o botão continua desligado
    await userEvent.setup({ applyAccept: false }).upload(screen.getByLabelText('Enviar Comprovante'), new File(['x'], 'nota.txt', { type: 'text/plain' }));
    expect(await screen.findByText('Envie uma Foto ou PDF.')).toBeInTheDocument();
    const grande = new File([new Uint8Array(TAMANHO_MAXIMO_DO_COMPROVANTE + 1)], 'grande.png', { type: 'image/png' });
    await u.upload(screen.getByLabelText('Enviar Comprovante'), grande);
    expect(await screen.findByText('Arquivo Maior que 2 MB.')).toBeInTheDocument();
    expect(confirmar).toBeDisabled();
    expect(await repos.pedidos.listar()).toEqual([]);

    await anexarComprovanteNoFinalizar(u, 'pix.png');
    expect(screen.queryByText('Anexe o Comprovante do PIX para Confirmar.')).toBeNull();
    expect(confirmar).toBeEnabled();
    await u.click(confirmar);

    expect(await screen.findByRole('heading', { name: 'Encomenda Recebida!' })).toBeInTheDocument();
    expect(screen.getByText('#5400')).toBeInTheDocument();
    expect(screen.getAllByText('Pagamento em Análise').length).toBeGreaterThan(0);
    expect(screen.queryByText('Aguardamos a Confirmação do Pagamento.')).toBeNull();
    const resumo = screen.getByRole('region', { name: 'Sua Encomenda' });
    expect(within(resumo).getByText('Torta Mousse de Alho Poró')).toBeInTheDocument();
    expect(within(resumo).getByText(/1 Unidade/)).toBeInTheDocument();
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
    await u.selectOptions(screen.getByLabelText('Horário para Receber o Pedido'), 'Manhã');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Os Dados de Pagamento Serão Informados em Breve.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Enviar Comprovante')).toBeNull();
    expect(screen.getByRole('button', { name: 'Confirmar Encomenda' })).toBeDisabled();
    await u.click(screen.getByRole('radio', { name: /Outras Formas de Pagamento/ }));
    expect(screen.getByRole('button', { name: 'Confirmar Encomenda' })).toBeEnabled();
    await u.click(screen.getByRole('button', { name: 'Confirmar Encomenda' }));
    expect(await screen.findByRole('heading', { name: 'Encomenda Recebida!' })).toBeInTheDocument();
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
    const resumo = await screen.findByRole('region', { name: 'Sua Encomenda' });
    const itens = within(resumo).getAllByRole('listitem');
    expect(itens).toHaveLength(2);
    expect(itens[0]).toHaveTextContent('Torta Mousse de Alho Poró');
    expect(itens[0]).toHaveTextContent('2 Unidades');
    expect(itens[0]).toHaveTextContent('R$ 200,00');
    expect(itens[1]).toHaveTextContent('Bolo de Nozes');
    expect(itens[1]).toHaveTextContent('12 Pessoas');
    expect(itens[1]).toHaveTextContent('R$ 120,00');
    expect(within(resumo).getByText('Subtotal')).toBeInTheDocument();
    expect(within(resumo).getByText('A Combinar')).toBeInTheDocument();
    expect(within(resumo).getByRole('heading', { name: 'Endereço de Entrega' })).toBeInTheDocument();
    expect(within(resumo).getByText('Rua A, 10, Apto 5')).toBeInTheDocument();
    expect(within(resumo).getByText('Centro · São Paulo/SP · CEP 01234-567')).toBeInTheDocument();
    // o quadro Pedido/Total/Forma continua acima do resumo
    const quadro = screen.getByText('Forma de Pagamento').closest('dl')!;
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
    await u.selectOptions(screen.getByLabelText('Horário para Receber o Pedido'), 'Manhã');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));

    const outras = await screen.findByRole('radio', { name: /Outras Formas de Pagamento/ });
    expect(outras).toHaveTextContent('Combine com a Gente pelo WhatsApp');
    await u.click(outras);
    expect(outras).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /PIX/ })).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByRole('alert')).toBeNull(); // sem cara de erro
    const contato = screen.getByRole('link', { name: 'Entre em Contato Conosco' });
    const href = contato.getAttribute('href') ?? '';
    expect(href).toContain('https://wa.me/5511912345678');
    expect(decodeURIComponent(href)).toContain('outra forma de pagamento');
    expect(href).toContain('164%2C40');
    expect(contato).toHaveAttribute('target', '_blank');

    await u.click(screen.getByRole('button', { name: 'Confirmar Encomenda' }));
    expect(await screen.findByRole('heading', { name: 'Encomenda Recebida!' })).toBeInTheDocument();
    expect(screen.getByText('A Combinar (WhatsApp)')).toBeInTheDocument();
    const contatoDoPedido = screen.getByRole('link', { name: 'Entre em Contato Conosco' });
    expect(contatoDoPedido.getAttribute('href')).toContain(encodeURIComponent('#5400'));
    expect(screen.getByText('Ou Pague por PIX')).toBeInTheDocument();
    const [pedido] = await repos.pedidos.listar();
    expect(pedido.formaDePagamento).toBe('a-combinar');
    expect(pedido.situacaoDoPagamento).toBe('Aguardando pagamento');
    expect(pedido.situacaoDaEntrega).toBe('A preparar');

    // recarregar a tela de encomenda recebida (sem o estado da navegação) mantém a forma e o contato primeiro
    cleanup();
    renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });
    expect(await screen.findByText('A Combinar (WhatsApp)')).toBeInTheDocument();
    expect(screen.getByText('Ou Pague por PIX')).toBeInTheDocument();
    cleanup();

    // e o pedido do cliente mostra a forma
    renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    expect(await screen.findByText('Pagamento: A Combinar (WhatsApp)')).toBeInTheDocument();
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
    await u.selectOptions(screen.getByLabelText('Horário para Receber o Pedido'), 'Manhã');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));

    const formas = await screen.findByRole('radiogroup', { name: 'Forma de Pagamento' });
    expect(within(formas).getAllByRole('radio')).toHaveLength(1);
    expect(within(formas).getByRole('radio', { name: /PIX/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByText(/Outras Formas de Pagamento/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Entre em Contato Conosco' })).toBeNull();
  });

  it('o link do WhatsApp leva o número do pedido e o valor', async () => {
    const { repos, conta } = await preparar({ sacola: false });
    const pedido = await pedidoRegistrado(repos, conta);
    renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });
    expect(await screen.findByText('Outras Formas de Pagamento')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Entre em Contato Conosco' });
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
    await u.upload(await screen.findByLabelText('Enviar Comprovante'), grande);
    expect(await screen.findByText('Arquivo Maior que 2 MB.')).toBeInTheDocument();
    expect((await repos.pedidos.obter(pedido.id))?.situacaoDoPagamento).toBe('Aguardando pagamento');

    await u.upload(screen.getByLabelText('Enviar Comprovante'), new File(['x'], 'pix.png', { type: 'image/png' }));
    expect(await screen.findByText(/^Pagamento em Análise. Recebemos Seu Comprovante/)).toBeInTheDocument();
    expect(screen.queryByText('Aguardamos a Confirmação do Pagamento.')).toBeNull();
    expect(screen.getByText('pix.png')).toBeInTheDocument();
    expect(screen.getByLabelText('Trocar Arquivo')).toBeInTheDocument();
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
    const campo = await screen.findByLabelText('Enviar Comprovante');
    const mexido = { ...pedido, situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' } as Pedido;
    await repos.pedidos.salvar(mexido);
    await u.upload(campo, new File(['x'], 'pix.png', { type: 'image/png' }));
    expect(await screen.findByText('O Pagamento Deste Pedido Já Foi Confirmado.')).toBeInTheDocument();
    expect(await repos.pedidos.obter(pedido.id)).toEqual(mexido);
  });

  it('sem espaço no navegador o comprovante mostra a mensagem em português', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar({ sacola: false });
    const pedido = await pedidoRegistrado(repos, conta);
    renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });
    const campo = await screen.findByLabelText('Enviar Comprovante');
    const setItem = Storage.prototype.setItem;
    const espiao = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k.startsWith('encomendas:comprovante:')) throw new DOMException('cheio', 'QuotaExceededError');
      setItem.call(this, k, v);
    });
    await u.upload(campo, new File(['x'], 'pix.png', { type: 'image/png' }));
    expect(await screen.findByText('Sem Espaço no Navegador para Guardar o Arquivo. Tente uma Imagem Menor.')).toBeInTheDocument();
    espiao.mockRestore();
  });

  it('sem chave PIX configurada avisa que os dados virão em breve', async () => {
    const { repos, conta } = await preparar({ sacola: false, configuracao: { chavePix: '', whatsapp: '' } });
    const pedido = await pedidoRegistrado(repos, conta);
    renderizarApp(`/pedido/${pedido.id}/recebido`, { repositorios: repos });
    expect(await screen.findByText('Os Dados de Pagamento Serão Informados em Breve.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copiar Chave' })).toBeNull();
    // sem WhatsApp, "Outras formas de pagamento" não aparece
    expect(screen.queryByText('Outras Formas de Pagamento')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Entre em Contato Conosco' })).toBeNull();
    expect(screen.queryByLabelText('Enviar Comprovante')).toBeNull();
  });

  it('campos obrigatórios bloqueiam o avanço', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });
    await screen.findByLabelText('Nome Completo');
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
    expect(await screen.findByText('Alguns Itens Esgotaram e Saíram da Sacola.')).toBeInTheDocument();
    expect(await screen.findByLabelText('Nome Completo')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('encomendas:sacola') ?? '[]')).toEqual([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]);
  });

  it('se todos os itens esgotaram, avisa e oferece voltar à loja', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    const torta = (await repos.produtos.listar()).find((p) => p.id === TORTA)!;
    await repos.produtos.salvar({ ...torta, ativo: false });
    renderizarApp('/finalizar', { repositorios: repos });
    expect(await screen.findByText('Alguns Itens Esgotaram e Saíram da Sacola.')).toBeInTheDocument();
    await u.click(screen.getByRole('link', { name: 'Voltar à Loja' }));
    expect(await screen.findByRole('heading', { name: 'Produtos', level: 1 })).toBeInTheDocument();
  });

  it('sacola vazia volta para a loja', async () => {
    const { repos } = await preparar({ sacola: false });
    renderizarApp('/finalizar', { repositorios: repos });
    expect(await screen.findByRole('heading', { name: 'Produtos', level: 1 })).toBeInTheDocument();
  });
});
