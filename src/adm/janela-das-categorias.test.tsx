import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { renderizarApp } from '../../testes/renderizar';

async function abrirCategorias(preparar?: (repos: ReturnType<typeof criarRepositoriosLocais>) => Promise<void>) {
  const u = userEvent.setup();
  const repos = criarRepositoriosLocais(localStorage);
  await preparar?.(repos);
  renderizarApp('/adm/produtos', { repositorios: repos });
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  // "Categorias" fica só na aba "Na vitrine" (10/11/2026)
  await u.click(await screen.findByRole('tab', { name: 'Na vitrine' }));
  await u.click(await screen.findByRole('button', { name: 'Categorias' }));
  const janela = await screen.findByRole('dialog', { name: 'Categorias da vitrine' });
  return { u, repos, janela };
}

const nomes = (janela: HTMLElement) => within(janela).getAllByRole('listitem').map((li) => li.querySelector('span')?.textContent);

describe('ADM: janela Categorias da vitrine', () => {
  it('lista as categorias na ordem e cria uma nova', async () => {
    const { u, repos, janela } = await abrirCategorias();
    expect(nomes(janela)).toEqual(['Tortas', 'Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas']);
    await u.click(within(janela).getByRole('button', { name: 'Nova categoria' }));
    await u.type(within(janela).getByLabelText('Nome da categoria'), 'Bebidas');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(nomes(janela)).toContain('Bebidas'));
    expect(await repos.categorias.listar()).toContain('Bebidas');
  });

  it('Renomear e Excluir são ícones (lápis e lixeira) com o nome no aria-label e no title, só à vista com o mouse ou o foco na linha (sempre no toque); sem a contagem', async () => {
    const { u, janela } = await abrirCategorias();
    const linha = (nome: string) => within(janela).getByText(nome, { selector: 'span' }).closest('li')!;
    const renomear = within(janela).getByRole('button', { name: 'Renomear Tortas' });
    const excluir = within(janela).getByRole('button', { name: 'Excluir Tortas' });
    expect(renomear).toHaveAttribute('title', 'Renomear');
    expect(excluir).toHaveAttribute('title', 'Excluir');
    expect(renomear.textContent).toBe('');
    expect(excluir.textContent).toBe('');
    expect(renomear.querySelector('svg')).not.toBeNull();
    const acoes = renomear.parentElement!;
    expect(acoes.className).toMatch(/(^| )opacity-0( |$)/);
    expect(acoes.className).toContain('group-hover/linha:opacity-100');
    expect(acoes.className).toContain('group-focus-within/linha:opacity-100');
    expect(acoes.className).toContain('[@media(hover:none)]:opacity-100');
    expect(within(linha('Pratos Principais')).queryByText('1')).toBeNull();
    await u.click(renomear);
    const campo = within(janela).getByLabelText('Nome da categoria');
    expect(campo.closest('li')).toBe(within(janela).getByRole('button', { name: 'Subir Tortas' }).closest('li'));
    expect(within(campo.closest('li')!).getByRole('button', { name: 'Salvar' })).toBeInTheDocument();
  });

  it('renomeia uma categoria e o nome muda nos produtos', async () => {
    const { u, repos, janela } = await abrirCategorias();
    await u.click(within(janela).getByRole('button', { name: 'Renomear Tortas' }));
    const campo = within(janela).getByLabelText('Nome da categoria');
    await u.clear(campo);
    await u.type(campo, 'Tortas Salgadas');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(nomes(janela)[0]).toBe('Tortas Salgadas'));
    expect((await repos.produtos.listar()).some((p) => p.categoria === 'Tortas Salgadas')).toBe(true);
    expect(await screen.findByRole('region', { name: 'Tortas Salgadas', hidden: true })).toBeInTheDocument();
  });

  it('sobe e desce, com a primeira sem Subir e a última sem Descer', async () => {
    const { u, repos, janela } = await abrirCategorias();
    expect(within(janela).getByRole('button', { name: 'Subir Tortas' })).toBeDisabled();
    expect(within(janela).getByRole('button', { name: 'Descer Sobremesas' })).toBeDisabled();
    await u.click(within(janela).getByRole('button', { name: 'Descer Tortas' }));
    await waitFor(() => expect(nomes(janela).slice(0, 2)).toEqual(['Saladas', 'Tortas']));
    await u.click(within(janela).getByRole('button', { name: 'Subir Tortas' }));
    await waitFor(() => expect(nomes(janela).slice(0, 2)).toEqual(['Tortas', 'Saladas']));
    expect((await repos.categorias.listar()).slice(0, 2)).toEqual(['Tortas', 'Saladas']);
  });

  it('exclui uma categoria sem produtos depois de confirmar', async () => {
    const { u, repos, janela } = await abrirCategorias((r) => r.categorias.criar('Vazia').then(() => undefined));
    await u.click(within(janela).getByRole('button', { name: 'Excluir Vazia' }));
    expect(within(janela).getByText('Excluir a categoria Vazia?')).toBeInTheDocument();
    expect(within(janela).queryByText(/produtos estão nela/)).toBeNull();
    await u.click(within(janela).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(nomes(janela)).not.toContain('Vazia'));
    expect(await repos.categorias.listar()).not.toContain('Vazia');
  });

  it('exclui uma categoria com produtos escolhendo para onde eles vão', async () => {
    const { u, repos, janela } = await abrirCategorias();
    await u.click(within(janela).getByRole('button', { name: 'Excluir Pratos Principais' }));
    expect(within(janela).getByText('Excluir a categoria Pratos Principais?')).toBeInTheDocument();
    expect(within(janela).getByText('1 produtos estão nela. Para qual categoria eles vão?')).toBeInTheDocument();
    // sem escolher, o servidor recusa e a recusa aparece junto da ação
    await u.click(within(janela).getByRole('button', { name: 'Mover e excluir' }));
    expect(await within(janela).findByText('Escolha para qual categoria os produtos vão.')).toBeInTheDocument();
    await u.selectOptions(within(janela).getByRole('combobox'), 'Sobremesas');
    await u.click(within(janela).getByRole('button', { name: 'Mover e excluir' }));
    await waitFor(() => expect(nomes(janela)).not.toContain('Pratos Principais'));
    const beef = (await repos.produtos.listar()).find((p) => p.nome === 'Beef Wellington');
    expect(beef?.categoria).toBe('Sobremesas');
  });

  it('mostra as recusas: nome repetido e nome vazio', async () => {
    const { u, janela } = await abrirCategorias();
    await u.click(within(janela).getByRole('button', { name: 'Nova categoria' }));
    await u.type(within(janela).getByLabelText('Nome da categoria'), 'tortas');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Já existe uma categoria com esse nome.')).toBeInTheDocument();
    await u.clear(within(janela).getByLabelText('Nome da categoria'));
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Dê um nome à categoria.')).toBeInTheDocument();
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    expect(within(janela).queryByText('Dê um nome à categoria.')).toBeNull();
    expect(within(janela).queryByText('Já existe uma categoria com esse nome.')).toBeNull();
  });

  it('as setas não fecham o painel aberto nem apagam o que foi digitado', async () => {
    const { u, janela } = await abrirCategorias();
    await u.click(within(janela).getByRole('button', { name: 'Nova categoria' }));
    await u.type(within(janela).getByLabelText('Nome da categoria'), 'Bebi');
    await u.click(within(janela).getByRole('button', { name: 'Descer Tortas' }));
    await waitFor(() => expect(nomes(janela).slice(0, 2)).toEqual(['Saladas', 'Tortas']));
    expect(within(janela).getByLabelText('Nome da categoria')).toHaveValue('Bebi');
  });

  it('recusa excluir a última categoria', async () => {
    const preparar = async (r: ReturnType<typeof criarRepositoriosLocais>) => {
      for (const n of ['Tortas', 'Saladas', 'Acompanhamentos', 'Sobremesas']) await r.categorias.excluir(n, 'Pratos Principais');
    };
    const { u, janela } = await abrirCategorias(preparar);
    expect(nomes(janela)).toEqual(['Pratos Principais']);
    await u.click(within(janela).getByRole('button', { name: 'Excluir Pratos Principais' }));
    await u.click(within(janela).getByRole('button', { name: 'Mover e excluir' }));
    expect(await within(janela).findByText('O buffet precisa ter pelo menos uma categoria.')).toBeInTheDocument();
  });
});
