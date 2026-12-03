import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import type { Endereco } from '@/dominio/contas';
import { REGRA_PADRAO_DO_FRETE, type FreteDoPedido, type MedidorDeDistancia } from '@/dominio/frete';
import { anexarComprovanteNoFinalizar } from '../../testes/comprovante';
import { pedidoDeLimao } from '../../testes/cozinha';
import { abrirNoAdm } from '../../testes/estoque';
import { renderizarApp } from '../../testes/renderizar';

const TORTA = 'torta-mousse-de-alho-poro'; // 1 unidade = R$ 164,40 (planilha)
const RETIRADA: Endereco = { cep: '01310-100', logradouro: 'Avenida Paulista', numero: '1000', complemento: '', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' };

/** Repositórios com um medidor de distância de mentira (10 km, ou o que o teste mandar) e o endereço de retirada. */
async function preparar(medida: Awaited<ReturnType<MedidorDeDistancia['medir']>> = { km: 10 }) {
  const medidor: MedidorDeDistancia = { medir: async () => medida };
  const repos = criarRepositoriosLocais(localStorage, { medidorDeDistancia: medidor });
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  localStorage.setItem('encomendas:sessao-cliente', conta.id);
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678', retirada: RETIRADA });
  localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
  return repos;
}

async function preencherAteAEntrega(u: ReturnType<typeof userEvent.setup>) {
  await u.type(await screen.findByLabelText('WhatsApp'), '11987654321');
  await u.click(screen.getByRole('button', { name: 'Continuar' }));
  await u.type(await screen.findByLabelText('CEP'), '04538133');
  await u.type(screen.getByLabelText('Endereço'), 'Avenida Brigadeiro Faria Lima');
  await u.type(screen.getByLabelText('Número'), '3477');
  await u.type(screen.getByLabelText('Bairro'), 'Itaim Bibi');
  await u.type(screen.getByLabelText('Cidade'), 'São Paulo');
  await u.selectOptions(screen.getByLabelText('Estado'), 'SP');
  await u.selectOptions(screen.getByLabelText('Horário para receber o pedido'), 'Manhã');
}

describe('frete no Finalizar', () => {
  it('mostra o frete do endereço antes de confirmar, soma no total e o pedido guarda o frete', async () => {
    const u = userEvent.setup();
    const repos = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });
    await preencherAteAEntrega(u);

    // 10 km de carro: (12 + 6 × 2) × 1,3 = 31,20 → R$ 31,50
    const frete = await screen.findByRole('status', { name: 'Frete' }, { timeout: 4000 });
    await waitFor(() => expect(frete).toHaveTextContent(/10,0 km/), { timeout: 4000 });
    expect(frete).toHaveTextContent(/R\$\s31,50/);
    const resumo = screen.getByRole('complementary', { name: 'Resumo' });
    expect(within(resumo).getByText('Entrega').nextSibling).toHaveTextContent(/R\$\s31,50 \(10,0 km\)/);
    expect(within(resumo).getByText('Total').nextSibling).toHaveTextContent(/R\$\s195,90/);

    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await anexarComprovanteNoFinalizar(u);
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    await waitFor(async () => expect(await repos.pedidos.listar()).toHaveLength(1));
    const [pedido] = await repos.pedidos.listar();
    expect(pedido.frete).toMatchObject({ situacao: 'calculado', valor: 31.5, distanciaKm: 10, regra: { taxaDeSaida: 12 } });
    expect(pedido.total).toBe(195.9);
  });

  it('endereço não encontrado: avisa e a encomenda segue com o frete a combinar', async () => {
    const u = userEvent.setup();
    const repos = await preparar({ motivo: 'nao-encontrado' });
    renderizarApp('/finalizar', { repositorios: repos });
    await preencherAteAEntrega(u);
    expect(await screen.findByText('Não encontramos este endereço no mapa. Confira os dados ou siga com o frete a combinar.', {}, { timeout: 4000 })).toBeInTheDocument();
    const resumo = screen.getByRole('complementary', { name: 'Resumo' });
    expect(within(resumo).getByText('Entrega').nextSibling).toHaveTextContent('A combinar');
    expect(within(resumo).getByText('Total').nextSibling).toHaveTextContent(/R\$\s164,40/);
  });

  it('na retirada, sem frete', async () => {
    const u = userEvent.setup();
    const repos = await preparar();
    renderizarApp('/finalizar', { repositorios: repos });
    await u.type(await screen.findByLabelText('WhatsApp'), '11987654321');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await u.click(await screen.findByRole('radio', { name: 'Retirar no local' }));
    const resumo = screen.getByRole('complementary', { name: 'Resumo' });
    expect(within(resumo).getByText('Entrega').nextSibling).toHaveTextContent('Sem frete (retirada)');
    expect(screen.queryByRole('status', { name: 'Frete' })).toBeNull();
  });
});

describe('frete desmarcado pelo buffet', () => {
  it('o Finalizar mostra só "Frete a combinar", não pergunta ao mapa e não soma nada; o pedido fica a combinar', async () => {
    const u = userEvent.setup();
    const repos = await preparar();
    await repos.frete.salvar({ ...REGRA_PADRAO_DO_FRETE, calcularPorDistancia: false });
    const medidas: unknown[] = [];
    const comMedidor = criarRepositoriosLocais(localStorage, { medidorDeDistancia: { medir: async (...a) => (medidas.push(a), { km: 10 }) } });
    renderizarApp('/finalizar', { repositorios: comMedidor });
    await preencherAteAEntrega(u);
    const frete = await screen.findByRole('status', { name: 'Frete' });
    expect(frete).toHaveTextContent('Frete a combinar');
    expect(frete).toHaveTextContent('A loja combina o frete pelo WhatsApp ao fechar o pedido.');
    const resumo = screen.getByRole('complementary', { name: 'Resumo' });
    expect(within(resumo).getByText('Entrega').nextSibling).toHaveTextContent('A combinar');
    expect(within(resumo).getByText('Total').nextSibling).toHaveTextContent(/R\$\s164,40/);
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await anexarComprovanteNoFinalizar(u);
    await u.click(screen.getByRole('button', { name: 'Confirmar encomenda' }));
    await waitFor(async () => expect(await comMedidor.pedidos.listar()).toHaveLength(1));
    const [pedido] = await comMedidor.pedidos.listar();
    expect(pedido.total).toBe(164.4);
    expect(pedido.frete?.situacao ?? 'a-combinar').toBe('a-combinar');
    expect(medidas).toEqual([]);
  });

  it('liga sozinho quando o servidor tem a chave do mapa (03/11/2026); sem a chave, não; desmarcado pelo buffet, desliga', async () => {
    expect(await criarRepositoriosLocais(localStorage).frete.ligado()).toBe(false);
    // um frete guardado antes, com o liga/desliga antigo desmarcado, também liga
    localStorage.setItem('encomendas:frete', JSON.stringify({ ...REGRA_PADRAO_DO_FRETE, calcularPorDistancia: false }));
    const repos = criarRepositoriosLocais(localStorage, { medidorDeDistancia: { medir: async () => ({ km: 10 }) } });
    expect(await repos.frete.ligado()).toBe(true);
    const { u } = await abrirNoAdm('/adm/configuracoes?aba=frete', repos);
    const caixa = await screen.findByRole('checkbox', { name: 'Calcular frete por distância' });
    await waitFor(() => expect(caixa).toBeChecked());
    await u.click(caixa);
    await u.click(screen.getByRole('button', { name: 'Salvar frete' }));
    await waitFor(async () => expect(await repos.frete.ligado()).toBe(false));
  });
});

describe('frete no ADM', () => {
  it('o pedido de antes do frete mostra "A combinar"', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const antigo = await pedidoDeLimao(repos, 1, { entrega: { tipo: 'entrega' } });
    await abrirNoAdm(`/adm/pedidos/${antigo.id}`, repos);
    expect((await screen.findByText('Frete')).nextSibling).toHaveTextContent('A combinar');
  });

  it('o detalhe mostra o frete guardado, com a regra usada', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const frete: FreteDoPedido = {
      situacao: 'calculado',
      valor: 31.5,
      distanciaKm: 10,
      regra: { taxaDeSaida: 12, kmIncluidos: 4, valorPorKm: 2, valorMinimo: 12, limiteKm: 30, arredondarPara: 0.5, veiculo: 'carro', multiplicadorDoCarro: 1.3 },
      calculadoEm: '2026-10-15T13:00:00.000Z',
    };
    const comFrete = await pedidoDeLimao(repos, 1, { frete, entrega: { tipo: 'entrega' } });
    await abrirNoAdm(`/adm/pedidos/${comFrete.id}`, repos);
    expect((await screen.findByText('Frete')).nextSibling).toHaveTextContent(/R\$\s31,50 \(10,0 km\)/);
    expect(screen.getByText(/Calculado em/)).toHaveTextContent(/R\$\s12,00 até 4 km e R\$\s2,00 por km a mais, carro × 1,3\./);
  });
});

describe('Configurações › Frete: tabela do sistema travada ou frete próprio (04/11/2026)', () => {
  it('modo sistema: a tabela do sistema só para leitura, mesmo com valores antigos gravados', async () => {
    localStorage.setItem('encomendas:frete', JSON.stringify({ ...REGRA_PADRAO_DO_FRETE, taxaDeSaida: 50, veiculo: 'moto' }));
    const repos = criarRepositoriosLocais(localStorage);
    await abrirNoAdm('/adm/configuracoes?aba=frete', repos);
    expect(await screen.findByRole('radio', { name: 'Frete do sistema (pela distância)' })).toBeChecked();
    expect(screen.getByText('A tabela do sistema é a mesma para todas as lojas e não pode ser alterada.')).toBeInTheDocument();
    expect(screen.getByLabelText('Taxa de saída (R$)')).toHaveValue('12');
    expect(screen.getByLabelText('Taxa de saída (R$)')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('Veículo das entregas')).toHaveValue('Carro');
    expect(screen.queryByLabelText('Valor do frete')).not.toBeInTheDocument();
  });

  it('frete próprio: valor inválido é recusado; o valor fixo é gravado e o endereço de saída some', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const { u } = await abrirNoAdm('/adm/configuracoes?aba=frete', repos);
    await u.click(await screen.findByRole('radio', { name: 'Frete próprio (valor fixo)' }));
    expect(screen.queryByText('Endereço de saída das entregas')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Taxa de saída (R$)')).not.toBeInTheDocument();
    const valor = screen.getByLabelText('Valor do frete');
    await u.type(valor, '0');
    await u.click(screen.getByRole('button', { name: 'Salvar frete' }));
    expect(await screen.findByText('Use um valor maior que zero.')).toBeInTheDocument();
    expect((await repos.frete.obter()).modo).toBe('sistema');
    await u.clear(valor);
    await u.type(valor, '20,50');
    await u.click(screen.getByRole('button', { name: 'Salvar frete' }));
    await waitFor(async () => expect(await repos.frete.obter()).toMatchObject({ modo: 'proprio', valorProprio: 20.5 }));
  });

  it.each([
    ['1.000,00', 1000],
    ['12.50', 12.5],
  ])('frete próprio: "%s" grava %d', async (texto, valor) => {
    const repos = criarRepositoriosLocais(localStorage);
    const { u } = await abrirNoAdm('/adm/configuracoes?aba=frete', repos);
    await u.click(await screen.findByRole('radio', { name: 'Frete próprio (valor fixo)' }));
    await u.type(screen.getByLabelText('Valor do frete'), texto);
    await u.click(screen.getByRole('button', { name: 'Salvar frete' }));
    await waitFor(async () => expect(await repos.frete.obter()).toMatchObject({ modo: 'proprio', valorProprio: valor }));
  });

  it('Endereço de saída das entregas: o de retirada em uma linha, com o link para a aba Retirada', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), retirada: RETIRADA });
    const { u } = await abrirNoAdm('/adm/configuracoes?aba=frete', repos);
    expect(await screen.findByText(/Avenida Paulista, 1000 · Bela Vista · São Paulo\/SP · CEP 01310-100/)).toBeInTheDocument();
    expect(screen.queryByText('Sem endereço de saída, o frete fica a combinar')).not.toBeInTheDocument();
    await u.click(screen.getByRole('link', { name: 'Editar em Retirada' }));
    expect(await screen.findByRole('tab', { name: 'Retirada', selected: true })).toBeInTheDocument();
  });

  it('Endereço de saída das entregas: com outro endereço, não mostra o de retirada', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), retirada: RETIRADA });
    await repos.frete.salvar({ ...REGRA_PADRAO_DO_FRETE, saida: { ...RETIRADA, logradouro: 'Rua da Cozinha', numero: '5' } });
    await abrirNoAdm('/adm/configuracoes?aba=frete', repos);
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'As entregas saem de outro endereço' })).toBeChecked());
    expect(within(screen.getByRole('tabpanel')).getByLabelText('Endereço')).toHaveValue('Rua da Cozinha');
    expect(screen.queryByText(/Avenida Paulista, 1000/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Editar em Retirada' })).not.toBeInTheDocument();
    expect(screen.queryByText('Sem endereço de saída, o frete fica a combinar')).not.toBeInTheDocument();
  });

  it('Endereço de saída das entregas: sem endereço nenhum, avisa que o frete fica a combinar', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await abrirNoAdm('/adm/configuracoes?aba=frete', repos);
    expect(await screen.findByText('Sem endereço de saída, o frete fica a combinar')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Editar em Retirada' })).not.toBeInTheDocument();
  });

  it('Endereço de saída das entregas: enquanto a configuração carrega, o aviso do frete a combinar não pisca', async () => {
    // sem endereço de retirada, mas com o outro endereço de saída guardado no frete (que ainda está carregando)
    const repos = criarRepositoriosLocais(localStorage);
    await repos.frete.salvar({ ...REGRA_PADRAO_DO_FRETE, saida: { ...RETIRADA, logradouro: 'Rua da Cozinha', numero: '5' } });
    const obter = repos.frete.obter;
    let liberar!: () => void;
    const liberada = new Promise<void>((ok) => (liberar = ok));
    repos.frete.obter = async () => {
      await liberada;
      return obter();
    };
    await abrirNoAdm('/adm/configuracoes?aba=frete', repos);
    expect(await screen.findByRole('radio', { name: 'Frete do sistema (pela distância)' })).toBeInTheDocument();
    expect(screen.queryByText('Sem endereço de saída, o frete fica a combinar')).not.toBeInTheDocument();
    act(() => liberar());
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'As entregas saem de outro endereço' })).toBeChecked());
    expect(screen.queryByText('Sem endereço de saída, o frete fica a combinar')).not.toBeInTheDocument();
  });

  it('frete próprio no Finalizar: o valor fixo, sem a distância e sem perguntar ao mapa', async () => {
    const u = userEvent.setup();
    const medidas: unknown[] = [];
    const repos = await preparar();
    await repos.frete.salvar({ ...REGRA_PADRAO_DO_FRETE, modo: 'proprio', valorProprio: 20 });
    const comMedidor = criarRepositoriosLocais(localStorage, { medidorDeDistancia: { medir: async (...a) => (medidas.push(a), { km: 10 }) } });
    renderizarApp('/finalizar', { repositorios: comMedidor });
    await preencherAteAEntrega(u);
    const frete = await screen.findByRole('status', { name: 'Frete' }, { timeout: 4000 });
    await waitFor(() => expect(frete).toHaveTextContent(/R\$\s20,00/), { timeout: 4000 });
    expect(frete).not.toHaveTextContent('km');
    const resumo = screen.getByRole('complementary', { name: 'Resumo' });
    expect(within(resumo).getByText('Entrega').nextSibling).toHaveTextContent(/^R\$\s20,00$/);
    expect(medidas).toEqual([]);
  });
});
