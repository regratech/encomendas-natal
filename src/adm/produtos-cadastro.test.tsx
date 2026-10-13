import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import { disponibilidadeDe, PREFIXO_DAS_MIDIAS, TAMANHO_MAXIMO_DO_VIDEO } from '@/dominio/produtos';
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
  await r.u.click(screen.getByRole('button', { name: 'Novo Produto' }));
  return { ...r, janela: await screen.findByRole('dialog', { name: 'Novo Produto' }) };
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

/** Abre a loja do cliente com os mesmos dados, no lugar do ADM. */
async function irParaALoja(tela: { unmount(): void }, repos: Repos) {
  tela.unmount();
  renderizarApp('/', { repositorios: repos });
  await screen.findByText('Beef Wellington');
}

describe('ADM: Novo Produto', () => {
  it('cadastra à mão, com Preço Informado, e o produto aparece na lista do ADM e na loja com esse preço', async () => {
    const { u, repos, tela, janela } = await abrirNovo();
    await u.type(within(janela).getByLabelText('Nome'), 'Rabanada Recheada');
    await u.type(within(janela).getByLabelText('Descrição'), 'Com doce de leite e canela');
    await u.selectOptions(within(janela).getByLabelText('Categoria'), 'Sobremesas');
    await u.type(within(janela).getByLabelText('Peso Ou Quantidade'), '6 unidades');
    await u.type(within(janela).getByLabelText('Serve Quantas Pessoas'), '6');
    expect(within(janela).getByRole('radio', { name: /Preço Informado/ })).toBeChecked();
    await u.type(within(janela).getByLabelText('Preço De Venda (R$)'), '48,50');
    await u.selectOptions(within(janela).getByLabelText('Embalagem'), 'embalagem-da-planilha');
    // a foto é obrigatória para o produto ir À Venda: sem ela não grava e a tela diz o que falta
    expect(within(janela).getByText('Sem Foto')).toBeInTheDocument();
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Adicione Pelo Menos Uma Foto. Sem Foto, O Produto Só Pode Ficar Fora Da Vitrine')).toBeInTheDocument();
    expect((await repos.produtos.listar()).some((p) => p.criadoNoAdm)).toBe(false);
    await u.upload(within(janela).getByLabelText('Adicionar Fotos'), foto('rabanada.png'));
    expect(await within(janela).findByRole('img', { name: 'Foto 1 De Rabanada Recheada' })).toBeInTheDocument();
    expect(within(janela).queryByText('Sem Foto')).toBeNull();
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo Produto' })).toBeNull());
    expect(await peloNome(repos, 'Rabanada Recheada')).toMatchObject({
      id: 'rabanada-recheada',
      categoria: 'Sobremesas',
      descricao: 'Com doce de leite e canela',
      pesoOuQuantidade: '6 unidades',
      servePessoas: 6,
      modoDePreco: 'informado',
      precoInformado: 48.5,
      disponibilidade: 'a-venda',
      embalagemId: 'embalagem-da-planilha',
      criadoNoAdm: true,
    });
    const linha = await screen.findByRole('button', { name: /Rabanada Recheada/ });
    expect(linha).toHaveTextContent(/R\$\s48,50/); // o preço informado é o de venda: a embalagem não soma
    expect(screen.getByRole('combobox', { name: 'Rabanada Recheada: Disponibilidade' })).toHaveValue('a-venda');

    await irParaALoja(tela, repos);
    const naLoja = (await screen.findByText('Rabanada Recheada')).closest('article')!;
    expect(naLoja).toHaveTextContent(/R\$\s48,50/);
    expect(naLoja.querySelector('[data-foto-do-produto="foto"] img')).not.toBeNull(); // a foto do cadastro aparece na loja
    expect(within(naLoja).getByText('Com doce de leite e canela')).toBeInTheDocument();
    expect(within(naLoja).getByText('6 unidades · Serve 6 Pessoas')).toBeInTheDocument();
    await u.click(within(naLoja).getByRole('button', { name: 'Adicionar' }));
    expect(within(await screen.findByRole('region', { name: 'Sacola' })).getByText(/R\$\s48,50/)).toBeInTheDocument();
  });

  it('produto novo sem foto pode ser guardado, mas só Fora Da Vitrine; na lista ele aparece com a marca "Sem Foto" e não dá para pôr à venda por ali', async () => {
    const { u, repos, janela } = await abrirNovo();
    await u.type(within(janela).getByLabelText('Nome'), 'Pavê Da Casa');
    await u.type(within(janela).getByLabelText('Preço De Venda (R$)'), '60');
    await u.selectOptions(within(janela).getByLabelText('Disponibilidade'), 'Esgotado Visível');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Adicione Pelo Menos Uma Foto. Sem Foto, O Produto Só Pode Ficar Fora Da Vitrine')).toBeInTheDocument();
    await u.selectOptions(within(janela).getByLabelText('Disponibilidade'), 'Fora Da Vitrine');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo Produto' })).toBeNull());
    expect(await peloNome(repos, 'Pavê Da Casa')).toMatchObject({ disponibilidade: 'oculto', precoInformado: 60 });

    const linha = await screen.findByRole('button', { name: /Pavê Da Casa/ });
    expect(within(linha).getByText('Sem Foto')).toBeInTheDocument();
    const seletor = screen.getByRole('combobox', { name: 'Pavê Da Casa: Disponibilidade' });
    expect(within(seletor).getAllByRole('option').map((o) => [o.textContent, (o as HTMLOptionElement).disabled])).toEqual([
      ['À Venda', true],
      ['Esgotado Visível', true],
      ['Fora Da Vitrine', false],
    ]);
  });

  it('sem nome ou sem o preço informado, não grava e mostra o que falta', async () => {
    const { u, repos, janela } = await abrirNovo();
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Informe O Nome Do Produto')).toBeInTheDocument();
    expect(within(janela).getByText('Informe O Preço De Venda, Maior Que Zero')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Novo Produto' })).toBeInTheDocument();
    expect((await repos.produtos.listar()).some((p) => p.criadoNoAdm)).toBe(false);
  });

  it('Preço Calculado: mostra o custo da receita ligada e diz que a fórmula ainda não foi definida; não deixa pôr à venda', async () => {
    const { u, repos, tela, janela } = await abrirNovo();
    await u.type(within(janela).getByLabelText('Nome'), 'Torta Nova');
    await u.click(within(janela).getByRole('radio', { name: /Preço Calculado/ }));
    expect(within(janela).queryByLabelText('Preço De Venda (R$)')).toBeNull();
    expect(within(janela).getByText('A Fórmula Do Preço De Venda Calculado Ainda Não Foi Definida.')).toBeInTheDocument();
    expect(within(janela).getByText('Escolha Uma Receita Para Ver O Custo.')).toBeInTheDocument();
    // o custo vem da receita ligada (etapa 1): R$ 78,75 é o custo total do preparo principal na planilha
    await u.selectOptions(within(janela).getByLabelText('Receita'), TORTA);
    expect(await within(janela).findByText(/Custo Da Receita:/)).toHaveTextContent(/R\$\s78,75/);

    // À Venda sem preço: recusa
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Sem Preço De Venda, O Produto Só Pode Ficar Fora Da Vitrine')).toBeInTheDocument();
    expect(await peloNome(repos, 'Torta Nova')).toBeUndefined();

    await u.selectOptions(within(janela).getByLabelText('Disponibilidade'), 'Fora Da Vitrine');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect(await peloNome(repos, 'Torta Nova')).toMatchObject({ modoDePreco: 'calculado', disponibilidade: 'oculto', receitaId: TORTA }));

    // na lista: sem preço, e só "Fora Da Vitrine" pode ser escolhido
    const linha = await screen.findByRole('button', { name: /Torta Nova/ });
    expect(linha).toHaveTextContent('Sem Preço De Venda');
    const disponibilidade = screen.getByRole('combobox', { name: 'Torta Nova: Disponibilidade' });
    expect(within(disponibilidade).getByRole('option', { name: 'À Venda' })).toBeDisabled();
    expect(within(disponibilidade).getByRole('option', { name: 'Esgotado Visível' })).toBeDisabled();

    await irParaALoja(tela, repos);
    expect(screen.queryByText('Torta Nova')).toBeNull();
  });

  it('o produto novo no Preço Calculado passa a vender quando recebe o preço informado', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.produtos.criar({ nome: 'Torta Nova', categoria: 'Tortas', disponibilidade: 'oculto', embalagemId: '', modoDePreco: 'calculado' });
    const { u, janela } = await abrirJanelaDe('Torta Nova');
    // produto cadastrado à mão não tem as seções da planilha
    expect(within(janela).queryByRole('region', { name: 'Custo E Margem' })).toBeNull();
    await u.click(within(janela).getByRole('radio', { name: /Preço Informado/ }));
    await u.type(within(janela).getByLabelText('Preço De Venda (R$)'), '90');
    await u.selectOptions(within(janela).getByLabelText('Disponibilidade'), 'À Venda');
    await u.upload(within(janela).getByLabelText('Adicionar Fotos'), foto('torta.png')); // e a foto, que é obrigatória para vender
    await within(janela).findByRole('img', { name: 'Foto 1 De Torta Nova' });
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect(await peloNome(repos, 'Torta Nova')).toMatchObject({ modoDePreco: 'informado', precoInformado: 90, disponibilidade: 'a-venda' }));
  });
});

describe('ADM: editar o cadastro de um produto da planilha', () => {
  it('descrição, peso e pessoas se gravam em Salvar; o preço e o custo da planilha não mudam', async () => {
    const { u, repos, janela } = await abrirJanelaDe(NOME_DA_TORTA);
    expect(within(janela).getByRole('radio', { name: /Preço Calculado/ })).toBeChecked();
    expect(within(janela).getByText(/Pela Conta Da Planilha:/)).toHaveTextContent(/R\$\s164,40/);
    await u.type(within(janela).getByLabelText('Descrição'), 'Massa amanteigada');
    await u.type(within(janela).getByLabelText('Peso Ou Quantidade'), '1,2 kg');
    await u.type(within(janela).getByLabelText('Serve Quantas Pessoas'), '10');
    expect((await peloId(repos, TORTA)).descricao).toBeFalsy();
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect(await peloId(repos, TORTA)).toMatchObject({ descricao: 'Massa amanteigada', pesoOuQuantidade: '1,2 kg', servePessoas: 10 }));
    const p = await peloId(repos, TORTA);
    expect([p.custo, p.percentualVenda, p.porPax, p.modoDePreco, p.criadoNoAdm]).toEqual([30.88, 80, 1, undefined, undefined]); // o modo de preço não foi tocado
    await u.click(within(janela).getAllByRole('button', { name: 'Fechar' })[0]);
    expect(await screen.findByRole('button', { name: new RegExp(NOME_DA_TORTA) })).toHaveTextContent(/R\$\s164,40/);
  });

  it('trocar para Preço Informado vende pelo valor digitado, na lista do ADM e na loja', async () => {
    const { u, repos, tela, janela } = await abrirJanelaDe(NOME_DA_TORTA);
    await u.click(within(janela).getByRole('radio', { name: /Preço Informado/ }));
    await u.type(within(janela).getByLabelText('Preço De Venda (R$)'), '150');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect(await peloId(repos, TORTA)).toMatchObject({ modoDePreco: 'informado', precoInformado: 150 }));
    await u.click(within(janela).getAllByRole('button', { name: 'Fechar' })[0]); // o do rodapé (o X do canto também se chama Fechar)
    expect(await screen.findByRole('button', { name: new RegExp(NOME_DA_TORTA) })).toHaveTextContent(/R\$\s150,00/);
    await irParaALoja(tela, repos);
    expect((await screen.findByText(NOME_DA_TORTA)).closest('article')!).toHaveTextContent(/R\$\s150,00/);
  });
});

describe('ADM: disponibilidade em três estados', () => {
  it('a lista grava na hora: Esgotado Visível fica na loja sem Adicionar; Fora Da Vitrine some; À Venda volta', async () => {
    const { u, repos, tela } = await abrirProdutos();
    const seletor = () => screen.getByRole('combobox', { name: `${NOME_DA_TORTA}: Disponibilidade` });
    expect(seletor()).toHaveValue('a-venda');
    expect(within(seletor()).getAllByRole('option').map((o) => o.textContent)).toEqual(['À Venda', 'Esgotado Visível', 'Fora Da Vitrine']);

    await u.selectOptions(seletor(), 'Esgotado Visível');
    await waitFor(async () => expect(disponibilidadeDe(await peloId(repos, TORTA))).toBe('esgotado'));
    // esgotado não é apagado: o registro continua inteiro
    expect(await peloId(repos, TORTA)).toMatchObject({ nome: NOME_DA_TORTA, custo: 30.88, percentualVenda: 80 });

    await irParaALoja(tela, repos);
    const esgotada = (await screen.findByText(NOME_DA_TORTA)).closest('article')!;
    expect(within(esgotada).getByText('Esgotado')).toBeInTheDocument();
    expect(within(esgotada).queryByRole('button', { name: 'Adicionar' })).toBeNull();

    await repos.produtos.salvar({ ...(await peloId(repos, TORTA)), disponibilidade: 'oculto' });
    window.dispatchEvent(new StorageEvent('storage', { key: 'encomendas:produtos' })); // o aviso de que os produtos mudaram
    await waitFor(() => expect(screen.queryByText(NOME_DA_TORTA)).toBeNull());
  });

  it('produto antigo com `ativo: false` aparece como Fora Da Vitrine; sem foto não volta a ser vendido pela lista, e com a foto volta', async () => {
    const antes = criarRepositoriosLocais(localStorage);
    await antes.produtos.salvar({ ...(await peloId(antes, TORTA)), ativo: false });
    const { u, repos } = await abrirProdutos();
    const seletor = () => screen.getByRole('combobox', { name: `${NOME_DA_TORTA}: Disponibilidade` });
    expect(seletor()).toHaveValue('oculto');
    expect(within(seletor()).getByRole('option', { name: 'À Venda' })).toBeDisabled();
    expect(within(screen.getByRole('button', { name: new RegExp(NOME_DA_TORTA) })).getByText('Sem Foto')).toBeInTheDocument();

    // na janela: escolher À Venda sem foto não grava; com a foto, grava
    await u.click(screen.getByRole('button', { name: new RegExp(NOME_DA_TORTA) }));
    const janela = await screen.findByRole('dialog', { name: NOME_DA_TORTA });
    await u.selectOptions(within(janela).getByLabelText('Disponibilidade'), 'À Venda');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Adicione Pelo Menos Uma Foto. Sem Foto, O Produto Só Pode Ficar Fora Da Vitrine')).toBeInTheDocument();
    expect(await peloId(repos, TORTA)).not.toMatchObject({ disponibilidade: 'a-venda' });
    await u.upload(within(janela).getByLabelText('Adicionar Fotos'), foto('torta.png'));
    await within(janela).findByRole('img', { name: /^Foto 1 De / });
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect(await peloId(repos, TORTA)).toMatchObject({ disponibilidade: 'a-venda' }));
    expect((await peloId(repos, TORTA)).ativo).toBeUndefined();
    expect((await peloId(repos, TORTA)).fotos).toHaveLength(1);
  });

  it('CUIDADO DA MIGRAÇÃO: os produtos de hoje, à venda e sem foto, continuam à venda, mostram a pendência "Sem Foto" e deixam salvar os outros campos', async () => {
    const { u, repos } = await abrirProdutos();
    const linha = screen.getByRole('button', { name: new RegExp(NOME_DA_TORTA) });
    expect(within(linha).getByText('Sem Foto')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: `${NOME_DA_TORTA}: Disponibilidade` })).toHaveValue('a-venda');
    expect(screen.getAllByText('Sem Foto')).toHaveLength(14);

    await u.click(linha);
    const janela = await screen.findByRole('dialog', { name: NOME_DA_TORTA });
    expect(within(janela).getByText('Sem Foto')).toBeInTheDocument();
    expect(within(janela).getByText(/Este Produto Ainda Não Tem Foto\./)).toBeInTheDocument();
    await u.type(within(janela).getByLabelText('Descrição'), 'Massa amanteigada');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect(await peloId(repos, TORTA)).toMatchObject({ descricao: 'Massa amanteigada' }));
    expect(within(janela).queryByText(/Adicione Pelo Menos Uma Foto/)).toBeNull();
    const p = await peloId(repos, TORTA);
    expect([p.fotos, p.disponibilidade ?? 'a-venda']).toEqual([undefined, 'a-venda']);
  });
});

describe('ADM: fotos e vídeo do produto', () => {
  it('adiciona fotos e vídeo, grava cada arquivo à parte e mostra as miniaturas; remover apaga o arquivo', async () => {
    const { u, repos, janela } = await abrirJanelaDe(NOME_DA_TORTA);
    await u.upload(within(janela).getByLabelText('Adicionar Fotos'), [foto('a.png'), foto('b.jpg', 'image/jpeg')]);
    expect(await within(janela).findAllByRole('img', { name: /^Foto \d De / })).toHaveLength(2);
    await u.upload(within(janela).getByLabelText('Enviar Vídeo'), new File(['video'], 'torta.mp4', { type: 'video/mp4' }));
    expect(await within(janela).findByText('Vídeo Novo, Pronto Para Salvar')).toBeInTheDocument();
    expect(chavesDeMidia()).toHaveLength(0); // nada se grava antes de Salvar

    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await peloId(repos, TORTA)).fotos).toHaveLength(2));
    const guardado = await peloId(repos, TORTA);
    expect(guardado.fotos!.map((f) => f.tipo)).toEqual(['image/png', 'image/jpeg']);
    expect(guardado.video?.tipo).toBe('video/mp4');
    expect(chavesDeMidia()).toHaveLength(3);
    expect(localStorage.getItem('encomendas:produtos')).not.toContain('base64');
    expect(await within(janela).findByText('Vídeo Guardado')).toBeInTheDocument();
    // as miniaturas passam a vir do servidor, um arquivo por pedido
    await waitFor(() => expect(within(janela).getAllByRole('img', { name: /^Foto \d De / })[0]).toHaveAttribute('src', `/api/midia/${guardado.fotos![0].id}`));

    await u.click(within(janela).getByRole('button', { name: 'Remover Foto 1' }));
    await u.click(within(janela).getByRole('button', { name: 'Remover Vídeo' }));
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await peloId(repos, TORTA)).fotos).toEqual([guardado.fotos![1]]));
    expect((await peloId(repos, TORTA)).video).toBeUndefined();
    expect(chavesDeMidia()).toEqual([PREFIXO_DAS_MIDIAS + guardado.fotos![1].id]);
  });

  it('recusa na hora o arquivo de tipo errado e o vídeo grande demais, com mensagem clara', async () => {
    const u = userEvent.setup({ applyAccept: false });
    const { janela } = await abrirJanelaDe(NOME_DA_TORTA, u);
    await u.upload(within(janela).getByLabelText('Adicionar Fotos'), foto('a.gif', 'image/gif'));
    expect(await within(janela).findByText('Envie Fotos JPG, PNG Ou WEBP.')).toBeInTheDocument();

    const grande = foto('pesada.png');
    Object.defineProperty(grande, 'size', { value: 1024 * 1024 + 1 });
    await u.upload(within(janela).getByLabelText('Adicionar Fotos'), grande);
    expect(await within(janela).findByText('Cada Foto Pode Ter Até 1 MB.')).toBeInTheDocument();

    await u.upload(within(janela).getByLabelText('Enviar Vídeo'), new File(['v'], 'filme.mov', { type: 'video/quicktime' }));
    expect(await within(janela).findByText('Envie O Vídeo Em MP4 Ou WEBM.')).toBeInTheDocument();

    const longo = new File(['v'], 'longo.mp4', { type: 'video/mp4' });
    Object.defineProperty(longo, 'size', { value: TAMANHO_MAXIMO_DO_VIDEO + 1 });
    await u.upload(within(janela).getByLabelText('Enviar Vídeo'), longo);
    expect(await within(janela).findByText('O Vídeo Pode Ter Até 30 MB.')).toBeInTheDocument();

    expect(within(janela).queryByRole('img', { name: /^Foto/ })).toBeNull();
    expect(within(janela).getByRole('button', { name: 'Salvar' })).toBeDisabled(); // nada mudou
  });
});
