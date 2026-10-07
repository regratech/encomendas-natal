import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import { criarRepositoriosLocais } from '@/dados/repositorios';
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
    expect(await within(janela).findByText('Use um valor de 0 a 99,9')).toBeInTheDocument();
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
    await digitar(u, within(janela).getByLabelText('Por pax'), '2');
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
    await u.selectOptions(within(janela).getByLabelText('Embalagem'), 'Sem embalagem');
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
    await u.click(screen.getByRole('link', { name: '← Produtos' }));
    const aviso = await screen.findByRole('alertdialog', { name: 'Deseja sair sem salvar?' });
    await u.click(within(aviso).getByRole('button', { name: 'Continuar editando' }));
    expect(screen.getByRole('heading', { name: NOME })).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await guardado(repos))?.percentualVenda).toBe(75));
    expect((await guardado(repos))?.custo).toBe(30.88);
    await u.click(screen.getByRole('link', { name: '← Produtos' }));
    expect(await screen.findByRole('button', { name: new RegExp(NOME) })).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('"Sair sem salvar" pelo link vai para a lista sem gravar', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp(`/adm/produtos/${TORTA}`, { repositorios: repos });
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: NOME });
    await digitar(u, screen.getByLabelText('Por pax'), '2');
    // recarregar ou fechar a aba também avisa
    const descarregar = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(descarregar);
    expect(descarregar.defaultPrevented).toBe(true);
    await u.click(screen.getByRole('link', { name: '← Produtos' }));
    await u.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Sair sem salvar' }));
    expect(await screen.findByRole('button', { name: new RegExp(NOME) })).toBeInTheDocument();
    expect((await guardado(repos))?.porPax).toBe(1);
  });
});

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
    await u.click(within(aviso).getByRole('button', { name: 'Sair sem salvar' }));
    expect(await screen.findByLabelText('Senha')).toBeInTheDocument();
    expect((await guardado(repos))?.percentualVenda).toBe(80);
  });

  it('sem mudanças, o Sair do topo sai direto', async () => {
    const u = userEvent.setup();
    renderizarApp(`/adm/produtos/${TORTA}`);
    await entrarNoAdm(u);
    await screen.findByRole('heading', { name: NOME });
    await u.click(screen.getByRole('button', { name: 'Sair' }));
    expect(await screen.findByLabelText('Senha')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

describe('ADM: produto esgotado', () => {
  it('o interruptor da lista grava na hora e a loja mostra "Esgotado", no fim da categoria e sem Adicionar', async () => {
    const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { u, repos, tela } = await abrirAba(consultas);
    const interruptor = screen.getByRole('switch', { name: `${NOME}: à venda` });
    expect(interruptor).toHaveAttribute('aria-checked', 'true');
    await u.click(interruptor);
    await waitFor(async () => expect((await guardado(repos))?.ativo).toBe(false));
    const p = (await guardado(repos))!;
    expect([p.custo, p.percentualVenda, p.porPax]).toEqual([30.88, 80, 1]);
    await waitFor(() => expect(screen.getByRole('switch', { name: `${NOME}: à venda` })).toHaveAttribute('aria-checked', 'false'));
    expect(within(screen.getByRole('switch', { name: `${NOME}: à venda` })).getByText('Esgotado')).toBeInTheDocument();
    tela.unmount();

    renderizarApp('/', { repositorios: repos, consultas });
    const cartao = (await screen.findByText(NOME)).closest('article')!;
    expect(within(cartao).getByText('Esgotado')).toBeInTheDocument();
    expect(within(cartao).queryByRole('button', { name: 'Adicionar' })).toBeNull();
    const tortas = screen.getByRole('heading', { name: 'Tortas' }).closest('section')!;
    const nomes = within(tortas).getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(nomes[nomes.length - 1]).toBe(NOME);
  });

  it('produto guardado sem `ativo` continua à venda', async () => {
    renderizarApp('/');
    const cartao = (await screen.findByText(NOME)).closest('article')!;
    expect(within(cartao).getByRole('button', { name: 'Adicionar' })).toBeInTheDocument();
  });
});

describe('ADM: novo produto', () => {
  async function abrirNovo() {
    const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const r = await abrirAba(consultas);
    await r.u.click(screen.getByRole('button', { name: '+ Novo produto' }));
    const janela = await screen.findByRole('dialog', { name: 'Novo produto' });
    return { ...r, janela, consultas };
  }

  it('cadastra com os campos da planilha; aparece na lista e na loja com o preço calculado', async () => {
    const { u, repos, janela, tela, consultas } = await abrirNovo();
    await u.type(within(janela).getByLabelText('Nome'), 'Pavê de Nozes');
    await u.selectOptions(within(janela).getByLabelText('Categoria'), 'Sobremesas');
    await digitar(u, within(janela).getByLabelText('UND'), 'G');
    await digitar(u, within(janela).getByLabelText('Por pax'), '1');
    await digitar(u, within(janela).getByLabelText('Peso unitário (g)'), '100');
    await digitar(u, within(janela).getByLabelText('Peso da receita (g)'), '1000');
    await digitar(u, within(janela).getByLabelText('Custo (R$)'), '20');
    await digitar(u, within(janela).getByLabelText('% de venda'), '80');
    expect(within(within(janela).getByLabelText('Receita')).getByRole('option', { name: 'Sem receita' })).toBeInTheDocument();
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo produto' })).not.toBeInTheDocument());

    const novo = (await guardado(repos, 'pave-de-nozes'))!;
    expect(novo).toMatchObject({ nome: 'Pavê de Nozes', categoria: 'Sobremesas', unidade: 'G', porPax: 1, pesoUnitario: 100, pesoReceita: 1000, custo: 20, percentualVenda: 80, embalagemId: 'embalagem-da-planilha', ativo: true });
    expect(novo.receitaId).toBeUndefined();
    // 20 / 0,2 + 10 = 110
    const linha = within(screen.getByRole('region', { name: 'Sobremesas' })).getByRole('button', { name: /Pavê de Nozes/ });
    expect(texto(linha)).toContain('Custo R$ 20,00');
    expect(texto(linha)).toContain('Venda R$ 110,00');
    tela.unmount();

    renderizarApp('/', { repositorios: repos, consultas });
    const cartao = (await screen.findByText('Pavê de Nozes')).closest('article')!;
    expect(texto(within(cartao).getByText(/110,00/))).toBe('R$ 110,00');
    expect(within(cartao).getByRole('button', { name: 'Adicionar' })).toBeInTheDocument();
  });

  it('nome repetido (sem olhar maiúsculas e acentos) é recusado', async () => {
    const { u, repos, janela } = await abrirNovo();
    await u.type(within(janela).getByLabelText('Nome'), 'torta mousse de alho poro');
    await digitar(u, within(janela).getByLabelText('Peso unitário (g)'), '70');
    await digitar(u, within(janela).getByLabelText('Peso da receita (g)'), '700');
    await digitar(u, within(janela).getByLabelText('Custo (R$)'), '10');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Já existe um produto com esse nome.')).toBeInTheDocument();
    expect((await repos.produtos.listar()).length).toBe(14);
  });

  it('nome sem letras nem números pede letras ou números', async () => {
    const { u, repos, janela } = await abrirNovo();
    await u.type(within(janela).getByLabelText('Nome'), '!!!');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Use letras ou números no nome')).toBeInTheDocument();
    expect((await repos.produtos.listar()).length).toBe(14);
  });

  it('nome vazio e valores inválidos mostram as mensagens e não gravam', async () => {
    const { u, repos, janela } = await abrirNovo();
    await digitar(u, within(janela).getByLabelText('% de venda'), '100');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Informe o nome')).toBeInTheDocument();
    expect(within(janela).getByText('Use um valor de 0 a 99,9')).toBeInTheDocument();
    expect((await repos.produtos.listar()).length).toBe(14);
  });
});
