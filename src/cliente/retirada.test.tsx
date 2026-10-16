/**
 * A retirada no local (pedido da dona de 16/10/2026): quem retira (a cliente ou outra pessoa) e o dia e o horário da
 * retirada dentro do Horário de Funcionamento para Retirada (Configurações); sem ele, "Combinar o Horário com o
 * Buffet". O pedido guarda os dois, e a confirmação, a página do pedido, o detalhe do ADM, a comanda e a cozinha mostram.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { diasParaRetirada, rotuloDoHorarioDaRetirada, type HorarioDeFuncionamento } from '@/dominio/retirada';
import { anexarComprovanteNoFinalizar } from '../../testes/comprovante';
import { pedidoDeLimao } from '../../testes/cozinha';
import { abrirNoAdm } from '../../testes/estoque';
import { renderizarApp } from '../../testes/renderizar';

const TORTA = 'torta-mousse-de-alho-poro';
const RETIRADA = 'Rua do Buffet, 100, Centro';
/** Segunda a sábado das 08:00 às 20:00, de hora em hora; domingo fechado. */
const HORARIO: HorarioDeFuncionamento = {
  intervaloMinutos: 60,
  dias: [{ aberto: false, inicio: '', fim: '' }, ...Array.from({ length: 6 }, () => ({ aberto: true, inicio: '08:00', fim: '20:00' }))],
};

async function preparar(horario?: HorarioDeFuncionamento) {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  localStorage.setItem('encomendas:sessao-cliente', conta.id);
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11912345678', enderecoRetirada: RETIRADA, ...(horario && { horarioDeRetirada: horario }) });
  localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: TORTA, modo: 'unidades', quantidade: 1 }]));
  return repos;
}

describe('Finalizar: a retirada com o horário de funcionamento', () => {
  it('escolhe o dia entre os próximos dias abertos e o horário dentro do funcionamento; outra pessoa retira; o pedido guarda e as telas mostram', async () => {
    const u = userEvent.setup();
    const repos = await preparar(HORARIO);
    const tela = renderizarApp('/finalizar', { repositorios: repos });
    await u.type(await screen.findByLabelText('WhatsApp'), '11987654321');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await u.click(await screen.findByRole('radio', { name: 'Retirar no Local' }));
    expect(screen.queryByLabelText('Horário para Receber o Pedido')).toBeNull();
    // quem retira: a cliente, a não ser que outra pessoa vá
    expect(screen.getByText('Ana Souza')).toBeInTheDocument();
    await u.click(screen.getByRole('checkbox', { name: 'Outra Pessoa Vai Retirar' }));
    // sem escolher, não segue
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Escolha o Dia da Retirada.')).toBeInTheDocument();
    expect(screen.getByText('Informe o Nome de Quem Vai Retirar.')).toBeInTheDocument();
    await u.type(screen.getByLabelText('Nome de Quem Vai Retirar'), 'Bruno Lima');
    await u.type(screen.getByLabelText('Contato de Quem Vai Retirar'), '11955554444');

    // os dias oferecidos: só os abertos (nenhum domingo), a partir de hoje
    const dias = diasParaRetirada(HORARIO, new Date());
    const dia = screen.getByLabelText('Dia da Retirada');
    const opcoes = within(dia).getAllByRole('option').slice(1);
    expect(opcoes.map((o) => o.getAttribute('value'))).toEqual(dias.map((d) => d.data));
    expect(opcoes.some((o) => o.textContent?.startsWith('Domingo'))).toBe(false);
    const escolhido = dias.find((d) => d.horarios.includes('10:00'))!;
    await u.selectOptions(dia, escolhido.data);
    const hora = screen.getByLabelText('Horário da Retirada');
    expect(within(hora).getAllByRole('option').slice(1).map((o) => o.textContent)).toEqual(escolhido.horarios);
    expect(within(hora).queryByRole('option', { name: '20:00' })).toBeNull(); // o fim não é um horário de retirada
    await u.selectOptions(hora, '10:00');
    await u.click(screen.getByRole('button', { name: 'Continuar' }));
    await anexarComprovanteNoFinalizar(u);
    await u.click(await screen.findByRole('button', { name: 'Confirmar Encomenda' }));
    await screen.findByRole('heading', { name: 'Encomenda Recebida!' });

    const [pedido] = await repos.pedidos.listar();
    expect(pedido.horarioDaRetirada).toEqual({ data: escolhido.data, hora: '10:00' });
    expect(pedido.responsavelPelaRetirada).toEqual({ nome: 'Bruno Lima', contato: '(11) 95555-4444' });
    const rotulo = rotuloDoHorarioDaRetirada(pedido.horarioDaRetirada);
    const resumo = screen.getByRole('region', { name: 'Sua Encomenda' });
    expect(within(resumo).getByText('Horário da Retirada').nextSibling).toHaveTextContent(rotulo);
    expect(within(resumo).getByText('Responsável pela Retirada').parentElement).toHaveTextContent('Bruno Lima(11) 95555-4444');
    tela.unmount();

    // a página do pedido da cliente
    const pagina = renderizarApp(`/meus-pedidos/${pedido.id}`, { repositorios: repos });
    expect(await screen.findByText('Horário da Retirada')).toBeInTheDocument();
    expect(screen.getByText(rotulo)).toBeInTheDocument();
    pagina.unmount();

    // o detalhe do ADM e a comanda
    localStorage.removeItem('encomendas:sessao-cliente');
    const adm = await abrirNoAdm(`/adm/pedidos/${pedido.id}`, repos);
    expect(await screen.findByText('Responsável pela Retirada')).toBeInTheDocument();
    expect(screen.getByText(rotulo)).toBeInTheDocument();
    adm.unmount();
    renderizarApp(`/adm/pedidos/${pedido.id}/comanda`, { repositorios: repos });
    const comanda = await screen.findByRole('article', { name: 'Comanda' });
    expect(within(comanda).getByText('Horário da Retirada')).toBeInTheDocument();
    expect(within(comanda).getByText(rotulo)).toBeInTheDocument();
    expect(within(comanda).getByText('Bruno Lima')).toBeInTheDocument();
  });

  it('a cozinha vê o horário da retirada na comanda (sem o telefone de quem retira)', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.configuracao.salvar({ chavePix: '', whatsapp: '', enderecoRetirada: RETIRADA, horarioDeRetirada: HORARIO });
    const dia = diasParaRetirada(HORARIO, new Date()).find((d) => d.horarios.includes('11:00'))!;
    const p = await pedidoDeLimao(repos, 1, { responsavelPelaRetirada: { nome: 'Bruno Lima', contato: '(11) 95555-4444' }, horarioDaRetirada: { data: dia.data, hora: '11:00' } });
    const comanda = (await repos.tarefas.comandas()).find((c) => c.pedidoId === p.id)!;
    expect(comanda.horarioDaRetirada).toBe(rotuloDoHorarioDaRetirada({ data: dia.data, hora: '11:00' }));
    expect(JSON.stringify(comanda)).not.toContain('95555');
  });
});

describe('Configurações › Horário de Funcionamento para Retirada', () => {
  it('sem nada configurado, avisa que a retirada fica a combinar; marcar os dias, salvar e o horário passa a valer', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const { u } = await abrirNoAdm('/adm/configuracoes?aba=horario-de-funcionamento-para-retirada', repos);
    const secao = within(await screen.findByRole('region', { name: 'Horário de Funcionamento para Retirada' }));
    expect(secao.getByRole('note', { name: 'Sem Horário Configurado' })).toHaveTextContent('Combinar o Horário com o Buffet');
    // nada vem marcado de fábrica
    for (const dia of ['Domingo', 'Segunda-Feira', 'Sábado']) expect(secao.getByRole('checkbox', { name: dia })).not.toBeChecked();
    await u.click(secao.getByRole('checkbox', { name: 'Segunda-Feira' }));
    await u.click(secao.getByRole('button', { name: 'Salvar Horário' }));
    expect(await secao.findByText('Segunda-Feira: Informe o Início e o Fim no Formato 09:00.')).toBeInTheDocument();
    await u.type(secao.getByLabelText('Segunda-Feira: Início'), '0900');
    await u.type(secao.getByLabelText('Segunda-Feira: Fim'), '1200');
    expect(secao.queryByLabelText('Intervalo entre os Horários')).toBeNull(); // o bloco do intervalo saiu (16/10/2026)
    await u.click(secao.getByRole('button', { name: 'Salvar Horário' }));
    await waitFor(async () => expect((await repos.configuracao.obter()).horarioDeRetirada?.dias[1]).toEqual({ aberto: true, inicio: '09:00', fim: '12:00' }));
    expect((await repos.configuracao.obter()).horarioDeRetirada?.intervaloMinutos).toBe(30);
    await waitFor(() => expect(secao.queryByRole('note', { name: 'Sem Horário Configurado' })).toBeNull());
  });
});
