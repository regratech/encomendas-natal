import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { destinoDepoisDeEntrar } from './area-de-acesso';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

describe('acesso do cliente', () => {
  it('só volta para caminhos do próprio site', () => {
    expect(destinoDepoisDeEntrar({ voltar: '/finalizar' })).toBe('/finalizar');
    expect(destinoDepoisDeEntrar({ voltar: '//outro.com' })).toBe('/');
    expect(destinoDepoisDeEntrar({ voltar: '/\\outro.com' })).toBe('/');
    expect(destinoDepoisDeEntrar(null)).toBe('/');
  });

  it('sair limpa a sacola', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    localStorage.setItem('encomendas:sessao-cliente', conta.id);
    localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: 'torta-mousse-de-alho-poro', modo: 'unidades', quantidade: 1 }]));
    renderizarApp('/', { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Sair' }));
    expect(await screen.findByRole('link', { name: 'Entrar' })).toBeInTheDocument();
    expect(localStorage.getItem('encomendas:sacola')).toBe('[]');
  });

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

  it('Entrar e Criar conta mostram a logo acima do cartão e o botão do Google desligado', () => {
    const { unmount } = renderizarApp('/entrar');
    expect(screen.getAllByAltText('Regra 3')).toHaveLength(1); // só o do topo; a de cima do cartão é decorativa
    expect(document.querySelectorAll('main img[aria-hidden="true"]')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Entrar com o Google' })).toBeDisabled();
    expect(screen.getByText('Disponível em breve')).toBeInTheDocument();
    unmount();
    renderizarApp('/criar-conta');
    expect(screen.getAllByAltText('Regra 3')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Criar conta com o Google' })).toBeDisabled();
    expect(screen.getByText('Disponível em breve')).toBeInTheDocument();
  });
});
