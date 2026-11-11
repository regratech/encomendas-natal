import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { criarAcessoLocal } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import type { Endereco } from '@/dominio/contas';
import type { MedidorDeDistancia } from '@/dominio/frete';
import { CLIENTE_DE_TESTE } from '../../testes/cliente';
import { renderizarApp } from '../../testes/renderizar';
import { AVISO_DE_ESGOTADOS } from './sacola';

const TORTA = 'torta-mousse-de-alho-poro'; // 1 unidade = R$ 164,40 (planilha)
const BEEF = 'beef-wellington';
const RETIRADA = 'Rua do Buffet, 100 - Centro';
// de onde o frete sai (o endereço de retirada do buffet, em partes)
const SAIDA: Endereco = { cep: '01310-100', logradouro: 'Avenida Paulista', numero: '1000', complemento: '', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' };
const ENDERECO: Endereco = { cep: '04538-133', logradouro: 'Avenida Brigadeiro Faria Lima', numero: '3477', complemento: '', bairro: 'Itaim Bibi', cidade: 'São Paulo', uf: 'SP' };

/** Sacola com 1 torta; `enderecoRetirada` vazio = o buffet não oferece retirada. Ninguém entrou. */
async function preparar(enderecoRetirada = RETIRADA, opcoes: { medidor?: MedidorDeDistancia } = {}) {
  const repos = criarRepositoriosLocais(localStorage, opcoes.medidor ? { medidorDeDistancia: opcoes.medidor } : undefined);
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678', enderecoRetirada, ...(opcoes.medidor && { retirada: SAIDA }) });
  localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
  return repos;
}

const sacolaGuardada = () => JSON.parse(localStorage.getItem('encomendas:sacola') ?? '[]');

describe('página da sacola', () => {
  it('sem login: mostra os itens, o recebimento, os valores e Continuar pedido', async () => {
    const repos = await preparar();
    renderizarApp('/sacola', { repositorios: repos });

    expect(await screen.findByRole('heading', { name: 'Sua sacola' })).toBeInTheDocument();
    expect(await screen.findByText('Torta Mousse de Alho Poró')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Aumentar Torta Mousse de Alho Poró' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Diminuir Torta Mousse de Alho Poró' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Adicionar mais itens/ })).toHaveAttribute('href', '/');
    expect(screen.getByText('Como deseja receber?')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Entregar/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Retirada/ })).not.toBeChecked();
    expect(screen.getByText('Subtotal').nextSibling).toHaveTextContent(/R\$\s164,40/);
    expect(screen.getByText('Frete').nextSibling).toHaveTextContent('Calculado no próximo passo');
    expect(screen.getByRole('button', { name: 'Continuar pedido' })).toBeEnabled();
    expect(screen.queryByRole('region', { name: 'Sacola' })).toBeNull(); // a barra de baixo da vitrine não repete a página
  });

  it('os botões mudam a quantidade e o subtotal acompanha', async () => {
    const u = userEvent.setup();
    const repos = await preparar();
    renderizarApp('/sacola', { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Aumentar Torta Mousse de Alho Poró' }));
    await waitFor(() => expect(screen.getByText('Subtotal').nextSibling).toHaveTextContent(/R\$\s328,80/));
    expect(sacolaGuardada()).toEqual([{ produtoId: TORTA, modo: 'unidades', quantidade: 2 }]);
  });

  it('Limpar esvazia e mostra a sacola vazia com o caminho de volta à vitrine', async () => {
    const u = userEvent.setup();
    const repos = await preparar();
    renderizarApp('/sacola', { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Limpar' }));
    expect(await screen.findByText('Sua sacola está vazia.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver a vitrine' })).toHaveAttribute('href', '/');
    expect(sacolaGuardada()).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Continuar pedido' })).toBeNull();
  });

  it('escolher Retirada mostra "Sem frete" e o total igual ao subtotal', async () => {
    const u = userEvent.setup();
    const repos = await preparar();
    renderizarApp('/sacola', { repositorios: repos });
    await u.click(await screen.findByRole('radio', { name: /Retirada/ }));
    expect(screen.getByRole('radio', { name: /Retirada/ })).toBeChecked();
    expect(screen.getByText('Frete').nextSibling).toHaveTextContent(/Sem frete/);
    expect(screen.getByText('Total').nextSibling).toHaveTextContent(/R\$\s164,40/);
  });

  it('buffet sem retirada: só Entregar, já marcado', async () => {
    const repos = await preparar('');
    renderizarApp('/sacola', { repositorios: repos });
    expect(await screen.findByRole('radio', { name: /Entregar/ })).toBeChecked();
    expect(screen.queryByRole('radio', { name: /Retirada/ })).toBeNull();
  });

  it('Continuar pedido sem login abre a janela; entrar leva ao Finalizar com a sacola e a retirada marcada', async () => {
    const u = userEvent.setup();
    const repos = await preparar();
    await repos.contas.criar({ ...CLIENTE_DE_TESTE });
    renderizarApp('/sacola', { repositorios: repos });
    await u.click(await screen.findByRole('radio', { name: /Retirada/ }));
    await u.click(screen.getByRole('button', { name: 'Continuar pedido' }));

    const janela = await screen.findByRole('dialog', { name: 'Entrar para continuar' });
    expect(within(janela).getByRole('link', { name: 'Criar conta' })).toHaveAttribute('href', '/criar-conta?voltar=%2Fsacola');
    expect(within(janela).getByRole('link', { name: 'Esqueci minha senha' })).toHaveAttribute('href', '/recuperar-senha');
    await u.type(within(janela).getByLabelText('Seu e-mail'), CLIENTE_DE_TESTE.email);
    await u.type(within(janela).getByLabelText('Senha'), CLIENTE_DE_TESTE.senha);
    await u.click(within(janela).getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('heading', { name: 'Finalizar encomenda' })).toBeInTheDocument();
    expect(sacolaGuardada()).toEqual([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]);
    await u.type(await screen.findByLabelText('WhatsApp'), '11987654321');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    // a escolha da sacola não é perguntada de novo: aparece "Retirar no local" com o "Trocar"
    expect(await screen.findByText('Retirar no local')).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Retirar no local' })).toBeNull();
  });

  it('a janela mostra o erro de uma senha errada e continua aberta', async () => {
    const u = userEvent.setup();
    const repos = await preparar();
    await repos.contas.criar({ ...CLIENTE_DE_TESTE });
    renderizarApp('/sacola', { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Continuar pedido' }));
    const janela = await screen.findByRole('dialog', { name: 'Entrar para continuar' });
    await u.type(within(janela).getByLabelText('Seu e-mail'), CLIENTE_DE_TESTE.email);
    await u.type(within(janela).getByLabelText('Senha'), 'errada-errada');
    await u.click(within(janela).getByRole('button', { name: 'Entrar' }));
    expect(await within(janela).findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Finalizar encomenda' })).toBeNull();
  });

  it('fechar e abrir de novo a janela: sem o erro antigo e sem a senha digitada', async () => {
    const u = userEvent.setup();
    const repos = await preparar();
    await repos.contas.criar({ ...CLIENTE_DE_TESTE });
    renderizarApp('/sacola', { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Continuar pedido' }));
    let janela = await screen.findByRole('dialog', { name: 'Entrar para continuar' });
    await u.type(within(janela).getByLabelText('Seu e-mail'), CLIENTE_DE_TESTE.email);
    await u.type(within(janela).getByLabelText('Senha'), 'errada-errada');
    await u.click(within(janela).getByRole('button', { name: 'Entrar' }));
    expect(await within(janela).findByRole('alert')).toBeInTheDocument();
    await u.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await u.click(screen.getByRole('button', { name: 'Continuar pedido' }));
    janela = await screen.findByRole('dialog', { name: 'Entrar para continuar' });
    expect(within(janela).queryByRole('alert')).toBeNull();
    expect(within(janela).getByLabelText('Senha')).toHaveValue('');
  });

  it('a janela oferece o Google só quando ele está ligado, voltando para a sacola', async () => {
    const u = userEvent.setup();
    const repos = await preparar();
    const entrarComGoogle = vi.fn(async () => new Promise<string>(() => undefined)); // não sai da página no teste
    const acesso = { ...criarAcessoLocal(repos), googleDisponivel: async () => true, entrarComGoogle };
    const ligado = renderizarApp('/sacola', { repositorios: repos, acesso });
    await u.click(await screen.findByRole('button', { name: 'Continuar pedido' }));
    const janela = await screen.findByRole('dialog', { name: 'Entrar para continuar' });
    await u.click(await within(janela).findByRole('button', { name: 'Continuar com Google' }));
    expect(entrarComGoogle).toHaveBeenCalledWith('/sacola');
    ligado.unmount();

    renderizarApp('/sacola', { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Continuar pedido' }));
    const semGoogle = await screen.findByRole('dialog', { name: 'Entrar para continuar' });
    await new Promise((r) => setTimeout(r, 50)); // a pergunta ao Google já respondeu (desligado)
    expect(within(semGoogle).queryByRole('button', { name: 'Continuar com Google' })).toBeNull();
  });

  it('com login, Continuar pedido vai direto ao Finalizar', async () => {
    const u = userEvent.setup();
    const repos = await preparar();
    const conta = await repos.contas.criar({ ...CLIENTE_DE_TESTE });
    localStorage.setItem('encomendas:sessao-cliente', conta.id);
    renderizarApp('/sacola', { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Continuar pedido' }));
    expect(await screen.findByRole('heading', { name: 'Finalizar encomenda' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('com login, endereço completo e o frete ligado: mostra o frete e soma no total', async () => {
    const repos = await preparar(RETIRADA, { medidor: { medir: async () => ({ km: 10 }) } });
    const conta = await repos.contas.criar({ ...CLIENTE_DE_TESTE });
    await repos.contas.salvar({ ...conta, endereco: ENDERECO });
    localStorage.setItem('encomendas:sessao-cliente', conta.id);
    renderizarApp('/sacola', { repositorios: repos });
    await waitFor(() => expect(screen.getByText('Frete').nextSibling).toHaveTextContent(/R\$\s31,50 \(10,0 km\)/), { timeout: 4000 });
    expect(screen.getByText('Total').nextSibling).toHaveTextContent(/R\$\s195,90/);
  });

  // a linha do frete diz o mesmo que o resumo do Finalizar: "A combinar" quando o buffet combina o frete (além do
  // limite, sem rota...); "Calculado no próximo passo" só quando ainda dá para calcular depois (como uma falha)
  it('endereço além do limite de distância: o frete fica "A combinar", como no Finalizar', async () => {
    const repos = await preparar(RETIRADA, { medidor: { medir: async () => ({ km: 500 }) } });
    const conta = await repos.contas.criar({ ...CLIENTE_DE_TESTE });
    await repos.contas.salvar({ ...conta, endereco: ENDERECO });
    localStorage.setItem('encomendas:sessao-cliente', conta.id);
    renderizarApp('/sacola', { repositorios: repos });
    await waitFor(() => expect(screen.getByText('Frete').nextSibling).toHaveTextContent('A combinar'), { timeout: 4000 });
  });

  it('falha ao calcular o frete: "Calculado no próximo passo"', async () => {
    const repos = await preparar(RETIRADA, { medidor: { medir: async () => ({ motivo: 'falha' }) } });
    const conta = await repos.contas.criar({ ...CLIENTE_DE_TESTE });
    await repos.contas.salvar({ ...conta, endereco: ENDERECO });
    localStorage.setItem('encomendas:sessao-cliente', conta.id);
    renderizarApp('/sacola', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Sua sacola' });
    await waitFor(() => expect(screen.getByText('Frete').nextSibling).toHaveTextContent('Calculado no próximo passo'), { timeout: 4000 });
  });

  it('produto que esgotou: aparece o aviso e o item não fica na sacola', async () => {
    const repos = await preparar();
    localStorage.setItem(
      'encomendas:sacola',
      JSON.stringify([
        { produtoId: TORTA, modo: 'unidades', quantidade: 1 },
        { produtoId: BEEF, modo: 'unidades', quantidade: 1 },
      ]),
    );
    const beef = (await repos.produtos.listar()).find((p) => p.id === BEEF)!;
    await repos.produtos.salvar({ ...beef, ativo: false });
    renderizarApp('/sacola', { repositorios: repos });
    expect(await screen.findByText(AVISO_DE_ESGOTADOS)).toBeInTheDocument();
    expect(screen.queryByText('Beef Wellington')).toBeNull();
    await waitFor(() => expect(sacolaGuardada()).toEqual([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
  });

  it('com só um produto esgotado, o aviso aparece e a sacola fica vazia, sem Continuar pedido', async () => {
    const repos = await preparar();
    localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: BEEF, modo: 'unidades', quantidade: 1 }]));
    const beef = (await repos.produtos.listar()).find((p) => p.id === BEEF)!;
    await repos.produtos.salvar({ ...beef, ativo: false });
    renderizarApp('/sacola', { repositorios: repos });
    expect(await screen.findByText(AVISO_DE_ESGOTADOS)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continuar pedido' })).toBeNull();
  });
});

describe('barra da sacola', () => {
  it('aparece na vitrine sem login e leva à página da sacola; some em /sacola', async () => {
    const u = userEvent.setup();
    const repos = await preparar();
    renderizarApp('/', { repositorios: repos });
    const barra = await screen.findByRole('region', { name: 'Sacola' });
    await u.click(within(barra).getByRole('link', { name: 'Ver sacola' }));
    expect(await screen.findByRole('heading', { name: 'Sua sacola' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Sacola' })).toBeNull();
  });
});
