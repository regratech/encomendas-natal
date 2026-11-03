import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarAcessoLocal } from '@/autenticacao/acesso-local';
import { destinoDepoisDeEntrar } from '@/dominio/destinos';
import { ErroDeAcesso } from '@/dominio/erros';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

describe('acesso do cliente', () => {
  it('Entrar leva a Criar conta e Criar conta volta a Entrar, pelos links abaixo do cartão', async () => {
    const u = userEvent.setup();
    renderizarApp('/entrar');
    await u.click(screen.getByRole('link', { name: 'Criar conta' }));
    expect(await screen.findByRole('heading', { name: 'Criar conta', level: 1 })).toBeInTheDocument();
    await u.click(within(screen.getByRole('main')).getByRole('link', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { name: 'Entrar', level: 1 })).toBeInTheDocument();
  });

  it('só volta para caminhos do próprio site', () => {
    expect(destinoDepoisDeEntrar('cliente', '/finalizar')).toBe('/finalizar');
    expect(destinoDepoisDeEntrar('cliente', '//outro.com')).toBe('/');
    expect(destinoDepoisDeEntrar('cliente', '/\\outro.com')).toBe('/');
    expect(destinoDepoisDeEntrar('cliente', null)).toBe('/');
  });

  // o botão Sair saiu do topo em 03/11/2026 e volta no perfil (Tarefa 6): o teste volta junto com ele
  it.skip('sair limpa a sacola', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    localStorage.setItem('encomendas:sessao-cliente', conta.id);
    localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: 'torta-mousse-de-alho-poro', modo: 'unidades', quantidade: 1 }]));
    renderizarApp('/', { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Sair' }));
    // sem a conta, a vitrine continua aberta (03/11/2026) e o topo volta a oferecer o Entrar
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
    await u.click(screen.getByRole('button', { name: 'Criar minha conta' }));
    expect(await screen.findByRole('heading', { name: 'Produtos', level: 1 })).toBeInTheDocument();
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

  it('Entrar e Criar conta mostram o logo (no painel e no alto do cartão do celular) e "Continuar com Google" desligado, com o aviso claro, quando o Google não está ligado', async () => {
    const { unmount } = renderizarApp('/entrar');
    expect(screen.queryAllByAltText('Regra 3')).toHaveLength(0); // decorativos: o link do logo diz "Início"
    expect(document.querySelectorAll('main img[aria-hidden="true"]')).toHaveLength(2);
    for (const inicio of within(screen.getByRole('main')).getAllByRole('link', { name: 'Início' })) expect(inicio).toHaveAttribute('href', '/');
    const google = screen.getByRole('button', { name: 'Continuar com Google' });
    expect(google).toBeDisabled();
    expect(google).toHaveClass('disabled:cursor-not-allowed');
    expect(await screen.findByText('Entrar com Google ainda não está disponível.')).toBeInTheDocument();
    expect(google).toHaveAccessibleDescription('Entrar com Google ainda não está disponível.');
    unmount();
    renderizarApp('/criar-conta');
    expect(document.querySelectorAll('main img[aria-hidden="true"]')).toHaveLength(2);
    const googleNaConta = screen.getByRole('button', { name: 'Continuar com Google' });
    expect(googleNaConta).toBeDisabled();
    expect(await screen.findByText('Entrar com Google ainda não está disponível.')).toBeInTheDocument();
  });

  it('vários buffets (F1): fora do Regra 3 o servidor diz que o Google não existe ali e o botão some, com o "ou"', async () => {
    const repositorios = criarRepositoriosLocais(localStorage);
    const acesso = { ...criarAcessoLocal(repositorios), googleDisponivel: async () => 'oculto' as const };
    for (const rota of ['/entrar', '/criar-conta']) {
      const { unmount } = renderizarApp(rota, { repositorios, acesso });
      expect(await screen.findByLabelText('E-mail')).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Continuar com Google' })).not.toBeInTheDocument());
      expect(screen.queryByText('ou')).not.toBeInTheDocument();
      unmount();
    }
  });

  it('vários buffets (F1): "Esqueci minha senha" fora do Regra 3 mostra o que o servidor diz (falar com o administrador ou com o buffet)', async () => {
    const u = userEvent.setup();
    const repositorios = criarRepositoriosLocais(localStorage);
    const aviso = 'Neste buffet a senha ainda não é trocada por e-mail.';
    const acesso = {
      ...criarAcessoLocal(repositorios),
      esqueciASenha: async () => {
        throw new ErroDeAcesso(aviso);
      },
    };
    renderizarApp('/recuperar-senha', { repositorios, acesso });
    await u.type(screen.getByLabelText('E-mail'), 'quem@ex.com');
    await u.click(screen.getByRole('button', { name: 'Enviar link' }));
    expect(await screen.findByText(aviso)).toBeInTheDocument();
    expect(screen.queryByText(/Se houver conta com esse e-mail/)).not.toBeInTheDocument();
  });
});

describe('Criar senha (o link do e-mail)', () => {
  it('sem o código do link, manda pedir outro em Esqueci minha senha', async () => {
    renderizarApp('/criar-senha');
    expect(await screen.findByText('Este link está incompleto. Peça um novo em Esqueci minha senha.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Esqueci minha senha' })).toHaveAttribute('href', '/recuperar-senha');
  });

  it('confere o tamanho e a repetição da senha antes de mandar', async () => {
    const u = userEvent.setup();
    renderizarApp('/criar-senha?token_hash=abc&type=recovery');
    await u.type(await screen.findByLabelText('Senha nova'), '123');
    await u.click(screen.getByRole('button', { name: 'Criar senha e entrar' }));
    expect(await screen.findByText('Use pelo menos 6 caracteres.')).toBeInTheDocument();
    await u.type(screen.getByLabelText('Senha nova'), '456');
    await u.type(screen.getByLabelText('Repita a senha'), 'outra1');
    await u.click(screen.getByRole('button', { name: 'Criar senha e entrar' }));
    expect(await screen.findByText('As senhas não são iguais.')).toBeInTheDocument();
  });

  it('Entrar tem o link Esqueceu sua senha?', () => {
    renderizarApp('/entrar');
    expect(screen.getByRole('link', { name: 'Esqueceu sua senha?' })).toHaveAttribute('href', '/recuperar-senha');
  });
});
