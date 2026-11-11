import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { comPagamento, type NovoPedido } from '@/dominio/pedidos';
import { renderizarApp } from '../../testes/renderizar';

// a parte que está dormindo (pendente por decisão da dona) é testada com a chave ligada só aqui dentro
vi.mock('@/dominio/notificacoes', async (original) => ({ ...(await original<typeof import('@/dominio/notificacoes')>()), NOTIFICACOES_POR_EMAIL_LIGADAS: true }));

const novo: NovoPedido = {
  contaId: 'c1',
  itens: [{ produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
  subtotal: 164.4,
  total: 164.4,
  formaDePagamento: 'a-combinar',
  situacaoDoPagamento: 'Aguardando pagamento',
  situacaoDaEntrega: 'A preparar',
  dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
  entrega: { tipo: 'entrega' },
  horarioParaReceber: { periodo: 'manha' },
};

async function abrirNoAdm(rota: string, repos: Repositorios) {
  const u = userEvent.setup();
  renderizarApp(rota, { repositorios: repos });
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  return u;
}

describe('Configurações › Informações da loja (03/11/2026: sem a seção das notificações por e-mail)', () => {
  it('a seção das notificações por e-mail não aparece mais em Configurações', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await abrirNoAdm('/adm/configuracoes?aba=contato-do-responsavel-pelo-buffet', repos);
    expect(await screen.findByRole('heading', { name: /contato do responsável pela loja/i })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Notificações por e-mail' })).toBeNull();
  });

  it('a página das notificações guardadas, sem nenhuma, diz isso', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await abrirNoAdm('/adm/configuracoes/notificacoes', repos);
    expect(await screen.findByRole('heading', { name: 'Notificações por e-mail', level: 1 })).toBeInTheDocument();
    expect(await screen.findByText('Nenhuma notificação registrada. As notificações aparecem aqui quando um pedido muda de situação.')).toBeInTheDocument();
    expect(screen.getByText('O envio de e-mails está desligado.')).toBeInTheDocument();
  });
});

describe('página das notificações guardadas', () => {
  it('lista o pedido, o aviso, a data e a situação (pendente, com o motivo) e abre a prévia da mensagem', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const a = await repos.pedidos.criar({ ...novo });
    const b = await repos.pedidos.criar({ ...novo, dados: { ...novo.dados, nomeCompleto: 'Bruno Dias', email: 'bruno@ex.com' } });
    await repos.pedidos.mudarEmLote({ ids: [a.id, b.id], campo: 'situacaoDoPagamento', valor: 'Confirmado' });
    await repos.pedidos.mudarEmLote({ ids: [b.id], campo: 'situacaoDaEntrega', valor: 'Em transporte' });
    const [maisNova] = await repos.notificacoes.listar();
    const u = await abrirNoAdm('/adm/configuracoes/notificacoes', repos);

    const lista = await screen.findByRole('region', { name: 'Notificações guardadas' });
    const linhas = within(lista).getAllByRole('listitem');
    expect(linhas).toHaveLength(3);
    // a mais nova primeiro
    const primeira = within(linhas[0]);
    expect(primeira.getByRole('link', { name: '#5401' })).toHaveAttribute('href', `/adm/pedidos/${b.id}`);
    expect(primeira.getByText('Em transporte')).toBeInTheDocument();
    expect(primeira.getByText('Bruno Dias')).toBeInTheDocument();
    expect(primeira.getByText(new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(maisNova.criadaEm)))).toBeInTheDocument();
    expect(primeira.getByText('Pendente')).toBeInTheDocument();
    expect(primeira.getByText('Serviço de e-mail não configurado')).toBeInTheDocument();
    expect(within(lista).getAllByText('Pagamento confirmado')).toHaveLength(2);
    expect(within(lista).queryByText('Enviado')).toBeNull();
    expect(within(lista).queryByText('Falhou')).toBeNull();

    await u.click(primeira.getByRole('button', { name: 'Ver mensagem: Em transporte, pedido #5401' }));
    const janela = await screen.findByRole('dialog', { name: 'Mensagem do e-mail' });
    expect(within(janela).getByText('Esta mensagem não foi enviada. Ela está só guardada no sistema.')).toBeInTheDocument();
    expect(within(janela).getByText('Bruno Dias · bruno@ex.com')).toBeInTheDocument();
    expect(within(janela).getByText('Pedido #5401: em transporte')).toBeInTheDocument();
    const texto = within(janela).getByText(/Seu pedido #5401 está em transporte\./);
    expect(texto.textContent).toBe(maisNova.texto);
    expect(texto.textContent).toContain('Olá, Bruno Dias.');
    expect(texto.textContent).toContain('Entrega em:\nRua A, 10');
    expect(texto.textContent).toContain('Preferência de horário informada: Manhã');
    expect(texto.textContent).toContain('Seu pedido:\n');

    await u.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('link', { name: 'Voltar' })).toHaveAttribute('href', '/adm/configuracoes');
  });
});

describe('detalhe do pedido (ADM): notificações do pedido', () => {
  it('mostra as notificações guardadas para o pedido, e a nova aparece ao trocar a situação na tela', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const pedido = await repos.pedidos.criar({ ...novo });
    const outro = await repos.pedidos.criar({ ...novo });
    await repos.pedidos.salvar(comPagamento(outro, 'Confirmado')); // de outro pedido: não aparece aqui
    const u = await abrirNoAdm(`/adm/pedidos/${pedido.id}`, repos);

    const secao = await screen.findByRole('region', { name: 'Notificações por e-mail' });
    expect(await within(secao).findByText('Nenhuma notificação guardada para este pedido.')).toBeInTheDocument();

    await u.selectOptions(screen.getByLabelText('Situação do pagamento'), 'Confirmado');
    expect(await within(secao).findByText('Pagamento confirmado')).toBeInTheDocument();
    expect(within(secao).getAllByRole('listitem')).toHaveLength(1);
    expect(within(secao).getByText('Pendente')).toBeInTheDocument();
    expect(within(secao).getByText('Serviço de e-mail não configurado')).toBeInTheDocument();
    // dentro do pedido, a linha não repete o número nem o cliente
    expect(within(secao).queryByRole('link', { name: '#5400' })).toBeNull();

    // trocar de novo para a mesma situação (ida e volta) não cria outra
    await u.selectOptions(screen.getByLabelText('Situação do pagamento'), 'Em análise');
    await waitFor(async () => expect((await repos.pedidos.obter(pedido.id))?.situacaoDoPagamento).toBe('Em análise'));
    await u.selectOptions(screen.getByLabelText('Situação do pagamento'), 'Confirmado');
    await waitFor(async () => expect((await repos.pedidos.obter(pedido.id))?.situacaoDoPagamento).toBe('Confirmado'));
    await u.selectOptions(screen.getByLabelText('Situação da entrega'), 'Entregue');
    expect(await within(secao).findByText('Entregue')).toBeInTheDocument();
    expect(within(secao).getAllByRole('listitem')).toHaveLength(2);
    expect((await repos.notificacoes.doPedido(pedido.id)).map((n) => n.evento)).toEqual(['entregue', 'pagamento-confirmado']);

    await u.click(within(secao).getByRole('button', { name: 'Ver mensagem: Pagamento confirmado' }));
    const janela = await screen.findByRole('dialog', { name: 'Mensagem do e-mail' });
    expect(within(janela).getByText('Pedido #5400: pagamento confirmado')).toBeInTheDocument();
    expect(within(janela).getByText(/O pagamento do seu pedido #5400 foi confirmado\. O pedido entrou em preparação\./)).toBeInTheDocument();
  });
});
