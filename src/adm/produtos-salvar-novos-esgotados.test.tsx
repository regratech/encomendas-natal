import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { entrarComoCliente } from '../../testes/cliente';
import { escolherEmbalagem } from '../../testes/embalagem';
import { renderizarApp } from '../../testes/renderizar';

const TORTA = 'torta-mousse-de-alho-poro';
const NOME = 'Torta Mousse de Alho Poró';

async function entrarNoAdm(u: ReturnType<typeof userEvent.setup>) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

const texto = (el: Element) => el.textContent!.replace(/ /g, ' ').trim();

async function abrirAba(consultas?: QueryClient) {
  const u = userEvent.setup();
  const repos = criarRepositoriosLocais(localStorage);
  const tela = renderizarApp('/adm/produtos', { repositorios: repos, consultas });
  await entrarNoAdm(u);
  await screen.findByRole('button', { name: new RegExp(NOME) });
  return { u, repos, tela };
}

async function abrirJanela() {
  const r = await abrirAba();
  await r.u.click(screen.getByRole('button', { name: new RegExp(NOME) }));
  const janela = await screen.findByRole('dialog', { name: NOME });
  return { ...r, janela };
}

function valorNaJanela(janela: HTMLElement, secao: string, rotulo: string) {
  const tabela = within(within(janela).getByRole('region', { name: secao })).getByRole('table');
  return texto(within(tabela).getByRole('rowheader', { name: rotulo }).closest('tr')!.querySelector('td')!);
}

const guardado = async (repos: ReturnType<typeof criarRepositoriosLocais>, id = TORTA) => (await repos.produtos.listar()).find((p) => p.id === id);

async function digitar(u: ReturnType<typeof userEvent.setup>, campo: HTMLElement, valor: string) {
  await u.clear(campo);
  await u.type(campo, valor);
}

describe('ADM: salvar manual na janela do produto', () => {
  it('o rascunho muda os valores calculados sem gravar; Salvar grava só o que mudou e mantém o custo da planilha', async () => {
    const { u, repos, janela } = await abrirJanela();
    const salvar = within(janela).getByRole('button', { name: 'Salvar' });
    expect(salvar).toBeDisabled();

    await digitar(u, within(janela).getByLabelText('% de venda'), '75');
    // 30,88 / 0,25 + 10 = 133,52, já no rascunho
    expect(valorNaJanela(janela, 'Venda', 'Valor total unitário')).toBe('R$ 133,52');
    expect(salvar).toBeEnabled();
    expect((await guardado(repos))?.percentualVenda).toBe(80);

    // Outra tela mudou o peso enquanto a janela estava aberta: Salvar não o desfaz.
    await repos.produtos.salvar({ ...(await guardado(repos))!, pesoUnitario: 90 });
    await u.click(salvar);
    await waitFor(async () => expect((await guardado(repos))?.percentualVenda).toBe(75));
    const p = (await guardado(repos))!;
    expect(p.pesoUnitario).toBe(90);
    expect(p.porPax).toBe(1);
    expect(p.custo).toBe(30.88);
    expect(await within(janela).findByText('Salvo')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: NOME })).toBeInTheDocument();
    await waitFor(() => expect(within(janela).getByRole('button', { name: 'Salvar' })).toBeDisabled());
  });

  it('valor inválido no rascunho mostra a mensagem e Salvar não grava', async () => {
    const { u, repos, janela } = await abrirJanela();
    await digitar(u, within(janela).getByLabelText('% de venda'), '100');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Use um valor de 0 a 99,9.')).toBeInTheDocument();
    expect((await guardado(repos))?.percentualVenda).toBe(80);
  });

  it('fechar com mudanças pergunta; "Continuar editando" mantém a janela e o rascunho', async () => {
    const { u, janela } = await abrirJanela();
    await digitar(u, within(janela).getByLabelText('Peso unitário'), '80');
    await u.click(within(janela).getAllByRole('button', { name: 'Fechar' })[0]);
    const aviso = await screen.findByRole('alertdialog', { name: 'Deseja sair sem salvar?' });
    await u.click(within(aviso).getByRole('button', { name: 'Continuar editando' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: NOME })).toBeInTheDocument();
    expect(within(janela).getByLabelText('Peso unitário')).toHaveValue(80);
  });

  it('Esc e o X do canto também perguntam', async () => {
    const { u, janela } = await abrirJanela();
    await digitar(u, within(janela).getByLabelText('Por PAX'), '2');
    await u.keyboard('{Escape}');
    let aviso = await screen.findByRole('alertdialog', { name: 'Deseja sair sem salvar?' });
    await u.click(within(aviso).getByRole('button', { name: 'Continuar editando' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await u.click(within(janela).getAllByRole('button', { name: 'Fechar' })[1]); // o X do canto
    aviso = await screen.findByRole('alertdialog', { name: 'Deseja sair sem salvar?' });
    await u.click(within(aviso).getByRole('button', { name: 'Continuar editando' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: NOME })).toBeInTheDocument();
  });

  it('"Sair sem salvar" fecha e descarta o rascunho', async () => {
    const { u, repos, janela } = await abrirJanela();
    await digitar(u, within(janela).getByLabelText('% de venda'), '75');
    await escolherEmbalagem(u, janela, 'Sem embalagem');
    await u.click(within(janela).getAllByRole('button', { name: 'Fechar' })[0]);
    const aviso = await screen.findByRole('alertdialog', { name: 'Deseja sair sem salvar?' });
    await u.click(within(aviso).getByRole('button', { name: 'Sair sem salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const p = (await guardado(repos))!;
    expect([p.percentualVenda, p.embalagemId]).toEqual([80, 'embalagem-da-planilha']);
    await u.click(screen.getByRole('button', { name: new RegExp(NOME) }));
    const outra = await screen.findByRole('dialog', { name: NOME });
    expect(within(outra).getByLabelText('% de venda')).toHaveValue(80);
  });

  it('fechar sem mudanças não pergunta', async () => {
    const { u, janela } = await abrirJanela();
    await u.click(within(janela).getAllByRole('button', { name: 'Fechar' })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

describe('ADM: salvar manual na página do produto', () => {
  it('Salvar grava; sair pelo link com mudanças pergunta', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp(`/adm/produtos/${TORTA}`, { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: NOME });
    await digitar(u, screen.getByLabelText('% de venda'), '75');
    await u.click(screen.getByRole('link', { name: 'Voltar' }));
    const aviso = await screen.findByRole('alertdialog', { name: 'Deseja sair sem salvar?' });
    await u.click(within(aviso).getByRole('button', { name: 'Continuar editando' }));
    expect(screen.getByRole('heading', { name: NOME })).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await guardado(repos))?.percentualVenda).toBe(75));
    expect((await guardado(repos))?.custo).toBe(30.88);
    await u.click(screen.getByRole('link', { name: 'Voltar' }));
    expect(await screen.findByRole('button', { name: new RegExp(NOME) })).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('"Sair sem salvar" pelo link vai para a lista sem gravar', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp(`/adm/produtos/${TORTA}`, { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: NOME });
    await digitar(u, screen.getByLabelText('Por PAX'), '2');
    // recarregar ou fechar a aba também avisa
    const descarregar = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(descarregar);
    expect(descarregar.defaultPrevented).toBe(true);
    await u.click(screen.getByRole('link', { name: 'Voltar' }));
    await u.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Sair sem salvar' }));
    expect(await screen.findByRole('button', { name: new RegExp(NOME) })).toBeInTheDocument();
    expect((await guardado(repos))?.porPax).toBe(1);
  });
});

/** A troca de página inteira do navegador, anotada (Sair leva à página de entrar geral, fora das rotas do app). */
function irPeloNavegador() {
  const assign = vi.fn();
  vi.stubGlobal('location', { ...window.location, origin: window.location.origin, assign });
  return assign;
}

describe('ADM: sair do ADM com mudanças no produto', () => {
  it('o Sair do topo pergunta; "Continuar editando" fica; "Sair sem salvar" sai sem gravar', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp(`/adm/produtos/${TORTA}`, { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: NOME });
    await digitar(u, screen.getByLabelText('% de venda'), '75');
    await u.click(screen.getByRole('button', { name: 'Sair' }));
    let aviso = await screen.findByRole('alertdialog', { name: 'Deseja sair sem salvar?' });
    await u.click(within(aviso).getByRole('button', { name: 'Continuar editando' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: NOME })).toBeInTheDocument();
    expect(screen.getByLabelText('% de venda')).toHaveValue(75);
    await u.click(screen.getByRole('button', { name: 'Sair' }));
    aviso = await screen.findByRole('alertdialog', { name: 'Deseja sair sem salvar?' });
    const assign = irPeloNavegador();
    await u.click(within(aviso).getByRole('button', { name: 'Sair sem salvar' }));
    // a página de entrar geral, na raiz do site (06/11/2026)
    await waitFor(() => expect(assign).toHaveBeenCalledWith(`${window.location.origin}/`));
    expect((await guardado(repos))?.percentualVenda).toBe(80);
  });

  it('sem mudanças, o Sair do topo sai direto', async () => {
    const u = userEvent.setup();
    renderizarApp(`/adm/produtos/${TORTA}`);
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: NOME });
    const assign = irPeloNavegador();
    await u.click(screen.getByRole('button', { name: 'Sair' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith(`${window.location.origin}/`));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

describe('ADM: produto esgotado', () => {
  it('a disponibilidade da lista grava na hora: Fora da vitrine some da loja do cliente', async () => {
    const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { u, repos, tela } = await abrirAba(consultas);
    const seletor = screen.getByRole('combobox', { name: `${NOME}: disponibilidade` });
    expect(seletor).toHaveValue('a-venda');
    await u.selectOptions(seletor, 'Fora da vitrine');
    await waitFor(async () => expect((await guardado(repos))?.disponibilidade).toBe('oculto'));
    const p = (await guardado(repos))!;
    expect([p.custo, p.percentualVenda, p.porPax]).toEqual([30.88, 80, 1]);
    await waitFor(() => expect(screen.getByRole('combobox', { name: `${NOME}: disponibilidade` })).toHaveValue('oculto'));
    tela.unmount();

    await entrarComoCliente(repos); // a loja só abre com a conta do cliente (26/10/2026)
    renderizarApp('/', { repositorios: repos, consultas });
    await screen.findByText('Beef Wellington');
    expect(screen.queryByText(NOME)).toBeNull();
    expect(screen.queryByText('Esgotado')).toBeNull();
  });

  it('produto guardado sem `ativo` continua à venda', async () => {
    await entrarComoCliente(); // a loja só abre com a conta do cliente (26/10/2026)
    renderizarApp('/');
    const cartao = (await screen.findByText(NOME)).closest('article')!;
    expect(within(cartao).getByRole('button', { name: /^Adicionar/ })).toBeInTheDocument();
  });
});

describe('ADM: cadastro de produto novo', () => {
  it('a lista de Produtos oferece "Novo produto", que abre o cadastro (decisão da dona na etapa 2)', async () => {
    const { u } = await abrirAba();
    await u.click(screen.getByRole('button', { name: 'Novo produto' }));
    expect(await screen.findByRole('dialog', { name: 'Novo produto' })).toBeInTheDocument();
  });
});
