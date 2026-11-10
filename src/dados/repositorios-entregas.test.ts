import { describe, expect, it } from 'vitest';
import { criarAppDeTeste as criarApp } from '../../testes/autenticacao-falsa';
import { criarArmazenamento } from '../../server/armazenamento';
import { atribuicaoLida, MENSAGEM_ENTREGA_DE_OUTRO, rotuloDaAtribuicao } from '@/dominio/atribuicao';
import { MENSAGEM_CONTA_DESATIVADA, MENSAGEM_LOGIN_OU_SENHA, MENSAGEM_SEM_ACESSO_AS_ENTREGAS, type PerfilDaEquipe } from '@/dominio/usuarios';
import { MENSAGEM_RETIRADA_SEM_ENTREGADOR, type NovoPedido, type SituacaoDoPagamento } from '@/dominio/pedidos';
import { criarRepositoriosRemotos, type Buscar } from './remotos';
import { ErroDeAcesso, type Repositorios } from './repositorios';
import { MENSAGEM_AINDA_NAO_PODE_ENTREGAR, MENSAGEM_JA_ENTREGUE } from './repositorios-entregas';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';
import { buscarComoAdm } from '../../testes/navegador';

/** O app inteiro do servidor, em memória: tudo aqui passa pela API, como as telas de verdade. */
function servidor() {
  const armazenamento = criarArmazenamento();
  const app = criarApp(armazenamento);
  const buscar: Buscar = buscarComoAdm(app); // como o administrador (quem pode o quê: server/acessos.test.ts)
  return { repos: criarRepositoriosRemotos('/api', buscar), armazenamento };
}

const pedidoDe = (contaId: string, nome: string, pagamento: SituacaoDoPagamento = 'Confirmado'): NovoPedido => ({
  contaId,
  itens: [{ produtoId: 'beef-wellington', nome: 'Beef Wellington', modo: 'pessoas', quantidade: 8, precoAplicado: 123.45, valor: 987.6 }],
  subtotal: 987.6,
  total: 987.6,
  formaDePagamento: 'pix',
  comprovante: COMPROVANTE_DE_TESTE,
  situacaoDoPagamento: pagamento,
  situacaoDaEntrega: pagamento === 'Confirmado' ? 'Em transporte' : 'A preparar',
  dados: { nomeCompleto: nome, email: `${nome.split(' ')[0].toLowerCase()}@ex.com`, whatsapp: '(11) 98765-4321' },
  endereco: { cep: '01234-567', logradouro: 'Rua das Flores', numero: '10', complemento: 'Apto 22', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP', referencia: 'Ao Lado da Padaria' },
  entrega: { tipo: 'entrega' },
  horarioParaReceber: { periodo: 'personalizado', de: '13:00', ate: '15:00' },
  responsavelPeloRecebimento: { nome: 'Carlos Porteiro', contato: '(11) 97777-6666' },
  observacoes: 'sem castanhas',
});

const membro = (repos: Repositorios, nome: string, perfil: PerfilDaEquipe = 'entregador') =>
  repos.usuarios.salvar({ nome, contato: '(11) 91234-5678', login: `${nome.split(' ')[0].toLowerCase()}@equipe.com`, perfil, senha: 'entrega1' });

async function cenario() {
  const { repos, armazenamento } = servidor();
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  const joao = await membro(repos, 'João Entregador');
  const maria = await membro(repos, 'Maria Entregadora');
  const doJoao = await repos.pedidos.criar(pedidoDe(conta.id, 'Ana Souza'));
  const daMaria = await repos.pedidos.criar(pedidoDe(conta.id, 'Bruno Lima'));
  const deNinguem = await repos.pedidos.criar(pedidoDe(conta.id, 'Clara Dias'));
  await repos.pedidos.atribuirEntrega(doJoao.id, { modalidade: 'entregador', entregadorId: joao.id });
  await repos.pedidos.atribuirEntrega(daMaria.id, { modalidade: 'entregador', entregadorId: maria.id });
  return { repos, armazenamento, conta, joao, maria, doJoao, daMaria, deNinguem };
}

describe('equipe (pela API do servidor)', () => {
  it('o administrador cria um entregador; a conta nunca volta com a senha e o login não repete', async () => {
    const { repos, armazenamento } = servidor();
    const joao = await repos.usuarios.salvar({ nome: '  João  Silva ', contato: '(11) 91234-5678', login: ' Joao@Equipe.com ', perfil: 'entregador', senha: 'entrega1' });
    expect(joao).toMatchObject({ nome: 'João Silva', contato: '(11) 91234-5678', login: 'joao@equipe.com', perfil: 'entregador', ativo: true });
    expect(joao).not.toHaveProperty('resumoDaSenha');
    expect(JSON.stringify(await repos.usuarios.listar())).not.toContain('resumoDaSenha');
    expect(await repos.usuarios.obter(joao.id)).toEqual(joao);
    // guardada, a senha é só o resumo (nunca o texto)
    expect(armazenamento.getItem('encomendas:equipe')).not.toContain('entrega1');
    expect(armazenamento.getItem('encomendas:equipe')).toContain('resumoDaSenha');

    await expect(repos.usuarios.salvar({ nome: 'Outro', contato: '(11) 91234-5678', login: 'JOAO@equipe.com', perfil: 'cozinha', senha: 'cozinha1' })).rejects.toThrow(/Este e-mail já é usado por outra conta/);
    await expect(repos.usuarios.salvar({ nome: '', contato: '11', login: 'com espaço', perfil: 'adm' as PerfilDaEquipe, senha: '123' })).rejects.toBeInstanceOf(ErroDeAcesso);
    expect(await repos.usuarios.listar()).toHaveLength(1);
  });

  it('entra com o login (sem olhar maiúsculas) e a senha; senha errada não entra; o login é o e-mail (o servidor recusa nome de usuário desde a fase B1)', async () => {
    const { repos } = servidor();
    const joao = await membro(repos, 'João Entregador');
    expect(await repos.usuarios.entrar('JOÃO@equipe.com', 'entrega1')).toEqual(joao);
    await expect(repos.usuarios.entrar('joão@equipe.com', 'errada')).rejects.toThrow(MENSAGEM_LOGIN_OU_SENHA);
    await expect(repos.usuarios.entrar('ninguem', 'entrega1')).rejects.toThrow(MENSAGEM_LOGIN_OU_SENHA);
    const cozinha = await repos.usuarios.salvar({ nome: 'Rita', contato: '(11) 91234-5678', login: 'rita.cozinha@equipe.com', perfil: 'cozinha', senha: 'cozinha1' });
    expect((await repos.usuarios.entrar('Rita.Cozinha@Equipe.com', 'cozinha1')).id).toBe(cozinha.id);
  });

  it('editar sem senha mantém a senha; com senha, redefine; conta desativada não entra e reativada volta a entrar', async () => {
    const { repos } = servidor();
    const joao = await membro(repos, 'João Entregador');
    const dados = { id: joao.id, nome: 'João da Moto', contato: joao.contato, login: joao.login, perfil: joao.perfil };
    expect(await repos.usuarios.salvar(dados)).toMatchObject({ nome: 'João da Moto', ativo: true, criadoEm: joao.criadoEm });
    expect((await repos.usuarios.entrar(joao.login, 'entrega1')).nome).toBe('João da Moto');

    await repos.usuarios.salvar({ ...dados, senha: 'novasenha' });
    await expect(repos.usuarios.entrar(joao.login, 'entrega1')).rejects.toThrow(MENSAGEM_LOGIN_OU_SENHA);
    await repos.usuarios.entrar(joao.login, 'novasenha');
    await expect(repos.usuarios.salvar({ ...dados, senha: '123' })).rejects.toThrow(/pelo menos 6/);

    await repos.usuarios.salvar({ ...dados, ativo: false });
    await expect(repos.usuarios.entrar(joao.login, 'novasenha')).rejects.toThrow(MENSAGEM_CONTA_DESATIVADA);
    // com a senha errada, nem conta que a conta existe
    await expect(repos.usuarios.entrar(joao.login, 'errada')).rejects.toThrow(MENSAGEM_LOGIN_OU_SENHA);
    await repos.usuarios.salvar({ ...dados, ativo: true });
    await repos.usuarios.entrar(joao.login, 'novasenha');
    await expect(repos.usuarios.salvar({ ...dados, id: 'nao-existe' })).rejects.toBeInstanceOf(ErroDeAcesso);
  });
});

describe('acesso do entregador (pela API do servidor)', () => {
  it('vê só as entregas atribuídas a ele, só com os dados da entrega: sem valores, pagamento, telefone, e-mail nem outros clientes', async () => {
    const { repos, conta, joao, doJoao } = await cenario();
    const painel = await repos.entregador.painel(joao.id);
    // de quem recebe, só o nome (26/10/2026): o responsável pelo recebimento, quando há
    expect(painel.entregas).toEqual([
      {
        id: doJoao.id,
        numero: doJoao.numero,
        situacaoDaEntrega: 'Em transporte',
        quemRecebe: 'Carlos Porteiro',
        endereco: { cep: '01234-567', logradouro: 'Rua das Flores', numero: '10', complemento: 'Apto 22', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP', referencia: 'Ao Lado da Padaria' },
        horarioParaReceber: { periodo: 'personalizado', de: '13:00', ate: '15:00' },
        itens: [{ nome: 'Beef Wellington', modo: 'pessoas', quantidade: 8 }],
        // a observação do cliente vai para quem entrega (pedido da dona de 10/11/2026)
        observacoes: 'sem castanhas',
      },
    ]);
    const tudo = JSON.stringify(painel);
    for (const proibido of [
      '987.6', '123.45', 'precoAplicado', 'total', 'pix', 'comprovante', 'situacaoDoPagamento', 'ana@ex.com', 'Bruno', 'Clara', 'contaId', conta.id,
      '98765-4321', '97777-6666', '"contato"', 'whatsapp', 'email', 'Ana Souza', 'responsavelPeloRecebimento', '"cliente"', 'dados',
    ])
      expect(tudo, proibido).not.toContain(proibido);
  });

  it('sem responsável pelo recebimento, quem recebe é o cliente: só o nome', async () => {
    const { repos, conta, joao } = await cenario();
    const { responsavelPeloRecebimento: _r, ...semResponsavel } = pedidoDe(conta.id, 'Davi Rocha');
    const pedido = await repos.pedidos.criar(semResponsavel);
    await repos.pedidos.atribuirEntrega(pedido.id, { modalidade: 'entregador', entregadorId: joao.id });
    const entrega = (await repos.entregador.painel(joao.id)).entregas.find((e) => e.id === pedido.id)!;
    expect(entrega.quemRecebe).toBe('Davi Rocha');
    expect(Object.keys(entrega).sort()).toEqual(['endereco', 'horarioParaReceber', 'id', 'itens', 'numero', 'observacoes', 'quemRecebe', 'situacaoDaEntrega']);
    expect(JSON.stringify(entrega)).not.toContain('98765-4321');
  });

  it('conta que não existe, desativada ou de outro perfil não recebe nada', async () => {
    const { repos, joao } = await cenario();
    const cozinha = await membro(repos, 'Rita Cozinha', 'cozinha');
    await expect(repos.entregador.painel('nao-existe')).rejects.toBeInstanceOf(ErroDeAcesso);
    await expect(repos.entregador.painel(undefined as unknown as string)).rejects.toBeInstanceOf(ErroDeAcesso);
    await expect(repos.entregador.painel(cozinha.id)).rejects.toThrow(MENSAGEM_SEM_ACESSO_AS_ENTREGAS);
    await repos.usuarios.salvar({ id: joao.id, nome: joao.nome, contato: joao.contato, login: joao.login, perfil: joao.perfil, ativo: false });
    await expect(repos.entregador.painel(joao.id)).rejects.toThrow(MENSAGEM_CONTA_DESATIVADA);
    const pedidos = await repos.pedidos.listar();
    await expect(repos.entregador.marcarComoEntregue(joao.id, pedidos[0].id)).rejects.toThrow(MENSAGEM_CONTA_DESATIVADA);
  });

  it('"Marcar como entregue" grava quando e quem, e a entrega passa para Entregue; depois disso os dados do cliente não vêm mais', async () => {
    const { repos, armazenamento, joao, doJoao } = await cenario();
    const antes = Date.now();
    const entregue = await repos.entregador.marcarComoEntregue(joao.id, doJoao.id);
    expect(entregue).toEqual({ id: doJoao.id, numero: doJoao.numero, situacaoDaEntrega: 'Entregue', quemRecebe: 'Carlos Porteiro', entregaConfirmada: { em: expect.any(String), porNome: 'João Entregador' } });

    const guardado = (await repos.pedidos.obter(doJoao.id))!;
    expect(guardado.situacaoDaEntrega).toBe('Entregue');
    expect(guardado.entregaConfirmada).toMatchObject({ porId: joao.id, porNome: 'João Entregador' });
    expect(new Date(guardado.entregaConfirmada!.em).getTime()).toBeGreaterThanOrEqual(antes - 1000);
    expect(new Date(guardado.entregaConfirmada!.em).getTime()).toBeLessThanOrEqual(Date.now() + 1000);
    // nada mais do pedido mudou
    expect(guardado).toMatchObject({ situacaoDoPagamento: 'Confirmado', total: 987.6, atribuicao: { modalidade: 'entregador', entregadorId: joao.id } });
    // o arquivo não vem na resposta: vem o endereço (a API confere quem pode ver); o arquivo continua guardado
    expect(guardado.comprovante?.conteudo).toBe(`/api/midia/comprovante/${doJoao.id}`);
    expect(JSON.parse(armazenamento.getItem(`encomendas:comprovante:${doJoao.id}`)!)).toBe(COMPROVANTE_DE_TESTE.conteudo);

    expect((await repos.entregador.painel(joao.id)).entregas).toEqual([entregue]);
    // de novo: a regra da entrega não deixa (já está nessa situação)
    await expect(repos.entregador.marcarComoEntregue(joao.id, doJoao.id)).rejects.toThrow(MENSAGEM_JA_ENTREGUE);
  });

  it('não marca o pedido de outro entregador, nem o que não é de ninguém, nem o que não existe ou está na lixeira: nada é gravado', async () => {
    const { repos, joao, doJoao, daMaria, deNinguem } = await cenario();
    for (const id of [daMaria.id, deNinguem.id, 'nao-existe']) {
      const recusa = await repos.entregador.marcarComoEntregue(joao.id, id).catch((e: unknown) => e);
      expect(recusa).toBeInstanceOf(ErroDeAcesso);
      expect((recusa as Error).message).toBe(MENSAGEM_ENTREGA_DE_OUTRO);
    }
    await repos.pedidos.excluir(doJoao.id);
    await expect(repos.entregador.marcarComoEntregue(joao.id, doJoao.id)).rejects.toThrow(MENSAGEM_ENTREGA_DE_OUTRO);
    expect((await repos.entregador.painel(joao.id)).entregas).toEqual([]);
    for (const p of await repos.pedidos.listar()) {
      expect(p.situacaoDaEntrega).toBe('Em transporte');
      expect(p.entregaConfirmada).toBeUndefined();
    }
  });

  it('a mudança que a regra da entrega não deixa é recusada: antes do pagamento confirmado o pedido não sai de "A preparar"', async () => {
    const { repos, conta, joao } = await cenario();
    const semPagamento = await repos.pedidos.criar(pedidoDe(conta.id, 'Davi Rocha', 'Comprovante enviado'));
    await repos.pedidos.atribuirEntrega(semPagamento.id, { modalidade: 'entregador', entregadorId: joao.id });
    const recusa = await repos.entregador.marcarComoEntregue(joao.id, semPagamento.id).catch((e: unknown) => e);
    expect(recusa).toBeInstanceOf(ErroDeAcesso);
    // o motivo não conta nada do pagamento ao entregador
    expect((recusa as Error).message).toBe(MENSAGEM_AINDA_NAO_PODE_ENTREGAR);
    expect(await repos.pedidos.obter(semPagamento.id)).toMatchObject({ situacaoDaEntrega: 'A preparar' });
    expect((await repos.pedidos.obter(semPagamento.id))?.entregaConfirmada).toBeUndefined();
  });

  it('só aparece o pedido "Em transporte": o atribuído que ainda está "A preparar", "Em preparação" ou "Pronto" não aparece e não pode ser marcado', async () => {
    const { repos, conta, joao } = await cenario();
    const ids = [];
    for (const situacao of ['A preparar', 'Em preparação', 'Pronto'] as const) {
      const p = await repos.pedidos.criar({ ...pedidoDe(conta.id, 'Eva Lima'), situacaoDaEntrega: situacao });
      await repos.pedidos.atribuirEntrega(p.id, { modalidade: 'entregador', entregadorId: joao.id });
      ids.push(p.id);
    }
    const doPainel = async () => (await repos.entregador.painel(joao.id)).entregas.map((e) => e.id);
    for (const id of ids) {
      expect(await doPainel()).not.toContain(id);
      await expect(repos.entregador.marcarComoEntregue(joao.id, id)).rejects.toThrow(MENSAGEM_AINDA_NAO_PODE_ENTREGAR);
    }
    // ao sair para entrega, aparece
    const pronto = ids[2];
    await repos.pedidos.mudarEmLote({ ids: [pronto], campo: 'situacaoDaEntrega', valor: 'Em transporte' });
    expect(await doPainel()).toContain(pronto);
    await repos.entregador.marcarComoEntregue(joao.id, pronto);
    expect((await repos.pedidos.obter(pronto))?.situacaoDaEntrega).toBe('Entregue');
  });

  it('o entregador não tem outra forma de mudar o pedido: os únicos métodos dele são o painel e o "Marcar como entregue"', async () => {
    const { repos, joao, doJoao } = await cenario();
    for (const metodo of ['salvar', 'atribuir', 'editar', 'excluir']) await expect((repos.entregador as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[metodo](joao.id, doJoao.id)).rejects.toThrow();
  });
});

describe('atribuição da entrega (pela API do servidor)', () => {
  it('só duas modalidades: Entregador particular (com o tipo de veículo e, se quiser, um veículo do cadastro desse tipo) e Serviço de entrega (nome e observações)', async () => {
    const { repos, armazenamento, joao, deNinguem } = await cenario();
    await repos.veiculos.salvar({ id: 'v1', tipo: 'moto', nome: 'CG 160', placa: 'ABC1D23', motorista: 'Pedro', whatsappMotorista: '' });
    await repos.veiculos.salvar({ id: 'v2', tipo: 'carro', nome: 'Fiorino', placa: 'XYZ9K88', motorista: '', whatsappMotorista: '' });
    await repos.veiculos.salvar({ id: 'v-velho', nome: 'Kombi', placa: '', motorista: '', whatsappMotorista: '' });
    const guardada = async () => (await repos.pedidos.obter(deNinguem.id))!;

    await repos.pedidos.atribuirEntrega(deNinguem.id, { modalidade: 'aplicativo', aplicativo: ' uber ', observacoes: '  Código  ABC123, Motorista Zé ' });
    expect(await guardada()).toMatchObject({ atribuicao: { modalidade: 'aplicativo', aplicativo: 'Uber', observacoes: 'Código ABC123, Motorista Zé' } });
    await repos.pedidos.atribuirEntrega(deNinguem.id, { modalidade: 'aplicativo', aplicativo: 'Lalamove' });
    expect((await guardada()).atribuicao).toEqual({ modalidade: 'aplicativo', aplicativo: 'Lalamove' });
    // serviço de entrega não dá acesso a ninguém
    expect((await repos.entregador.painel(joao.id)).entregas.map((e) => e.id)).not.toContain(deNinguem.id);

    await repos.pedidos.atribuirEntrega(deNinguem.id, { modalidade: 'entregador', entregadorId: joao.id, tipoDeVeiculo: 'moto', veiculoId: 'v1' });
    expect(await guardada()).toMatchObject({ atribuicao: { modalidade: 'entregador', entregadorId: joao.id, tipoDeVeiculo: 'moto' }, veiculoId: 'v1' });
    expect((await repos.entregador.painel(joao.id)).entregas.map((e) => e.id)).toContain(deNinguem.id);
    // trocar o tipo sem falar do veículo deixa o que já estava; `null` tira
    await repos.pedidos.atribuirEntrega(deNinguem.id, { modalidade: 'entregador', entregadorId: joao.id, tipoDeVeiculo: 'moto' });
    expect((await guardada()).veiculoId).toBe('v1');
    await repos.pedidos.atribuirEntrega(deNinguem.id, { modalidade: 'entregador', entregadorId: joao.id, tipoDeVeiculo: 'carro', veiculoId: null });
    expect((await guardada()).veiculoId).toBeUndefined();
    // o veículo sem tipo não vale até ganhar o tipo em Veículos
    await expect(
      repos.pedidos.atribuirEntrega(deNinguem.id, { modalidade: 'entregador', entregadorId: joao.id, tipoDeVeiculo: 'carro', veiculoId: 'v-velho' }),
    ).rejects.toThrow('Defina o tipo do veículo em Veículos.');
    expect((await guardada()).veiculoId).toBeUndefined();
    await repos.veiculos.salvar({ id: 'v-velho', tipo: 'carro', nome: 'Kombi', placa: '', motorista: '', whatsappMotorista: '' });
    await repos.pedidos.atribuirEntrega(deNinguem.id, { modalidade: 'entregador', entregadorId: joao.id, tipoDeVeiculo: 'carro', veiculoId: 'v-velho' });
    expect((await guardada()).veiculoId).toBe('v-velho');
    // o veículo de outro tipo é recusado
    await expect(repos.pedidos.atribuirEntrega(deNinguem.id, { modalidade: 'entregador', entregadorId: joao.id, tipoDeVeiculo: 'carro', veiculoId: 'v1' })).rejects.toThrow('O veículo não é do tipo escolhido.');

    // o serviço de entrega não guarda veículo
    await repos.pedidos.atribuirEntrega(deNinguem.id, { modalidade: 'aplicativo', aplicativo: '99' });
    expect((await guardada()).veiculoId).toBeUndefined();

    await repos.pedidos.atribuirEntrega(deNinguem.id, null);
    expect((await guardada()).atribuicao).toBeUndefined();
    // o resto do pedido continua igual (o comprovante também)
    expect(await guardada()).toMatchObject({ total: 987.6, situacaoDaEntrega: 'Em transporte' });
    expect((await guardada()).comprovante?.conteudo).toBe(`/api/midia/comprovante/${deNinguem.id}`);
    expect(JSON.parse(armazenamento.getItem(`encomendas:comprovante:${deNinguem.id}`)!)).toBe(COMPROVANTE_DE_TESTE.conteudo);
  });

  it('recusa o que não existe: entregador fora do cadastro ou desativado, tipo inventado, aplicativo sem nome, veículo fora do cadastro, o carro e a moto do buffet de antes, pedido na lixeira', async () => {
    const { repos, maria, joao, deNinguem } = await cenario();
    const cozinha = await membro(repos, 'Rita Cozinha', 'cozinha');
    await repos.usuarios.salvar({ id: maria.id, nome: maria.nome, contato: maria.contato, login: maria.login, perfil: maria.perfil, ativo: false });
    const tentativas = [
      { modalidade: 'entregador', entregadorId: cozinha.id, tipoDeVeiculo: 'moto' },
      { modalidade: 'entregador', entregadorId: maria.id, tipoDeVeiculo: 'moto' },
      { modalidade: 'entregador', entregadorId: 'nao-existe', tipoDeVeiculo: 'moto' },
      { modalidade: 'entregador', entregadorId: joao.id, tipoDeVeiculo: 'bicicleta' },
      { modalidade: 'entregador', entregadorId: joao.id, tipoDeVeiculo: 'carro', veiculoId: 'nao-existe' },
      { modalidade: 'aplicativo', aplicativo: '   ' },
      { modalidade: 'carro', veiculoId: 'v1' },
      { modalidade: 'moto' },
      { modalidade: 'bicicleta' },
    ];
    for (const t of tentativas) await expect(repos.pedidos.atribuirEntrega(deNinguem.id, t as never), JSON.stringify(t)).rejects.toBeInstanceOf(ErroDeAcesso);
    await expect(repos.pedidos.atribuirEntrega('nao-existe', { modalidade: 'aplicativo', aplicativo: 'Uber' })).rejects.toBeInstanceOf(ErroDeAcesso);
    expect((await repos.pedidos.obter(deNinguem.id))?.atribuicao).toBeUndefined();
    await repos.pedidos.excluir(deNinguem.id);
    await expect(repos.pedidos.atribuirEntrega(deNinguem.id, { modalidade: 'aplicativo', aplicativo: 'Uber' })).rejects.toBeInstanceOf(ErroDeAcesso);
  });

  it('atribuir a outro entregador tira o pedido da lista do anterior (e ele não consegue mais marcar)', async () => {
    const { repos, joao, maria, doJoao, daMaria } = await cenario();
    await repos.pedidos.atribuirEntrega(doJoao.id, { modalidade: 'entregador', entregadorId: maria.id });
    expect((await repos.entregador.painel(joao.id)).entregas).toEqual([]);
    expect((await repos.entregador.painel(maria.id)).entregas.map((e) => e.id)).toEqual([doJoao.id, daMaria.id]);
    await expect(repos.entregador.marcarComoEntregue(joao.id, doJoao.id)).rejects.toThrow(MENSAGEM_ENTREGA_DE_OUTRO);
    await repos.entregador.marcarComoEntregue(maria.id, doJoao.id);
    expect((await repos.pedidos.obter(doJoao.id))?.entregaConfirmada?.porNome).toBe('Maria Entregadora');
  });

  it('pedido antigo, só com `veiculoId`, continua lendo e andando como antes; ao atribuir, o veículo de antes fica se ninguém trocar', async () => {
    const { repos, armazenamento, conta, joao } = await cenario();
    const antigo = await repos.pedidos.criar({ ...pedidoDe(conta.id, 'Eva Antiga'), veiculoId: 'v-antigo' });
    expect(JSON.parse(armazenamento.getItem('encomendas:pedidos')!).find((p: { id: string }) => p.id === antigo.id)).not.toHaveProperty('atribuicao');
    const lido = (await repos.pedidos.obter(antigo.id))!;
    expect(lido.veiculoId).toBe('v-antigo');
    expect(lido.atribuicao).toBeUndefined();
    await repos.pedidos.salvar({ ...lido, situacaoDaEntrega: 'Em transporte' });
    expect(await repos.pedidos.obter(antigo.id)).toMatchObject({ situacaoDaEntrega: 'Em transporte', veiculoId: 'v-antigo' });
    await repos.pedidos.atribuirEntrega(antigo.id, { modalidade: 'entregador', entregadorId: joao.id, tipoDeVeiculo: 'carro' });
    expect(await repos.pedidos.obter(antigo.id)).toMatchObject({ atribuicao: { modalidade: 'entregador', tipoDeVeiculo: 'carro' }, veiculoId: 'v-antigo' });
  });

  it('o carro e a moto do buffet de antes continuam guardados como estavam e são lidos como Entregador particular com aquele tipo', async () => {
    const { repos, armazenamento, conta } = await cenario();
    await repos.veiculos.salvar({ id: 'v1', nome: 'Fiorino', placa: 'ABC1D23', motorista: 'Pedro', whatsappMotorista: '' });
    const antigo = await repos.pedidos.criar(pedidoDe(conta.id, 'Eva Antiga'));
    const todos = JSON.parse(armazenamento.getItem('encomendas:pedidos')!) as { id: string }[];
    armazenamento.setItem('encomendas:pedidos', JSON.stringify(todos.map((p) => (p.id === antigo.id ? { ...p, atribuicao: { modalidade: 'carro' }, veiculoId: 'v1' } : p))));
    const lido = (await repos.pedidos.obter(antigo.id))!;
    expect(lido.atribuicao).toEqual({ modalidade: 'carro' });
    expect(atribuicaoLida(lido.atribuicao)).toEqual({ modalidade: 'entregador', tipoDeVeiculo: 'carro' });
    expect(rotuloDaAtribuicao(lido, await repos.veiculos.listar(), await repos.entregadores.listar())).toBe('Entregador particular · Carro · Fiorino · ABC1D23');
    expect(atribuicaoLida({ modalidade: 'moto' })).toEqual({ modalidade: 'entregador', tipoDeVeiculo: 'moto' });
  });
});

describe('cadastro dos entregadores (pela API do servidor)', () => {
  it('as contas de entregador de antes aparecem no cadastro (o id é o da conta), com o login; a cozinha não', async () => {
    const { repos, joao, maria } = await cenario();
    await membro(repos, 'Rita Cozinha', 'cozinha');
    const lista = await repos.entregadores.listar();
    expect(lista.map((e) => e.nome)).toEqual(['João Entregador', 'Maria Entregadora']);
    expect(lista[0]).toMatchObject({ id: joao.id, contaId: joao.id, login: 'joão@equipe.com', telefones: ['(11) 91234-5678'], vinculo: 'particular', ativo: true });
    expect(lista[1].id).toBe(maria.id);
    expect(JSON.stringify(lista)).not.toContain('resumoDaSenha');
  });

  it('cadastra sem acesso; depois dá o acesso (a conta Entregador é criada uma vez só) e a pessoa entra e vê as entregas atribuídas ao cadastro', async () => {
    const { repos, conta, armazenamento } = await cenario();
    const paulo = await repos.entregadores.salvar({ nome: ' Paulo  Moto ', telefones: ['(11) 95555-4444', '', '(11) 3333-2222'], vinculo: 'buffet', tipoDeVeiculo: 'moto', observacoes: ' Só à Tarde ' });
    expect(paulo).toMatchObject({ nome: 'Paulo Moto', telefones: ['(11) 95555-4444', '(11) 3333-2222'], vinculo: 'buffet', tipoDeVeiculo: 'moto', observacoes: 'Só à Tarde', ativo: true });
    expect(paulo.contaId).toBeUndefined();
    const contasAntes = (await repos.usuarios.listar()).length;

    const pedido = await repos.pedidos.criar(pedidoDe(conta.id, 'Davi Rocha'));
    await repos.pedidos.atribuirEntrega(pedido.id, { modalidade: 'entregador', entregadorId: paulo.id, tipoDeVeiculo: 'moto' });

    // a senha é obrigatória na primeira vez
    await expect(repos.entregadores.salvar({ ...paulo, login: 'paulo@equipe.com' })).rejects.toThrow('Use pelo menos 6 caracteres.');
    const comAcesso = await repos.entregadores.salvar({ ...paulo, login: 'Paulo@Equipe.com', senha: 'moto123' });
    expect(comAcesso).toMatchObject({ id: paulo.id, login: 'paulo@equipe.com', contaId: expect.any(String) });
    expect(await repos.usuarios.listar()).toHaveLength(contasAntes + 1);
    const contaDoPaulo = await repos.usuarios.entrar('paulo@equipe.com', 'moto123');
    expect(contaDoPaulo).toMatchObject({ id: comAcesso.contaId, nome: 'Paulo Moto', contato: '(11) 95555-4444', perfil: 'entregador', ativo: true });
    expect((await repos.entregador.painel(contaDoPaulo.id)).entregas.map((e) => e.id)).toEqual([pedido.id]);
    await repos.entregador.marcarComoEntregue(contaDoPaulo.id, pedido.id);

    // editar muda a mesma conta (nome, telefone principal); senha em branco continua a mesma
    await repos.entregadores.salvar({ ...comAcesso, nome: 'Paulo da Moto', telefones: ['(11) 94444-3333'] });
    expect(await repos.usuarios.listar()).toHaveLength(contasAntes + 1);
    expect(await repos.usuarios.entrar('paulo@equipe.com', 'moto123')).toMatchObject({ nome: 'Paulo da Moto', contato: '(11) 94444-3333' });
    // tirar o login de quem tem acesso não vale: desativa-se
    await expect(repos.entregadores.salvar({ ...comAcesso, login: '' })).rejects.toBeInstanceOf(ErroDeAcesso);

    // desativar o cadastro desativa o acesso; reativar devolve
    await repos.entregadores.salvar({ ...comAcesso, ativo: false });
    await expect(repos.usuarios.entrar('paulo@equipe.com', 'moto123')).rejects.toThrow(MENSAGEM_CONTA_DESATIVADA);
    await expect(repos.pedidos.atribuirEntrega(pedido.id, { modalidade: 'entregador', entregadorId: paulo.id, tipoDeVeiculo: 'moto' })).rejects.toThrow('Escolha um entregador ativo.');
    await repos.entregadores.salvar({ ...comAcesso, ativo: true });
    await repos.usuarios.entrar('paulo@equipe.com', 'moto123');
    expect(JSON.parse(armazenamento.getItem('encomendas:entregadores')!)).toEqual(expect.arrayContaining([expect.objectContaining({ id: paulo.id, contaId: comAcesso.contaId })]));
  });

  it('a conta de antes, editada no cadastro, continua a mesma (as entregas atribuídas a ela continuam)', async () => {
    const { repos, joao, doJoao } = await cenario();
    const [doCadastro] = await repos.entregadores.listar();
    const salvo = await repos.entregadores.salvar({ ...doCadastro, tipoDeVeiculo: 'carro', telefones: ['(11) 91234-5678', '(11) 92222-1111'], senha: 'nova123' });
    expect(salvo).toMatchObject({ id: joao.id, contaId: joao.id, tipoDeVeiculo: 'carro' });
    expect((await repos.entregadores.listar()).filter((e) => e.nome === 'João Entregador')).toHaveLength(1);
    expect((await repos.entregador.painel(joao.id)).entregas.map((e) => e.id)).toEqual([doJoao.id]);
    await repos.usuarios.entrar('joão@equipe.com', 'nova123');
  });

  it('recusa: sem nome, sem telefone, telefone sem DDD, login de outra pessoa, mais de 5 telefones; nada é gravado', async () => {
    const { repos, armazenamento } = await cenario();
    const base = { nome: 'Lia', telefones: ['(11) 95555-4444'], vinculo: 'particular' as const };
    for (const d of [
      { ...base, nome: '  ' },
      { ...base, telefones: [''] },
      { ...base, telefones: ['(11) 9555'] },
      { ...base, login: 'joão@equipe.com', senha: 'segredo1' },
      { ...base, telefones: Array(6).fill('(11) 95555-4444') },
      { ...base, vinculo: 'outro' },
    ])
      await expect(repos.entregadores.salvar(d as never), JSON.stringify(d)).rejects.toBeInstanceOf(ErroDeAcesso);
    expect(armazenamento.getItem('encomendas:entregadores')).toBeNull();
  });
});

describe('contato do responsável pelo buffet (pela API do servidor)', () => {
  it('vazio até o administrador configurar; guarda mais de um telefone, na ordem (o primeiro é o principal); apagar volta a ficar vazio', async () => {
    const { repos, joao } = await cenario();
    expect(await repos.contatoDoBuffet.obter()).toBeNull();
    expect((await repos.entregador.painel(joao.id)).contatoDoBuffet).toBeNull();

    await repos.contatoDoBuffet.salvar({ nome: ' Regina ', telefones: ['(11) 95555-4444', ' (11) 93333-2222 '] });
    const esperado = { nome: 'Regina', telefones: ['(11) 95555-4444', '(11) 93333-2222'] };
    expect(await repos.contatoDoBuffet.obter()).toEqual(esperado);
    expect((await repos.entregador.painel(joao.id)).contatoDoBuffet).toEqual(esperado);
    // o contato fica à parte: Configurações continua como estava
    expect(await repos.configuracao.obter()).toMatchObject({ chavePix: '', whatsapp: '' });

    // a ordem é a do administrador: trocar a ordem troca o principal
    await repos.contatoDoBuffet.salvar({ nome: 'Regina', telefones: ['(11) 93333-2222', '(11) 95555-4444'] });
    expect((await repos.contatoDoBuffet.obter())?.telefones).toEqual(['(11) 93333-2222', '(11) 95555-4444']);

    await repos.contatoDoBuffet.salvar({ nome: '', telefones: [] });
    expect(await repos.contatoDoBuffet.obter()).toBeNull();
  });

  it('recusa: sem nome, sem nenhum telefone, telefone sem DDD; nada é gravado', async () => {
    const { repos } = await cenario();
    for (const errado of [
      { nome: '', telefones: ['(11) 95555-4444'] },
      { nome: 'Regina', telefones: [] },
      { nome: 'Regina', telefones: ['   '] },
      { nome: 'Regina', telefones: ['(11) 95555-4444', '9555'] },
    ])
      await expect(repos.contatoDoBuffet.salvar(errado)).rejects.toBeInstanceOf(ErroDeAcesso);
    expect(await repos.contatoDoBuffet.obter()).toBeNull();
  });

  it('o contato guardado antes, com um telefone só, vira a lista de um telefone ao ler', async () => {
    const { repos, armazenamento, joao } = await cenario();
    armazenamento.setItem('encomendas:contato-do-buffet', JSON.stringify({ nome: 'Regina', telefone: '(11) 95555-4444' }));
    const esperado = { nome: 'Regina', telefones: ['(11) 95555-4444'] };
    expect(await repos.contatoDoBuffet.obter()).toEqual(esperado);
    expect((await repos.entregador.painel(joao.id)).contatoDoBuffet).toEqual(esperado);
  });
});

describe('a retirada não tem entregador nem veículo (pela API do servidor, 16/10/2026)', () => {
  /** O mesmo pedido, para o cliente buscar no buffet. */
  const retiradaDe = (contaId: string, nome: string): NovoPedido => {
    const { endereco: _e, horarioParaReceber: _h, responsavelPeloRecebimento: _r, ...resto } = pedidoDe(contaId, nome);
    return { ...resto, entrega: { tipo: 'retirada' } };
  };

  it('atribuir entregador, serviço de entrega ou veículo a uma retirada é recusado, por qualquer caminho; nada é gravado', async () => {
    const { repos, armazenamento, conta, joao } = await cenario();
    const retirada = await repos.pedidos.criar(retiradaDe(conta.id, 'Dora Lima'));
    await repos.veiculos.salvar({ id: 'v1', tipo: 'carro', nome: 'Fiorino', placa: 'ABC1D23', motorista: '', whatsappMotorista: '' });

    await expect(repos.pedidos.atribuirEntrega(retirada.id, { modalidade: 'entregador', entregadorId: joao.id, tipoDeVeiculo: 'moto' })).rejects.toThrow(MENSAGEM_RETIRADA_SEM_ENTREGADOR);
    await expect(repos.pedidos.atribuirEntrega(retirada.id, { modalidade: 'aplicativo', aplicativo: 'Uber' })).rejects.toThrow(MENSAGEM_RETIRADA_SEM_ENTREGADOR);
    // pela gravação do pedido inteiro (o caminho da troca de veículo e de situação)
    const guardada = (await repos.pedidos.obter(retirada.id))!;
    await expect(repos.pedidos.salvar({ ...guardada, veiculoId: 'v1' })).rejects.toThrow(MENSAGEM_RETIRADA_SEM_ENTREGADOR);
    await expect(repos.pedidos.salvar({ ...guardada, atribuicao: { modalidade: 'entregador', entregadorId: joao.id } })).rejects.toThrow(MENSAGEM_RETIRADA_SEM_ENTREGADOR);
    const gravada = JSON.parse(armazenamento.getItem('encomendas:pedidos')!).find((p: { id: string }) => p.id === retirada.id);
    expect(gravada).not.toHaveProperty('atribuicao');
    expect(gravada).not.toHaveProperty('veiculoId');

    // ir para a etapa "Em transporte" (Pronto para retirada) e depois Entregue não pede entregador nem veículo
    await repos.pedidos.salvar({ ...guardada, situacaoDaEntrega: 'Em transporte' });
    expect((await repos.pedidos.obter(retirada.id))?.situacaoDaEntrega).toBe('Em transporte');
    const [entregue] = await repos.pedidos.mudarEmLote({ ids: [retirada.id], campo: 'situacaoDaEntrega', valor: 'Entregue' });
    expect(entregue.alterado).toBe(true);
    // tirar (nada) continua valendo
    await expect(repos.pedidos.atribuirEntrega(retirada.id, null)).resolves.toBeUndefined();
  });

  it('a retirada nunca aparece na lista do entregador, nem com uma atribuição guardada de antes', async () => {
    const { repos, armazenamento, joao, doJoao } = await cenario();
    expect((await repos.entregador.painel(joao.id)).entregas.map((e) => e.id)).toEqual([doJoao.id]);
    // dado de antes (ou mexido à mão): o pedido do João virou retirada com a atribuição guardada
    const todos = JSON.parse(armazenamento.getItem('encomendas:pedidos')!) as { id: string }[];
    armazenamento.setItem('encomendas:pedidos', JSON.stringify(todos.map((p) => (p.id === doJoao.id ? { ...p, entrega: { tipo: 'retirada' } } : p))));
    expect((await repos.entregador.painel(joao.id)).entregas).toEqual([]);
    await expect(repos.entregador.marcarComoEntregue(joao.id, doJoao.id)).rejects.toThrow(MENSAGEM_ENTREGA_DE_OUTRO);
  });
});
