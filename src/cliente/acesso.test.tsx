import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderizarApp } from '../../testes/renderizar';

describe('acesso do cliente', () => {
  it('cria conta e entra na loja', async () => {
    const u = userEvent.setup();
    renderizarApp('/criar-conta');
    await u.type(screen.getByLabelText('Nome'), 'Ana');
    await u.type(screen.getByLabelText('Sobrenome'), 'Souza');
    await u.type(screen.getByLabelText('E-mail'), 'ana@ex.com');
    await u.type(screen.getByLabelText('Senha'), 'segredo1');
    await u.click(screen.getByRole('button', { name: 'Criar conta' }));
    expect(await screen.findByRole('heading', { name: 'Encomendas de Natal' })).toBeInTheDocument();
  });

  it('senha errada mostra o aviso', async () => {
    const u = userEvent.setup();
    const { repositorios } = renderizarApp('/entrar');
    await repositorios.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    await u.type(screen.getByLabelText('E-mail'), 'ana@ex.com');
    await u.type(screen.getByLabelText('Senha'), 'outra-senha');
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('E-mail ou senha incorretos.')).toBeInTheDocument();
  });

  it('recuperar senha mostra a mensagem neutra', async () => {
    const u = userEvent.setup();
    renderizarApp('/recuperar-senha');
    await u.type(screen.getByLabelText('E-mail'), 'quem@ex.com');
    await u.click(screen.getByRole('button', { name: 'Enviar link' }));
    expect(await screen.findByText(/Se houver conta com esse e-mail/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar para entrar' })).toBeInTheDocument();
  });
});
