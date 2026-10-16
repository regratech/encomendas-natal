import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { comPagamento } from '@/dominio/pedidos';
import { pedidoDeLimao } from '../../testes/cozinha';
import { renderizarApp } from '../../testes/renderizar';

async function abrirNoAdm(rota: string, repos: Repositorios) {
  const u = userEvent.setup();
  renderizarApp(rota, { repositorios: repos });
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  return u;
}
const semNotificacoesNaTela = () => {
  expect(screen.queryByRole('region', { name: 'Notificações por e-mail' })).not.toBeInTheDocument();
  expect(screen.queryByText(/Notificaç/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/Envio desligado|Envio de E-mails/i)).not.toBeInTheDocument();
};

/** As notificações por e-mail estão PENDENTES (decisão da dona): nenhuma tela fala delas enquanto a chave está desligada. */
describe('notificações por e-mail desligadas: nada aparece nas telas', () => {
  it('Configurações não tem a parte "Notificações por e-mail" nem o link para as notificações guardadas', async () => {
    // as notificações ficariam na aba do Contato do Responsável pelo Buffet
    await abrirNoAdm('/adm/configuracoes?aba=contato-do-responsavel-pelo-buffet', criarRepositoriosLocais(localStorage));
    expect(await screen.findByRole('heading', { name: 'Contato do responsável pelo buffet' })).toBeInTheDocument();
    semNotificacoesNaTela();
    expect(screen.queryByRole('link', { name: 'Ver notificações guardadas' })).not.toBeInTheDocument();
  });

  it('a página /adm/configuracoes/notificacoes não existe: o endereço leva para os pedidos', async () => {
    await abrirNoAdm('/adm/configuracoes/notificacoes', criarRepositoriosLocais(localStorage));
    expect(await screen.findByRole('heading', { level: 1, name: /pedidos/i })).toBeInTheDocument();
    semNotificacoesNaTela();
  });

  it('o detalhe do pedido não tem a parte "Notificações por e-mail", mesmo depois de o pagamento ser confirmado', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const pedido = await pedidoDeLimao(repos, 1, { situacaoDoPagamento: 'Aguardando pagamento', situacaoDaEntrega: 'A preparar' });
    await repos.pedidos.salvar(comPagamento(pedido, 'Confirmado'));
    await abrirNoAdm(`/adm/pedidos/${pedido.id}`, repos);
    await waitFor(() => expect(screen.getAllByText(/Ana Souza Sigilosa/).length).toBeGreaterThan(0));
    semNotificacoesNaTela();
    expect(await repos.notificacoes.doPedido(pedido.id)).toEqual([]);
  });
});
