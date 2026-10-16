import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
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
  const joao = await repos.usuarios.salvar({ nome: 'João Entregador', contato: '(11) 91234-5678', login: 'joao@equipe.com', perfil: 'entregador', senha: 'entrega1' });
  await repos.usuarios.salvar({ nome: 'Rita Cozinha', contato: '(11) 91234-0000', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha1' });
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
  it('o menu não tem Usuários: os acessos ficam em Configurações, por departamento; um "Novo Acesso" só, que pergunta o tipo e cria a conta da Cozinha', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: 'Todos os Pedidos', level: 1 });
    expect(menu().queryByRole('link', { name: /Usuários/ })).toBeNull();
    await u.click(menu().getByRole('link', { name: 'Configurações' }));
    // os acessos ficam na aba deles
    await u.click(await screen.findByRole('tab', { name: 'Acessos da equipe' }));
    const secao = within(await screen.findByRole('region', { name: 'Acessos da Equipe' }));
    expect(secao.getByRole('heading', { name: 'Acessos da Equipe', level: 2 })).toBeInTheDocument();
    // sem a frase de explicação (pedido da dona de 16/10/2026)
    expect(secao.queryByText(/Os Responsáveis por Cada Departamento/)).toBeNull();
    expect(secao.getByRole('heading', { name: 'Acessos da Equipe', level: 2 }).nextElementSibling).toBeNull();
    expect(secao.getAllByRole('term').map((t) => t.textContent)).toEqual(['Cozinha', 'Entrega']);
    await waitFor(() => expect(secao.getAllByRole('definition').map((d) => d.textContent)).toEqual(['Nenhum Acesso', 'Nenhum Acesso']));
    expect(secao.getByRole('link', { name: 'Gerenciar Acessos' })).toHaveAttribute('href', '/adm/configuracoes/acessos');
    await u.click(secao.getByRole('link', { name: 'Gerenciar Acessos' }));

    expect(await screen.findByRole('heading', { name: 'Acessos da Equipe', level: 1 })).toBeInTheDocument();
    expect(screen.queryByText(/Os Responsáveis por Cada Departamento/)).toBeNull();
    expect(menu().getByRole('link', { name: 'Configurações' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Voltar' })).toHaveAttribute('href', '/adm/configuracoes');
    const cozinha = within(await screen.findByRole('region', { name: 'Cozinha' }));
    const entrega = within(screen.getByRole('region', { name: 'Entrega' }));
    expect(cozinha.getByText('Nenhum Acesso Neste Departamento Ainda.')).toBeInTheDocument();
    // a Entrega é o cadastro dos entregadores (os dados e o acesso de cada um), que saiu de Entregas em 14/10/2026
    expect(await entrega.findByText('Nenhum Entregador Ainda.')).toBeInTheDocument();
    // um botão só (rodada 5): sem "Novo Entregador" nem um "Novo Acesso" por departamento
    expect(screen.queryByRole('button', { name: 'Novo Entregador' })).toBeNull();
    expect(screen.getAllByRole('button', { name: /Novo Acesso/ })).toHaveLength(1);

    await u.click(screen.getByRole('button', { name: 'Novo Acesso' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Novo Acesso' }));
    // primeiro o tipo; nenhum campo antes de escolher
    expect(janela.getByRole('group', { name: 'Que Tipo de Acesso?' })).toBeInTheDocument();
    expect(janela.queryByLabelText('Nome')).toBeNull();
    await u.click(janela.getByRole('button', { name: /^Cozinha/ }));
    // só os campos da conta da Cozinha (nada de telefones nem veículo do entregador)
    expect(janela.queryByLabelText('Telefone Principal')).toBeNull();
    expect(janela.queryByLabelText('Veículo de Costume')).toBeNull();
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(janela.getByText('Informe o Nome.')).toBeInTheDocument();
    expect(janela.getByText('Contato com DDD.')).toBeInTheDocument();
    expect(janela.getByText('Informe o E-mail.')).toBeInTheDocument();
    expect(janela.getByText('Use pelo Menos 6 Caracteres.')).toBeInTheDocument();
    expect(janela.queryByLabelText('Departamento')).toBeNull();
    expect(await repos.usuarios.listar()).toEqual([]);

    await u.type(janela.getByLabelText('Nome'), 'Rita da Cozinha');
    await u.type(janela.getByLabelText('Contato'), '11912345679');
    expect(janela.getByLabelText('Contato')).toHaveValue('(11) 91234-5679');
    // o acesso é o e-mail (nome de usuário não serve mais)
    await u.type(janela.getByLabelText('E-mail'), 'rita');
    await u.type(janela.getByLabelText('Senha'), 'cozinha1');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(janela.getByText('Informe um E-mail Válido.')).toBeInTheDocument();
    await u.clear(janela.getByLabelText('E-mail'));
    await u.type(janela.getByLabelText('E-mail'), 'Rita@Equipe.com');
    expect(janela.getByLabelText('Senha')).toHaveAttribute('type', 'password');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    const cartao = within(await cozinha.findByRole('listitem', { name: 'Rita da Cozinha' }));
    expect(entrega.queryByRole('listitem')).toBeNull();
    expect(cartao.getByText('(11) 91234-5679')).toBeInTheDocument();
    expect(cartao.getByText('rita@equipe.com')).toBeInTheDocument();
    // a senha não aparece em lugar nenhum da página
    expect(document.body.textContent).not.toContain('cozinha1');
    expect(await repos.usuarios.entrar('rita@equipe.com', 'cozinha1')).toMatchObject({ nome: 'Rita da Cozinha', perfil: 'cozinha', ativo: true });

    // o mesmo e-mail não serve para outro acesso
    await u.click(screen.getByRole('button', { name: 'Novo Acesso' }));
    const outra = within(await screen.findByRole('dialog', { name: 'Novo Acesso' }));
    await u.click(outra.getByRole('button', { name: /^Cozinha/ }));
    await u.type(outra.getByLabelText('Nome'), 'Outra Pessoa');
    await u.type(outra.getByLabelText('Contato'), '11912345670');
    await u.type(outra.getByLabelText('E-mail'), 'rita@equipe.com');
    await u.type(outra.getByLabelText('Senha'), 'cozinha2');
    await u.click(outra.getByRole('button', { name: 'Salvar' }));
    expect(outra.getByText('Já Existe um Acesso com Esse E-mail.')).toBeInTheDocument();
    expect(await repos.usuarios.listar()).toHaveLength(1);
  });

  it('Cozinha: edita (senha em branco continua a mesma), redefine a senha, desativa com confirmação e reativa; a Entrega é o cadastro dos entregadores, mudado ali mesmo', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/adm/configuracoes/acessos', { repositorios: repos });
    await entrarNoAdm(u);
    const entrega = within(await screen.findByRole('region', { name: 'Entrega' }));
    const joao = within(await entrega.findByRole('listitem', { name: 'João Entregador' }));
    expect(joao.getByText('joao@equipe.com')).toBeInTheDocument();
    expect(joao.getByRole('button', { name: 'Desativar João Entregador' })).toBeInTheDocument();

    await u.click(await screen.findByRole('button', { name: 'Editar Rita Cozinha' }));
    let janela = within(await screen.findByRole('dialog', { name: 'Editar Acesso' }));
    expect(janela.getByLabelText('E-mail')).toHaveValue('rita@equipe.com');
    expect(janela.getByLabelText('Nova Senha')).toHaveValue('');
    // o e-mail de outra pessoa não serve
    await u.clear(janela.getByLabelText('E-mail'));
    await u.type(janela.getByLabelText('E-mail'), 'JOAO@EQUIPE.COM');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(janela.getByText('Já Existe um Acesso com Esse E-mail.')).toBeInTheDocument();
    await u.clear(janela.getByLabelText('E-mail'));
    await u.type(janela.getByLabelText('E-mail'), 'rita@equipe.com');
    await u.clear(janela.getByLabelText('Nome'));
    await u.type(janela.getByLabelText('Nome'), 'Rita da Cozinha');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByRole('listitem', { name: 'Rita da Cozinha' })).toBeInTheDocument();
    await repos.usuarios.entrar('rita@equipe.com', 'cozinha1');

    await u.click(screen.getByRole('button', { name: 'Redefinir Senha de Rita da Cozinha' }));
    janela = within(await screen.findByRole('dialog', { name: 'Editar Acesso' }));
    await u.type(janela.getByLabelText('Nova Senha'), 'outrasenha');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await expect(repos.usuarios.entrar('rita@equipe.com', 'cozinha1')).rejects.toThrow();
    await repos.usuarios.entrar('rita@equipe.com', 'outrasenha');

    await u.click(screen.getByRole('button', { name: 'Desativar Rita da Cozinha' }));
    const confirmar = within(await screen.findByRole('dialog', { name: 'Desativar Rita da Cozinha?' }));
    await u.click(confirmar.getByRole('button', { name: 'Desativar' }));
    expect(await within(screen.getByRole('listitem', { name: 'Rita da Cozinha' })).findByText('Desativado')).toBeInTheDocument();
    await expect(repos.usuarios.entrar('rita@equipe.com', 'outrasenha')).rejects.toThrow(MENSAGEM_CONTA_DESATIVADA);

    await u.click(screen.getByRole('button', { name: 'Reativar Rita da Cozinha' }));
    await waitFor(() => expect(within(screen.getByRole('listitem', { name: 'Rita da Cozinha' })).queryByText('Desativado')).toBeNull());
    await repos.usuarios.entrar('rita@equipe.com', 'outrasenha');
  });

  it('Entregador: "Redefinir Senha" no cartão, como na Cozinha; a senha nova vale e a antiga não', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    renderizarApp('/adm/configuracoes/acessos', { repositorios: repos });
    await entrarNoAdm(u);
    const entrega = within(await screen.findByRole('region', { name: 'Entrega' }));
    const joao = within(await entrega.findByRole('listitem', { name: 'João Entregador' }));
    await u.click(joao.getByRole('button', { name: 'Redefinir Senha de João Entregador' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Redefinir Senha' }));
    // o cursor já fica na senha nova; o resto do cadastro continua como está
    expect(janela.getByLabelText('Nova Senha')).toHaveFocus();
    expect(janela.getByLabelText('E-mail')).toHaveValue('joao@equipe.com');
    await u.type(janela.getByLabelText('Nova Senha'), '123');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(janela.getByText('Use pelo Menos 6 Caracteres.')).toBeInTheDocument();
    await u.clear(janela.getByLabelText('Nova Senha'));
    await u.type(janela.getByLabelText('Nova Senha'), 'entrega-nova');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.body.textContent).not.toContain('entrega-nova');
    await expect(repos.usuarios.entrar('joao@equipe.com', 'entrega1')).rejects.toThrow();
    expect(await repos.usuarios.entrar('joao@equipe.com', 'entrega-nova')).toMatchObject({ nome: 'João Entregador', perfil: 'entregador' });
  });
});

describe('ADM: Configurações › Acessos da Equipe › Entrega (os entregadores)', () => {
  it('Entregas fica só com Veículos (o endereço antigo leva a Configurações); a conta de entregador de antes aparece; o "Novo Acesso › Entregador" guarda todos os dados e cria o acesso', async () => {
    const u = userEvent.setup();
    const { repos } = await preparar();
    const primeira = renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByRole('button', { name: 'Veículos' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Entregadores' })).toBeNull();
    primeira.unmount();
    renderizarApp('/adm/entregas?entregadores=1', { repositorios: repos });
    expect(await screen.findByRole('heading', { name: 'Acessos da Equipe', level: 1 })).toBeInTheDocument();
    const janela = within(await screen.findByRole('region', { name: 'Entrega' }));
    const joao = within(await janela.findByRole('listitem', { name: 'João Entregador' }));
    expect(joao.getByText('Particular')).toBeInTheDocument();
    expect(joao.getByText('joao@equipe.com')).toBeInTheDocument();
    expect(joao.getByText('(11) 91234-5678')).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: 'Novo Acesso' }));
    let form = within(await screen.findByRole('dialog', { name: 'Novo Acesso' }));
    await u.click(form.getByRole('button', { name: /^Entregador/ }));
    form = within(await screen.findByRole('dialog', { name: 'Novo Acesso' }));
    // só os campos do entregador (nada do "Contato" da conta da Cozinha)
    expect(form.queryByLabelText('Contato')).toBeNull();
    await u.click(form.getByRole('button', { name: 'Salvar' }));
    expect(form.getByText('Informe o Nome.')).toBeInTheDocument();
    expect(form.getByText('Informe pelo Menos um Telefone com DDD.')).toBeInTheDocument();
    // no "Novo Acesso", o e-mail e a senha são obrigatórios
    expect(form.getByText('Informe o E-mail.')).toBeInTheDocument();
    expect(form.getByText('Use pelo Menos 6 Caracteres.')).toBeInTheDocument();

    await u.type(form.getByLabelText('Nome'), 'Paulo da Moto');
    await u.type(form.getByLabelText('Telefone Principal'), '11955554444');
    await u.click(form.getByRole('button', { name: 'Adicionar Telefone' }));
    await u.type(form.getByLabelText('Telefone 2'), '1133332222');
    expect(within(form.getByLabelText('Do Buffet ou Particular')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Do Buffet', 'Particular']);
    expect(form.getByLabelText('Do Buffet ou Particular')).toHaveValue('buffet');
    await u.selectOptions(form.getByLabelText('Veículo de Costume'), 'Moto');
    await u.type(form.getByLabelText('Observações (Opcional)'), 'Só à Tarde');
    expect(form.getByRole('checkbox', { name: 'Ativo (Pode Receber Entregas e Entrar)' })).toBeChecked();
    await u.type(form.getByLabelText('E-mail'), 'paulo');
    await u.type(form.getByLabelText('Senha'), 'moto123');
    await u.click(form.getByRole('button', { name: 'Salvar' }));
    expect(form.getByText('Informe um E-mail Válido.')).toBeInTheDocument();
    await u.type(form.getByLabelText('E-mail'), '@equipe.com');
    await u.click(form.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo Acesso' })).toBeNull());

    const paulo = within(await janela.findByRole('listitem', { name: 'Paulo da Moto' }));
    expect(paulo.getByText('Do Buffet')).toBeInTheDocument();
    expect(paulo.getByText('Moto')).toBeInTheDocument();
    expect(paulo.getByText('(11) 3333-2222')).toBeInTheDocument();
    expect(paulo.getByText('Só à Tarde')).toBeInTheDocument();
    expect(paulo.getByText('paulo@equipe.com')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('moto123');
    const contas = await repos.usuarios.listar();
    expect(contas.filter((c) => c.perfil === 'entregador').map((c) => c.nome)).toEqual(['João Entregador', 'Paulo da Moto']);
    expect(await repos.usuarios.entrar('paulo@equipe.com', 'moto123')).toMatchObject({ perfil: 'entregador', contato: '(11) 95555-4444' });

    // desativar pergunta antes e tira o acesso
    await u.click(paulo.getByRole('button', { name: 'Desativar Paulo da Moto' }));
    await u.click(within(await screen.findByRole('dialog', { name: 'Desativar Paulo da Moto?' })).getByRole('button', { name: 'Desativar' }));
    expect(await paulo.findByText('Desativado')).toBeInTheDocument();
    await expect(repos.usuarios.entrar('paulo@equipe.com', 'moto123')).rejects.toThrow(MENSAGEM_CONTA_DESATIVADA);
  });

  it('"Novo Acesso › Entregador" desmarcando "Ativo" cria o entregador já desativado', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/configuracoes/acessos', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Novo Acesso' }));
    const form = within(await screen.findByRole('dialog', { name: 'Novo Acesso' }));
    await u.click(form.getByRole('button', { name: /^Entregador/ }));
    await u.type(form.getByLabelText('Nome'), 'Lia');
    await u.type(form.getByLabelText('Telefone Principal'), '11955554444');
    await u.type(form.getByLabelText('E-mail'), 'lia@equipe.com');
    await u.type(form.getByLabelText('Senha'), 'entrega1');
    await u.click(form.getByRole('checkbox', { name: 'Ativo (Pode Receber Entregas e Entrar)' }));
    await u.click(form.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await within(screen.getByRole('region', { name: 'Entrega' })).findByText('Desativado')).toBeInTheDocument();
    await expect(repos.usuarios.entrar('lia@equipe.com', 'entrega1')).rejects.toThrow(MENSAGEM_CONTA_DESATIVADA);
  });
});

describe('ADM: quem leva a entrega', () => {
  it('só duas escolhas; no Entregador Particular, o entregador do cadastro, o tipo (Moto ou Carro) e, se quiser, um veículo do tipo; o cartão mostra tudo e "Em Transporte" não pergunta de novo', async () => {
    const u = userEvent.setup();
    const { repos, pedido, joao } = await preparar();
    await repos.veiculos.salvar({ id: 'v1', tipo: 'moto', nome: 'CG 160', placa: 'ABC1D23', motorista: 'Pedro', whatsappMotorista: '' });
    await repos.veiculos.salvar({ id: 'v2', tipo: 'carro', nome: 'Fiorino', placa: 'XYZ9K88', motorista: '', whatsappMotorista: '' });
    await repos.veiculos.salvar({ id: 'v3', nome: 'Kombi', placa: '', motorista: '', whatsappMotorista: '' });
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    const botao = await screen.findByRole('button', { name: 'Quem Leva o Pedido #5400' });
    expect(botao).toHaveTextContent('Atribuir Entrega');
    expect(screen.getByLabelText('Veículo do Pedido #5400')).toBeInTheDocument();
    await u.click(botao);
    const janela = within(await screen.findByRole('dialog', { name: 'Quem Leva a Entrega?' }));
    expect(within(janela.getByLabelText('Modalidade')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Sem Atribuição', 'Entregador Particular', 'Serviço de Entrega']);
    await u.selectOptions(janela.getByLabelText('Modalidade'), 'Entregador Particular');
    // os entregadores do cadastro (a cozinha não entra)
    expect(within(janela.getByLabelText('Entregador')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Escolha o Entregador', 'João Entregador · Particular']);
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(janela.getByRole('alert')).toHaveTextContent('Escolha o Entregador');
    await u.selectOptions(janela.getByLabelText('Entregador'), joao.id);
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(janela.getByRole('alert')).toHaveTextContent('Escolha o Tipo de Veículo: Moto ou Carro.');
    expect(within(janela.getByLabelText('Tipo de Veículo')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Escolha Moto ou Carro', 'Moto', 'Carro']);
    await u.selectOptions(janela.getByLabelText('Tipo de Veículo'), 'Moto');
    // só os veículos do tipo; o sem tipo não aparece até ganhar o tipo em Veículos
    expect(within(janela.getByLabelText('Veículo (Opcional)')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Sem Veículo do Cadastro', 'CG 160 · ABC1D23 · Pedro']);
    expect(janela.queryByText('Defina o Tipo em Veículos.')).toBeNull();
    await u.selectOptions(janela.getByLabelText('Veículo (Opcional)'), 'v1');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await waitFor(() => expect(screen.getByRole('button', { name: 'Quem Leva o Pedido #5400' })).toHaveTextContent('Entregador Particular · João Entregador · Moto · CG 160 · ABC1D23'));
    expect(screen.getByLabelText('Veículo do Pedido #5400')).toHaveValue('v1');
    // no cartão, só os veículos do tipo
    expect(within(screen.getByLabelText('Veículo do Pedido #5400')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Sem Veículo', 'CG 160 · ABC1D23']);
    expect(await repos.pedidos.obter(pedido.id)).toMatchObject({ atribuicao: { modalidade: 'entregador', entregadorId: joao.id, tipoDeVeiculo: 'moto' }, veiculoId: 'v1' });
    // ainda Pronto: não aparece para o entregador; só Em Transporte aparece
    expect((await repos.entregador.painel(joao.id)).entregas).toEqual([]);

    await u.click(within(coluna('Pronto')).getByRole('button', { name: 'Avançar para em Transporte' }));
    await waitFor(async () => expect((await repos.pedidos.obter(pedido.id))?.situacaoDaEntrega).toBe('Em transporte'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((await repos.entregador.painel(joao.id)).entregas.map((e) => e.id)).toEqual([pedido.id]);
  });

  it('Serviço de Entrega guarda o nome (da lista ou escrito) e as observações; "Sem Atribuição" tira', async () => {
    const u = userEvent.setup();
    const { repos, pedido, joao } = await preparar();
    await repos.pedidos.atribuirEntrega(pedido.id, { modalidade: 'entregador', entregadorId: joao.id, tipoDeVeiculo: 'carro' });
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
    expect(janela.getByLabelText('Tipo de Veículo')).toHaveValue('carro');
    await u.selectOptions(janela.getByLabelText('Modalidade'), 'Serviço de Entrega');
    expect(within(janela.getByLabelText('Aplicativo ou Empresa')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Uber', '99', 'Outro']);
    await u.selectOptions(janela.getByLabelText('Aplicativo ou Empresa'), '99');
    await u.type(janela.getByLabelText('Observações'), 'Código ABC123, Motorista Zé');
    await salvar(janela);
    await noCartao('Serviço de Entrega · 99 · Código ABC123, Motorista Zé');
    expect((await repos.pedidos.obter(pedido.id))?.atribuicao).toEqual({ modalidade: 'aplicativo', aplicativo: '99', observacoes: 'Código ABC123, Motorista Zé' });
    // o serviço de entrega não usa o veículo do cadastro
    expect(screen.queryByLabelText('Veículo do Pedido #5400')).toBeNull();
    // reatribuído: saiu do acesso do entregador
    expect((await repos.entregador.painel(joao.id)).entregas).toEqual([]);

    janela = await abrir();
    await u.selectOptions(janela.getByLabelText('Aplicativo ou Empresa'), 'Outro');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(janela.getByRole('alert')).toHaveTextContent('Informe o Nome do Aplicativo.');
    await u.type(janela.getByLabelText('Nome do Aplicativo'), 'Lalamove');
    await u.clear(janela.getByLabelText('Observações'));
    await salvar(janela);
    await noCartao('Serviço de Entrega · Lalamove');
    expect((await repos.pedidos.obter(pedido.id))?.atribuicao).toEqual({ modalidade: 'aplicativo', aplicativo: 'Lalamove' });

    janela = await abrir();
    expect(janela.getByLabelText('Aplicativo ou Empresa')).toHaveValue('Outro');
    expect(janela.getByLabelText('Nome do Aplicativo')).toHaveValue('Lalamove');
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
    await u.selectOptions(janela.getByLabelText('Modalidade'), 'Serviço de Entrega');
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
    await u.selectOptions(janela.getByLabelText('Entregador'), joao.id);
    await u.selectOptions(janela.getByLabelText('Tipo de Veículo'), 'Moto');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Entregador Particular · João Entregador · Moto')).toBeInTheDocument();
    // com entregador particular, "Em Transporte" grava direto, sem perguntar o veículo
    await u.selectOptions(screen.getByLabelText('Situação da Entrega'), 'Em Transporte');
    await waitFor(async () => expect((await repos.pedidos.obter(pedido.id))?.situacaoDaEntrega).toBe('Em transporte'));
    expect(screen.queryByRole('dialog', { name: 'Qual Veículo Leva?' })).toBeNull();
    expect((await repos.pedidos.obter(pedido.id))?.atribuicao).toEqual({ modalidade: 'entregador', entregadorId: joao.id, tipoDeVeiculo: 'moto' });
    detalhe.unmount();

    const comanda = renderizarApp(`/adm/pedidos/${pedido.id}/comanda`, { repositorios: repos });
    const folha = within(await screen.findByRole('article', { name: 'Comanda' }));
    expect(folha.getByText('Quem Leva')).toBeInTheDocument();
    expect(await folha.findByText('Entregador Particular · João Entregador · Moto')).toBeInTheDocument();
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

  it('sem nenhum veículo com o tipo escolhido (só os sem tipo), a janela avisa para definir o tipo em Veículos', async () => {
    const u = userEvent.setup();
    const { repos, joao } = await preparar();
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Quem Leva o Pedido #5400' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Quem Leva a Entrega?' }));
    await u.selectOptions(janela.getByLabelText('Modalidade'), 'Entregador Particular');
    await u.selectOptions(janela.getByLabelText('Entregador'), joao.id);
    await u.selectOptions(janela.getByLabelText('Tipo de Veículo'), 'Moto');
    expect(within(janela.getByLabelText('Veículo (Opcional)')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Sem Veículo do Cadastro']);
    expect(janela.getByText('Defina o Tipo em Veículos.')).toBeInTheDocument();
  });

  it('pedido antigo com o carro do buffet: aparece como Entregador Particular com Carro e a janela abre já assim, pedindo só o entregador', async () => {
    const u = userEvent.setup();
    const { repos, pedido, joao } = await preparar('Pronto', 'v1');
    const guardados = JSON.parse(localStorage.getItem('encomendas:pedidos')!) as { id: string }[];
    localStorage.setItem('encomendas:pedidos', JSON.stringify(guardados.map((p) => (p.id === pedido.id ? { ...p, atribuicao: { modalidade: 'carro' } } : p))));
    renderizarApp('/adm/entregas', { repositorios: repos });
    await entrarNoAdm(u);
    const botao = await screen.findByRole('button', { name: 'Quem Leva o Pedido #5400' });
    await waitFor(() => expect(botao).toHaveTextContent('Entregador Particular · Carro · CG 160 · ABC1D23'));
    expect(screen.getByLabelText('Veículo do Pedido #5400')).toHaveValue('v1');
    await u.click(botao);
    const janela = within(await screen.findByRole('dialog', { name: 'Quem Leva a Entrega?' }));
    expect(janela.getByLabelText('Modalidade')).toHaveValue('entregador');
    expect(janela.getByLabelText('Tipo de Veículo')).toHaveValue('carro');
    // o veículo do pedido ainda não tem tipo: aparece marcado, mas não dá para guardar com ele
    expect(janela.getByLabelText('Veículo (Opcional)')).toHaveValue('v1');
    expect(within(janela.getByLabelText('Veículo (Opcional)')).getByRole('option', { name: 'Veículo sem Tipo' })).toBeDisabled();
    expect(janela.getByText('Defina o Tipo em Veículos.')).toBeInTheDocument();
    await u.selectOptions(janela.getByLabelText('Entregador'), joao.id);
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(janela.getByRole('alert')).toHaveTextContent('Defina o Tipo do Veículo em Veículos.');
    expect((await repos.pedidos.obter(pedido.id))?.atribuicao).toEqual({ modalidade: 'carro' });
    // com o tipo definido em Veículos, guarda
    await repos.veiculos.salvar({ id: 'v1', tipo: 'carro', nome: 'CG 160', placa: 'ABC1D23', motorista: 'Pedro', whatsappMotorista: '' });
    await u.click(janela.getByRole('button', { name: 'Cancelar' }));
    await u.click(await screen.findByRole('button', { name: 'Quem Leva o Pedido #5400' }));
    const outra = within(await screen.findByRole('dialog', { name: 'Quem Leva a Entrega?' }));
    await waitFor(() => expect(within(outra.getByLabelText('Veículo (Opcional)')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Sem Veículo do Cadastro', 'CG 160 · ABC1D23 · Pedro']));
    await u.selectOptions(outra.getByLabelText('Entregador'), joao.id);
    await u.click(outra.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await repos.pedidos.obter(pedido.id)).toMatchObject({ atribuicao: { modalidade: 'entregador', entregadorId: joao.id, tipoDeVeiculo: 'carro' }, veiculoId: 'v1' });
  });
});

describe('ADM: Configurações, Contato do Responsável pelo Buffet', () => {
  async function abrir(repos = criarRepositoriosLocais(localStorage)) {
    const u = userEvent.setup();
    renderizarApp('/adm/configuracoes?aba=contato-do-responsavel-pelo-buffet', { repositorios: repos });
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
