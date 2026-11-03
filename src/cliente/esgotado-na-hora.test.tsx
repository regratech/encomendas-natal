import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INTERVALO_DOS_PRODUTOS } from '@/dados/consultas';
import { CHAVE_DOS_PRODUTOS, criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { entrarComoCliente } from '../../testes/cliente';
import { renderizarApp } from '../../testes/renderizar';

// o cliente de teste já entrou (a vitrine e a sacola também abrem sem conta, desde 03/11/2026)
beforeEach(() => entrarComoCliente());
import { anexarComprovanteNoFinalizar, COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

const BEEF = 'beef-wellington';
const TORTA = 'torta-mousse-de-alho-poro';
const FRANGO = 'torta-de-frango-20cm';

/** O ADM (em outra aba) muda a venda do produto: grava no navegador; `avisar` simula o evento `storage` que a outra aba recebe. */
async function mudarVenda(repos: Repositorios, id: string, ativo: boolean, avisar: boolean) {
  const produto = (await repos.produtos.listar()).find((p) => p.id === id)!;
  await repos.produtos.salvar({ ...produto, ativo });
  if (avisar) act(() => void window.dispatchEvent(new StorageEvent('storage', { key: CHAVE_DOS_PRODUTOS })));
}

const sacolaGuardada = () => JSON.parse(localStorage.getItem('encomendas:sacola') ?? '[]') as { produtoId: string }[];

afterEach(() => vi.useRealTimers());

describe('esgotado some na hora para o cliente', () => {
  it('o ADM esgota em outra aba: some da loja aberta sem recarregar; ao voltar à venda, reaparece', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/', { repositorios: repos });
    await screen.findByText('Beef Wellington');

    await mudarVenda(repos, BEEF, false, true);
    await waitFor(() => expect(screen.queryByText('Beef Wellington')).toBeNull());
    expect(screen.getByText('Torta Mousse de Alho Poró')).toBeInTheDocument();

    await mudarVenda(repos, BEEF, true, true);
    const linha = (await screen.findByText('Beef Wellington')).closest('article')!;
    expect(within(linha).getByRole('button', { name: /^Adicionar/ })).toBeInTheDocument();
  });

  it('o ADM esgota em outra aba: o item sai da sacola guardada, com aviso', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: BEEF, modo: 'unidades', quantidade: 2 }]));
    renderizarApp('/', { repositorios: repos });
    expect(within(await screen.findByRole('region', { name: 'Sacola' })).getByText('1 item')).toBeInTheDocument();

    await mudarVenda(repos, BEEF, false, true);
    expect(await screen.findByText('Alguns itens esgotaram e saíram da sacola.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Sacola' })).toBeNull());
    expect(sacolaGuardada()).toEqual([]);
  });

  it('sem aviso de outra aba, a loja aberta relê os produtos a cada 15 s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/', { repositorios: repos });
    await screen.findByText('Beef Wellington');

    await mudarVenda(repos, BEEF, false, false);
    expect(screen.getByText('Beef Wellington')).toBeInTheDocument(); // a tela ainda é a velha
    await act(() => vi.advanceTimersByTimeAsync(INTERVALO_DOS_PRODUTOS));
    await waitFor(() => expect(screen.queryByText('Beef Wellington')).toBeNull());
  });

  it('tela velha: "Adicionar" relê o produto e recusa o que acabou de esgotar, sem pôr na sacola', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/', { repositorios: repos });
    const linha = (await screen.findByText('Beef Wellington')).closest('article')!;

    await mudarVenda(repos, BEEF, false, false); // a loja ainda mostra o produto
    await u.click(within(linha).getByRole('button', { name: /^Adicionar/ }));
    expect(await screen.findByText('Este produto acabou de esgotar.')).toBeInTheDocument();
    expect(sacolaGuardada()).toEqual([]);
    expect(screen.queryByRole('region', { name: 'Sacola' })).toBeNull();
    await waitFor(() => expect(screen.queryByText('Beef Wellington')).toBeNull());

    // um produto à venda entra normalmente
    const torta = screen.getByText('Torta Mousse de Alho Poró').closest('article')!;
    await u.click(within(torta).getByRole('button', { name: /^Adicionar/ }));
    await waitFor(() => expect(sacolaGuardada()).toEqual([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
  });

  it('tela velha: "+" na loja também confere e tira da sacola o que acabou de esgotar', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: BEEF, modo: 'unidades', quantidade: 1 }]));
    renderizarApp('/', { repositorios: repos });
    const linha = (await screen.findByText('Beef Wellington')).closest('article')!;

    await mudarVenda(repos, BEEF, false, false);
    await u.click(within(linha).getByRole('button', { name: 'Aumentar Beef Wellington' }));
    expect(await screen.findByText('Este produto acabou de esgotar.')).toBeInTheDocument();
    await waitFor(() => expect(sacolaGuardada()).toEqual([]));
  });

  it('tela velha no Finalizar: ao confirmar, o item que acabou de esgotar é recusado, sai da sacola e nenhum pedido é criado', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    localStorage.setItem('encomendas:sessao-cliente', conta.id);
    await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678' });
    localStorage.setItem(
      'encomendas:sacola',
      JSON.stringify([
        { produtoId: TORTA, modo: 'unidades', quantidade: 1 },
        { produtoId: BEEF, modo: 'unidades', quantidade: 1 },
      ]),
    );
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
    await screen.findByRole('radiogroup', { name: 'Forma de pagamento' });

    await mudarVenda(repos, BEEF, false, false); // esgotou enquanto o cliente pagava; a tela não soube
    await anexarComprovanteNoFinalizar(u);
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    expect(await screen.findByText('Este produto acabou de esgotar.')).toBeInTheDocument();
    expect(await repos.pedidos.listar()).toEqual([]);
    await waitFor(() => expect(sacolaGuardada()).toEqual([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));

    // confirmar de novo registra só o que está à venda
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    expect(await screen.findByRole('heading', { name: 'Encomenda recebida!' })).toBeInTheDocument();
    const [pedido] = await repos.pedidos.listar();
    expect(pedido.itens.map((i) => i.produtoId)).toEqual([TORTA]);
  });

  it('a regra fica no repositório: um pedido montado numa tela velha, com produto esgotado, não é criado', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    // montado quando o Beef ainda estava à venda…
    const novo = {
      contaId: conta.id,
      itens: [{ produtoId: BEEF, nome: 'Beef Wellington', modo: 'unidades' as const, quantidade: 1, precoAplicado: 100, valor: 100 }],
      subtotal: 100,
      total: 100,
      formaDePagamento: 'pix' as const,
      comprovante: COMPROVANTE_DE_TESTE,
      situacaoDoPagamento: 'Aguardando pagamento' as const,
      situacaoDaEntrega: 'A preparar' as const,
      dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    };
    await mudarVenda(repos, BEEF, false, false); // …e enviado depois que esgotou
    await expect(repos.pedidos.criar(novo)).rejects.toThrow('Este produto não está mais à venda.');
    expect(await repos.pedidos.listar()).toEqual([]);

    await mudarVenda(repos, BEEF, true, false); // de volta à venda: o mesmo pedido passa
    await expect(repos.pedidos.criar(novo)).resolves.toMatchObject({ numero: 5400 });
  });
});

describe('avisos de esgotado: página da sacola e confirmação', () => {
  it('o "acabou de esgotar" da sacola some quando se sai da página', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    localStorage.setItem(
      'encomendas:sacola',
      JSON.stringify([
        { produtoId: TORTA, modo: 'unidades', quantidade: 1 },
        { produtoId: BEEF, modo: 'unidades', quantidade: 1 },
      ]),
    );
    renderizarApp('/', { repositorios: repos });
    await u.click(within(await screen.findByRole('region', { name: 'Sacola' })).getByRole('link', { name: 'Ver sacola' }));
    await screen.findByRole('heading', { name: 'Sua sacola' });

    await mudarVenda(repos, BEEF, false, false); // a tela não soube
    await u.click(screen.getByRole('button', { name: 'Aumentar Beef Wellington' }));
    expect(await screen.findByText('Este produto acabou de esgotar.')).toBeInTheDocument();

    await u.click(screen.getByRole('link', { name: /Adicionar mais itens/ }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Sua sacola' })).toBeNull());
    await u.click(within(screen.getByRole('region', { name: 'Sacola' })).getByRole('link', { name: 'Ver sacola' }));
    await screen.findByRole('heading', { name: 'Sua sacola' });
    expect(screen.getByText('Torta Mousse de Alho Poró')).toBeInTheDocument();
    expect(screen.queryByText('Este produto acabou de esgotar.')).toBeNull();
  });

  it('ao confirmar, se mais de um item esgotou, a mensagem vem no plural', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    localStorage.setItem('encomendas:sessao-cliente', conta.id);
    await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678' });
    localStorage.setItem(
      'encomendas:sacola',
      JSON.stringify([
        { produtoId: TORTA, modo: 'unidades', quantidade: 1 },
        { produtoId: BEEF, modo: 'unidades', quantidade: 1 },
        { produtoId: FRANGO, modo: 'unidades', quantidade: 1 },
      ]),
    );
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
    await screen.findByRole('radiogroup', { name: 'Forma de pagamento' });

    await mudarVenda(repos, BEEF, false, false);
    await mudarVenda(repos, FRANGO, false, false);
    await anexarComprovanteNoFinalizar(u);
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    expect(await screen.findByText('Alguns produtos acabaram de esgotar e saíram da sacola.')).toBeInTheDocument();
    expect(await repos.pedidos.listar()).toEqual([]);
    await waitFor(() => expect(sacolaGuardada()).toEqual([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
  });
});
