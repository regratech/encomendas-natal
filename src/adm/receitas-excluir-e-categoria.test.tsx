import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, ErroDeAcesso, type Repositorios } from '@/dados/repositorios';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { renderizarApp } from '../../testes/renderizar';

type Usuario = ReturnType<typeof userEvent.setup>;

async function entrarNoAdm(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

/** Uma receita nova pronta (100 g de chocolate, rende 1 kg), sem nada ligado a ela. */
async function receitaGuardada(repos: Repositorios, categoria = 'Sobremesas') {
  const chocolate = await repos.insumos.salvar({ categoria: 'Teste', alertaQuando: 'atingir', fc: 1, nome: 'Chocolate do teste', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1 });
  const receita = await repos.receitas.criar({
    titulo: 'Brigadeiro do teste',
    categoria,
    componentes: [{ tipo: 'insumo', id: chocolate.id, quantidade: 100, unidade: 'g' }],
    rendimento: { quantidade: 1, unidade: 'kg' },
  });
  return { chocolate, receita };
}

const ID_DA_TORTA = 'torta-de-limao-com-merengue-tostado-20cm';

describe('ADM: excluir receita (21/10/2026)', () => {
  it('a receita sem uso: pergunta antes, exclui de vez e volta à lista já sem ela, com o aviso', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const { receita } = await receitaGuardada(repos);
    renderizarApp(`/adm/receitas/${receita.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: 'Brigadeiro do teste', level: 1 });

    // cancelar não apaga nada
    await u.click(screen.getByRole('button', { name: 'Excluir receita' }));
    let janela = await screen.findByRole('dialog', { name: 'Excluir a receita Brigadeiro do teste?' });
    expect(within(janela).getByText('Esta ação não pode ser desfeita.')).toBeInTheDocument();
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    expect((await repos.receitas.listar()).some((r) => r.id === receita.id)).toBe(true);

    await u.click(screen.getByRole('button', { name: 'Excluir receita' }));
    janela = await screen.findByRole('dialog', { name: 'Excluir a receita Brigadeiro do teste?' });
    const excluir = within(janela).getByRole('button', { name: 'Excluir' });
    await waitFor(() => expect(excluir).toBeEnabled()); // espera conferir os produtos e os preparos
    await u.click(excluir);

    expect(await screen.findByRole('heading', { name: 'Receitas', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Receita excluída.')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /Torta de limão com merengue tostado/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Brigadeiro do teste/ })).toBeNull();
    expect((await repos.receitas.listar()).some((r) => r.id === receita.id)).toBe(false);
  });

  it('a receita ligada a um produto: a janela diz onde ela está ligada, sem o botão de excluir, e nada é apagado', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const { receita } = await receitaGuardada(repos);
    const torta = (await repos.produtos.listar()).find((p) => p.id === ID_DA_TORTA)!;
    await repos.produtos.salvar({ ...torta, receitaId: receita.id });
    renderizarApp(`/adm/receitas/${receita.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: 'Brigadeiro do teste', level: 1 });
    await u.click(screen.getByRole('button', { name: 'Excluir receita' }));
    const janela = await screen.findByRole('dialog', { name: 'Excluir a receita Brigadeiro do teste?' });
    const mensagem = `Esta receita não pode ser excluída: está ligada a ${torta.nome} (produto).`;
    expect(await within(janela).findByText(mensagem)).toBeInTheDocument();
    expect(within(janela).queryByRole('button', { name: 'Excluir' })).toBeNull();
    expect(within(janela).getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();

    // a regra também vale direto nos dados
    await expect(repos.receitas.excluir(receita.id)).rejects.toThrow(mensagem);
    expect((await repos.receitas.listar()).some((r) => r.id === receita.id)).toBe(true);
  });

  it('a regra: o preparo pronto ligado e a tarefa aberta da cozinha também prendem a receita; a da planilha ligada ao produto fica', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const { receita } = await receitaGuardada(repos);
    const preparo = await repos.preparos.salvar({ nome: 'Brigadeiro pronto', unidade: 'kg', custoUnitario: 10, receitaId: receita.id });
    await expect(repos.receitas.excluir(receita.id)).rejects.toThrow('Esta receita não pode ser excluída: está ligada a Brigadeiro pronto (preparo pronto).');
    await repos.preparos.excluir(preparo.id);

    localStorage.setItem(
      'encomendas:tarefas-de-producao',
      JSON.stringify([
        { id: 't1', pedidoId: 'p1', pedidoNumero: 12, produtoId: 'x', produtoNome: 'X', receitaId: receita.id, bloco: 0, etapa: 'E', principal: true, unidades: 1, quantidade: 1, unidade: 'g', estado: 'Liberada', criadaEm: '', historico: [] },
        { id: 't2', pedidoId: 'p2', pedidoNumero: 13, produtoId: 'x', produtoNome: 'X', receitaId: receita.id, bloco: 0, etapa: 'E', principal: true, unidades: 1, quantidade: 1, unidade: 'g', estado: 'Concluída', criadaEm: '', historico: [] },
      ]),
    );
    await expect(repos.receitas.excluir(receita.id)).rejects.toThrow('Esta receita não pode ser excluída: está ligada a pedido #0012 (tarefa da cozinha).');
    localStorage.removeItem('encomendas:tarefas-de-producao');

    await repos.receitas.excluir(receita.id);
    expect((await repos.receitas.listar()).some((r) => r.id === receita.id)).toBe(false);

    const torta = (await repos.produtos.listar()).find((p) => p.id === ID_DA_TORTA)!;
    await expect(repos.receitas.excluir(torta.receitaId!)).rejects.toBeInstanceOf(ErroDeAcesso);
    await expect(repos.receitas.excluir('nao-existe')).rejects.toThrow('Receita não encontrada.');
  });
});

describe('ADM: categoria da receita (21/10/2026)', () => {
  it('é obrigatória na receita nova; salva, aparece na receita e na lista (no grupo e no filtro da categoria)', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await repos.insumos.salvar({ categoria: 'Teste', alertaQuando: 'atingir', fc: 1, nome: 'Chocolate do teste', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1 });
    const antes = (await repos.receitas.listar()).length;
    const tela = renderizarApp('/adm/receitas/nova', { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: 'Nova receita', level: 1 });
    const categoria = screen.getByLabelText('Categoria');
    expect(within(categoria).getAllByRole('option').map((o) => o.textContent)).toEqual(['Escolha a categoria', 'Tortas', 'Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas']);

    await u.type(screen.getByLabelText('Nome'), 'Brigadeiro do teste');
    await u.type(screen.getByRole('searchbox', { name: 'Buscar insumo ou preparo pronto' }), 'Chocol');
    await u.click(await screen.findByRole('button', { name: 'Adicionar Chocolate do teste' }));
    await u.type(screen.getByRole('textbox', { name: 'Quantidade de Chocolate do teste' }), '100');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Unidade de Chocolate do teste' }), 'g');
    await u.type(screen.getByRole('textbox', { name: 'Quantidade do rendimento' }), '1');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Unidade do rendimento' }), 'kg');
    await u.click(screen.getByRole('button', { name: 'Salvar receita' }));
    expect(within(await screen.findByRole('alert')).getByText('Escolha a categoria.')).toBeInTheDocument();
    expect(await repos.receitas.listar()).toHaveLength(antes);
    // direto nos dados também
    await expect(
      repos.receitas.criar({ titulo: 'Sem categoria', categoria: ' ', componentes: [{ tipo: 'insumo', id: (await repos.insumos.listar()).find((i) => i.nome === 'Chocolate do teste')!.id, quantidade: 1, unidade: 'g' }], rendimento: { quantidade: 1, unidade: 'kg' } }),
    ).rejects.toThrow('Escolha a categoria.');

    await u.selectOptions(categoria, 'Sobremesas');
    await u.click(screen.getByRole('button', { name: 'Salvar receita' }));
    const titulo = await screen.findByRole('heading', { name: 'Brigadeiro do teste', level: 1 });
    expect(titulo.closest('header')!.textContent).toContain('Sobremesas');
    expect((await repos.receitas.listar()).find((r) => r.titulo === 'Brigadeiro do teste')!.categoria).toBe('Sobremesas');

    tela.unmount();
    renderizarApp('/adm/receitas', { repositorios: repos });
    const sobremesas = await screen.findByRole('region', { name: 'Sobremesas' }, { timeout: 5000 });
    expect(within(sobremesas).getByRole('link', { name: /Brigadeiro do teste/ })).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Saladas' }));
    expect(screen.queryByRole('link', { name: /Brigadeiro do teste/ })).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Sobremesas' }));
    expect(screen.getByRole('link', { name: /Brigadeiro do teste/ })).toBeInTheDocument();
  });

  it('a receita salva antes sem categoria continua abrindo e salvando; a categoria escolhida depois fica', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const { receita: comCategoria } = await receitaGuardada(repos);
    // como as receitas novas eram guardadas antes de 21/10/2026: sem categoria
    const receita = { ...comCategoria, categoria: '' };
    await repos.receitas.salvar(receita);
    renderizarApp(`/adm/receitas/${receita.id}`, { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: 'Brigadeiro do teste', level: 1 });
    await u.click(screen.getByRole('link', { name: 'Editar' }));
    expect(await screen.findByLabelText('Categoria')).toHaveValue('');
    const nome = screen.getByLabelText('Nome');
    await u.clear(nome);
    await u.type(nome, 'Brigadeiro antigo');
    await u.click(screen.getByRole('button', { name: 'Salvar receita' }));
    expect(await screen.findByRole('heading', { name: 'Brigadeiro antigo', level: 1 })).toBeInTheDocument();
    expect((await repos.receitas.listar()).find((r) => r.id === receita.id)).toMatchObject({ titulo: 'Brigadeiro antigo', categoria: '' });

    await u.click(screen.getByRole('link', { name: 'Editar' }));
    await u.selectOptions(await screen.findByLabelText('Categoria'), 'Acompanhamentos');
    await u.click(screen.getByRole('button', { name: 'Salvar receita' }));
    await screen.findByRole('heading', { name: 'Brigadeiro antigo', level: 1 });
    expect((await repos.receitas.listar()).find((r) => r.id === receita.id)!.categoria).toBe('Acompanhamentos');
  });
});

