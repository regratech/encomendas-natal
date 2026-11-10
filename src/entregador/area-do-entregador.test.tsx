import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import type { PerfilDaEquipe } from '@/dominio/usuarios';
import type { NovoPedido } from '@/dominio/pedidos';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

type Usuario = ReturnType<typeof userEvent.setup>;
const SENHA = 'entrega1';

const pedidoDe = (contaId: string, nome: string): NovoPedido => ({
  contaId,
  itens: [
    { produtoId: 'beef-wellington', nome: 'Beef Wellington', modo: 'pessoas', quantidade: 8, precoAplicado: 123.45, valor: 987.6 },
    { produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 2, precoAplicado: 164.4, valor: 328.8 },
  ],
  subtotal: 1316.4,
  total: 1316.4,
  formaDePagamento: 'pix',
  comprovante: COMPROVANTE_DE_TESTE,
  situacaoDoPagamento: 'Confirmado',
  situacaoDaEntrega: 'Em transporte',
  dados: { nomeCompleto: nome, email: `${nome.split(' ')[0].toLowerCase()}@ex.com`, whatsapp: '(11) 98765-4321' },
  endereco: { cep: '01234-567', logradouro: 'Rua das Flores', numero: '10', complemento: 'Apto 22', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP', referencia: 'Ao Lado da Padaria' },
  entrega: { tipo: 'entrega' },
  horarioParaReceber: { periodo: 'personalizado', de: '13:00', ate: '15:00' },
  responsavelPeloRecebimento: { nome: 'Carlos Porteiro', contato: '(11) 97777-6666' },
});

const membro = (repos: Repositorios, nome: string, login: string, perfil: PerfilDaEquipe = 'entregador') =>
  repos.usuarios.salvar({ nome, contato: '(11) 91234-5678', login, perfil, senha: SENHA });

async function preparar() {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  const joao = await membro(repos, 'João Entregador', 'joao@equipe.com');
  const maria = await membro(repos, 'Maria Entregadora', 'maria@equipe.com');
  const doJoao = await repos.pedidos.criar(pedidoDe(conta.id, 'Ana Souza'));
  const daMaria = await repos.pedidos.criar(pedidoDe(conta.id, 'Bruno Lima'));
  await repos.pedidos.criar(pedidoDe(conta.id, 'Clara Dias'));
  await repos.pedidos.atribuirEntrega(doJoao.id, { modalidade: 'entregador', entregadorId: joao.id });
  await repos.pedidos.atribuirEntrega(daMaria.id, { modalidade: 'entregador', entregadorId: maria.id });
  return { repos, joao, maria, doJoao, daMaria };
}

async function entrar(u: Usuario, login: string, senha = SENHA) {
  await u.type(await screen.findByLabelText('E-mail'), login);
  await u.type(screen.getByLabelText('Senha'), senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('tela do entregador', () => {
  it('sem conta, /entregador leva à página única de entrar (fora do ADM); senha errada avisa', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/entregador', { repositorios: repos });
    expect(await screen.findByRole('heading', { name: 'Entrar', level: 1 })).toBeInTheDocument();
    expect(screen.queryByText('Administração')).toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
    await entrar(u, 'joao@equipe.com', 'errada');
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.');
    expect(screen.queryByRole('heading', { name: 'Minhas entregas' })).toBeNull();
  });

  it('o entregador vê as entregas dele em cartões compactos (número, quem recebe, bairro e horário) e a rota; sem valores, contatos nem outros clientes', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'JOAO@EQUIPE.COM');
    expect(await screen.findByRole('heading', { name: 'Minhas entregas', level: 1 })).toBeInTheDocument();
    const lista = within(screen.getByRole('list', { name: 'Entregas em transporte' }));
    expect(lista.getAllByRole('button')).toHaveLength(1);
    const cartao = within(lista.getByRole('button', { name: /^Abrir a comanda do pedido #5400/ }));
    expect(cartao.getByText('#5400')).toBeInTheDocument();
    // de quem recebe, só o nome: aqui, o responsável pelo recebimento
    expect(cartao.getByText('Carlos Porteiro')).toBeInTheDocument();
    expect(cartao.getByText('Rua das Flores, 10 · Centro')).toBeInTheDocument();
    expect(cartao.getByText('Das 13:00 às 15:00')).toBeInTheDocument();
    // a rota até o endereço, direto do cartão (o complemento fica fora da busca)
    const destino = encodeURIComponent('Rua das Flores, 10, Centro, São Paulo, SP, 01234-567');
    const rota = within(lista.getByRole('group', { name: 'Rota até o endereço do pedido #5400' }));
    expect(rota.getByRole('link', { name: 'Abrir no Google Maps' })).toHaveAttribute('href', `https://www.google.com/maps/dir/?api=1&destination=${destino}`);
    expect(rota.getByRole('link', { name: 'Abrir no Waze' })).toHaveAttribute('href', `https://waze.com/ul?q=${destino}&navigate=yes`);
    // o cartão é só o resumo: nada de contatos, itens ou ação
    expect(screen.queryByRole('link', { name: /Ligar para (Ana|Carlos)/ })).toBeNull();
    expect(screen.queryByText('Beef Wellington')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Marcar como entregue' })).toBeNull();
    const pagina = document.body.textContent ?? '';
    for (const proibido of ['R$', 'Bruno Lima', 'Clara Dias', 'Ana Souza', '98765-4321', '97777-6666', 'ana@ex.com']) expect(pagina, proibido).not.toContain(proibido);
  });

  it('tocar no cartão abre a comanda do entregador: tudo para entregar e nenhum valor; "Voltar" volta aos cartões', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    await repos.contatoDoBuffet.salvar({ nome: 'Regina', telefones: ['(11) 95555-4444'] });
    renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'joao@equipe.com');
    await u.click(await screen.findByRole('button', { name: /^Abrir a comanda do pedido #5400/ }));
    const comanda = within(await screen.findByRole('article', { name: 'Comanda do pedido #5400' }));
    expect(screen.getByRole('heading', { name: 'Comanda #5400', level: 1 })).toBeInTheDocument();
    // de quem recebe, só o nome (decisão da dona de 26/10/2026): nada de telefone, WhatsApp ou e-mail do cliente
    expect(comanda.getByText('Quem recebe')).toBeInTheDocument();
    expect(comanda.getByText('Carlos Porteiro')).toBeInTheDocument();
    expect(comanda.queryByText('Cliente')).toBeNull();
    expect(comanda.queryByText('Responsável pelo recebimento')).toBeNull();
    expect(comanda.queryByRole('link', { name: /Ana Souza|Carlos Porteiro/ })).toBeNull();
    // endereço completo, com complemento e ponto de referência, e a rota
    expect(comanda.getByText('Rua das Flores, 10, Apto 22')).toBeInTheDocument();
    expect(comanda.getByText('Centro · São Paulo/SP · CEP 01234-567')).toBeInTheDocument();
    expect(comanda.getByText('Ponto de referência: Ao Lado da Padaria')).toBeInTheDocument();
    expect(comanda.getByRole('link', { name: 'Abrir no Google Maps' })).toHaveAttribute('href', expect.stringContaining('https://www.google.com/maps/dir/?api=1&destination=Rua%20das%20Flores'));
    expect(comanda.getByRole('link', { name: 'Abrir no Waze' })).toHaveAttribute('href', expect.stringMatching(/^https:\/\/waze\.com\/ul\?q=Rua%20das%20Flores.*&navigate=yes$/));
    expect(comanda.getByText('Horário para receber o pedido')).toBeInTheDocument();
    expect(comanda.getByText('Das 13:00 às 15:00')).toBeInTheDocument();
    // itens e quantidades
    expect(comanda.getByText('Beef Wellington')).toBeInTheDocument();
    expect(comanda.getByText('8 pessoas')).toBeInTheDocument();
    expect(comanda.getByText('Torta Mousse de Alho Poró')).toBeInTheDocument();
    expect(comanda.getByText('2 unidades')).toBeInTheDocument();
    // o contato do buffet, para quando o cliente não for encontrado
    expect(comanda.getByText('Contato do responsável pelo buffet')).toBeInTheDocument();
    expect(comanda.getByRole('link', { name: 'Ligar para Regina' })).toHaveAttribute('href', 'tel:+5511955554444');
    // o pedido sem observação do cliente não mostra o campo
    expect(comanda.queryByText('Observação')).toBeNull();

    // o entregador nunca vê dinheiro: nenhum "R$", nenhum valor, nada do pagamento
    const pagina = document.body.textContent ?? '';
    expect(pagina).not.toContain('R$');
    for (const proibido of ['1.316', '987,6', '164,4', '123,45', 'PIX', 'Pagamento', 'Confirmado', 'Total', 'ana@ex.com', 'Ana Souza', '98765-4321', '97777-6666', 'Bruno Lima', 'Clara Dias', 'Comprovante', 'Administração'])
      expect(pagina, proibido).not.toContain(proibido);
    // a única ação é "Marcar como Entregue"; "Voltar" leva aos cartões
    expect(comanda.getAllByRole('button').map((b) => b.textContent)).toEqual(['Marcar como entregue']);
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    await u.click(screen.getByRole('link', { name: 'Voltar' }));
    expect(await screen.findByRole('heading', { name: 'Minhas entregas', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Comanda do pedido #5400' })).toBeNull();
    expect(screen.getByRole('button', { name: /^Abrir a comanda do pedido #5400/ })).toBeInTheDocument();
  });

  it('a observação que o cliente escreveu aparece na comanda do entregador (10/11/2026)', async () => {
    const u = userEvent.setup();
    const { repos, doJoao } = await preparar();
    await repos.pedidos.salvar({ ...(await repos.pedidos.obter(doJoao.id))!, observacoes: 'Portão azul.\nTocar o interfone 2x' });
    renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'joao@equipe.com');
    await u.click(await screen.findByRole('button', { name: /^Abrir a comanda do pedido #5400/ }));
    const comanda = within(await screen.findByRole('article', { name: 'Comanda do pedido #5400' }));
    expect(comanda.getByText('Observação')).toBeInTheDocument();
    expect(comanda.getByText(/Portão azul\./).textContent).toBe('Portão azul.\nTocar o interfone 2x');
  });

  it('o pedido atribuído que ainda não saiu (Pronto) não aparece; ao ficar Em transporte, aparece', async () => {
    const u = userEvent.setup();
    const { repos, doJoao } = await preparar();
    await repos.pedidos.salvar({ ...(await repos.pedidos.obter(doJoao.id))!, situacaoDaEntrega: 'Pronto' });
    const primeira = renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'joao@equipe.com');
    expect(await screen.findByText('Nenhuma entrega em transporte no momento.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pedido #5400/ })).toBeNull();
    primeira.unmount();
    await repos.pedidos.mudarEmLote({ ids: [doJoao.id], campo: 'situacaoDaEntrega', valor: 'Em transporte' });
    renderizarApp('/entregador', { repositorios: repos });
    expect(await screen.findByRole('button', { name: /^Abrir a comanda do pedido #5400/ })).toBeInTheDocument();
  });

  it('"Marcar como entregue" pede confirmação; cancelar não grava; confirmar grava quando e quem, volta aos cartões e o pedido vai para "Entregues"', async () => {
    const u = userEvent.setup();
    const { repos, joao, doJoao } = await preparar();
    renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'joao@equipe.com');
    await u.click(await screen.findByRole('button', { name: /^Abrir a comanda do pedido #5400/ }));
    await u.click(await screen.findByRole('button', { name: 'Marcar como entregue' }));
    let janela = await screen.findByRole('dialog', { name: 'Marcar o pedido #5400 como entregue?' });
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await repos.pedidos.obter(doJoao.id))?.situacaoDaEntrega).toBe('Em transporte');

    await u.click(screen.getByRole('button', { name: 'Marcar como entregue' }));
    janela = await screen.findByRole('dialog', { name: 'Marcar o pedido #5400 como entregue?' });
    await u.click(within(janela).getByRole('button', { name: 'Confirmar entrega' }));
    expect(await screen.findByText('Pedido #5400 marcado como entregue.')).toBeInTheDocument();
    const guardado = (await repos.pedidos.obter(doJoao.id))!;
    expect(guardado.situacaoDaEntrega).toBe('Entregue');
    expect(guardado.entregaConfirmada).toMatchObject({ porId: joao.id, porNome: 'João Entregador' });
    expect(Number.isNaN(new Date(guardado.entregaConfirmada!.em).getTime())).toBe(false);

    // de volta aos cartões: sai das entregas em transporte e aparece em "Entregues", sem endereço nem contato
    expect(await screen.findByText('Nenhuma entrega em transporte no momento.')).toBeInTheDocument();
    expect(screen.queryByRole('article')).toBeNull();
    const entregues = within(screen.getByRole('region', { name: 'Entregues' }));
    expect(entregues.getByText('#5400')).toBeInTheDocument();
    expect(entregues.getByText(/^Entregue em /)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Marcar como entregue' })).toBeNull();
    expect(screen.queryByText(/Rua das Flores/)).toBeNull();
    expect(screen.queryByRole('link', { name: /Ligar para|Abrir no/ })).toBeNull();
    expect(entregues.getByText(/Carlos Porteiro/)).toBeInTheDocument();
  });

  it('endereço incompleto (sem número): nada de rota, o aviso para falar com o buffet e o botão do contato', async () => {
    const u = userEvent.setup();
    const { repos, doJoao } = await preparar();
    const guardado = (await repos.pedidos.obter(doJoao.id))!;
    await repos.pedidos.salvar({ ...guardado, endereco: { ...guardado.endereco!, numero: '' } });
    await repos.contatoDoBuffet.salvar({ nome: 'Regina', telefones: ['(11) 95555-4444'] });
    renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'joao@equipe.com');
    const lista = within(await screen.findByRole('list', { name: 'Entregas em transporte' }));
    expect(lista.getByText('Endereço incompleto: fale com o buffet.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Abrir no/ })).toBeNull();
    await u.click(lista.getByRole('button', { name: 'Contato do buffet: endereço incompleto no pedido #5400' }));
    let contato = within(await screen.findByRole('dialog', { name: 'Contato do responsável pelo buffet' }));
    expect(contato.getByRole('link', { name: 'Ligar para Regina' })).toHaveAttribute('href', 'tel:+5511955554444');
    await u.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // na comanda também: o endereço que existe aparece, sem rota, com o aviso e o contato
    await u.click(lista.getByRole('button', { name: /^Abrir a comanda do pedido #5400/ }));
    const comanda = within(await screen.findByRole('article', { name: 'Comanda do pedido #5400' }));
    expect(comanda.getByText('Endereço incompleto: fale com o buffet.')).toBeInTheDocument();
    expect(comanda.queryByRole('link', { name: /Abrir no/ })).toBeNull();
    await u.click(comanda.getByRole('button', { name: 'Contato do buffet: endereço incompleto no pedido #5400' }));
    contato = within(await screen.findByRole('dialog', { name: 'Contato do responsável pelo buffet' }));
    expect(contato.getByText('Regina')).toBeInTheDocument();
  });

  it('se o pedido mudou de mãos enquanto a comanda estava aberta, o servidor recusa e a tela avisa; nada é gravado', async () => {
    const u = userEvent.setup();
    const { repos, maria, doJoao } = await preparar();
    renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'joao@equipe.com');
    await u.click(await screen.findByRole('button', { name: /^Abrir a comanda do pedido #5400/ }));
    await screen.findByRole('article', { name: 'Comanda do pedido #5400' });
    await repos.pedidos.atribuirEntrega(doJoao.id, { modalidade: 'entregador', entregadorId: maria.id });
    await u.click(screen.getByRole('button', { name: 'Marcar como entregue' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirmar entrega' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Este pedido não está atribuído a você.');
    expect(await repos.pedidos.obter(doJoao.id)).toMatchObject({ situacaoDaEntrega: 'Em transporte' });
    expect((await repos.pedidos.obter(doJoao.id))?.entregaConfirmada).toBeUndefined();
    // a lista é relida: o pedido some e a tela volta aos cartões
    await waitFor(() => expect(screen.queryByRole('article')).toBeNull());
    expect(screen.queryByRole('button', { name: /Pedido #5400/ })).toBeNull();
  });

  it('o "Contato" do topo (ao lado de Entregas) abre o responsável pelo buffet; sem configurar, avisa; a lista não tem mais o cartão do contato', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    const primeira = renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'joao@equipe.com');
    expect(screen.queryByRole('region', { name: 'Contato do responsável pelo buffet' })).toBeNull();
    await u.click(await screen.findByRole('button', { name: 'Contato do responsável pelo buffet' }));
    let contato = within(await screen.findByRole('dialog', { name: 'Contato do responsável pelo buffet' }));
    expect(contato.getByText('Contato não configurado. Peça ao administrador para cadastrar em Configurações.')).toBeInTheDocument();
    expect(contato.queryByRole('link')).toBeNull();
    primeira.unmount();

    await repos.contatoDoBuffet.salvar({ nome: 'Regina', telefones: ['(11) 95555-4444', '(11) 93333-2222'] });
    // a sessão continua neste aparelho
    const segunda = renderizarApp('/entregador', { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: 'Contato do responsável pelo buffet' }));
    contato = within(await screen.findByRole('dialog', { name: 'Contato do responsável pelo buffet' }));
    expect(contato.getByText('Regina')).toBeInTheDocument();
    // todos os telefones, cada um com Ligar e WhatsApp; o primeiro é o principal
    expect(contato.getByText('(11) 95555-4444')).toBeInTheDocument();
    expect(contato.getByText('Principal')).toBeInTheDocument();
    expect(contato.getByRole('link', { name: 'Ligar para Regina' })).toHaveAttribute('href', 'tel:+5511955554444');
    expect(contato.getByRole('link', { name: 'WhatsApp de Regina' })).toHaveAttribute('href', 'https://wa.me/5511955554444');
    expect(contato.getByText('(11) 93333-2222')).toBeInTheDocument();
    expect(contato.getByText('Reserva')).toBeInTheDocument();
    expect(contato.getByRole('link', { name: 'Ligar para Regina, reserva 1' })).toHaveAttribute('href', 'tel:+5511933332222');
    expect(contato.getByRole('link', { name: 'WhatsApp de Regina, reserva 1' })).toHaveAttribute('href', 'https://wa.me/5511933332222');
    segunda.unmount();

    // e na comanda também
    renderizarApp('/entregador', { repositorios: repos });
    await u.click(await screen.findByRole('button', { name: /^Abrir a comanda do pedido #5400/ }));
    const comanda = within(await screen.findByRole('article', { name: 'Comanda do pedido #5400' }));
    expect(comanda.getByRole('link', { name: 'Ligar para Regina, reserva 1' })).toHaveAttribute('href', 'tel:+5511933332222');
  });

  it('sem entregas, diz que não há nenhuma; "Sair" leva à página de entrar', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    await membro(repos, 'Zeca Novo', 'zeca@equipe.com');
    renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'zeca@equipe.com');
    expect(await screen.findByText('Nenhuma entrega em transporte no momento.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Abrir a Comanda/ })).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Sair' }));
    expect(await screen.findByRole('heading', { name: 'Entrar', level: 1 })).toBeInTheDocument();
    expect(localStorage.getItem('encomendas:sessao-equipe')).toBeNull();
  });

  it('conta desativada não entra; desativada com a tela aberta, perde o acesso ao recarregar', async () => {
    const u = userEvent.setup();
    const { repos, joao } = await preparar();
    const dados = { id: joao.id, nome: joao.nome, contato: joao.contato, login: joao.login, perfil: joao.perfil };
    const primeira = renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'joao@equipe.com');
    await screen.findByRole('button', { name: /^Abrir a comanda do pedido #5400/ });
    primeira.unmount();

    await repos.usuarios.salvar({ ...dados, ativo: false });
    renderizarApp('/entregador', { repositorios: repos });
    expect(await screen.findByRole('heading', { name: 'Entrar', level: 1 })).toBeInTheDocument();
    await entrar(u, 'joao@equipe.com');
    expect(await screen.findByRole('alert')).toHaveTextContent('Esta conta está desativada. Fale com o responsável pelo buffet.');
    expect(screen.queryByRole('article')).toBeNull();
  });
});

describe('rotas por perfil', () => {
  it('conta da cozinha não abre a tela do entregador: entrando por ela, vai para a tela da cozinha', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    await membro(repos, 'Rita Cozinha', 'rita@equipe.com', 'cozinha');
    renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'rita@equipe.com');
    expect(await screen.findByRole('heading', { name: 'Comandas', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Minhas entregas' })).toBeNull();
    expect(screen.queryByRole('article')).toBeNull();
  });

  it('o entregador que entra pelo ADM não vê nada do ADM: vai para a tela das entregas dele', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    for (const rota of ['/adm/pedidos', '/adm/usuarios', '/adm/equipe', '/adm/configuracoes/acessos', '/adm/cozinha', '/adm/configuracoes']) {
      const tela = renderizarApp(rota, { repositorios: repos });
      if (rota === '/adm/pedidos') {
        await u.type(await screen.findByLabelText('E-mail'), 'joao@equipe.com');
        await u.type(screen.getByLabelText('Senha'), SENHA);
        await u.click(screen.getByRole('button', { name: 'Entrar' }));
      }
      expect(await screen.findByRole('heading', { name: 'Minhas entregas', level: 1 })).toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: 'Áreas da administração' })).toBeNull();
      expect(screen.queryByText('Bruno Lima')).toBeNull();
      tela.unmount();
    }
  });

  it('a conta da cozinha que entra pelo ADM vai para a tela própria da cozinha (/cozinha), sem nada do ADM; Pedidos, Entregas, Usuários e Acessos e Configurações levam de volta a ela', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    await membro(repos, 'Rita Cozinha', 'rita@equipe.com', 'cozinha');
    for (const rota of ['/adm', '/adm/pedidos', '/adm/entregas', '/adm/usuarios', '/adm/equipe', '/adm/configuracoes/acessos', '/adm/relatorio', '/adm/configuracoes', '/adm/cozinha?aba=equipe']) {
      const tela = renderizarApp(rota, { repositorios: repos });
      if (rota === '/adm') {
        await u.type(await screen.findByLabelText('E-mail'), 'rita@equipe.com');
        await u.type(screen.getByLabelText('Senha'), SENHA);
        await u.click(screen.getByRole('button', { name: 'Entrar' }));
      }
      expect(await screen.findByRole('heading', { name: 'Comandas', level: 1 })).toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: 'Áreas da administração' })).toBeNull();
      for (const titulo of ['Todos os pedidos', 'Entregas', 'Acessos da equipe', 'Relatório', 'Configurações']) expect(screen.queryByRole('heading', { name: titulo, level: 1 })).toBeNull();
      expect(screen.queryByText('Ana Souza')).toBeNull();
      expect(document.body.textContent).not.toContain('R$');
      tela.unmount();
    }
  });

  it('o administrador entra e vê o menu inteiro, na ordem combinada; os endereços antigos /adm/equipe e /adm/usuarios levam a Configurações › Acessos da equipe', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/adm/equipe', { repositorios: repos });
    await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
    await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { name: 'Acessos da equipe', level: 1 })).toBeInTheDocument();
    const menu = within(screen.getAllByRole('navigation', { name: 'Áreas da administração' })[0]);
    expect(menu.queryByRole('link', { name: /Usuários/ })).toBeNull();
    expect(menu.getByRole('link', { name: 'Configurações' })).toHaveAttribute('aria-current', 'page');
    expect(menu.getAllByRole('button').map((b) => b.textContent)).toEqual(['Pedidos', 'Produção', 'Estoque', 'Cardápio']);
    expect(menu.getAllByRole('link').map((l) => l.textContent)).toEqual(['Nossos modelos', 'Relatório', 'Configurações']);
    cleanup();

    renderizarApp('/adm/usuarios', { repositorios: repos });
    expect(await screen.findByRole('heading', { name: 'Acessos da equipe', level: 1 })).toBeInTheDocument();
  });

  it('o administrador não tem conta de entregador: /entregador leva à página de entrar da área, nunca às entregas de alguém', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    const adm = renderizarApp('/adm/pedidos', { repositorios: repos });
    await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
    await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
    adm.unmount();
    renderizarApp('/entregador', { repositorios: repos });
    // as sessões de cada área convivem (16/10/2026): sem a conta do entregador, a área pede para entrar
    expect(await screen.findByRole('heading', { name: 'Entrar', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Minhas entregas' })).toBeNull();
    expect(screen.queryByRole('article')).toBeNull();
  });
});

describe('logo do buffet nas telas da equipe', () => {
  it('o logo enviado em Configurações aparece na tela do entregador e no acesso da equipe pelo ADM; a página de entrar do entregador tem a palavra no lugar do logo', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    const guardada = await repos.identidade.salvar({ conjunto: 'ocre', logo: `data:image/png;base64,${'A'.repeat(40)}` });
    const endereco = `/api/logo-do-buffet?v=${guardada.logo!.versao}`;
    const doBuffet = () => document.querySelectorAll(`img[data-logo-do-buffet][src="${endereco}"]`);

    // acesso do entregador (sem sessão): a página de entrar própria, com "ENTREGADOR" no lugar do logo (06/11/2026)
    const entregador = renderizarApp('/entregador', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Entrar', level: 1 });
    expect(screen.getAllByText('ENTREGADOR')).toHaveLength(2);
    expect(document.querySelector('[data-tela-de-acesso] img')).toBeNull();
    // depois de entrar, a tela das entregas com o logo do buffet
    await entrar(u, 'joao@equipe.com');
    await screen.findByRole('heading', { name: 'Minhas entregas', level: 1 });
    expect(within(screen.getAllByRole('banner')[0]).getByRole('img', { name: 'Logo do buffet' })).toHaveAttribute('src', endereco);
    entregador.unmount();

    // acesso da equipe pelo ADM (o mesmo formulário do administrador): no topo e acima do cartão
    localStorage.removeItem('encomendas:sessao-entregador');
    renderizarApp('/adm', { repositorios: repos });
    await screen.findByLabelText('E-mail');
    await waitFor(() => expect(doBuffet()).toHaveLength(2));
  });
});

describe('topo da tela do entregador', () => {
  it('fixo, com o nome do buffet de Configurações vindo do painel desta sessão; sem nome, fica o logo', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/entregador', { repositorios: repos });
    await entrar(u, 'joao@equipe.com');
    await screen.findByRole('heading', { name: 'Minhas entregas' });
    const topo = screen.getByRole('banner');
    expect(topo).toHaveClass('sticky');
    // sem nome configurado: o logo do sistema
    expect(within(topo).getByRole('img', { name: 'Regra 3' })).toBeInTheDocument();
    cleanup();

    await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), nomeOficial: 'Buffet da Dona' });
    renderizarApp('/entregador', { repositorios: repos });
    expect(await within(screen.getByRole('banner')).findByText('Buffet da Dona')).toBeInTheDocument();
    expect(within(screen.getByRole('banner')).getByText('Entregas')).toBeInTheDocument();
  });
});
