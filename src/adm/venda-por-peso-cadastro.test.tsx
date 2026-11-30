import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { renderizarApp } from '../../testes/renderizar';

type Usuario = ReturnType<typeof userEvent.setup>;
type Repos = ReturnType<typeof criarRepositoriosLocais>;

async function abrirProdutos(u: Usuario = userEvent.setup()) {
  const repos = criarRepositoriosLocais(localStorage);
  renderizarApp('/adm/produtos', { repositorios: repos });
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  await screen.findByRole('button', { name: /Torta Mousse de Alho Poró/ });
  return { u, repos };
}

async function abrirNovo() {
  const r = await abrirProdutos();
  await r.u.click(screen.getByRole('button', { name: 'Novo produto' }));
  return { ...r, janela: await screen.findByRole('dialog', { name: 'Novo produto' }) };
}

const peloNome = async (repos: Repos, nome: string) => (await repos.produtos.listar()).find((p) => p.nome === nome);

describe('ADM: produto por unidade ou por peso', () => {
  it('"Por peso" mostra as quatro caixas de peso e "Por unidade" as esconde', async () => {
    const { u, janela } = await abrirNovo();
    expect(within(janela).getByRole('radio', { name: 'Por unidade' })).toBeChecked();
    expect(within(janela).queryByRole('checkbox', { name: '1 kg' })).toBeNull();
    await u.click(within(janela).getByRole('radio', { name: 'Por peso' }));
    for (const peso of ['500 g', '1 kg', '1,5 kg', '2 kg']) expect(within(janela).getByRole('checkbox', { name: peso })).not.toBeChecked();
    await u.click(within(janela).getByRole('radio', { name: 'Por unidade' }));
    expect(within(janela).queryByRole('checkbox', { name: '1 kg' })).toBeNull();
  });

  it('"Por peso" sem nenhum peso marcado mostra o erro e não grava', async () => {
    const { u, repos, janela } = await abrirNovo();
    await u.type(within(janela).getByLabelText('Nome'), 'Pernil Assado');
    await u.click(within(janela).getByRole('radio', { name: 'Por peso' }));
    await u.type(within(janela).getByLabelText('Preço do kg (R$)'), '40');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Marque pelo menos um peso.')).toBeInTheDocument();
    expect(await peloNome(repos, 'Pernil Assado')).toBeUndefined();
  });

  it('"Por peso" sem preço do kg mostra o erro de preço e não grava', async () => {
    const { u, repos, janela } = await abrirNovo();
    await u.type(within(janela).getByLabelText('Nome'), 'Pernil Assado');
    await u.click(within(janela).getByRole('radio', { name: 'Por peso' }));
    await u.click(within(janela).getByRole('checkbox', { name: '1 kg' }));
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Informe o preço de venda, maior que zero.')).toBeInTheDocument();
    expect(await peloNome(repos, 'Pernil Assado')).toBeUndefined();
  });

  it('com 1 kg e 2 kg marcados grava os pesos, sem exigir o peso da unidade, e usa o preço informado', async () => {
    const { u, repos, janela } = await abrirNovo();
    await u.type(within(janela).getByLabelText('Nome'), 'Pernil Assado');
    await u.click(within(janela).getByRole('radio', { name: 'Por peso' }));
    // o preço é sempre o informado: a escolha entre informado e calculado some
    expect(within(janela).queryByRole('radio', { name: /Preço calculado/ })).toBeNull();
    await u.click(within(janela).getByRole('checkbox', { name: '2 kg' }));
    await u.click(within(janela).getByRole('checkbox', { name: '1 kg' }));
    await u.type(within(janela).getByLabelText('Preço do kg (R$)'), '40,50');
    // o preço de cada peso marcado
    const precos = within(janela).getByRole('list', { name: 'Preço de cada peso' });
    expect(within(precos).getByText('1 kg').parentElement).toHaveTextContent(/40,50/);
    expect(within(precos).getByText('2 kg').parentElement).toHaveTextContent(/81,00/);
    expect(within(precos).queryByText('500 g')).toBeNull();
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo produto' })).toBeNull());
    expect(await peloNome(repos, 'Pernil Assado')).toMatchObject({ vendaPorPeso: { pesos: [1000, 2000] }, modoDePreco: 'informado', precoInformado: 40.5 });
  });

  it('voltar a "Por unidade" remove o campo do produto', async () => {
    const { u, repos, janela } = await abrirNovo();
    await u.type(within(janela).getByLabelText('Nome'), 'Pernil Assado');
    await u.click(within(janela).getByRole('radio', { name: 'Por peso' }));
    await u.click(within(janela).getByRole('checkbox', { name: '1 kg' }));
    await u.type(within(janela).getByLabelText('Preço do kg (R$)'), '40');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo produto' })).toBeNull());
    expect((await peloNome(repos, 'Pernil Assado'))?.vendaPorPeso).toEqual({ pesos: [1000] });

    await u.click(await screen.findByRole('button', { name: /Pernil Assado/ }));
    const edicao = await screen.findByRole('dialog', { name: 'Pernil Assado' });
    expect(within(edicao).getByRole('radio', { name: 'Por peso' })).toBeChecked();
    expect(within(edicao).getByRole('checkbox', { name: '1 kg' })).toBeChecked();
    await u.click(within(edicao).getByRole('radio', { name: 'Por unidade' }));
    await u.click(within(edicao).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await peloNome(repos, 'Pernil Assado'))?.vendaPorPeso).toBeUndefined());
    expect(await peloNome(repos, 'Pernil Assado')).not.toHaveProperty('vendaPorPeso');
  });
  it('produto em Preço calculado: ir a "Por peso" e voltar mantém o modo e não deixa mudança (sem aviso ao fechar)', async () => {
    const { u, janela } = await abrirNovo();
    await u.type(within(janela).getByLabelText('Nome'), 'Torta Calculada');
    await u.click(within(janela).getByRole('radio', { name: /Preço calculado/ }));
    await u.selectOptions(within(janela).getByLabelText('Receita'), 'torta-mousse-de-alho-poro');
    await u.type(within(janela).getByLabelText('% de venda'), '40');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo produto' })).toBeNull());

    await u.click(await screen.findByRole('button', { name: /Torta Calculada/ }));
    const edicao = await screen.findByRole('dialog', { name: 'Torta Calculada' });
    expect(within(edicao).getByRole('radio', { name: /Preço calculado/ })).toBeChecked();
    await u.click(within(edicao).getByRole('radio', { name: 'Por peso' }));
    expect(within(edicao).queryByRole('radio', { name: /Preço calculado/ })).toBeNull();
    expect(within(edicao).getByLabelText('Preço do kg (R$)')).toBeInTheDocument();
    await u.click(within(edicao).getByRole('radio', { name: 'Por unidade' }));
    expect(within(edicao).getByRole('radio', { name: /Preço calculado/ })).toBeChecked();
    await u.click(within(edicao).getAllByRole('button', { name: 'Fechar' })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Torta Calculada' })).toBeNull());
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('janela de edição: o produto por peso reabre com os pesos e o preço, sem mudança (sem aviso ao fechar)', async () => {
    const { u, janela } = await abrirNovo();
    await u.type(within(janela).getByLabelText('Nome'), 'Pernil Assado');
    await u.click(within(janela).getByRole('radio', { name: 'Por peso' }));
    await u.click(within(janela).getByRole('checkbox', { name: '1,5 kg' }));
    await u.click(within(janela).getByRole('checkbox', { name: '2 kg' }));
    await u.type(within(janela).getByLabelText('Preço do kg (R$)'), '40');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo produto' })).toBeNull());

    await u.click(await screen.findByRole('button', { name: /Pernil Assado/ }));
    const edicao = await screen.findByRole('dialog', { name: 'Pernil Assado' });
    expect(within(edicao).getByRole('radio', { name: 'Por peso' })).toBeChecked();
    expect(within(edicao).getByRole('checkbox', { name: '1,5 kg' })).toBeChecked();
    expect(within(edicao).getByRole('checkbox', { name: '2 kg' })).toBeChecked();
    expect(within(edicao).getByRole('checkbox', { name: '1 kg' })).not.toBeChecked();
    expect(within(edicao).getByLabelText('Preço do kg (R$)')).toHaveValue('40');
    await u.click(within(edicao).getAllByRole('button', { name: 'Fechar' })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Pernil Assado' })).toBeNull());
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  // revisão final (27/11/2026): na lista do ADM, o preço do produto por peso é o do kg e diz isso
  it('a lista de produtos mostra "R$ 288,00 / kg" no produto por peso; o por unidade fica sem unidade', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const torta = (await repos.produtos.listar()).find((p) => p.nome === 'Torta Mousse de Alho Poró')!;
    await repos.produtos.salvar({ ...torta, vendaPorPeso: { pesos: [1000] }, modoDePreco: 'informado', precoInformado: 288 });
    await abrirProdutos();
    expect(screen.getByRole('button', { name: /Torta Mousse de Alho Poró/ })).toHaveTextContent(/R\$\s288,00 \/ kg/);
    expect(screen.getByRole('button', { name: /Beef Wellington/ })).not.toHaveTextContent('/ kg');
  });

  // da prévia (27/11/2026): o "Valor calculado" é o preço de uma unidade pela receita e confundia no produto por peso
  it('"Por peso" esconde a linha "Valor calculado"; voltar a "Por unidade" a mostra de novo', async () => {
    const { u, janela } = await abrirNovo();
    await u.click(within(janela).getByRole('radio', { name: /Preço calculado/ }));
    await u.selectOptions(within(janela).getByLabelText('Receita'), 'torta-mousse-de-alho-poro');
    await u.type(within(janela).getByLabelText('% de venda'), '40');
    expect(within(janela).getByText(/Valor calculado:/)).toBeInTheDocument();
    await u.click(within(janela).getByRole('radio', { name: 'Por peso' }));
    expect(within(janela).queryByText(/Valor calculado:/)).toBeNull();
    await u.click(within(janela).getByRole('radio', { name: 'Por unidade' }));
    expect(within(janela).getByText(/Valor calculado:/)).toBeInTheDocument();
  });
});

// pedido da dona (30/11/2026): por peso, "Custo e margem" e "Valor sugerido de venda" (números por unidade) somem
describe('ADM: produto da planilha por peso esconde custo, margem e valor sugerido', () => {
  it('na janela: "Por peso" esconde as duas e "Por unidade" as traz de volta; os outros blocos ficam', async () => {
    const { u } = await abrirProdutos();
    await u.click(screen.getByRole('button', { name: /Torta Mousse de Alho Poró/ }));
    const janela = await screen.findByRole('dialog', { name: 'Torta Mousse de Alho Poró' });
    expect(within(janela).getByRole('region', { name: 'Custo e margem' })).toBeInTheDocument();
    expect(within(janela).getByText('Valor sugerido de venda')).toBeInTheDocument();
    await u.click(within(janela).getByRole('radio', { name: 'Por peso' }));
    expect(within(janela).queryByRole('region', { name: 'Custo e margem' })).toBeNull();
    expect(within(janela).queryByText('Valor sugerido de venda')).toBeNull();
    expect(within(janela).getByRole('region', { name: 'Quantidades' })).toBeInTheDocument();
    expect(within(janela).getByRole('region', { name: 'Venda' })).toBeInTheDocument();
    await u.click(within(janela).getByRole('radio', { name: 'Por unidade' }));
    expect(within(janela).getByRole('region', { name: 'Custo e margem' })).toBeInTheDocument();
    expect(within(janela).getByText('Valor sugerido de venda')).toBeInTheDocument();
  });

  it('na página do produto: por peso some, por unidade continua', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const torta = (await repos.produtos.listar()).find((p) => p.nome === 'Torta Mousse de Alho Poró')!;
    await repos.produtos.salvar({ ...torta, vendaPorPeso: { pesos: [1000] }, modoDePreco: 'informado', precoInformado: 288 });
    renderizarApp(`/adm/produtos/${torta.id}`, { repositorios: repos });
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
    await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    await screen.findByText('Peso da receita');
    expect(screen.queryByText('Custo e margem')).toBeNull();
    expect(screen.queryByText('Valor sugerido de venda')).toBeNull();
    expect(screen.getByText('Valor total unitário')).toBeInTheDocument();
  });

  it('na página do produto por unidade: as duas aparecem', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const torta = (await repos.produtos.listar()).find((p) => p.nome === 'Torta Mousse de Alho Poró')!;
    renderizarApp(`/adm/produtos/${torta.id}`, { repositorios: repos });
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
    await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('Custo e margem')).toBeInTheDocument();
    expect(screen.getByText('Valor sugerido de venda')).toBeInTheDocument();
  });
});
