import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarAcessoLocal } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';
import { CLIENTE_DE_TESTE, entrarComoCliente } from '../../testes/cliente';

async function preparar() {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await entrarComoCliente(repos);
  await repos.contas.salvar({
    ...conta,
    dados: { nomeCompleto: 'Clara Teste', email: CLIENTE_DE_TESTE.email, whatsapp: '(11) 98765-4321' },
    endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
  });
  return { repos, conta };
}

describe('Meu perfil', () => {
  it('sem login, vai para entrar e volta ao perfil depois', async () => {
    renderizarApp('/perfil');
    expect(await screen.findByRole('heading', { name: 'Entrar', level: 1 })).toBeInTheDocument();
  });

  it('mostra as quatro abas, o botão Sair e nenhuma foto', async () => {
    const { repos } = await preparar();
    const { container } = renderizarApp('/perfil', { repositorios: repos });
    for (const nome of ['Meus dados', 'Meu endereço', 'Meus pedidos', 'Trocar senha']) {
      expect(await screen.findByRole('link', { name: nome })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
    expect(container.querySelector('main img')).toBeNull();
  });

  it('Meus dados: mostra os dados, o e-mail não é editável e salvar grava o WhatsApp', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar();
    renderizarApp('/perfil', { repositorios: repos });
    const dados = within(await screen.findByRole('region', { name: 'Meus dados' }));
    expect(dados.getByText('Clara')).toBeInTheDocument();
    expect(dados.getByText('Teste')).toBeInTheDocument();
    expect(dados.getByText(CLIENTE_DE_TESTE.email)).toBeInTheDocument();
    expect(dados.getByText('(11) 98765-4321')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Editar' }));
    expect(screen.queryByLabelText('E-mail')).not.toBeInTheDocument();
    const campo = screen.getByLabelText('WhatsApp');
    await u.clear(campo);
    await u.type(campo, '11912345678');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Dados salvos.')).toBeInTheDocument();
    await waitFor(async () => expect((await repos.contas.obter(conta.id))?.dados?.whatsapp).toBe('(11) 91234-5678'));
  });

  it('Meu endereço: editar e salvar grava o endereço', async () => {
    const u = userEvent.setup();
    const { repos, conta } = await preparar();
    renderizarApp('/perfil?aba=endereco', { repositorios: repos });
    expect(await screen.findByText(/Rua A/)).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Editar' }));
    const rua = screen.getByLabelText('Endereço');
    await u.clear(rua);
    await u.type(rua, 'Rua Nova');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Endereço salvo.')).toBeInTheDocument();
    await waitFor(async () => expect((await repos.contas.obter(conta.id))?.endereco?.logradouro).toBe('Rua Nova'));
  });

  it('Meus pedidos: a mesma lista de /meus-pedidos, com link para o pedido', async () => {
    const { repos, conta } = await preparar();
    const pedido = await repos.pedidos.criar({
      contaId: conta.id,
      itens: [{ produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
      subtotal: 164.4,
      total: 164.4,
      formaDePagamento: 'pix',
      comprovante: COMPROVANTE_DE_TESTE,
      situacaoDoPagamento: 'Aguardando pagamento',
      situacaoDaEntrega: 'A preparar',
      dados: { nomeCompleto: 'Clara Teste', email: CLIENTE_DE_TESTE.email, whatsapp: '(11) 98765-4321' },
      endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    });
    renderizarApp('/perfil?aba=pedidos', { repositorios: repos });
    const link = await screen.findByRole('link', { name: /#5400/ }, { timeout: 3000 });
    expect(link).toHaveAttribute('href', `/meus-pedidos/${pedido.id}`);
  });

  it('Trocar senha: manda o link para o e-mail da conta', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    const enviados: string[] = [];
    const acesso = { ...criarAcessoLocal(repos), esqueciASenha: async (email: string) => void enviados.push(email) };
    renderizarApp('/perfil?aba=senha', { repositorios: repos, acesso });
    await u.click(await screen.findByRole('button', { name: 'Enviar link para trocar a senha' }));
    expect(await screen.findByText(`Enviamos um link para ${CLIENTE_DE_TESTE.email}.`)).toBeInTheDocument();
    expect(enviados).toEqual([CLIENTE_DE_TESTE.email]);
  });

  it('Sair volta para a vitrine e limpa a sacola', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: 'torta-mousse-de-alho-poro', modo: 'unidades', quantidade: 1 }]));
    renderizarApp('/perfil', { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Sair' }));
    expect(await screen.findByRole('link', { name: 'Entrar' })).toBeInTheDocument();
    expect(localStorage.getItem('encomendas:sacola')).toBe('[]');
    expect(within(document.body).queryByRole('button', { name: 'Sair' })).not.toBeInTheDocument();
  });
});
