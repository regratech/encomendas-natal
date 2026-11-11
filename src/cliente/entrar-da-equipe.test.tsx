/**
 * A página de entrar própria da cozinha e do entregador (pedido da dona de 06/11/2026): sem a sessão da equipe, a
 * tela mostra ali mesmo o próprio cartão de entrar (a palavra no lugar do logo, a frase e o texto de cada uma), sem ir
 * para a página de entrar da loja. As páginas do cliente continuam com o logo.
 */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { acessoLocal } from '@/autenticacao/acesso';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

async function preparar() {
  const repos = criarRepositoriosLocais(localStorage);
  const ana = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  await repos.usuarios.salvar({ nome: 'Rita Cozinha', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha1' });
  await repos.usuarios.salvar({ nome: 'Zé Entregador', contato: '(11) 91111-1111', login: 'ze@equipe.com', perfil: 'entregador', senha: 'entrega1' });
  const acesso = acessoLocal(repos);
  const entrarEquipe = vi.fn(acesso.entrarEquipe);
  const entrar = vi.fn(acesso.entrar);
  return { repos, ana, acesso: { ...acesso, entrarEquipe, entrar }, entrarEquipe, entrar };
}

async function entrarCom(email: string, senha: string) {
  const u = userEvent.setup();
  await u.type(await screen.findByLabelText('E-mail'), email);
  await u.type(screen.getByLabelText('Senha'), senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

const casos = [
  { rota: '/cozinha', palavra: 'COZINHA', frase: 'Área da cozinha', texto: 'Acesse para consultar as comandas do dia.', email: 'rita@equipe.com', senha: 'cozinha1', titulo: 'Comandas' },
  { rota: '/entregador', palavra: 'ENTREGADOR', frase: 'Área do entregador', texto: 'Acesse para consultar as entregas do dia.', email: 'ze@equipe.com', senha: 'entrega1', titulo: 'Minhas entregas' },
];

describe('a página de entrar da cozinha e do entregador', () => {
  for (const c of casos) {
    it(`${c.rota} sem conta: a própria página de entrar, com ${c.palavra} no lugar do logo, sem ir para a de entrar da loja`, async () => {
      const { repos, acesso } = await preparar();
      renderizarApp(c.rota, { repositorios: repos, acesso });
      expect(await screen.findByRole('heading', { name: 'Entrar', level: 1 })).toBeInTheDocument();
      const palavras = screen.getAllByText(c.palavra);
      expect(palavras).toHaveLength(2);
      expect(document.querySelector('[data-painel-de-acesso]')).toContainElement(palavras[0]);
      expect(screen.getByText(c.frase)).toBeInTheDocument();
      expect(screen.getByText(c.texto)).toBeInTheDocument();
      expect(screen.queryAllByTitle('Início')).toHaveLength(0);
      // nada da página do cliente
      expect(screen.queryByText('Acesse sua conta para continuar suas encomendas.')).toBeNull();
      expect(screen.queryByText('Criar conta')).toBeNull();
      expect(screen.queryByRole('button', { name: /Google/ })).toBeNull();
      expect(screen.queryByText('Voltar ao início')).toBeNull();
      expect(screen.getByRole('link', { name: 'Esqueceu sua senha?' })).toHaveAttribute('href', '/recuperar-senha');
    });

    it(`${c.rota}: entra pela conta da equipe e mostra a tela ali mesmo`, async () => {
      const { repos, acesso, entrarEquipe, entrar } = await preparar();
      renderizarApp(c.rota, { repositorios: repos, acesso });
      await entrarCom(c.email, c.senha);
      expect(await screen.findByRole('heading', { name: c.titulo, level: 1 })).toBeInTheDocument();
      expect(entrarEquipe).toHaveBeenCalledWith(c.email, c.senha);
      expect(entrar).not.toHaveBeenCalled();
    });
  }

  it('e-mail inválido e senha errada: as mensagens da página de entrar', async () => {
    const { repos, acesso, entrarEquipe } = await preparar();
    renderizarApp('/cozinha', { repositorios: repos, acesso });
    await entrarCom('rita', 'x');
    expect(await screen.findByText('E-mail inválido.')).toBeInTheDocument();
    expect(entrarEquipe).not.toHaveBeenCalled();
    const u = userEvent.setup();
    await u.clear(screen.getByLabelText('E-mail'));
    await u.clear(screen.getByLabelText('Senha'));
    await entrarCom('rita@equipe.com', 'errada');
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.');
    expect(screen.queryByRole('heading', { name: 'Comandas', level: 1 })).toBeNull();
  });

  it('a conta da cozinha entrando na página do entregador vai para a tela dela', async () => {
    const { repos, acesso } = await preparar();
    renderizarApp('/entregador', { repositorios: repos, acesso });
    await entrarCom('rita@equipe.com', 'cozinha1');
    expect(await screen.findByRole('heading', { name: 'Comandas', level: 1 })).toBeInTheDocument();
  });

  it('a cliente dentro: a cozinha e o entregador seguem levando à página de entrar da loja', async () => {
    const { repos, ana, acesso } = await preparar();
    localStorage.setItem('encomendas:sessao-cliente', ana.id);
    for (const rota of ['/cozinha', '/entregador']) {
      const tela = renderizarApp(rota, { repositorios: repos, acesso });
      expect(await screen.findByText('Acesse sua conta para continuar suas encomendas.'), rota).toBeInTheDocument();
      expect(screen.queryByText('COZINHA')).toBeNull();
      expect(screen.queryByText('ENTREGADOR')).toBeNull();
      tela.unmount();
    }
  });

  it('as páginas do cliente seguem com o logo, sem palavra', async () => {
    for (const rota of ['/entrar', '/criar-conta']) {
      const tela = renderizarApp(rota);
      await screen.findByRole('heading', { level: 1 });
      expect(screen.getAllByTitle('Início').length, rota).toBeGreaterThanOrEqual(2);
      for (const palavra of ['ADMINISTRADOR', 'COZINHA', 'ENTREGADOR']) expect(screen.queryByText(palavra)).toBeNull();
      tela.unmount();
    }
  });
});
