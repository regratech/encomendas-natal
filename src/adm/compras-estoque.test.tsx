import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { renderizarApp } from '../../testes/renderizar';

type Usuario = ReturnType<typeof userEvent.setup>;

const LIMAO = { produtoId: 'torta-de-limao-com-merengue-tostado-20cm', nome: 'Torta de Limão com Merengue Tostado - 20cm' };

async function entrarNoAdm(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

const insumoDoTeste = (repos: Repositorios, nome: string, extra: { estoqueMinimo?: number } = {}) =>
  repos.insumos.salvar({ nome, categoria: 'Teste', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir', ...extra });

async function abrirLista(repos: Repositorios) {
  const u = userEvent.setup();
  renderizarApp('/adm/compras', { repositorios: repos });
  await entrarNoAdm(u);
  await screen.findByRole('heading', { name: 'Lista de Compras', level: 1 });
  return u;
}

const linha = (nome: RegExp) => within(screen.getByRole('table', { name: 'Lista de Compras' })).getByRole('row', { name: nome });
const comprado = (nome: RegExp) => within(screen.getByRole('table', { name: 'Comprados' })).getByRole('row', { name: nome });
const saldoDe = async (repos: Repositorios, id: string) => (await repos.insumos.listar()).find((i) => i.id === id)!.saldo;

describe('ADM: Lista de Compras — itens manuais, quantidade, alertas do estoque e entrada no estoque', () => {
  it('Adicionar Item: a regra recusa o vazio; o insumo do cadastro é sugerido e traz a unidade; o item entra com a origem Manual', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await insumoDoTeste(repos, 'Chocolate do teste');
    const u = await abrirLista(repos);
    expect(await screen.findByText('Nenhum Ingrediente na Lista.')).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: 'Adicionar Item' }));
    const janela = await screen.findByRole('dialog', { name: 'Adicionar Item' });
    await u.click(within(janela).getByRole('button', { name: 'Adicionar' }));
    expect(await within(janela).findByRole('alert')).toHaveTextContent('Informe o Nome do Item.');
    // a unidade aparece uma vez só: o rótulo do campo (a opção vazia é "Escolha", não repete "Unidade")
    expect(within(janela).getAllByText('Unidade')).toHaveLength(1);
    expect(within(janela).getByRole('option', { name: 'Escolha' })).toBeInTheDocument();

    // sugestão do cadastro: a unidade do insumo já vem escolhida
    expect(janela.querySelector('datalist option[value="Chocolate do teste"]')).not.toBeNull();
    await u.type(within(janela).getByLabelText('Nome'), 'Chocolate do teste');
    expect(within(janela).getByLabelText('Unidade')).toHaveValue('kg');
    await u.type(within(janela).getByLabelText('Quantidade'), '1,5');
    await u.click(within(janela).getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(within(await screen.findByRole('table', { name: 'Lista de Compras' })).getByRole('row', { name: /Chocolate do teste/ })).toHaveTextContent('1,5 kg');
    expect(within(linha(/Chocolate do teste/)).getByText('Manual')).toBeInTheDocument();

    // item que não está no cadastro: nome, quantidade e unidade à mão
    await u.click(screen.getByRole('button', { name: 'Adicionar Item' }));
    const outra = await screen.findByRole('dialog', { name: 'Adicionar Item' });
    await u.type(within(outra).getByLabelText('Nome'), 'Fita de cetim');
    await u.type(within(outra).getByLabelText('Quantidade'), '3');
    await u.selectOptions(within(outra).getByLabelText('Unidade'), 'und');
    await u.click(within(outra).getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(linha(/Fita de cetim/)).toHaveTextContent('3 und');
    expect((await repos.compras.listar()).map((i) => [i.nome, i.partes.map((p) => [p.origem, p.quantidade, p.unidade])])).toEqual([
      ['Chocolate do teste', [['manual', 1.5, 'kg']]],
      ['Fita de cetim', [['manual', 3, 'und']]],
    ]);
  });

  it('a quantidade se edita na própria célula: clicar no número abre o campo; Enter grava, Esc desiste, sair do campo grava; a regra recusa o que não é maior que zero; sem o ícone de lápis', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.compras.adicionarManual({ nome: 'Fita de cetim', unidade: 'und', quantidade: 3 });
    const u = await abrirLista(repos);
    const numero = await screen.findByRole('button', { name: 'Editar Quantidade: Fita de cetim' });
    // o próprio número é o botão (dentro da célula da quantidade); não há mais um botão de lápis na linha
    expect(numero).toHaveTextContent('3 und');
    expect(within(linha(/Fita de cetim/)).getAllByRole('button', { name: /Quantidade/ })).toHaveLength(1);
    expect(linha(/Fita de cetim/).querySelector('svg.lucide-pencil')).toBeNull();

    // Esc desiste: nada muda
    await u.click(numero);
    let campo = within(linha(/Fita de cetim/)).getByRole('textbox', { name: 'Quantidade: Fita de cetim' });
    expect(campo).toHaveValue('3');
    expect(campo).toHaveFocus();
    await u.clear(campo);
    await u.type(campo, '9{Escape}');
    expect(within(linha(/Fita de cetim/)).queryByRole('textbox')).toBeNull();
    expect(linha(/Fita de cetim/)).toHaveTextContent('3 und');
    expect((await repos.compras.listar())[0].partes[0].quantidade).toBe(3);

    // zero e texto: recusa, o campo continua aberto com o aviso
    await u.click(screen.getByRole('button', { name: 'Editar Quantidade: Fita de cetim' }));
    campo = within(linha(/Fita de cetim/)).getByRole('textbox', { name: 'Quantidade: Fita de cetim' });
    await u.clear(campo);
    await u.type(campo, '0{Enter}');
    expect(await within(linha(/Fita de cetim/)).findByRole('alert')).toHaveTextContent('A Quantidade Precisa Ser Maior que Zero.');
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    await u.clear(campo);
    await u.type(campo, 'abc{Enter}');
    expect(within(linha(/Fita de cetim/)).getByRole('alert')).toHaveTextContent('Informe um Número (em und).');
    expect((await repos.compras.listar())[0].partes[0].quantidade).toBe(3);

    // Enter grava e a célula mostra na hora
    await u.clear(campo);
    await u.type(campo, '5{Enter}');
    await waitFor(() => expect(within(linha(/Fita de cetim/)).queryByRole('textbox')).toBeNull());
    expect(linha(/Fita de cetim/)).toHaveTextContent('5 und');
    await waitFor(async () => expect((await repos.compras.listar())[0].partes[0].quantidade).toBe(5));

    // sair do campo (Tab) também grava
    await u.click(screen.getByRole('button', { name: 'Editar Quantidade: Fita de cetim' }));
    campo = within(linha(/Fita de cetim/)).getByRole('textbox', { name: 'Quantidade: Fita de cetim' });
    await u.clear(campo);
    await u.type(campo, '7');
    await u.tab();
    await waitFor(async () => expect((await repos.compras.listar())[0].partes[0].quantidade).toBe(7));
    await waitFor(() => expect(linha(/Fita de cetim/)).toHaveTextContent('7 und'));
  });

  it('item com mais de uma origem: clicar na quantidade abre a janela com um campo por origem (a soma não é espalhada sozinha)', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.compras.adicionarManual({ nome: 'Fita de cetim', unidade: 'und', quantidade: 3 });
    await repos.compras.adicionar({ nome: 'Fita de cetim', unidade: 'und', quantidade: 2 }, `produto:${LIMAO.produtoId}`);
    const u = await abrirLista(repos);
    await u.click(await screen.findByRole('button', { name: 'Editar Quantidade: Fita de cetim' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Editar Quantidade: Fita de cetim' }));
    expect(janela.getByLabelText('Manual')).toHaveValue('3');
    await u.clear(janela.getByLabelText('Manual'));
    await u.type(janela.getByLabelText('Manual'), '4');
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(linha(/Fita de cetim/)).toHaveTextContent('6 und'));
  });

  it('alerta automático: abrir a página verifica o estoque; o item traz o motivo (zerado ou mínimo) e a quantidade a definir vira quantidade', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const farinha = await insumoDoTeste(repos, 'Farinha do teste', { estoqueMinimo: 5 }); // saldo 0, mínimo 5: zerado, faltam 5 kg
    const acucar = await insumoDoTeste(repos, 'Açúcar do teste', { estoqueMinimo: 5 });
    await repos.estoque.lancar({ alvo: 'insumo', alvoId: acucar.id, tipo: 'compra', quantidade: 3, chaveDaOperacao: 'teste-acucar' }); // saldo 3, mínimo 5: faltam 2 kg
    const sal = await insumoDoTeste(repos, 'Sal do teste'); // sem mínimo, com movimentação e saldo zero: quantidade a definir
    await repos.estoque.lancar({ alvo: 'insumo', alvoId: sal.id, tipo: 'compra', quantidade: 1, chaveDaOperacao: 'teste-sal-entra' });
    await repos.estoque.lancar({ alvo: 'insumo', alvoId: sal.id, tipo: 'consumo', quantidade: 1, chaveDaOperacao: 'teste-sal-sai' });
    await insumoDoTeste(repos, 'Fermento do teste'); // nunca movimentado e sem mínimo: não avisa
    // a lista some (como se a verificação nunca tivesse rodado): quem a refaz é a abertura da página
    localStorage.setItem('encomendas:lista-de-compras', '[]');

    const u = await abrirLista(repos);
    await screen.findByRole('table', { name: 'Lista de Compras' });
    expect(within(linha(/Farinha do teste/)).getByText('Alerta Automático')).toBeInTheDocument();
    expect(within(linha(/Farinha do teste/)).getByText('Estoque Zerado')).toBeInTheDocument();
    expect(linha(/Farinha do teste/)).toHaveTextContent('5 kg');
    expect(within(linha(/Açúcar do teste/)).getByText('Estoque Mínimo')).toBeInTheDocument();
    expect(linha(/Açúcar do teste/)).toHaveTextContent('2 kg');
    expect(within(linha(/Sal do teste/)).getByText('A Definir')).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Fermento do teste/ })).toBeNull();
    // verificar de novo não duplica
    await repos.compras.verificarEstoque();
    expect((await repos.compras.listar()).filter((i) => i.nome === farinha.nome)).toHaveLength(1);

    await u.click(screen.getByRole('button', { name: 'Definir Quantidade: Sal do teste' }));
    const campo = within(linha(/Sal do teste/)).getByRole('textbox', { name: 'Quantidade: Sal do teste' });
    expect(campo).toHaveValue('');
    await u.type(campo, '4{Enter}');
    await waitFor(() => expect(linha(/Sal do teste/)).toHaveTextContent('4 kg'));
    expect(within(linha(/Sal do teste/)).queryByText('A Definir')).toBeNull();
  });

  it('comprado → Registrar Entrada no Estoque uma vez só: o saldo sobe uma vez, o item fica como entrada registrada e não é mais oferecido', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const chocolate = await insumoDoTeste(repos, 'Chocolate do teste');
    await repos.compras.adicionarManual({ nome: 'Chocolate do teste', unidade: 'g', quantidade: 2500 });
    await repos.compras.adicionarManual({ nome: 'Fita de cetim', unidade: 'und', quantidade: 3 });
    const u = await abrirLista(repos);
    await u.click(await screen.findByRole('button', { name: 'Marcar como Comprado: Chocolate do teste' }));
    await u.click(await screen.findByRole('button', { name: 'Marcar como Comprado: Fita de cetim' }));
    await screen.findByRole('button', { name: 'Desfazer: Fita de cetim' }); // "Comprados" já aberto depois de marcar

    // sem insumo no cadastro: a mensagem da regra, e nada entra no estoque
    await u.click(within(comprado(/Fita de cetim/)).getByRole('button', { name: 'Registrar Entrada no Estoque: Fita de cetim' }));
    expect(await within(comprado(/Fita de cetim/)).findByRole('alert')).toHaveTextContent('Cadastre o Insumo "Fita de cetim" Antes de Registrar a Entrada no Estoque.');
    expect(await repos.estoque.movimentacoes()).toHaveLength(0);

    await u.click(within(comprado(/Chocolate do teste/)).getByRole('button', { name: 'Registrar Entrada no Estoque: Chocolate do teste' }));
    const janela = await screen.findByRole('dialog', { name: 'Registrar Entrada no Estoque: Chocolate do teste' });
    expect(within(janela).getByLabelText('Quantidade Comprada')).toHaveValue('2,5'); // 2500 g, na unidade do insumo (kg)
    await u.click(within(janela).getByRole('button', { name: 'Registrar Entrada' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await within(comprado(/Chocolate do teste/)).findByText('Entrada Registrada no Estoque')).toBeInTheDocument();
    // nem registrar de novo, nem desfazer: só "Apagar dos Concluídos"
    expect(within(comprado(/Chocolate do teste/)).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Apagar dos Concluídos: Chocolate do teste']);
    expect(await saldoDe(repos, chocolate.id)).toBe(2.5);
    const movimentacoes = await repos.estoque.movimentacoes({ alvo: 'insumo', alvoId: chocolate.id });
    expect(movimentacoes.map((m) => [m.tipo, m.quantidade, m.unidade, m.origem])).toEqual([['compra', 2.5, 'kg', 'compra:chocolate do teste']]);

    // segunda tentativa: impossível, e o saldo não sobe de novo
    await expect(repos.compras.registrarEntrada('chocolate do teste')).rejects.toThrow('Não há compra deste item esperando a entrada no estoque.');
    expect(await saldoDe(repos, chocolate.id)).toBe(2.5);
    expect(await repos.estoque.movimentacoes()).toHaveLength(1);
  });

  it('um item, várias origens: a quantidade soma na unidade do insumo e cada origem aparece; os filtros separam por situação e por origem', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const chocolate = await insumoDoTeste(repos, 'Chocolate do teste');
    const receita = await repos.receitas.criar({
      titulo: 'Brigadeiro do teste',
      categoria: '',
      componentes: [{ tipo: 'insumo', id: chocolate.id, quantidade: 200, unidade: 'g' }],
      rendimento: { quantidade: 1, unidade: 'kg' },
    });
    await repos.compras.adicionarFaltasDaReceita(receita.id); // 0,2 kg
    await repos.compras.adicionar({ nome: 'Chocolate do teste', unidade: 'g', quantidade: 300 }, `produto:${LIMAO.produtoId}`);
    await repos.compras.adicionarManual({ nome: 'Chocolate do teste', unidade: 'kg', quantidade: 1 });
    await repos.compras.adicionarManual({ nome: 'Fita de cetim', unidade: 'und', quantidade: 3 });
    await repos.compras.adicionarManual({ nome: 'Laço', unidade: 'und', quantidade: 2 });
    await repos.compras.comprar('laco');
    const u = await abrirLista(repos);

    const item = await waitFor(() => linha(/Chocolate do teste/));
    expect(within(screen.getByRole('table', { name: 'Lista de Compras' })).getAllByRole('row', { name: /Chocolate do teste/ })).toHaveLength(1);
    expect(within(item).getByText('1,5 kg')).toBeInTheDocument(); // 0,2 kg + 300 g + 1 kg
    expect(within(item).getByText('Manual')).toBeInTheDocument();
    expect(within(item).getByText('Receita')).toBeInTheDocument();
    expect(within(item).getByText('Brigadeiro do teste')).toBeInTheDocument();
    expect(within(item).getByText('Produção')).toBeInTheDocument();
    expect(await within(item).findByText(LIMAO.nome)).toBeInTheDocument();

    // por origem
    await u.selectOptions(screen.getByRole('combobox', { name: 'Origem' }), 'Receita');
    expect(linha(/Chocolate do teste/)).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Fita de cetim/ })).toBeNull();
    await u.selectOptions(screen.getByRole('combobox', { name: 'Origem' }), 'Alerta Automático');
    expect(screen.getByText('Nenhum Item com Esta Origem.')).toBeInTheDocument();
    await u.selectOptions(screen.getByRole('combobox', { name: 'Origem' }), 'Todas as Origens');

    // por situação
    await u.selectOptions(screen.getByRole('combobox', { name: 'Situação' }), 'Comprados');
    expect(screen.queryByRole('table', { name: 'Lista de Compras' })).toBeNull();
    expect(comprado(/Laço/)).toHaveTextContent('2 und');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Situação' }), 'Pendentes');
    expect(linha(/Fita de cetim/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Comprados/ })).toBeNull();
  });
});

describe('Editar Quantidade na unidade do insumo (rodada de 14/10)', () => {
  it('o que veio da Ordem de Produção em g aparece em kg (a unidade do insumo); aceita g ou kg digitado junto; grava convertido na mesma parte, sem duplicar', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await insumoDoTeste(repos, 'Chocolate do teste'); // em kg
    const origem = `produto:${LIMAO.produtoId}`;
    await repos.compras.adicionar({ nome: 'Chocolate do teste', unidade: 'g', quantidade: 560 }, origem);
    const u = await abrirLista(repos);

    await u.click(await screen.findByRole('button', { name: 'Editar Quantidade: Chocolate do teste' }));
    let campo = within(linha(/Chocolate do teste/)).getByRole('textbox', { name: 'Quantidade: Chocolate do teste' });
    expect(campo).toHaveValue('0,56');
    expect(within(linha(/Chocolate do teste/)).getByText('kg')).toBeInTheDocument();
    await u.clear(campo);
    await u.type(campo, '0,8{Enter}');
    await waitFor(async () => expect((await repos.compras.listar())[0].partes).toEqual([{ origem, unidade: 'g', quantidade: 800, editada: true }]));

    // noutra unidade da mesma medida, digitada junto: 900 g
    await u.click(screen.getByRole('button', { name: 'Editar Quantidade: Chocolate do teste' }));
    campo = within(linha(/Chocolate do teste/)).getByRole('textbox', { name: 'Quantidade: Chocolate do teste' });
    await u.clear(campo);
    await u.type(campo, '900 g{Enter}');
    await waitFor(async () => expect((await repos.compras.listar())[0].partes).toEqual([{ origem, unidade: 'g', quantidade: 900, editada: true }]));
    await waitFor(() => expect(linha(/Chocolate do teste/)).toHaveTextContent('900 g'));

    // unidade de outra medida não vale
    await u.click(screen.getByRole('button', { name: 'Editar Quantidade: Chocolate do teste' }));
    campo = within(linha(/Chocolate do teste/)).getByRole('textbox', { name: 'Quantidade: Chocolate do teste' });
    await u.clear(campo);
    await u.type(campo, '2 L{Enter}');
    expect(within(linha(/Chocolate do teste/)).getByRole('alert')).toHaveTextContent('Informe um Número (em g ou kg).');
  });
});
