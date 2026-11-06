import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { renderizarApp } from '../../testes/renderizar';

/**
 * A vitrine do Regra 3 fechada (isolamento, 06/11/2026): na tela, quem não é administrador entrado e abre
 * `/regra3/…` vai para a página de entrar do administrador. O roteador de produção usa o nome da loja como
 * `basename`; aqui o endereço do navegador é `/regra3/…` e o roteador de memória recebe só o resto.
 */

const abrirEm = (caminho: string) => window.history.replaceState(null, '', caminho);
afterEach(() => abrirEm('/'));

const primeiroProduto = PRODUTOS_DA_PLANILHA[0].nome;

async function entrarComoAdm() {
  const u = userEvent.setup();
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  await waitFor(() => expect(screen.queryByLabelText('Senha')).toBeNull());
}

describe('a vitrine do Regra 3, na tela', () => {
  it.each(['/', '/sacola', '/finalizar', '/meus-pedidos', '/criar-conta'])(
    'sem o ADM, %s leva à página de entrar do administrador',
    async (rota) => {
      abrirEm(`/regra3${rota === '/' ? '' : rota}`);
      renderizarApp(rota);
      expect(await screen.findByLabelText('E-mail')).toBeInTheDocument();
      expect(screen.getByLabelText('Senha')).toBeInTheDocument();
      expect(screen.queryByText(primeiroProduto)).toBeNull();
    },
  );

  it.each(['/entrar', '/recuperar-senha'])('a página %s continua abrindo', async (rota) => {
    abrirEm(`/regra3${rota}`);
    renderizarApp(rota);
    expect(await screen.findByLabelText('E-mail')).toBeInTheDocument();
  });

  it('o administrador entrado vê a vitrine', async () => {
    abrirEm('/regra3/adm/pedidos');
    renderizarApp('/adm/pedidos');
    await entrarComoAdm();
    cleanup();
    abrirEm('/regra3');
    renderizarApp('/');
    expect(await screen.findByText(primeiroProduto)).toBeInTheDocument();
  });

  it('nos outros buffets nada muda', async () => {
    abrirEm('/fulano/');
    renderizarApp('/');
    expect(await screen.findByText(primeiroProduto)).toBeInTheDocument();
  });

  it('fora de /regra3 (a raiz local dos testes) nada muda', async () => {
    renderizarApp('/');
    expect(await screen.findByText(primeiroProduto)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByLabelText('Senha')).toBeNull());
  });
});
