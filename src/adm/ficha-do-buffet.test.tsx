/**
 * A ficha do buffet nas telas (pedido da dona de 28/10/2026): clicar no buffet da lista de "Outras lojas" abre o
 * cadastro dele (nome, endereço, situação, datas, administradores), muda o nome, redefine a senha do administrador (a
 * senha temporária que ela passa a ele) e volta à lista. O Regra 3 abre só para ver.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { marcarDentroDeOutroBuffet } from '@/autenticacao/aba';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM, criarAcessoLocal } from '@/autenticacao/acesso-local';
import type { EstadoDaSessao } from '@/autenticacao/acesso';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

type Usuario = ReturnType<typeof userEvent.setup>;

function montar(rota: string, plataforma: Partial<EstadoDaSessao>) {
  const repositorios = criarRepositoriosLocais(localStorage);
  const local = criarAcessoLocal(repositorios);
  const acesso = { ...local, estado: async (caminho?: string) => ({ ...(await local.estado(caminho)), ...plataforma }) };
  return renderizarApp(rota, { repositorios, acesso });
}
async function entrar(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

/** O servidor de mentira da plataforma, com as fichas. */
function servidorDaPlataforma() {
  const pedidos: { endereco: string; metodo: string; corpo?: Record<string, unknown> }[] = [];
  const r3 = {
    id: 'r3',
    nome: 'Regra 3',
    situacao: 'ativo',
    subdominios: ['regra3'],
    protegido: true,
    criadoEm: '2026-10-27T12:00:00.000Z',
    administradores: [{ id: 'u-dona', nome: '', email: 'dona@regra3.com', ativo: true, criadoEm: '2026-10-15T12:00:00.000Z' }],
  };
  const bela = {
    id: 'b1',
    nome: 'Buffet Bela',
    situacao: 'ativo',
    subdominios: ['bela'],
    criadoEm: '2026-10-28T12:00:00.000Z',
    administradores: [{ id: 'u-bia', nome: 'Bia', email: 'bia@bela.com', ativo: true, criadoEm: '2026-10-28T12:00:00.000Z' }],
  };
  const fetch = vi.fn(async (endereco: string, opcoes: RequestInit = {}) => {
    const corpo = opcoes.body ? (JSON.parse(String(opcoes.body)) as Record<string, unknown>) : undefined;
    const metodo = opcoes.method ?? 'GET';
    pedidos.push({ endereco, metodo, corpo });
    const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'Content-Type': 'application/json' } });
    const resumo = ({ administradores: _a, criadoEm: _c, ...b }: typeof bela) => b;
    if (endereco === '/api/plataforma/buffets' && metodo === 'GET') return json({ buffets: [resumo(r3), resumo(bela)], dominio: null });
    if (endereco === '/api/plataforma/buffets/r3') return json({ ficha: r3, dominio: null });
    if (endereco === '/api/plataforma/buffets/b1' && metodo === 'GET') return json({ ficha: bela, dominio: null });
    if (endereco === '/api/plataforma/buffets/b1' && metodo === 'PATCH') {
      bela.nome = String(corpo?.nome);
      return json({ ficha: bela, dominio: null });
    }
    if (endereco === '/api/plataforma/buffets/b1/administradores/u-bia/link') return json({ ficha: bela, dominio: null });
    if (endereco === '/api/plataforma/buffets/b1/administradores/u-bia/senha') {
      if (String(corpo?.senha).length < 6) return json({ erro: 'Use pelo menos 6 caracteres.' }, 400);
      return json({ ficha: bela, dominio: null });
    }
    return json({ erro: 'Endereço não encontrado' }, 404);
  });
  return { fetch, pedidos };
}

describe('a ficha do buffet nas telas', () => {
  let servidor: ReturnType<typeof servidorDaPlataforma>;
  beforeEach(() => {
    servidor = servidorDaPlataforma();
    vi.stubGlobal('fetch', servidor.fetch);
    marcarDentroDeOutroBuffet(false);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    marcarDentroDeOutroBuffet(false);
  });

  it('clicar no buffet abre a ficha: os dados, o nome salvo, a senha redefinida e a volta à lista', async () => {
    const u = userEvent.setup();
    montar('/adm/geral/lojas', { outrosBuffets: true });
    await entrar(u);
    const lista = await screen.findByRole('list', { name: 'Lojas' });
    // as ações da lista continuam lá
    expect(within(lista).getByRole('button', { name: 'Suspender' })).toBeInTheDocument();
    await u.click(within(lista).getByRole('link', { name: 'Buffet Bela' }));

    expect(await screen.findByRole('heading', { name: 'Buffet Bela', level: 1 })).toBeInTheDocument();
    const buffet = screen.getByRole('region', { name: 'A loja' });
    const endereco = within(buffet).getByRole('link', { name: `${window.location.origin}/bela` });
    // abre a vitrine com a conta do Regra 3 dentro (09/11/2026)
    expect(endereco.getAttribute('href')).toMatch(/\/adm\/geral\/lojas\/[^/]+\/vitrine$/);
    expect(endereco).toHaveAttribute('target', '_blank');
    expect(within(buffet).queryByText(/depois que o domínio/)).toBeNull();
    expect(within(buffet).getByText('Ativo')).toBeInTheDocument();
    expect(within(buffet).getByText('28/10/2026')).toBeInTheDocument();
    // o endereço é só para ver
    expect(within(buffet).queryByRole('textbox', { name: /Endereço/ })).toBeNull();

    const administradores = screen.getByRole('region', { name: 'Administradores da loja' });
    const bia = within(administradores).getByRole('listitem', { name: 'Bia' });
    expect(within(bia).getByLabelText('Nome do administrador')).toHaveValue('Bia');
    expect(within(bia).getByLabelText('E-mail do administrador')).toHaveValue('bia@bela.com');
    expect(within(bia).getByText('Ativo. Criado em 28/10/2026')).toBeInTheDocument();
    expect(within(bia).getByRole('button', { name: 'Salvar' })).toBeDisabled();

    // o nome do buffet
    const nome = within(buffet).getByLabelText('Nome da loja');
    const salvar = within(buffet).getByRole('button', { name: 'Salvar' });
    expect(salvar).toBeDisabled();
    await u.clear(nome);
    await u.type(nome, 'Buffet Bela Vista');
    await u.click(salvar);
    // o link muda junto (06/11/2026): antes, a confirmação com o link novo; cancelar não salva
    const confirmacao = await screen.findByRole('dialog');
    expect(within(confirmacao).getByText(`O link da vitrine vai mudar para ${window.location.host}/buffet-bela-vista. O link antigo para de abrir na hora.`)).toBeInTheDocument();
    await u.click(within(confirmacao).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(servidor.pedidos.some((p) => p.metodo === 'PATCH')).toBe(false);
    await u.click(salvar);
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('heading', { name: 'Buffet Bela Vista', level: 1 })).toBeInTheDocument();
    expect(servidor.pedidos.find((p) => p.metodo === 'PATCH')).toMatchObject({ endereco: '/api/plataforma/buffets/b1', corpo: { nome: 'Buffet Bela Vista' } });

    // redefinir a senha
    await u.click(within(bia).getByRole('button', { name: 'Redefinir senha de Bia' }));
    const janela = await screen.findByRole('dialog');
    expect(within(janela).getByText(/Passe esta senha ao administrador da loja/)).toBeInTheDocument();
    const botao = within(janela).getByRole('button', { name: 'Redefinir senha' });
    expect(botao).toBeDisabled();
    await u.type(within(janela).getByLabelText('Senha temporária'), 'nova-senha-1');
    await u.click(botao);
    expect(await screen.findByText('Senha redefinida. Passe ao administrador o e-mail bia@bela.com e a senha temporária.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(servidor.pedidos.find((p) => p.endereco.endsWith('/senha'))).toMatchObject({ metodo: 'POST', corpo: { senha: 'nova-senha-1' } });

    // o link por e-mail para criar a própria senha (29/10/2026)
    await u.click(within(bia).getByRole('button', { name: 'Enviar link de senha para Bia' }));
    expect(await screen.findByText('Link enviado para bia@bela.com.')).toBeInTheDocument();
    expect(servidor.pedidos.find((p) => p.endereco.endsWith('/link'))).toMatchObject({ metodo: 'POST' });

    // a volta à lista
    await u.click(screen.getByRole('link', { name: 'Voltar' }));
    expect(await screen.findByRole('heading', { name: 'Lojas', level: 1 })).toBeInTheDocument();
  });

  it('o Regra 3: a ficha só para ver (sem campos nem botões de mudar)', async () => {
    const u = userEvent.setup();
    montar('/adm/outros-buffets/r3', { outrosBuffets: true });
    await entrar(u);
    expect(await screen.findByRole('heading', { name: 'Regra 3', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('dona@regra3.com')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /Salvar|Redefinir senha|Desativar|Adicionar administrador/ })).toBeNull();
  });

  it('sem a resposta do servidor da plataforma, a ficha não abre (o endereço antigo leva à Administração geral, que manda para a loja)', async () => {
    const u = userEvent.setup();
    montar('/adm/outros-buffets/b1', {});
    await entrar(u);
    expect(await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 })).toBeInTheDocument();
    // nada pedido à plataforma (só a leitura da caixa do buffet pelo sino, 09/11/2026: um GET de /api/caixa-de-entrada)
    expect(servidor.pedidos.filter((p) => !(p.endereco === '/api/caixa-de-entrada' && p.metodo === 'GET'))).toEqual([]);
  });
});
