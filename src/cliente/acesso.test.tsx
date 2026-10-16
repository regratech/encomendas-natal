import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { destinoDepoisDeEntrar } from '@/dominio/destinos';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

describe('acesso do cliente', () => {
  it('Entrar leva a Criar conta e Criar conta volta a Entrar, pelos links abaixo do cartão', async () => {
    const u = userEvent.setup();
    renderizarApp('/entrar');
    await u.click(screen.getByRole('link', { name: 'Criar Conta' }));
    expect(await screen.findByRole('heading', { name: 'Criar Conta', level: 1 })).toBeInTheDocument();
    await u.click(within(screen.getByRole('main')).getByRole('link', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { name: 'Entrar', level: 1 })).toBeInTheDocument();
  });

  it('só volta para caminhos do próprio site', () => {
    expect(destinoDepoisDeEntrar('cliente', '/finalizar')).toBe('/finalizar');
    expect(destinoDepoisDeEntrar('cliente', '//outro.com')).toBe('/');
    expect(destinoDepoisDeEntrar('cliente', '/\\outro.com')).toBe('/');
    expect(destinoDepoisDeEntrar('cliente', null)).toBe('/');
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
    await u.click(screen.getByRole('button', { name: 'Criar Minha Conta' }));
    expect(await screen.findByRole('heading', { name: 'Produtos', level: 1 })).toBeInTheDocument();
  });

  it('senha errada mostra o aviso', async () => {
    const u = userEvent.setup();
    const { repositorios } = renderizarApp('/entrar');
    await repositorios.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    await u.type(screen.getByLabelText('E-mail'), 'ana@ex.com');
    await u.type(screen.getByLabelText('Senha'), 'outra-senha');
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('E-mail ou Senha Incorretos.')).toBeInTheDocument();
  });

  it('recuperar senha mostra a mensagem neutra', async () => {
    const u = userEvent.setup();
    renderizarApp('/recuperar-senha');
    await u.type(screen.getByLabelText('E-mail'), 'quem@ex.com');
    await u.click(screen.getByRole('button', { name: 'Enviar Link' }));
    expect(await screen.findByText(/Se Houver Conta com Esse E-mail/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar para Entrar' })).toBeInTheDocument();
  });

  it('Entrar e Criar conta mostram o logo (no painel e no alto do cartão do celular) e "Continuar com Google" desligado, com o aviso claro, quando o Google não está ligado', async () => {
    const { unmount } = renderizarApp('/entrar');
    expect(screen.queryAllByAltText('Regra 3')).toHaveLength(0); // decorativos: o link do logo diz "Início"
    expect(document.querySelectorAll('main img[aria-hidden="true"]')).toHaveLength(2);
    for (const inicio of within(screen.getByRole('main')).getAllByRole('link', { name: 'Início' })) expect(inicio).toHaveAttribute('href', '/');
    const google = screen.getByRole('button', { name: 'Continuar com Google' });
    expect(google).toBeDisabled();
    expect(google).toHaveClass('disabled:cursor-not-allowed');
    expect(await screen.findByText('Entrar com Google Ainda Não Está Disponível.')).toBeInTheDocument();
    expect(google).toHaveAccessibleDescription('Entrar com Google Ainda Não Está Disponível.');
    unmount();
    renderizarApp('/criar-conta');
    expect(document.querySelectorAll('main img[aria-hidden="true"]')).toHaveLength(2);
    const googleNaConta = screen.getByRole('button', { name: 'Continuar com Google' });
    expect(googleNaConta).toBeDisabled();
    expect(await screen.findByText('Entrar com Google Ainda Não Está Disponível.')).toBeInTheDocument();
  });
});

describe('Criar Senha (o link do e-mail)', () => {
  it('sem o código do link, manda pedir outro em Esqueci Minha Senha', async () => {
    renderizarApp('/criar-senha');
    expect(await screen.findByText('Este Link Está Incompleto. Peça um Novo em Esqueci Minha Senha.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Esqueci Minha Senha' })).toHaveAttribute('href', '/recuperar-senha');
  });

  it('confere o tamanho e a repetição da senha antes de mandar', async () => {
    const u = userEvent.setup();
    renderizarApp('/criar-senha?token_hash=abc&type=recovery');
    await u.type(await screen.findByLabelText('Senha Nova'), '123');
    await u.click(screen.getByRole('button', { name: 'Criar Senha e Entrar' }));
    expect(await screen.findByText('Use pelo Menos 6 Caracteres.')).toBeInTheDocument();
    await u.type(screen.getByLabelText('Senha Nova'), '456');
    await u.type(screen.getByLabelText('Repita a Senha'), 'outra1');
    await u.click(screen.getByRole('button', { name: 'Criar Senha e Entrar' }));
    expect(await screen.findByText('As Senhas Não São Iguais.')).toBeInTheDocument();
  });

  it('Entrar tem o link Esqueceu Sua Senha?', () => {
    renderizarApp('/entrar');
    expect(screen.getByRole('link', { name: 'Esqueceu Sua Senha?' })).toHaveAttribute('href', '/recuperar-senha');
  });
});
