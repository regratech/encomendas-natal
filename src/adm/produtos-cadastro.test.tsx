import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { disponibilidadeDe, PREFIXO_DAS_MIDIAS, TAMANHO_MAXIMO_DO_VIDEO } from '@/dominio/produtos';
import { entrarComoCliente } from '../../testes/cliente';
import { escolherEmbalagem } from '../../testes/embalagem';
import { ORIENTACAO_DAS_FOTOS_DO_PRODUTO } from '@/dominio/orientacao-do-envio';
import { renderizarApp } from '../../testes/renderizar';

type Usuario = ReturnType<typeof userEvent.setup>;
type Repos = ReturnType<typeof criarRepositoriosLocais>;

const TORTA = 'torta-mousse-de-alho-poro';
const NOME_DA_TORTA = 'Torta Mousse de Alho Poró';

async function abrirProdutos(u: Usuario = userEvent.setup()) {
  const repos = criarRepositoriosLocais(localStorage);
  const tela = renderizarApp('/adm/produtos', { repositorios: repos });
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  await screen.findByRole('button', { name: new RegExp(NOME_DA_TORTA) });
  return { u, repos, tela };
}

async function abrirNovo(u?: Usuario) {
  const r = await abrirProdutos(u);
  await r.u.click(screen.getByRole('button', { name: 'Novo produto' }));
  return { ...r, janela: await screen.findByRole('dialog', { name: 'Novo produto' }) };
}

async function abrirJanelaDe(nome: string, u?: Usuario) {
  const r = await abrirProdutos(u);
  await r.u.click(screen.getByRole('button', { name: new RegExp(nome) }));
  return { ...r, janela: await screen.findByRole('dialog', { name: nome }) };
}

const peloNome = async (repos: Repos, nome: string) => (await repos.produtos.listar()).find((p) => p.nome === nome);
const peloId = async (repos: Repos, id: string) => (await repos.produtos.listar()).find((p) => p.id === id)!;
const chavesDeMidia = () => Object.keys(localStorage).filter((c) => c.startsWith(PREFIXO_DAS_MIDIAS));
const foto = (nome = 'rabanada.png', tipo = 'image/png') => new File(['foto'], nome, { type: tipo });

/**
 * Abre a loja do cliente com os mesmos dados, no lugar do ADM. Com `produto`, escolhe a categoria dele na barra: em
 * "Todas" cada categoria mostra só os 4 primeiros (o desenho da dona, 12/11/2026) e o produto novo vem no fim.
 */
async function irParaALoja(tela: { unmount(): void }, repos: Repos, produto?: string) {
  tela.unmount();
  await entrarComoCliente(repos); // a loja só abre com a conta do cliente (26/10/2026)
  renderizarApp('/', { repositorios: repos });
  await screen.findByText('Beef Wellington');
  if (!produto) return;
  const { categoria } = (await peloNome(repos, produto))!;
  await userEvent.setup().click(within(screen.getByRole('navigation', { name: 'Categorias' })).getByRole('button', { name: categoria }));
}

describe('ADM: Novo produto', () => {
  it('cadastra à mão, com Preço informado, e o produto aparece na lista do ADM e na loja com esse preço', async () => {
    const { u, repos, tela, janela } = await abrirNovo();
    await u.type(within(janela).getByLabelText('Nome'), 'Rabanada Recheada');
    await u.type(within(janela).getByLabelText('Descrição'), 'Com doce de leite e canela');
    await u.selectOptions(within(janela).getByLabelText('Categoria'), 'Sobremesas');
    await u.type(within(janela).getByLabelText('Peso ou quantidade'), '6 unidades');
    await u.type(within(janela).getByLabelText('Serve quantas pessoas'), '6');
    await u.type(within(janela).getByLabelText('Unidade de venda'), '  caixa   com 6 ');
    expect(within(janela).getByRole('radio', { name: /Preço informado/ })).toBeChecked();
    await u.type(within(janela).getByLabelText('Preço de venda (R$)'), '48,50');
    await escolherEmbalagem(u, janela, 'Embalagem da planilha');
    expect(within(within(janela).getByRole('group', { name: 'Embalagem' })).getByText('Embalagem da planilha')).toBeInTheDocument();
    // antes de escolher, o tamanho recomendado e os formatos (10/11/2026)
    expect(within(janela).getByText((texto) => texto.startsWith(ORIENTACAO_DAS_FOTOS_DO_PRODUTO))).toHaveAttribute('data-orientacao-do-envio');
    await u.upload(within(janela).getByLabelText('Adicionar fotos'), foto('rabanada.png'));
    expect(await within(janela).findByRole('img', { name: 'Foto 1 de Rabanada Recheada' })).toBeInTheDocument();
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo produto' })).toBeNull());
    expect(await peloNome(repos, 'Rabanada Recheada')).toMatchObject({
      id: 'rabanada-recheada',
      categoria: 'Sobremesas',
      descricao: 'Com doce de leite e canela',
      pesoOuQuantidade: '6 unidades',
      servePessoas: 6,
      unidadeDeVenda: 'caixa com 6',
      modoDePreco: 'informado',
      precoInformado: 48.5,
      disponibilidade: 'a-venda',
      embalagemId: 'embalagem-da-planilha',
      criadoNoAdm: true,
    });
    const linha = await screen.findByRole('button', { name: /Rabanada Recheada/ });
    expect(linha).toHaveTextContent(/R\$\s48,50/); // o preço informado é o de venda: a embalagem não soma
    expect(screen.getByRole('combobox', { name: 'Rabanada Recheada: disponibilidade' })).toHaveValue('a-venda');

    await irParaALoja(tela, repos, 'Rabanada Recheada');
    const naLoja = (await screen.findByText('Rabanada Recheada')).closest('article')!;
    expect(naLoja).toHaveTextContent(/R\$\s48,50/);
    expect(naLoja.querySelector('[data-foto-do-produto="foto"] img')).not.toBeNull(); // a foto do cadastro aparece na loja
    expect(within(naLoja).getByText('Com doce de leite e canela')).toBeInTheDocument();
    expect(within(naLoja).getByText('6 unidades · serve 6 pessoas')).toBeInTheDocument();
    expect(within(naLoja).getByText('/ caixa com 6')).toBeInTheDocument();
    await u.click(within(naLoja).getByRole('button', { name: /^Adicionar/ }));
    expect(within(await screen.findByRole('region', { name: 'Sacola' })).getByText(/R\$\s48,50/)).toBeInTheDocument();
  });

  it('sem foto, o espaço das fotos mostra "Enviar foto", que abre a mesma escolha de arquivo; com foto, some; na loja, nunca', async () => {
    const { u, repos, tela, janela } = await abrirNovo();
    const quadro = within(janela).getByText('Enviar foto');
    expect(quadro.closest('[data-enviar-foto]')).not.toBeNull();
    expect(within(janela).getByLabelText('Enviar foto')).toBe(within(janela).getByLabelText('Adicionar fotos'));
    await u.upload(within(janela).getByLabelText('Enviar foto'), foto('rabanada.png'));
    expect(await within(janela).findByRole('img', { name: 'Foto 1' })).toBeInTheDocument();
    expect(within(janela).queryByText('Enviar foto')).toBeNull();
    await u.keyboard('{Escape}');
    await irParaALoja(tela, repos);
    expect(screen.queryByText('Enviar foto')).toBeNull();
    expect(document.querySelector('[data-enviar-foto]')).toBeNull();
  });

  it('as categorias são as da lista do buffet (04/11/2026): a nova é oferecida, começa na primeira, e a seção dela aparece na lista', async () => {
    const antes = criarRepositoriosLocais(localStorage);
    await antes.categorias.criar('Bebidas');
    for (let i = 0; i < 5; i++) await antes.categorias.mover('Bebidas', 'acima');
    const { u, repos, janela } = await abrirNovo();
    const categoria = within(janela).getByLabelText('Categoria');
    expect(within(categoria).getAllByRole('option').map((o) => o.textContent)).toEqual(['Bebidas', 'Tortas', 'Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas']);
    expect(categoria).toHaveValue('Bebidas');
    await u.type(within(janela).getByLabelText('Nome'), 'Suco de uva');
    await u.type(within(janela).getByLabelText('Preço de venda (R$)'), '12');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo produto' })).toBeNull());
    expect(await peloNome(repos, 'Suco de uva')).toMatchObject({ categoria: 'Bebidas' });
    const secoes = await screen.findAllByRole('region');
    expect(secoes.map((r) => r.getAttribute('aria-label'))[0]).toBe('Bebidas');
    expect(within(screen.getByRole('region', { name: 'Bebidas' })).getByRole('button', { name: /Suco de uva/ })).toBeInTheDocument();
  });

  it('o produto antigo com uma categoria fora da lista aparece numa seção com o nome gravado, e a janela mantém a categoria dele', async () => {
    localStorage.setItem('encomendas:categorias', JSON.stringify(['Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas']));
    const { u } = await abrirProdutos();
    const tortas = screen.getByRole('region', { name: 'Tortas' });
    await u.click(within(tortas).getByRole('button', { name: new RegExp(NOME_DA_TORTA) }));
    const janela = await screen.findByRole('dialog', { name: NOME_DA_TORTA });
    const categoria = within(janela).getByLabelText('Categoria');
    expect(categoria).toHaveValue('Tortas');
    expect(within(categoria).getAllByRole('option').map((o) => o.textContent)).toEqual(['Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas', 'Tortas']);
  });

  it('a foto não é obrigatória: produto novo sem foto vai à venda, sem aviso de pendência, e aparece na loja com o espaço neutro', async () => {
    const { u, repos, tela, janela } = await abrirNovo();
    expect(within(janela).queryByText('Sem Foto')).toBeNull();
    expect(within(janela).queryByText(/Obrigatória/)).toBeNull();
    await u.type(within(janela).getByLabelText('Nome'), 'Pavê da Casa');
    await u.type(within(janela).getByLabelText('Preço de venda (R$)'), '60');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo produto' })).toBeNull());
    expect(await peloNome(repos, 'Pavê da Casa')).toMatchObject({ disponibilidade: 'a-venda', precoInformado: 60 });

    const linha = await screen.findByRole('button', { name: /Pavê da Casa/ });
    expect(within(linha).queryByText('Sem Foto')).toBeNull();
    const seletor = screen.getByRole('combobox', { name: 'Pavê da Casa: disponibilidade' });
    expect(within(seletor).getAllByRole('option').every((o) => !(o as HTMLOptionElement).disabled)).toBe(true);

    await irParaALoja(tela, repos, 'Pavê da Casa');
    const naLoja = (await screen.findByText('Pavê da Casa')).closest('article')!;
    expect(naLoja.querySelector('[data-foto-do-produto="sem-foto"]')).not.toBeNull();
  });

  it('sem nome ou sem o preço informado, não grava e mostra o que falta', async () => {
    const { u, repos, janela } = await abrirNovo();
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Informe o nome do produto.')).toBeInTheDocument();
    expect(within(janela).getByText('Informe o preço de venda, maior que zero.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Novo produto' })).toBeInTheDocument();
    expect((await repos.produtos.listar()).some((p) => p.criadoNoAdm)).toBe(false);
  });

  it('Preço calculado: a conta da planilha com o custo da receita ligada e a % de venda; sem receita, não deixa pôr à venda', async () => {
    const { u, repos, tela, janela } = await abrirNovo();
    await u.type(within(janela).getByLabelText('Nome'), 'Torta Nova');
    await u.click(within(janela).getByRole('radio', { name: /Preço calculado/ }));
    expect(within(janela).queryByLabelText('Preço de venda (R$)')).toBeNull();
    expect(within(janela).queryByText(/Ainda Não Foi Definida/)).toBeNull();
    expect(within(janela).getByText('Escolha a receita para ver o custo e o preço.')).toBeInTheDocument();

    // À Venda sem receita: recusa
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Escolha a receita para calcular o preço de venda.')).toBeInTheDocument();
    expect(await peloNome(repos, 'Torta Nova')).toBeUndefined();

    // o custo vem da receita ligada: R$ 78,75 é o custo total do preparo principal na planilha; 78,7536… ÷ (1 − 0,40) = 131,256…
    await u.selectOptions(within(janela).getByLabelText('Receita'), TORTA);
    await u.type(within(janela).getByLabelText('% de venda'), '40');
    const conta = await within(janela).findByRole('region', { name: 'Conta do preço de venda' });
    expect(within(conta).getByText('Custo da receita').nextSibling).toHaveTextContent(/R\$\s78,75/);
    expect(within(conta).getByText('Preço sem embalagem').nextSibling).toHaveTextContent(/R\$\s131,26/);
    expect(within(conta).getByText('Embalagem').nextSibling).toHaveTextContent('Sem embalagem');
    expect(within(conta).getByText('Preço de venda').nextSibling).toHaveTextContent(/R\$\s131,26/);

    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect(await peloNome(repos, 'Torta Nova')).toMatchObject({ modoDePreco: 'calculado', disponibilidade: 'a-venda', receitaId: TORTA, percentualVenda: 40 }));

    // na lista e na loja: o preço calculado
    const linha = await screen.findByRole('button', { name: /Torta Nova/ });
    await waitFor(() => expect(linha).toHaveTextContent(/R\$\s131,26/));

    await irParaALoja(tela, repos, 'Torta Nova');
    expect(await screen.findByText('Torta Nova')).toBeInTheDocument();
  });

  it('aviso de custo na vitrine: sem receita só informa (e deixa salvar); com receita mostra o valor calculado; Fora da vitrine não mostra', async () => {
    const SEM_RECEITA = 'Este produto não tem receita, então o custo não foi calculado. Ele pode ir para a vitrine mesmo assim.';
    const { u, repos, janela } = await abrirNovo();
    expect(within(janela).getByText(SEM_RECEITA)).toBeInTheDocument();
    await u.selectOptions(within(janela).getByLabelText('Disponibilidade'), 'Fora da vitrine');
    expect(within(janela).queryByText(SEM_RECEITA)).toBeNull();
    await u.selectOptions(within(janela).getByLabelText('Disponibilidade'), 'À venda');
    expect(within(janela).getByText(SEM_RECEITA)).toBeInTheDocument();

    // o aviso não bloqueia: o produto sem receita, com preço informado, vai à venda
    await u.type(within(janela).getByLabelText('Nome'), 'Pavê Sem Receita');
    await u.type(within(janela).getByLabelText('Preço de venda (R$)'), '60');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect(await peloNome(repos, 'Pavê Sem Receita')).toMatchObject({ disponibilidade: 'a-venda', precoInformado: 60 }));
  });

  it('aviso de custo na vitrine: com receita mostra "Valor calculado" igual ao Preço de venda da conta aberta', async () => {
    const { u, janela } = await abrirNovo();
    await u.click(within(janela).getByRole('radio', { name: /Preço calculado/ }));
    await u.selectOptions(within(janela).getByLabelText('Receita'), TORTA);
    await u.type(within(janela).getByLabelText('% de venda'), '40');
    const conta = await within(janela).findByRole('region', { name: 'Conta do preço de venda' });
    expect(within(conta).getByText('Preço de venda').nextSibling).toHaveTextContent(/R\$\s131,26/);
    expect(within(janela).getByText(/Valor calculado:/)).toHaveTextContent(/Valor calculado:\s*R\$\s131,26/);
    expect(within(janela).queryByText(/não tem receita/)).toBeNull();
    await u.selectOptions(within(janela).getByLabelText('Disponibilidade'), 'Fora da vitrine');
    expect(within(janela).queryByText(/Valor calculado:/)).toBeNull();
  });

  it('Preço calculado: a % de venda vai de 0 a 99,9', async () => {
    const { u, repos, janela } = await abrirNovo();
    await u.type(within(janela).getByLabelText('Nome'), 'Torta Cara');
    await u.click(within(janela).getByRole('radio', { name: /Preço calculado/ }));
    await u.selectOptions(within(janela).getByLabelText('Receita'), TORTA);
    await u.type(within(janela).getByLabelText('% de venda'), '100');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Use uma % de venda de 0 a 99,9.')).toBeInTheDocument();
    expect(await peloNome(repos, 'Torta Cara')).toBeUndefined();
  });

  it('o produto novo no Preço calculado passa a vender quando recebe o preço informado', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.produtos.criar({ nome: 'Torta Nova', categoria: 'Tortas', disponibilidade: 'oculto', embalagemId: '', modoDePreco: 'calculado' });
    const { u, janela } = await abrirJanelaDe('Torta Nova');
    // produto cadastrado à mão não tem as seções da planilha
    expect(within(janela).queryByRole('region', { name: 'Custo e margem' })).toBeNull();
    await u.click(within(janela).getByRole('radio', { name: /Preço informado/ }));
    await u.type(within(janela).getByLabelText('Preço de venda (R$)'), '90');
    await u.selectOptions(within(janela).getByLabelText('Disponibilidade'), 'À venda');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect(await peloNome(repos, 'Torta Nova')).toMatchObject({ modoDePreco: 'informado', precoInformado: 90, disponibilidade: 'a-venda' }));
  });
});

describe('ADM: editar o cadastro de um produto da planilha', () => {
  it('descrição, peso, pessoas e unidade de venda se gravam em Salvar; o preço e o custo da planilha não mudam', async () => {
    const { u, repos, janela } = await abrirJanelaDe(NOME_DA_TORTA);
    expect(within(janela).getByRole('radio', { name: /Preço calculado/ })).toBeChecked();
    expect(within(janela).getByText(/Pela conta da planilha:/)).toHaveTextContent(/R\$\s164,40/);
    expect(within(janela).getByText(/Valor calculado:/)).toHaveTextContent(/R\$\s164,40/); // produto da planilha na vitrine: o preço da conta dela
    // a descrição curta da semente já vem no campo (14/10): troca-se pelo texto da dona
    await u.clear(within(janela).getByLabelText('Descrição'));
    await u.type(within(janela).getByLabelText('Descrição'), 'Massa amanteigada');
    await u.type(within(janela).getByLabelText('Peso ou quantidade'), '1,2 kg');
    await u.type(within(janela).getByLabelText('Serve quantas pessoas'), '10');
    expect(within(janela).getByLabelText('Unidade de venda')).toHaveValue(''); // sem unidade, a loja mostra "/ unidade"
    await u.type(within(janela).getByLabelText('Unidade de venda'), 'bandeja');
    expect((await peloId(repos, TORTA)).descricao).toMatch(/^Massa brisée/); // nada gravado antes de Salvar
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect(await peloId(repos, TORTA)).toMatchObject({ descricao: 'Massa amanteigada', pesoOuQuantidade: '1,2 kg', servePessoas: 10, unidadeDeVenda: 'bandeja' }));
    const p = await peloId(repos, TORTA);
    expect([p.custo, p.percentualVenda, p.porPax, p.modoDePreco, p.criadoNoAdm]).toEqual([30.88, 80, 1, undefined, undefined]); // o modo de preço não foi tocado
    await u.click(within(janela).getAllByRole('button', { name: 'Fechar' })[0]);
    expect(await screen.findByRole('button', { name: new RegExp(NOME_DA_TORTA) })).toHaveTextContent(/R\$\s164,40/);
  });

  it('trocar para Preço informado vende pelo valor digitado, na lista do ADM e na loja', async () => {
    const { u, repos, tela, janela } = await abrirJanelaDe(NOME_DA_TORTA);
    await u.click(within(janela).getByRole('radio', { name: /Preço informado/ }));
    await u.type(within(janela).getByLabelText('Preço de venda (R$)'), '150');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect(await peloId(repos, TORTA)).toMatchObject({ modoDePreco: 'informado', precoInformado: 150 }));
    await u.click(within(janela).getAllByRole('button', { name: 'Fechar' })[0]); // o do rodapé (o X do canto também se chama Fechar)
    expect(await screen.findByRole('button', { name: new RegExp(NOME_DA_TORTA) })).toHaveTextContent(/R\$\s150,00/);
    await irParaALoja(tela, repos);
    expect((await screen.findByText(NOME_DA_TORTA)).closest('article')!).toHaveTextContent(/R\$\s150,00/);
  });
});

describe('ADM: disponibilidade em três estados', () => {
  it('a lista grava na hora: Esgotado visível fica na loja sem Adicionar; Fora da vitrine some; À venda volta', async () => {
    const { u, repos, tela } = await abrirProdutos();
    const seletor = () => screen.getByRole('combobox', { name: `${NOME_DA_TORTA}: disponibilidade` });
    expect(seletor()).toHaveValue('a-venda');
    expect(within(seletor()).getAllByRole('option').map((o) => o.textContent)).toEqual(['À venda', 'Esgotado visível', 'Fora da vitrine']);

    await u.selectOptions(seletor(), 'Esgotado visível');
    await waitFor(async () => expect(disponibilidadeDe(await peloId(repos, TORTA))).toBe('esgotado'));
    // esgotado não é apagado: o registro continua inteiro
    expect(await peloId(repos, TORTA)).toMatchObject({ nome: NOME_DA_TORTA, custo: 30.88, percentualVenda: 80 });

    await irParaALoja(tela, repos);
    const esgotada = (await screen.findByText(NOME_DA_TORTA)).closest('article')!;
    expect(within(esgotada).getByText('Esgotado')).toBeInTheDocument();
    expect(within(esgotada).queryByRole('button', { name: /^Adicionar/ })).toBeNull();

    await repos.produtos.salvar({ ...(await peloId(repos, TORTA)), disponibilidade: 'oculto' });
    window.dispatchEvent(new StorageEvent('storage', { key: 'encomendas:produtos' })); // o aviso de que os produtos mudaram
    await waitFor(() => expect(screen.queryByText(NOME_DA_TORTA)).toBeNull());
  });

  it('produto antigo com `ativo: false` aparece como Fora da vitrine e volta a ser vendido pela lista, mesmo sem foto', async () => {
    const antes = criarRepositoriosLocais(localStorage);
    await antes.produtos.salvar({ ...(await peloId(antes, TORTA)), ativo: false });
    const { u, repos } = await abrirProdutos();
    const seletor = screen.getByRole('combobox', { name: `${NOME_DA_TORTA}: disponibilidade` });
    expect(seletor).toHaveValue('oculto');
    await u.selectOptions(seletor, 'À venda');
    await waitFor(async () => expect(await peloId(repos, TORTA)).toMatchObject({ disponibilidade: 'a-venda' }));
    expect((await peloId(repos, TORTA)).ativo).toBeUndefined();
  });

  it('os produtos de hoje, sem foto, não mostram pendência de foto e salvam os outros campos', async () => {
    const { u, repos } = await abrirProdutos();
    expect(screen.queryAllByText('Sem Foto')).toHaveLength(0);
    await u.click(screen.getByRole('button', { name: new RegExp(NOME_DA_TORTA) }));
    const janela = await screen.findByRole('dialog', { name: NOME_DA_TORTA });
    expect(within(janela).queryByText(/Ainda Não Tem Foto/i)).toBeNull();
    // a descrição curta da semente já vem no campo (14/10): troca-se pelo texto da dona
    await u.clear(within(janela).getByLabelText('Descrição'));
    await u.type(within(janela).getByLabelText('Descrição'), 'Massa amanteigada');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect(await peloId(repos, TORTA)).toMatchObject({ descricao: 'Massa amanteigada' }));
  });
});

describe('ADM: fotos e vídeo do produto', () => {
  it('adiciona fotos e o vídeo, grava cada arquivo à parte e mostra as miniaturas; remover apaga o arquivo', async () => {
    const { u, repos, janela } = await abrirJanelaDe(NOME_DA_TORTA);
    await u.upload(within(janela).getByLabelText('Adicionar fotos'), [foto('a.png'), foto('b.jpg', 'image/jpeg')]);
    expect(await within(janela).findAllByRole('img', { name: /^Foto \d de / })).toHaveLength(2);
    await u.upload(within(janela).getByLabelText('Adicionar vídeo'), new File(['video'], 'torta.mp4', { type: 'video/mp4' }));
    expect(await within(janela).findAllByText('Novo, pronto para salvar')).toHaveLength(1);
    expect(within(janela).getByText('MP4 ou WEBM, até 20 MB')).toBeInTheDocument();
    // um vídeo só: com o arquivo, o botão e o link ficam desligados
    expect(within(janela).getByLabelText('Adicionar vídeo')).toBeDisabled();
    expect(within(janela).getByLabelText('Ou o link do vídeo (YouTube ou Vimeo)')).toBeDisabled();
    expect(chavesDeMidia()).toHaveLength(0); // nada se grava antes de Salvar

    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await peloId(repos, TORTA)).fotos).toHaveLength(2));
    const guardado = await peloId(repos, TORTA);
    expect(guardado.fotos!.map((f) => f.tipo)).toEqual(['image/png', 'image/jpeg']);
    expect(guardado.videos?.map((v) => v.tipo)).toEqual(['video/mp4']);
    expect(chavesDeMidia()).toHaveLength(3);
    expect(localStorage.getItem('encomendas:produtos')).not.toContain('base64');
    expect(await within(janela).findAllByText('Guardado')).toHaveLength(1);
    // as miniaturas passam a vir do servidor, um arquivo por pedido
    await waitFor(() => expect(within(janela).getAllByRole('img', { name: /^Foto \d de / })[0]).toHaveAttribute('src', `/api/midia/${guardado.fotos![0].id}`));

    await u.click(within(janela).getByRole('button', { name: 'Remover foto 1' }));
    await u.click(within(janela).getByRole('button', { name: 'Remover vídeo 1' }));
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await peloId(repos, TORTA)).fotos).toEqual([guardado.fotos![1]]));
    expect((await peloId(repos, TORTA)).videos).toBeUndefined();
    expect(chavesDeMidia()).toEqual([PREFIXO_DAS_MIDIAS + guardado.fotos![1].id]);
  });

  it('recusa na hora o arquivo de tipo errado, a foto ou o vídeo grande demais e a quinta foto, com mensagem clara', async () => {
    const u = userEvent.setup({ applyAccept: false });
    const { janela } = await abrirJanelaDe(NOME_DA_TORTA, u);
    await u.upload(within(janela).getByLabelText('Adicionar fotos'), foto('a.gif', 'image/gif'));
    expect(await within(janela).findByText('Envie fotos JPG, PNG ou WEBP.')).toBeInTheDocument();

    const grande = foto('pesada.png');
    Object.defineProperty(grande, 'size', { value: 1024 * 1024 + 1 });
    await u.upload(within(janela).getByLabelText('Adicionar fotos'), grande);
    expect(await within(janela).findByText('Cada foto pode ter até 1 MB.')).toBeInTheDocument();

    await u.upload(within(janela).getByLabelText('Adicionar fotos'), [foto('1.png'), foto('2.png'), foto('3.png'), foto('4.png'), foto('5.png')]);
    expect(await within(janela).findByText('Um produto pode ter até 4 fotos.')).toBeInTheDocument();

    await u.upload(within(janela).getByLabelText('Adicionar vídeo'), new File(['v'], 'filme.mov', { type: 'video/quicktime' }));
    expect(await within(janela).findByText('Envie o vídeo em MP4 ou WEBM.')).toBeInTheDocument();

    const longo = new File(['v'], 'longo.mp4', { type: 'video/mp4' });
    Object.defineProperty(longo, 'size', { value: TAMANHO_MAXIMO_DO_VIDEO + 1 });
    await u.upload(within(janela).getByLabelText('Adicionar vídeo'), longo);
    expect(await within(janela).findByText('O vídeo pode ter até 20 MB.')).toBeInTheDocument();

    expect(within(janela).queryByRole('img', { name: /^Foto/ })).toBeNull();
    expect(within(janela).getByRole('button', { name: 'Salvar' })).toBeDisabled(); // nada mudou
  });

  it('o vídeo por link: link não reconhecido avisa; o do YouTube é reconhecido, desliga o arquivo e fica guardado como provedor e id', async () => {
    const { u, repos, janela } = await abrirJanelaDe(NOME_DA_TORTA);
    const link = within(janela).getByLabelText('Ou o link do vídeo (YouTube ou Vimeo)');
    await u.type(link, 'https://www.tiktok.com/@buffet/video/1');
    await u.tab();
    expect(await within(janela).findByText('Link de vídeo não reconhecido. Use um link do YouTube ou do Vimeo.')).toBeInTheDocument();
    await u.clear(link);
    await u.type(link, 'https://youtu.be/dQw4w9WgXcQ');
    expect(within(janela).getByText('Vídeo do YouTube reconhecido.')).toBeInTheDocument();
    expect(within(janela).getByLabelText('Adicionar vídeo')).toBeDisabled();
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await peloId(repos, TORTA)).videoExterno).toEqual({ provedor: 'youtube', id: 'dQw4w9WgXcQ' }));
    expect(chavesDeMidia()).toHaveLength(0);
  });

  it('produto antigo com mais fotos e vídeos: tudo continua no cadastro, o que passa do limite fica marcado, com o aviso; salvar outra coisa não apaga nada', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const antigas = Array.from({ length: 6 }, (_, i) => ({ id: `antiga-${i}`, tipo: 'image/png' }));
    const videos = [{ id: 'video-a', tipo: 'video/mp4' }, { id: 'video-b', tipo: 'video/mp4' }, { id: 'video-c', tipo: 'video/mp4' }];
    for (const m of [...antigas, ...videos]) localStorage.setItem(PREFIXO_DAS_MIDIAS + m.id, JSON.stringify(`data:${m.tipo};base64,QUJD`));
    localStorage.setItem('encomendas:produtos', JSON.stringify((await repos.produtos.listar()).map((p) => (p.id === TORTA ? { ...p, fotos: antigas, videos } : p))));
    const { u, janela } = await abrirJanelaDe(NOME_DA_TORTA);
    expect(within(janela).getByText('Este produto tem 6 fotos; a vitrine mostra as 4 primeiras.')).toBeInTheDocument();
    expect(within(janela).getByText('Este produto tem 3 vídeos; a vitrine mostra só o primeiro.')).toBeInTheDocument();
    expect(janela.querySelectorAll('[data-fora-da-vitrine]')).toHaveLength(2 + 2);
    expect(within(janela).getByLabelText('Adicionar fotos')).toBeDisabled();
    await u.type(within(janela).getByLabelText('Descrição'), ' Nova.');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await peloId(repos, TORTA)).descricao).toMatch(/Nova\.$/));
    expect((await peloId(repos, TORTA)).fotos).toEqual(antigas);
    expect((await peloId(repos, TORTA)).videos).toEqual(videos);
    // a dona tira duas fotos: o aviso some
    await u.click(within(janela).getByRole('button', { name: 'Remover foto 6' }));
    await u.click(within(janela).getByRole('button', { name: 'Remover foto 5' }));
    expect(within(janela).queryByText(/Este produto tem \d fotos/)).toBeNull();
  });
});
