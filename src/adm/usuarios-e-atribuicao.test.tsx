import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import { MENSAGEM_CONTA_DESATIVADA } from '@/dominio/usuarios';
import type { NovoPedido, SituacaoDaEntrega } from '@/dominio/pedidos';
import { emTitulo } from '@/lib/titulo';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

type Usuario = ReturnType<typeof userEvent.setup>;

const novoPedido = (contaId: string, situacaoDaEntrega: SituacaoDaEntrega = 'Pronto', veiculoId?: string): NovoPedido => ({
  contaId,
  itens: [{ produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
  subtotal: 164.4,
  total: 164.4,
  formaDePagamento: 'pix',
  comprovante: COMPROVANTE_DE_TESTE,
  situacaoDoPagamento: 'Confirmado',
  situacaoDaEntrega,
  dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
  entrega: { tipo: 'entrega' },
  ...(veiculoId ? { veiculoId } : {}),
});

async function preparar(situacao: SituacaoDaEntrega = 'Pronto', veiculoId?: string) {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  const pedido = await repos.pedidos.criar(novoPedido(conta.id, situacao, veiculoId));
  const joao = await repos.usuarios.salvar({ nome: 'João Entregador', contato: '(11) 91234-5678', login: 'joao', perfil: 'entregador', senha: 'entrega1' });
  await repos.usuarios.salvar({ nome: 'Rita Cozinha', contato: '(11) 91234-0000', login: 'rita', perfil: 'cozinha', senha: 'cozinha1' });
  await repos.veiculos.salvar({ id: 'v1', nome: 'CG 160', placa: 'ABC1D23', motorista: 'Pedro', whatsappMotorista: '' });
  return { repos, conta, pedido, joao };
}

async function entrarNoAdm(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

const coluna = (nome: string) => screen.getByRole('region', { name: emTitulo(nome) });
const menu = () => within(screen.getAllByRole('navigation', { name: 'Áreas da Administração' })[0]);

describe('ADM: Configurações › Acessos da Equipe', () => {
  it('o menu não tem mais Usuários e Acessos: os acessos ficam em Configurações, por departamento (Cozinha e Entrega); o administrador cria o acesso da Entrega (com as regras do cadastro) e a pessoa já consegue entrar', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: 'Todos os Pedidos', level: 1 });
    expect(menu().queryByRole('link', { name: /Usuários/ })).toBeNull();
    await u.click(menu().getByRole('link', { name: 'Configurações' }));
    const secao = within(await screen.findByRole('region', { name: 'Acessos da Equipe' }));
    expect(secao.getByRole('heading', { name: 'Acessos da Equipe', level: 2 })).toBeInTheDocument();
    expect(secao.getAllByRole('term').map((t) => t.textContent)).toEqual(['Cozinha', 'Entrega']);
    await waitFor(() => expect(secao.getAllByRole('definition').map((d) => d.textContent)).toEqual(['Nenhum Acesso', 'Nenhum Acesso']));
    expect(secao.getByRole('link', { name: 'Gerenciar Acessos' })).toHaveAttribute('href', '/adm/configuracoes/acessos');
    await u.click(secao.getByRole('link', { name: 'Gerenciar Acessos' }));

    expect(await screen.findByRole('heading', { name: 'Acessos da Equipe', level: 1 })).toBeInTheDocument();
    expect(menu().getByRole('link', { name: 'Configurações' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Voltar' })).toHaveAttribute('href', '/adm/configuracoes');
    const cozinha = within(await screen.findByRole('region', { name: 'Cozinha' }));
    const entrega = within(screen.getByRole('region', { name: 'Entrega' }));
    expect(cozinha.getByText('Nenhum Acesso Neste Departamento Ainda.')).toBeInTheDocument();
    expect(entrega.getByText('Nenhum Acesso Neste Departamento Ainda.')).toBeInTheDocument();

    await u.click(entrega.getByRole('button', { name: 'Novo Acesso: Entrega' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Novo Acesso' }));
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(janela.getByText('Informe o Nome.')).toBeInTheDocument();
    expect(janela.getByText('Contato com DDD.')).toBeInTheDocument();
    expect(janela.getByText('Informe o E-mail ou o Nome de Usuário.')).toBeInTheDocument();
    expect(janela.getByText('Use pelo Menos 6 Caracteres.')).toBeInTheDocument();
    expect(await repos.usuarios.listar()).toEqual([]);

    await u.type(janela.getByLabelText('Nome'), 'João Entregador');
    await u.type(janela.getByLabelText('Contato'), '11912345678');
    expect(janela.getByLabelText('Contato')).toHaveValue('(11) 91234-5678');
    // o departamento já vem escolhido pelo botão usado; dá para trocar
    expect(within(janela.getByLabelText('Departamento')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Cozinha', 'Entrega']);
    expect(janela.getByLabelText('Departamento')).toHaveValue('entregador');
    await u.type(janela.getByLabelText('E-mail ou Usuário'), 'Joao@Equipe.com');
    await u.type(janela.getByLabelText('Senha'), 'entrega1');
    expect(janela.getByLabelText('Senha')).toHaveAttribute('type', 'password');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    const cartao = within(await entrega.findByRole('listitem', { name: 'João Entregador' }));
    expect(cozinha.queryByRole('listitem')).toBeNull();
    expect(cartao.getByText('(11) 91234-5678')).toBeInTheDocument();
    expect(cartao.getByText('joao@equipe.com')).toBeInTheDocument();
    expect(cartao.queryByText('Desativado')).toBeNull();
    // a senha não aparece em lugar nenhum da página
    expect(document.body.textContent).not.toContain('entrega1');
    expect(await repos.usuarios.entrar('joao@equipe.com', 'entrega1')).toMatchObject({ nome: 'João Entregador', perfil: 'entregador', ativo: true });

    // o acesso da Cozinha nasce no departamento dela
    await u.click(cozinha.getByRole('button', { name: 'Novo Acesso: Cozinha' }));
    const outra = within(await screen.findByRole('dialog', { name: 'Novo Acesso' }));
    expect(outra.getByLabelText('Departamento')).toHaveValue('cozinha');
    await u.type(outra.getByLabelText('Nome'), 'Rita da Cozinha');
    await u.type(outra.getByLabelText('Contato'), '11912345679');
    await u.type(outra.getByLabelText('E-mail ou Usuário'), 'rita@equipe.com');
    await u.type(outra.getByLabelText('Senha'), 'cozinha1');
    await u.click(outra.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await cozinha.findByRole('listitem', { name: 'Rita da Cozinha' })).toBeInTheDocument();
    expect(entrega.getAllByRole('listitem')).toHaveLength(1);
    expect(await repos.usuarios.entrar('rita@equipe.com', 'cozinha1')).toMatchObject({ perfil: 'cozinha', ativo: true });
  });

  it('edita (senha em branco continua a mesma), redefine a senha, desativa com confirmação e reativa', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/adm/configuracoes/acessos', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Editar João Entregador' }));
    let janela = within(await screen.findByRole('dialog', { name: 'Editar Acesso' }));
    expect(janela.getByLabelText('E-mail ou Usuário')).toHaveValue('joao');
    expect(janela.getByLabelText('Nova Senha')).toHaveValue('');
    // login de outra pessoa não serve
    await u.clear(janela.getByLabelText('E-mail ou Usuário'));
    await u.type(janela.getByLabelText('E-mail ou Usuário'), 'RITA');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(janela.getByText('Já Existe um Usuário com Esse E-mail ou Nome de Usuário.')).toBeInTheDocument();
    await u.clear(janela.getByLabelText('E-mail ou Usuário'));
    await u.type(janela.getByLabelText('E-mail ou Usuário'), 'joao');
    await u.clear(janela.getByLabelText('Nome'));
    await u.type(janela.getByLabelText('Nome'), 'João da Moto');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByRole('listitem', { name: 'João da Moto' })).toBeInTheDocument();
    await repos.usuarios.entrar('joao', 'entrega1');

    await u.click(screen.getByRole('button', { name: 'Redefinir Senha de João da Moto' }));
    janela = within(await screen.findByRole('dialog', { name: 'Editar Acesso' }));
    await u.type(janela.getByLabelText('Nova Senha'), 'outrasenha');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await expect(repos.usuarios.entrar('joao', 'entrega1')).rejects.toThrow();
    await repos.usuarios.entrar('joao', 'outrasenha');

    await u.click(screen.getByRole('button', { name: 'Desativar João da Moto' }));
    const confirmar = within(await screen.findByRole('dialog', { name: 'Desativar João da Moto?' }));
    await u.click(confirmar.getByRole('button', { name: 'Desativar' }));
    expect(await within(screen.getByRole('listitem', { name: 'João da Moto' })).findByText('Desativado')).toBeInTheDocument();
    await expect(repos.usuarios.entrar('joao', 'outrasenha')).rejects.toThrow(MENSAGEM_CONTA_DESATIVADA);

    await u.click(screen.getByRole('button', { name: 'Reativar João da Moto' }));
    await waitFor(() => expect(within(screen.getByRole('listitem', { name: 'João da Moto' })).queryByText('Desativado')).toBeNull());
    await repos.usuarios.entrar('joao', 'outrasenha');
  });
});

describe('ADM: quem leva a entrega', () => {
  it('em Entregas, o cartão abre "Quem Leva a Entrega?": entregador particular aparece no cartão, fica guardado e some o seletor de veículo', async () => {
    const u = userEvent.setup();
    const { repos, pedido, joao } = await preparar();
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    const botao = await screen.findByRole('button', { name: 'Quem Leva o Pedido #5400' });
    expect(botao).toHaveTextContent('Atribuir Entrega');
    expect(screen.getByLabelText('Veículo do Pedido #5400')).toBeInTheDocument();
    await u.click(botao);
    const janela = within(await screen.findByRole('dialog', { name: 'Quem Leva a Entrega?' }));
    expect(within(janela.getByLabelText('Modalidade')).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Sem Atribuição',
      'Entregador Particular',
      'Serviço de Entrega por Aplicativo',
      'Carro do Próprio Buffet',
      'Moto do Próprio Buffet',
    ]);
    await u.selectOptions(janela.getByLabelText('Modalidade'), 'Entregador Particular');
    // só contas de entregador (a cozinha não entra na lista)
    expect(within(janela.getByLabelText('Entregador')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Escolha o Entregador', 'João Entregador']);
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(janela.getByRole('alert')).toHaveTextContent('Escolha o Entregador');
    await u.selectOptions(janela.getByLabelText('Entregador'), 'João Entregador');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await waitFor(() => expect(screen.getByRole('button', { name: 'Quem Leva o Pedido #5400' })).toHaveTextContent('Entregador Particular · João Entregador'));
    expect(screen.queryByLabelText('Veículo do Pedido #5400')).toBeNull();
    expect((await repos.pedidos.obter(pedido.id))?.atribuicao).toEqual({ modalidade: 'entregador', entregadorId: joao.id });
    // ainda Pronto: não aparece para o entregador; só Em Transporte aparece
    expect((await repos.entregador.painel(joao.id)).entregas).toEqual([]);

    // com entregador particular, "Em Transporte" não pergunta o veículo
    await u.click(within(coluna('Pronto')).getByRole('button', { name: 'Avançar para em Transporte' }));
    await waitFor(async () => expect((await repos.pedidos.obter(pedido.id))?.situacaoDaEntrega).toBe('Em transporte'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((await repos.entregador.painel(joao.id)).entregas.map((e) => e.id)).toEqual([pedido.id]);
  });

  it('aplicativo guarda o nome (da lista ou escrito) e as observações; carro e moto usam o cadastro de veículos; "Sem Atribuição" tira', async () => {
    const u = userEvent.setup();
    const { repos, pedido, joao } = await preparar();
    await repos.pedidos.atribuirEntrega(pedido.id, { modalidade: 'entregador', entregadorId: joao.id });
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    const abrir = async () => {
      await u.click(await screen.findByRole('button', { name: 'Quem Leva o Pedido #5400' }));
      return within(await screen.findByRole('dialog', { name: 'Quem Leva a Entrega?' }));
    };
    const salvar = async (janela: ReturnType<typeof within>) => {
      await u.click(janela.getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    };
    const noCartao = (texto: string) => waitFor(() => expect(screen.getByRole('button', { name: 'Quem Leva o Pedido #5400' })).toHaveTextContent(texto));

    let janela = await abrir();
    // a janela abre com o que o pedido já tem
    expect(janela.getByLabelText('Modalidade')).toHaveValue('entregador');
    expect(janela.getByLabelText('Entregador')).toHaveValue(joao.id);
    await u.selectOptions(janela.getByLabelText('Modalidade'), 'Serviço de Entrega por Aplicativo');
    expect(within(janela.getByLabelText('Aplicativo')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Uber', '99', 'Outro']);
    await u.selectOptions(janela.getByLabelText('Aplicativo'), '99');
    await u.type(janela.getByLabelText('Observações'), 'Código ABC123, Motorista Zé');
    await salvar(janela);
    await noCartao('Aplicativo · 99 · Código ABC123, Motorista Zé');
    expect((await repos.pedidos.obter(pedido.id))?.atribuicao).toEqual({ modalidade: 'aplicativo', aplicativo: '99', observacoes: 'Código ABC123, Motorista Zé' });
    // reatribuído: saiu do acesso do entregador
    expect((await repos.entregador.painel(joao.id)).entregas).toEqual([]);

    janela = await abrir();
    await u.selectOptions(janela.getByLabelText('Aplicativo'), 'Outro');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(janela.getByRole('alert')).toHaveTextContent('Informe o Nome do Aplicativo.');
    await u.type(janela.getByLabelText('Nome do Aplicativo'), 'Lalamove');
    await u.clear(janela.getByLabelText('Observações'));
    await salvar(janela);
    await noCartao('Aplicativo · Lalamove');
    expect((await repos.pedidos.obter(pedido.id))?.atribuicao).toEqual({ modalidade: 'aplicativo', aplicativo: 'Lalamove' });

    janela = await abrir();
    expect(janela.getByLabelText('Aplicativo')).toHaveValue('Outro');
    expect(janela.getByLabelText('Nome do Aplicativo')).toHaveValue('Lalamove');
    await u.selectOptions(janela.getByLabelText('Modalidade'), 'Moto do Próprio Buffet');
    expect(within(janela.getByLabelText('Veículo')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Sem Veículo', 'CG 160 · ABC1D23 · Pedro']);
    await u.selectOptions(janela.getByLabelText('Veículo'), 'v1');
    await salvar(janela);
    await noCartao('Moto do Próprio Buffet · CG 160 · ABC1D23');
    expect(await repos.pedidos.obter(pedido.id)).toMatchObject({ atribuicao: { modalidade: 'moto' }, veiculoId: 'v1' });
    // no carro e na moto, o seletor de veículo do cartão continua valendo
    expect(await screen.findByLabelText('Veículo do Pedido #5400')).toHaveValue('v1');

    janela = await abrir();
    await u.selectOptions(janela.getByLabelText('Modalidade'), 'Carro do Próprio Buffet');
    await u.selectOptions(janela.getByLabelText('Veículo'), 'Sem Veículo');
    await salvar(janela);
    await noCartao('Carro do Próprio Buffet');
    expect((await repos.pedidos.obter(pedido.id))?.veiculoId).toBeUndefined();

    janela = await abrir();
    await u.selectOptions(janela.getByLabelText('Modalidade'), 'Sem Atribuição');
    await salvar(janela);
    await noCartao('Atribuir Entrega');
    expect((await repos.pedidos.obter(pedido.id))?.atribuicao).toBeUndefined();
  });

  it('cancelar a janela não muda nada', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar();
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Quem Leva o Pedido #5400' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Quem Leva a Entrega?' }));
    await u.selectOptions(janela.getByLabelText('Modalidade'), 'Carro do Próprio Buffet');
    await u.click(janela.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await repos.pedidos.obter(pedido.id))?.atribuicao).toBeUndefined();
  });

  it('no detalhe do pedido e na comanda aparece quem leva; dá para atribuir pelo detalhe; a entrega feita mostra quando e quem', async () => {
    const u = userEvent.setup();
    const { repos, pedido, joao } = await preparar();
    const detalhe = renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByText('Quem Leva')).toBeInTheDocument();
    expect(screen.getByText('Sem Atribuição')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Atribuir Entrega' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Quem Leva a Entrega?' }));
    await u.selectOptions(janela.getByLabelText('Modalidade'), 'Entregador Particular');
    await u.selectOptions(janela.getByLabelText('Entregador'), 'João Entregador');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Entregador Particular · João Entregador')).toBeInTheDocument();
    // com entregador particular, "Em Transporte" grava direto, sem perguntar o veículo
    await u.selectOptions(screen.getByLabelText('Situação da Entrega'), 'Em Transporte');
    await waitFor(async () => expect((await repos.pedidos.obter(pedido.id))?.situacaoDaEntrega).toBe('Em transporte'));
    expect(screen.queryByRole('dialog', { name: 'Qual Veículo Leva?' })).toBeNull();
    expect((await repos.pedidos.obter(pedido.id))?.atribuicao).toEqual({ modalidade: 'entregador', entregadorId: joao.id });
    detalhe.unmount();

    const comanda = renderizarApp(`/adm/pedidos/${pedido.id}/comanda`, { repositorios: repos });
    const folha = within(await screen.findByRole('article', { name: 'Comanda' }));
    expect(folha.getByText('Quem Leva')).toBeInTheDocument();
    expect(await folha.findByText('Entregador Particular · João Entregador')).toBeInTheDocument();
    expect(folha.queryByText('Veículo')).toBeNull();
    comanda.unmount();

    await repos.entregador.marcarComoEntregue(joao.id, pedido.id);
    renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    expect(await screen.findByText((_, el) => el?.tagName === 'P' && /^Entregue em \d.+ por João Entregador\.$/.test(el.textContent ?? ''))).toBeInTheDocument();
    expect(screen.getByLabelText('Situação da Entrega')).toHaveValue('Entregue');
  });

  it('pedido antigo, só com veículo: o cartão, o detalhe e a comanda continuam mostrando o veículo como antes', async () => {
    const u = userEvent.setup();
    const { repos, pedido } = await preparar('Em transporte', 'v1');
    const quadro = renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByLabelText('Veículo do Pedido #5400')).toHaveValue('v1');
    expect(screen.getByRole('button', { name: 'Quem Leva o Pedido #5400' })).toHaveTextContent('Atribuir Entrega');
    quadro.unmount();

    const detalhe = renderizarApp(`/adm/pedidos/${pedido.id}`, { repositorios: repos });
    expect(await screen.findByText('CG 160 · ABC1D23')).toBeInTheDocument();
    expect(screen.getByText('Sem Atribuição')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trocar Veículo' })).toBeInTheDocument();
    detalhe.unmount();

    renderizarApp(`/adm/pedidos/${pedido.id}/comanda`, { repositorios: repos });
    const folha = within(await screen.findByRole('article', { name: 'Comanda' }));
    expect(await folha.findByText('CG 160 · ABC1D23')).toBeInTheDocument();
    expect(folha.getByText('Veículo')).toBeInTheDocument();
    expect(folha.queryByText('Quem Leva')).toBeNull();
  });
});

describe('ADM: Configurações, Contato do Responsável pelo Buffet', () => {
  async function abrir(repos = criarRepositoriosLocais(localStorage)) {
    const u = userEvent.setup();
    renderizarApp('/adm/configuracoes', { repositorios: repos });
    await entrarNoAdm(u);
    const parte = within(await screen.findByRole('form', { name: 'Contato do Responsável pelo Buffet' }));
    await waitFor(() => expect(parte.getByLabelText('Nome do Responsável')).toBeEnabled());
    return { u, repos, parte };
  }

  it('começa vazio; pede nome e telefone com DDD; salva à parte, sem mexer na chave PIX; dá para apagar', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.configuracao.salvar({ chavePix: 'chave-123', whatsapp: '(11) 90000-0000' });
    const { u, parte } = await abrir(repos);
    expect(parte.getByLabelText('Nome do Responsável')).toHaveValue('');
    expect(parte.getByLabelText('Telefone Principal')).toHaveValue('');
    // um telefone só: nada para remover
    expect(parte.queryByRole('button', { name: /^Remover/ })).toBeNull();

    await u.type(parte.getByLabelText('Telefone Principal'), '1195555');
    await u.click(parte.getByRole('button', { name: 'Salvar Contato' }));
    expect(parte.getByText('Informe o Nome.')).toBeInTheDocument();
    expect(parte.getByText('Telefone com DDD.')).toBeInTheDocument();
    expect(await repos.contatoDoBuffet.obter()).toBeNull();

    await u.type(parte.getByLabelText('Nome do Responsável'), 'Regina');
    await u.type(parte.getByLabelText('Telefone Principal'), '4444');
    expect(parte.getByLabelText('Telefone Principal')).toHaveValue('(11) 95555-4444');
    await u.click(parte.getByRole('button', { name: 'Salvar Contato' }));
    expect(await parte.findByText('Contato Salvo')).toBeInTheDocument();
    expect(await repos.contatoDoBuffet.obter()).toEqual({ nome: 'Regina', telefones: ['(11) 95555-4444'] });
    expect(await repos.configuracao.obter()).toMatchObject({ chavePix: 'chave-123', whatsapp: '(11) 90000-0000' });
    expect(screen.getByLabelText('Chave PIX')).toHaveValue('chave-123');

    await u.clear(parte.getByLabelText('Nome do Responsável'));
    await u.clear(parte.getByLabelText('Telefone Principal'));
    await u.click(parte.getByRole('button', { name: 'Salvar Contato' }));
    await waitFor(async () => expect(await repos.contatoDoBuffet.obter()).toBeNull());
  });

  it('aceita mais de um telefone: o primeiro é o Principal e os outros, Reserva; adicionar, remover e a ordem ficam guardados', async () => {
    const { u, repos, parte } = await abrir();
    await u.type(parte.getByLabelText('Nome do Responsável'), 'Regina');
    await u.type(parte.getByLabelText('Telefone Principal'), '11955554444');
    await u.click(parte.getByRole('button', { name: 'Adicionar Telefone' }));
    // o telefone novo tem a mesma máscara
    await u.type(parte.getByLabelText('Telefone Reserva 1'), '11933332222');
    expect(parte.getByLabelText('Telefone Reserva 1')).toHaveValue('(11) 93333-2222');
    await u.click(parte.getByRole('button', { name: 'Adicionar Telefone' }));
    await u.type(parte.getByLabelText('Telefone Reserva 2'), '1131112222');
    // um reserva incompleto não salva
    await u.clear(parte.getByLabelText('Telefone Reserva 1'));
    await u.type(parte.getByLabelText('Telefone Reserva 1'), '1193');
    await u.click(parte.getByRole('button', { name: 'Salvar Contato' }));
    expect(parte.getByText('Telefone com DDD.')).toBeInTheDocument();
    expect(await repos.contatoDoBuffet.obter()).toBeNull();
    await u.type(parte.getByLabelText('Telefone Reserva 1'), '3332222');
    await u.click(parte.getByRole('button', { name: 'Salvar Contato' }));
    expect(await parte.findByText('Contato Salvo')).toBeInTheDocument();
    expect(await repos.contatoDoBuffet.obter()).toEqual({ nome: 'Regina', telefones: ['(11) 95555-4444', '(11) 93333-2222', '(11) 3111-2222'] });

    // remover o primeiro reserva: o segundo sobe
    await u.click(parte.getByRole('button', { name: 'Remover o Telefone Reserva 1' }));
    expect(parte.getByLabelText('Telefone Reserva 1')).toHaveValue('(11) 3111-2222');
    expect(parte.queryByLabelText('Telefone Reserva 2')).toBeNull();
    // um reserva em branco não conta
    await u.click(parte.getByRole('button', { name: 'Adicionar Telefone' }));
    await u.click(parte.getByRole('button', { name: 'Salvar Contato' }));
    await waitFor(async () => expect(await repos.contatoDoBuffet.obter()).toEqual({ nome: 'Regina', telefones: ['(11) 95555-4444', '(11) 3111-2222'] }));
  });

  it('o contato antigo, com um telefone só, aparece como o Telefone Principal', async () => {
    localStorage.setItem('encomendas:contato-do-buffet', JSON.stringify({ nome: 'Regina', telefone: '(11) 95555-4444' }));
    const { parte } = await abrir();
    await waitFor(() => expect(parte.getByLabelText('Nome do Responsável')).toHaveValue('Regina'));
    expect(parte.getByLabelText('Telefone Principal')).toHaveValue('(11) 95555-4444');
    expect(parte.queryByLabelText('Telefone Reserva 1')).toBeNull();
  });
});
