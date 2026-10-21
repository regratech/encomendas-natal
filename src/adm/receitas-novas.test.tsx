import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { renderizarApp } from '../../testes/renderizar';

type Usuario = ReturnType<typeof userEvent.setup>;

async function entrarNoAdm(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

/** Insumos e um preparo pronto com preços redondos: 100 g de chocolate = R$ 2,00; 500 ml de leite = R$ 3,00; 2 ovos = R$ 2,00; 200 g de creme = R$ 2,00. */
async function cadastro(repos: Repositorios) {
  const base = { categoria: 'Teste', alertaQuando: 'atingir' as const, fc: 1 };
  const chocolate = await repos.insumos.salvar({ ...base, nome: 'Chocolate do teste', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1 });
  const leite = await repos.insumos.salvar({ ...base, nome: 'Leite do teste', unidade: 'L', precoPorEmbalagem: 6, quantidadeNaEmbalagem: 1 });
  const ovo = await repos.insumos.salvar({ ...base, nome: 'Ovo do teste', unidade: 'und', precoPorEmbalagem: 12, quantidadeNaEmbalagem: 12 });
  const creme = await repos.preparos.salvar({ nome: 'Creme do teste', unidade: 'kg', custoUnitario: 10 });
  return { chocolate, leite, ovo, creme };
}

/** A receita pronta, direto nos dados: 100 g de chocolate, 500 ml de leite e 2 ovos; rende 2 kg; custa R$ 7,00. */
async function receitaGuardada(repos: Repositorios) {
  const c = await cadastro(repos);
  const receita = await repos.receitas.criar({
    titulo: 'Brigadeiro do teste',
    categoria: 'Sobremesas',
    componentes: [
      { tipo: 'insumo', id: c.chocolate.id, quantidade: 100, unidade: 'g' },
      { tipo: 'insumo', id: c.leite.id, quantidade: 500, unidade: 'ml' },
      { tipo: 'insumo', id: c.ovo.id, quantidade: 2, unidade: 'und' },
    ],
    rendimento: { quantidade: 2, unidade: 'kg' },
  });
  return { ...c, receita };
}

async function escolher(u: Usuario, nome: string, quantidade: string, unidade?: string) {
  await u.type(screen.getByRole('searchbox', { name: 'Buscar insumo ou preparo pronto' }), nome.slice(0, 6));
  await u.click(await screen.findByRole('button', { name: `Adicionar ${nome}` }));
  await u.type(screen.getByRole('textbox', { name: `Quantidade de ${nome}` }), quantidade);
  if (unidade) await u.selectOptions(screen.getByRole('combobox', { name: `Unidade de ${nome}` }), unidade);
}

const numeros = () => screen.getByRole('region', { name: 'Números da receita' });
const linhaDaFicha = (nome: RegExp) => within(screen.getByRole('table', { name: 'Ingredientes' })).getByRole('row', { name: nome });

describe('ADM: receitas novas (insumos e preparos prontos)', () => {
  it('Nova receita: vários ingredientes, custo de cada um, total e custo por unidade do rendimento; salva e abre a ficha; aparece na lista com as da planilha', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await cadastro(repos);
    renderizarApp('/adm/receitas', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('link', { name: 'Nova receita' }));
    expect(await screen.findByRole('heading', { name: 'Nova receita', level: 1 })).toBeInTheDocument();

    await u.type(screen.getByLabelText('Nome'), 'Brigadeiro do teste');
    await u.type(screen.getByLabelText('Descrição (opcional)'), 'Enrolar frio');
    await u.selectOptions(screen.getByLabelText('Categoria'), 'Sobremesas');
    await escolher(u, 'Chocolate do teste', '100', 'g');
    await escolher(u, 'Leite do teste', '500', 'ml');
    await escolher(u, 'Ovo do teste', '2');
    await escolher(u, 'Creme do teste', '200', 'g');
    const ingredientes = screen.getByRole('list', { name: 'Ingredientes da receita' });
    expect(within(ingredientes).getAllByRole('listitem')).toHaveLength(4);
    expect(within(within(ingredientes).getByRole('listitem', { name: 'Chocolate do teste' })).getByText('R$ 2,00')).toBeInTheDocument();
    expect(within(within(ingredientes).getByRole('listitem', { name: 'Chocolate do teste' })).getByText('R$ 0,02/g')).toBeInTheDocument();
    expect(within(within(ingredientes).getByRole('listitem', { name: 'Leite do teste' })).getByText('R$ 3,00')).toBeInTheDocument();
    expect(within(within(ingredientes).getByRole('listitem', { name: 'Creme do teste' })).getByText('Preparo pronto')).toBeInTheDocument();

    await u.type(screen.getByRole('textbox', { name: 'Quantidade do rendimento' }), '2');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Unidade do rendimento' }), 'kg');
    const custo = screen.getByRole('region', { name: 'Rendimento e custo' });
    expect(within(custo).getByText('R$ 9,00')).toBeInTheDocument();
    expect(within(custo).getByText('R$ 4,50/kg')).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: 'Salvar receita' }));
    expect(await screen.findByRole('heading', { name: 'Brigadeiro do teste', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Receita salva')).toBeInTheDocument();
    expect(screen.getByText('Enrolar frio')).toBeInTheDocument();
    expect(within(numeros()).getByText('R$ 9,00')).toBeInTheDocument();
    expect(within(numeros()).getByText('2 kg')).toBeInTheDocument();
    expect(within(numeros()).getByText('R$ 4,50/kg')).toBeInTheDocument();

    const guardada = (await repos.receitas.listar()).find((r) => r.titulo === 'Brigadeiro do teste')!;
    expect(guardada.blocos).toEqual([]);
    expect(guardada.descricao).toBe('Enrolar frio');
    expect(guardada.rendimento).toEqual({ quantidade: 2, unidade: 'kg' });
    expect(guardada.componentes?.map((c) => [c.tipo, c.quantidade, c.unidade])).toEqual([
      ['insumo', 100, 'g'],
      ['insumo', 500, 'ml'],
      ['insumo', 2, 'und'],
      ['preparo', 200, 'g'],
    ]);

    // na lista: a nova junto das da planilha, que continuam com o custo de sempre
    await u.click(screen.getByRole('link', { name: 'Voltar' }));
    const nova = await screen.findByRole('link', { name: /Brigadeiro do teste/ });
    expect(within(nova).getByText('R$ 9,00')).toBeInTheDocument();
    expect(within(nova).getByText('4 ingredientes')).toBeInTheDocument();
    const torta = screen.getByRole('link', { name: /Torta de limão com merengue tostado/ });
    expect(within(torta).getByText('R$ 31,38')).toBeInTheDocument();
    expect(within(torta).getByText('4 preparos')).toBeInTheDocument();
    // a busca por ingrediente também acha a receita nova
    await u.type(screen.getByRole('searchbox', { name: 'Buscar receita' }), 'leite do teste');
    expect(screen.getByRole('link', { name: /Brigadeiro do teste/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Torta de limão com merengue tostado/ })).toBeNull();
  });

  it('a busca de ingredientes põe primeiro o nome igual e os que começam pelo termo: "mel" mostra o Mel mesmo com muitos que só têm "mel" no meio (21/10/2026)', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const base = { categoria: 'Teste', alertaQuando: 'atingir' as const, fc: 1, unidade: 'kg' as const, precoPorEmbalagem: 10, quantidadeNaEmbalagem: 1 };
    // o "Mel" já vem das receitas da planilha; dez nomes que vêm antes dele na ordem alfabética e só têm "mel" no meio
    for (const nome of ['Agua de mel teste', 'Bala de mel teste', 'Blister de mel teste', 'Bolo de mel teste', 'Cafe melado teste', 'Cha de mel teste', 'Doce de mel teste', 'Favo de mel teste', 'Flor de mel teste', 'Geleia de mel teste'])
      await repos.insumos.salvar({ ...base, nome });
    renderizarApp('/adm/receitas', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('link', { name: 'Nova receita' }));
    await u.type(await screen.findByRole('searchbox', { name: 'Buscar insumo ou preparo pronto' }), 'mel');
    const achados = within(await screen.findByRole('list', { name: 'Resultado da busca' })).getAllByRole('button');
    expect(achados[0]).toHaveAttribute('aria-label', 'Adicionar Mel');
  });

  it('salvar uma receita nova com a lista demorando para responder (como na internet) abre a receita, nunca "Receita não encontrada" (21/10/2026)', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await cadastro(repos);
    renderizarApp('/adm/receitas', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('link', { name: 'Nova receita' }));
    await screen.findByRole('heading', { name: 'Nova receita', level: 1 });
    // daqui em diante, cada leitura da lista de receitas demora
    const listar = repos.receitas.listar.bind(repos.receitas);
    vi.spyOn(repos.receitas, 'listar').mockImplementation(async () => {
      await new Promise((ok) => setTimeout(ok, 300));
      return listar();
    });
    await u.type(screen.getByLabelText('Nome'), 'Brie do teste');
    await u.selectOptions(screen.getByLabelText('Categoria'), 'Pratos Principais');
    await escolher(u, 'Chocolate do teste', '100', 'g');
    await u.type(screen.getByRole('textbox', { name: 'Quantidade do rendimento' }), '1');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Unidade do rendimento' }), 'und');
    const visto: string[] = [];
    const observador = new MutationObserver(() => {
      if (document.body.textContent?.includes('Receita não encontrada')) visto.push('não encontrada');
    });
    observador.observe(document.body, { childList: true, subtree: true, characterData: true });
    await u.click(screen.getByRole('button', { name: 'Salvar receita' }));
    expect(await screen.findByRole('heading', { name: 'Brie do teste', level: 1 }, { timeout: 3000 })).toBeInTheDocument();
    observador.disconnect();
    expect(visto).toEqual([]);
  });

  it('o insumo desativado não é oferecido na busca de ingredientes', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const { leite } = await cadastro(repos);
    await repos.insumos.definirAtivo(leite.id, false);
    renderizarApp('/adm/receitas', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('link', { name: 'Nova receita' }));
    await u.type(await screen.findByRole('searchbox', { name: 'Buscar insumo ou preparo pronto' }), 'do teste');
    expect(await screen.findByRole('button', { name: 'Adicionar Chocolate do teste' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Adicionar Leite do teste' })).toBeNull();
  });

  it('salvar sem preencher mostra as mensagens da regra e não grava nada', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const antes = (await repos.receitas.listar()).length;
    renderizarApp('/adm/receitas/nova', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Salvar receita' }));
    const aviso = await screen.findByRole('alert');
    expect(within(aviso).getByText('Escolha a categoria.')).toBeInTheDocument();
    expect(within(aviso).getByText('Informe o nome da receita.')).toBeInTheDocument();
    expect(within(aviso).getByText('Escolha pelo menos um insumo ou preparo pronto.')).toBeInTheDocument();
    expect(within(aviso).getByText('Informe a unidade do rendimento (g, kg, ml, L ou und).')).toBeInTheDocument();
    expect(within(aviso).getByText('O rendimento precisa ser maior que zero.')).toBeInTheDocument();
    expect(await repos.receitas.listar()).toHaveLength(antes);
  });

  it('"3 tomates": a linha em und de um insumo por kg pede o peso de 1 unidade uma vez e o custo, o total e o custo por rendimento aparecem na hora', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await repos.insumos.salvar({ categoria: 'Teste', alertaQuando: 'atingir', fc: 1.25, nome: 'Tomate do teste', unidade: 'kg', precoPorEmbalagem: 8, quantidadeNaEmbalagem: 1 });
    renderizarApp('/adm/receitas/nova', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: 'Nova receita', level: 1 });
    await u.type(screen.getByLabelText('Nome'), 'Molho do teste');
    await u.selectOptions(screen.getByLabelText('Categoria'), 'Acompanhamentos');
    await escolher(u, 'Tomate do teste', '200', 'g');
    const linha = () => within(screen.getByRole('listitem', { name: 'Tomate do teste' }));
    // em g o custo sai na hora: 0,2 kg × R$ 8 × FC 1,25
    expect(linha().getByText('R$ 2,00')).toBeInTheDocument();
    expect(linha().queryByLabelText(/Peso de 1 unidade/)).toBeNull();

    await u.clear(screen.getByRole('textbox', { name: 'Quantidade de Tomate do teste' }));
    await u.type(screen.getByRole('textbox', { name: 'Quantidade de Tomate do teste' }), '3');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Unidade de Tomate do teste' }), 'und');
    expect(linha().getByText('Informe o peso de 1 unidade para ver o custo.')).toBeInTheDocument();
    await u.type(screen.getByRole('textbox', { name: 'Peso de 1 unidade (g): Tomate do teste' }), '150');
    expect(linha().getByText('R$ 4,50')).toBeInTheDocument();
    expect(linha().getByText('R$ 1,50/und')).toBeInTheDocument();

    await u.type(screen.getByRole('textbox', { name: 'Quantidade do rendimento' }), '2');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Unidade do rendimento' }), 'und');
    const custo = screen.getByRole('region', { name: 'Rendimento e custo' });
    expect(within(custo).getByText('R$ 4,50')).toBeInTheDocument();
    expect(within(custo).getByText('R$ 2,25/und')).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: 'Salvar receita' }));
    expect(await screen.findByRole('heading', { name: 'Molho do teste', level: 1 })).toBeInTheDocument();
    const guardada = (await repos.receitas.listar()).find((r) => r.titulo === 'Molho do teste')!;
    expect(guardada.componentes).toEqual([expect.objectContaining({ quantidade: 3, unidade: 'und', pesoDaUnidade: 150 })]);
  });

  it('unidade incompatível: o seletor só oferece as da mesma medida (e und, com o peso de 1 unidade), a regra recusa a gravação e a ficha e a edição mostram o erro da regra', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const { chocolate, receita } = await receitaGuardada(repos);
    await expect(
      repos.receitas.criar({ titulo: 'Outra', categoria: 'Sobremesas', componentes: [{ tipo: 'insumo', id: chocolate.id, quantidade: 1, unidade: 'ml' }], rendimento: { quantidade: 1, unidade: 'kg' } }),
    ).rejects.toThrow('Chocolate do teste: a unidade ml não combina com a do cadastro (kg).');

    const tela = renderizarApp(`/adm/receitas/${receita.id}/editar`, { repositorios: repos });
    await entrarNoAdm(u);
    const unidade = await screen.findByRole('combobox', { name: 'Unidade de Chocolate do teste' });
    expect(within(unidade).getAllByRole('option').map((o) => o.textContent)).toEqual(['g', 'kg', 'und']);
    expect(within(screen.getByRole('combobox', { name: 'Unidade de Ovo do teste' })).getAllByRole('option').map((o) => o.textContent)).toEqual(['und']);
    tela.unmount();

    // o chocolate passa a ser medido em litros no cadastro: a receita, que pede gramas, fica com erro e sem total
    await repos.insumos.salvar({ id: chocolate.id, nome: chocolate.nome, categoria: 'Teste', unidade: 'L', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir' });
    const ficha = renderizarApp(`/adm/receitas/${receita.id}`, { repositorios: repos });
    const erro = 'Chocolate do teste: a unidade g não combina com a do cadastro (L).';
    expect(await screen.findByText(erro, undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(within(numeros()).queryByText(/R\$/)).toBeNull();
    ficha.unmount();

    renderizarApp(`/adm/receitas/${receita.id}/editar`, { repositorios: repos });
    expect(await screen.findByText(erro, undefined, { timeout: 5000 })).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Salvar receita' }));
    expect(screen.getAllByText(erro)).toHaveLength(2); // na linha do ingrediente e no aviso ao salvar
    expect(screen.getByRole('heading', { name: 'Editar receita', level: 1 })).toBeInTheDocument();
  });

  it('o custo da receita acompanha o preço do insumo; as receitas da planilha não mudam', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const { chocolate, receita } = await receitaGuardada(repos);
    const antes = renderizarApp(`/adm/receitas/${receita.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: 'Brigadeiro do teste', level: 1 });
    expect(within(numeros()).getByText('R$ 7,00')).toBeInTheDocument();
    expect(within(numeros()).getByText('R$ 3,50/kg')).toBeInTheDocument();
    antes.unmount();

    // o chocolate dobra de preço: 100 g passam de R$ 2,00 para R$ 4,00
    await repos.insumos.salvar({ id: chocolate.id, nome: chocolate.nome, categoria: 'Teste', unidade: 'kg', precoPorEmbalagem: 40, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir' });
    const depois = renderizarApp(`/adm/receitas/${receita.id}`, { repositorios: repos });
    await screen.findByRole('heading', { name: 'Brigadeiro do teste', level: 1 });
    expect(within(numeros()).getByText('R$ 9,00')).toBeInTheDocument();
    expect(within(numeros()).getByText('R$ 4,50/kg')).toBeInTheDocument();
    expect(within(linhaDaFicha(/Chocolate do teste/)).getByText('R$ 4,00')).toBeInTheDocument();
    depois.unmount();

    renderizarApp('/adm/receitas', { repositorios: repos });
    const torta = await screen.findByRole('link', { name: /Torta de limão com merengue tostado/ });
    expect(within(torta).getByText('R$ 31,38')).toBeInTheDocument();
  });

  it('editar a receita nova troca nome, quantidades e ingredientes', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const { receita } = await receitaGuardada(repos);
    renderizarApp(`/adm/receitas/${receita.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('link', { name: 'Editar' }));
    const nome = await screen.findByLabelText('Nome');
    expect(nome).toHaveValue('Brigadeiro do teste');
    await u.clear(nome);
    await u.type(nome, 'Brigadeiro branco');
    const chocolate = screen.getByRole('textbox', { name: 'Quantidade de Chocolate do teste' });
    expect(chocolate).toHaveValue('100');
    await u.clear(chocolate);
    await u.type(chocolate, '0,2');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Unidade de Chocolate do teste' }), 'kg');
    await u.click(screen.getByRole('button', { name: 'Remover Ovo do teste' }));
    expect(within(screen.getByRole('region', { name: 'Rendimento e custo' })).getByText('R$ 7,00')).toBeInTheDocument(); // 4,00 + 3,00
    await u.click(screen.getByRole('button', { name: 'Salvar receita' }));
    expect(await screen.findByRole('heading', { name: 'Brigadeiro branco', level: 1 })).toBeInTheDocument();
    const guardada = (await repos.receitas.listar()).find((r) => r.id === receita.id)!;
    expect(guardada.titulo).toBe('Brigadeiro branco');
    expect(guardada.componentes?.map((c) => [c.quantidade, c.unidade])).toEqual([
      [0.2, 'kg'],
      [500, 'ml'],
    ]);
  });

  it('a página de editar de uma receita da planilha volta para a receita, que continua como sempre', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/receitas/torta-de-limao-e-merengue/editar');
    await entrarNoAdm(u);
    expect(await screen.findByRole('heading', { name: 'Torta de limão com merengue tostado', level: 1 })).toBeInTheDocument();
    expect(within(numeros()).getByText('R$ 31,38')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Editar' })).toBeNull();
  });

  it('um produto ligado a uma receita nova continua abrindo, com o custo da planilha', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const { receita } = await receitaGuardada(repos);
    const produto = (await repos.produtos.listar()).find((p) => p.id === 'torta-de-limao-com-merengue-tostado-20cm')!;
    await repos.produtos.salvar({ ...produto, receitaId: receita.id });
    renderizarApp('/adm/produtos/' + produto.id, { repositorios: repos });
    await entrarNoAdm(u);
    const custo = await screen.findByRole('rowheader', { name: 'Custo da planilha' });
    expect(custo.closest('tr')!.querySelector('td')!.textContent!.replace(/\s/g, ' ')).toBe('R$ 18,30');
  });

  it('ficha técnica: todos os ingredientes, quantidades, custos, saldo e falta numa tela; as faltas vão para a lista de compras sem duplicar', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const { leite, receita } = await receitaGuardada(repos);
    // 2 L de leite em estoque: sobra; chocolate e ovo faltam inteiros
    await repos.estoque.lancar({ alvo: 'insumo', alvoId: leite.id, tipo: 'compra', quantidade: 2, chaveDaOperacao: 'teste-leite' });
    renderizarApp(`/adm/receitas/${receita.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    const tabela = await screen.findByRole('table', { name: 'Ingredientes' });
    expect(within(tabela).getAllByRole('row').slice(1)).toHaveLength(3);
    const celulas = (nome: RegExp) => [...linhaDaFicha(nome).querySelectorAll('td')].map((td) => td.textContent!.replace(/\s/g, ' ').trim());
    expect(celulas(/Chocolate do teste/)).toEqual(['Chocolate do teste', '100 g', 'R$ 0,02/g', 'R$ 2,00', '0 kg', '0,1 kg']);
    expect(celulas(/Leite do teste/)).toEqual(['Leite do teste', '500 ml', 'R$ 0,006/ml', 'R$ 3,00', '2 L', '']);
    expect(celulas(/Ovo do teste/)).toEqual(['Ovo do teste', '2 und', 'R$ 1,00/und', 'R$ 2,00', '0 und', '2 und']);
    expect(screen.getByText('2 itens em falta no estoque')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: 'Enviar para a lista de compras' }));
    expect(await screen.findByText('Itens enviados para a lista de compras')).toBeInTheDocument();
    expect(await within(linhaDaFicha(/Chocolate do teste/)).findByText('Na lista de compras')).toBeInTheDocument();
    expect(within(linhaDaFicha(/Leite do teste/)).queryByText('Na lista de compras')).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Enviar para a lista de compras' }));
    await waitFor(async () =>
      expect((await repos.compras.listar()).map((i) => [i.nome, i.partes.map((p) => [p.origem, p.quantidade, p.unidade])])).toEqual([
        ['Chocolate do teste', [[`receita:${receita.id}`, 0.1, 'kg']]],
        ['Ovo do teste', [[`receita:${receita.id}`, 2, 'und']]],
      ]),
    );

    // na Lista De Compras, cada item diz de qual receita veio
    await u.click(screen.getByRole('link', { name: 'Ver lista de compras' }));
    const lista = await screen.findByRole('table', { name: 'Lista de compras' });
    const chocolate = within(lista).getByRole('row', { name: /Chocolate do teste/ });
    expect(within(chocolate).getByText('Receita')).toBeInTheDocument();
    expect(within(chocolate).getByText('Brigadeiro do teste')).toBeInTheDocument();
    expect(within(chocolate).getByText('0,1 kg')).toBeInTheDocument();
    expect(within(lista).queryByRole('row', { name: /Leite do teste/ })).toBeNull();
  });
});
