/**
 * As sessões por aba nas telas (16/10/2026, pedido da dona), com o acesso local dos testes (o mesmo jeito do
 * servidor): uma aba nova usa a única conta da área aberta no navegador; com várias, pergunta "Escolha a Conta"; entrar
 * ou sair nesta aba não mexe nas contas das outras abas.
 */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';
import { abaAtual } from './aba';

const SENHA = 'entrega1';
const membro = (repos: Repositorios, nome: string, login: string, perfil: 'entregador' | 'cozinha' = 'entregador') =>
  repos.usuarios.salvar({ nome, contato: '(11) 91234-5678', login, perfil, senha: SENHA });

/** A tela abre neste endereço (o provedor da sessão lê o endereço da aba, como no navegador). */
function abrir(caminho: string, repos: Repositorios) {
  window.history.pushState({}, '', caminho);
  return renderizarApp(caminho, { repositorios: repos });
}

/** Outra aba deste navegador com a conta aberta (o que o acesso local guarda, como os cookies do servidor). */
function abertaEmOutraAba(tipo: string, aba: string, id: string) {
  const ultima = localStorage.getItem(`encomendas:sessao-${tipo}`);
  if (ultima && ultima !== id) localStorage.setItem(`encomendas:sessoes-${tipo}`, JSON.stringify([...JSON.parse(localStorage.getItem(`encomendas:sessoes-${tipo}`) ?? '[]'), ultima]));
  localStorage.setItem(`encomendas:sessao-${tipo}`, id);
  localStorage.setItem(`encomendas:sessao-${tipo}@${aba}`, id);
}

afterEach(() => window.history.pushState({}, '', '/'));

describe('sessões por aba nas telas', () => {
  it('a aba nova usa a única conta da área aberta no navegador (como o administrador abrindo outra aba)', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const joao = await membro(repos, 'João Entregador', 'joao@equipe.com');
    abertaEmOutraAba('entregador', 'aba-1', joao.id);
    abrir('/entregador', repos);
    expect(await screen.findByRole('heading', { name: 'Minhas entregas', level: 1 })).toBeInTheDocument();
    expect(localStorage.getItem(`encomendas:sessao-entregador@${abaAtual()}`)).toBe(joao.id);
  });

  it('com várias contas da área abertas em outras abas, pergunta qual usar; a escolhida vale só nesta aba', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const joao = await membro(repos, 'João Entregador', 'joao@equipe.com');
    const maria = await membro(repos, 'Maria Entregadora', 'maria@equipe.com');
    const rita = await membro(repos, 'Rita Cozinha', 'rita@equipe.com', 'cozinha');
    abertaEmOutraAba('entregador', 'aba-1', joao.id);
    abertaEmOutraAba('entregador', 'aba-2', maria.id);
    abertaEmOutraAba('cozinha', 'aba-3', rita.id);
    abrir('/entregador', repos);
    expect(await screen.findByRole('heading', { name: 'Escolha a conta', level: 1 })).toBeInTheDocument();
    // só as contas de entregador (a da cozinha é de outra área), com o nome e o e-mail
    expect(screen.getByRole('button', { name: /João Entregador/ })).toHaveTextContent('joao@equipe.com');
    expect(screen.getByRole('button', { name: /Maria Entregadora/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rita/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Entrar com outra conta' })).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: /Maria Entregadora/ }));
    expect(await screen.findByRole('heading', { name: 'Minhas entregas', level: 1 })).toBeInTheDocument();
    expect(localStorage.getItem(`encomendas:sessao-entregador@${abaAtual()}`)).toBe(maria.id);
    // as outras abas continuam com as delas
    expect(localStorage.getItem('encomendas:sessao-entregador@aba-1')).toBe(joao.id);
    expect(localStorage.getItem('encomendas:sessao-entregador@aba-2')).toBe(maria.id);
    expect(localStorage.getItem('encomendas:sessao-cozinha@aba-3')).toBe(rita.id);

    // sair nesta aba (vai para a página de entrar): a Maria continua na aba dela, e o João na dele
    await u.click(screen.getByRole('button', { name: 'Sair' }));
    expect(await screen.findByRole('heading', { name: 'Entrar', level: 1 })).toBeInTheDocument();
    expect(localStorage.getItem(`encomendas:sessao-entregador@${abaAtual()}`)).toBeNull();
    expect(localStorage.getItem('encomendas:sessao-entregador@aba-2')).toBe(maria.id);
    expect(localStorage.getItem('encomendas:sessao-entregador@aba-1')).toBe(joao.id);
  });

  it('"Entrar com outra conta": entrar nesta aba com uma conta nova não tira as das outras abas', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const joao = await membro(repos, 'João Entregador', 'joao@equipe.com');
    const maria = await membro(repos, 'Maria Entregadora', 'maria@equipe.com');
    const bia = await membro(repos, 'Bia Entregadora', 'bia@equipe.com');
    abertaEmOutraAba('entregador', 'aba-1', joao.id);
    abertaEmOutraAba('entregador', 'aba-2', maria.id);
    abrir('/entregador', repos);
    await u.click(await screen.findByRole('button', { name: 'Entrar com outra conta' }));
    await u.type(await screen.findByLabelText('E-mail'), 'bia@equipe.com');
    await u.type(screen.getByLabelText('Senha'), SENHA);
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { name: 'Minhas entregas', level: 1 })).toBeInTheDocument();
    expect(localStorage.getItem(`encomendas:sessao-entregador@${abaAtual()}`)).toBe(bia.id);
    expect(localStorage.getItem('encomendas:sessao-entregador@aba-1')).toBe(joao.id);
    expect(localStorage.getItem('encomendas:sessao-entregador@aba-2')).toBe(maria.id);
  });

  it('a conta da cozinha de outra aba não abre a tela do entregador (cada área com a sua)', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const rita = await membro(repos, 'Rita Cozinha', 'rita@equipe.com', 'cozinha');
    abertaEmOutraAba('cozinha', 'aba-3', rita.id);
    abrir('/entregador', repos);
    expect(await screen.findByRole('heading', { name: 'Entrar', level: 1 })).toBeInTheDocument();
  });
});
