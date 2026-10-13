import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { abrirNoAdm, type Usuario } from '../../testes/estoque';
import { criarXlsx } from '../../testes/xlsx';

const CSV = [
  'Item;Grupo;Preço;Qtd;Un',
  'Glucose Zeta;Confeitaria;R$ 20,00;1000;g',
  'Manteiga sem sal;Laticínios;45,90;1;kg',
  'Sem Preço Zeta;Outros;doze;1;kg',
  'glucose zeta;Confeitaria;21;1000;g',
  'Caixa Zeta;Outros;5;1;caixa',
].join('\n');

const arquivoCsv = (texto = CSV, nome = 'lista.csv') => new File([texto], nome, { type: 'text/csv' });
const enviar = (u: Usuario, arquivo: File) => u.upload(screen.getByLabelText('Escolher Arquivo (.xlsx Ou .csv)'), arquivo);
const passoAtual = () => within(screen.getByRole('navigation', { name: 'Passos Da Importação' })).getByRole('button', { current: 'step' });
const linhaDaPrevia = (nome: string | RegExp) => within(screen.getByRole('list', { name: 'Prévia Da Importação' })).getByText(nome).closest('li') as HTMLElement;

async function mapear(u: Usuario, colunas: Record<string, string>) {
  for (const [campo, coluna] of Object.entries(colunas)) await u.selectOptions(screen.getByLabelText(campo), coluna);
}
const COLUNAS_DO_CSV = {
  'Nome Do Item': 'Coluna A: Item',
  Categoria: 'Coluna B: Grupo',
  'Preço Por Embalagem': 'Coluna C: Preço',
  'Quantidade Contida Na Embalagem': 'Coluna D: Qtd',
  'Unidade De Medida': 'Coluna E: Un',
};

describe('ADM: Importar Planilha (dentro de Insumos)', () => {
  it('Insumos tem o botão "Importar Planilha"; o primeiro passo diz quais colunas são necessárias', async () => {
    const { u } = await abrirNoAdm('/adm/insumos');
    await u.click(await screen.findByRole('link', { name: 'Importar Planilha' }));
    expect(await screen.findByRole('heading', { name: 'Importar Planilha', level: 1 })).toBeInTheDocument();
    expect(passoAtual()).toHaveTextContent('Arquivo');
    expect(within(screen.getByRole('list', { name: 'Colunas Necessárias' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Nome Do Item',
      'Categoria',
      'Unidade De Medida',
      'Preço Por Embalagem',
      'Quantidade Contida Na Embalagem',
    ]);
    expect(within(screen.getByRole('list', { name: 'Colunas Opcionais' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Subcategoria',
      'Peso Por Embalagem Em Gramas',
      'Quantidade Mínima Para Alerta',
    ]);
    // o menu continua em Insumos
    expect(within(screen.getAllByRole('navigation', { name: 'Áreas Da Administração' })[0]).getByRole('link', { name: 'Insumos' })).toHaveAttribute('aria-current', 'page');
  });

  it('arquivo que não é .xlsx nem .csv é recusado', async () => {
    await abrirNoAdm('/adm/insumos/importar');
    // arrastado ou escolhido com "todos os arquivos": o filtro da janela de arquivos não segura
    fireEvent.change(await screen.findByLabelText('Escolher Arquivo (.xlsx Ou .csv)'), { target: { files: [new File(['x'], 'lista.pdf', { type: 'application/pdf' })] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Escolha Um Arquivo .xlsx Ou .csv.');
    expect(passoAtual()).toHaveTextContent('Arquivo');
  });

  it('arquivo → colunas → prévia (criar, atualizar, rejeitar com os erros de cada linha e o duplicado) → confirmar → resultado; sem marcar, o existente não é atualizado', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const manteigaAntes = (await repos.insumos.listar()).find((i) => i.nome.toLowerCase() === 'manteiga sem sal')!;
    const { u } = await abrirNoAdm('/adm/insumos/importar', repos);
    await enviar(u, arquivoCsv());

    // passo 2: nada é presumido; sem escolher as colunas, a prévia não sai
    expect(await screen.findByText('lista.csv')).toBeInTheDocument();
    expect(passoAtual()).toHaveTextContent('Colunas');
    const amostra = within(screen.getByRole('table', { name: 'Primeiras Linhas Do Arquivo' }));
    expect(amostra.getByRole('row', { name: /Glucose Zeta Confeitaria R\$ 20,00 1000 g/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Nome Do Item')).toHaveValue('');
    expect(screen.getByLabelText('Primeira Linha De Dados')).toHaveValue('2');
    await u.click(screen.getByRole('button', { name: 'Ver Prévia' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Escolha A Coluna Ou O Valor Fixo De: Nome Do Item, Categoria, Unidade De Medida, Preço Por Embalagem, Quantidade Contida Na Embalagem.',
    );
    await mapear(u, COLUNAS_DO_CSV);
    await u.click(screen.getByRole('button', { name: 'Ver Prévia' }));

    // passo 3: prévia, nada gravado ainda
    await screen.findByRole('list', { name: 'Prévia Da Importação' });
    expect(passoAtual()).toHaveTextContent('Prévia');
    expect(screen.getByText('Criar', { selector: 'dt' }).nextElementSibling).toHaveTextContent('1');
    expect(screen.getByText('Atualizar', { selector: 'dt' }).nextElementSibling).toHaveTextContent('1');
    expect(screen.getByText('Rejeitar', { selector: 'dt' }).nextElementSibling).toHaveTextContent('3');
    expect((await repos.insumos.listar()).some((i) => i.nome === 'Glucose Zeta')).toBe(false);

    const nova = linhaDaPrevia('Glucose Zeta');
    expect(nova).toHaveTextContent('Linha 2');
    expect(within(nova).getByText('Criar')).toBeInTheDocument();
    expect(nova).toHaveTextContent('Confeitaria · R$ 20,00 / 1.000 g');
    const existente = linhaDaPrevia('Manteiga sem sal');
    expect(within(existente).getByText('Atualizar')).toBeInTheDocument();
    expect(existente).toHaveTextContent('Já Existe No Cadastro.');
    expect(existente).toHaveTextContent(/Muda: .*Categoria/);
    expect(within(existente).getByRole('checkbox', { name: 'Atualizar: Manteiga sem sal' })).not.toBeChecked();
    expect(linhaDaPrevia('Sem Preço Zeta')).toHaveTextContent('Preço Por Embalagem: "doze" Não É Um Número.');
    expect(within(linhaDaPrevia('Sem Preço Zeta')).getByText('Rejeitar')).toBeInTheDocument();
    expect(linhaDaPrevia('glucose zeta')).toHaveTextContent('Nome Repetido No Arquivo (Já Está Na Linha 2).');
    expect(linhaDaPrevia('Caixa Zeta')).toHaveTextContent('Unidade Desconhecida: "caixa" (Use g, kg, ml, L Ou und).');

    // o filtro mostra só um tipo de linha
    await u.selectOptions(screen.getByRole('combobox', { name: 'Mostrar' }), 'Rejeitar');
    expect(within(screen.getByRole('list', { name: 'Prévia Da Importação' })).getAllByRole('listitem')).toHaveLength(3);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Mostrar' }), 'Todas As Linhas');

    await u.click(screen.getByRole('button', { name: 'Confirmar Importação' }));

    // passo 4: resultado
    expect(await screen.findByRole('status')).toHaveTextContent('Importação Concluída.');
    expect(passoAtual()).toHaveTextContent('Resultado');
    expect(screen.getByText('Criados', { selector: 'dt' }).nextElementSibling).toHaveTextContent('1');
    expect(screen.getByText('Atualizados', { selector: 'dt' }).nextElementSibling).toHaveTextContent('0');
    expect(screen.getByText('Rejeitados', { selector: 'dt' }).nextElementSibling).toHaveTextContent('4');
    expect(within(screen.getByRole('list', { name: 'Criados' })).getByText('Glucose Zeta')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Atualizados' })).toBeNull();
    const rejeitados = within(screen.getByRole('list', { name: 'Rejeitados' }));
    expect(rejeitados.getAllByRole('listitem')).toHaveLength(4);
    expect(rejeitados.getByText('Manteiga sem sal').closest('li')).toHaveTextContent('Já Existe No Cadastro E Não Foi Marcado Para Atualizar.');

    const depois = await repos.insumos.listar();
    expect(depois.find((i) => i.nome === 'Glucose Zeta')).toMatchObject({ categoria: 'Confeitaria', unidade: 'g', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1000, saldo: 0 });
    expect(depois.find((i) => i.id === manteigaAntes.id)).toEqual(manteigaAntes);
    expect(depois.some((i) => /Zeta/.test(i.nome) && i.nome !== 'Glucose Zeta')).toBe(false);

    // dali, "Ver Insumos" mostra o item criado
    await u.click(screen.getByRole('link', { name: 'Ver Insumos' }));
    await u.type(await screen.findByRole('searchbox', { name: 'Buscar Insumo' }), 'glucose');
    expect(await screen.findByText('Glucose Zeta')).toBeInTheDocument();
  });

  it('atualizar um item que já existe só acontece quando a linha é marcada', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const antes = (await repos.insumos.listar()).find((i) => i.nome.toLowerCase() === 'manteiga sem sal')!;
    const { u } = await abrirNoAdm('/adm/insumos/importar', repos);
    await enviar(u, arquivoCsv('Item;Grupo;Preço;Qtd;Un\nManteiga sem sal;Laticínios;45,90;1;kg\n'));
    await screen.findByText('lista.csv');
    await mapear(u, COLUNAS_DO_CSV);
    await u.click(screen.getByRole('button', { name: 'Ver Prévia' }));
    await screen.findByRole('list', { name: 'Prévia Da Importação' });

    // só há um item, e ele já existe: sem marcar, não há o que gravar
    expect(screen.getByRole('button', { name: 'Confirmar Importação' })).toBeDisabled();
    await u.click(screen.getByRole('checkbox', { name: 'Atualizar: Manteiga sem sal' }));
    expect(screen.getByRole('checkbox', { name: 'Atualizar Todos Os Que Já Existem' })).toBeChecked();
    await u.click(screen.getByRole('button', { name: 'Confirmar Importação' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Importação Concluída.');
    expect(within(screen.getByRole('list', { name: 'Atualizados' })).getByText(antes.nome)).toBeInTheDocument();
    expect(screen.getByText('Rejeitados', { selector: 'dt' }).nextElementSibling).toHaveTextContent('0');
    expect((await repos.insumos.listar()).find((i) => i.id === antes.id)).toMatchObject({ categoria: 'Laticínios', precoPorEmbalagem: 45.9, precoDefinido: true, saldo: antes.saldo });
  });

  it('.xlsx com título em cima e sem as colunas de unidade e quantidade: escolhe-se a aba, a primeira linha de dados e um valor fixo', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const { u } = await abrirNoAdm('/adm/insumos/importar', repos);
    await enviar(
      u,
      criarXlsx([
        { nome: 'Capa', linhas: [['Lista De Precificação']] },
        { nome: 'Itens', linhas: [['Lista De Precificação'], ['Produto', 'Setor', 'Custo'], ['Glucose Zeta', 'Confeitaria', 20], ['Fondant Zeta', 'Confeitaria', 35.5]] },
      ]),
    );
    expect(await screen.findByText('lista.xlsx')).toBeInTheDocument();
    await u.selectOptions(screen.getByLabelText('Aba Da Planilha'), 'Itens');
    await u.clear(screen.getByLabelText('Primeira Linha De Dados'));
    await u.type(screen.getByLabelText('Primeira Linha De Dados'), '3');
    await mapear(u, { 'Nome Do Item': 'Coluna A: Produto', Categoria: 'Coluna B: Setor', 'Preço Por Embalagem': 'Coluna C: Custo' });
    await u.selectOptions(screen.getByLabelText('Unidade De Medida'), 'Valor Fixo');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Valor Fixo: Unidade De Medida' }), 'kg');
    await u.selectOptions(screen.getByLabelText('Quantidade Contida Na Embalagem'), 'Valor Fixo');
    // valor fixo escolhido mas vazio ainda não serve
    await u.click(screen.getByRole('button', { name: 'Ver Prévia' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Escolha A Coluna Ou O Valor Fixo De: Quantidade Contida Na Embalagem.');
    await u.type(screen.getByRole('textbox', { name: 'Valor Fixo: Quantidade Contida Na Embalagem' }), '1');
    await u.click(screen.getByRole('button', { name: 'Ver Prévia' }));

    await screen.findByRole('list', { name: 'Prévia Da Importação' });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Criar', { selector: 'dt' }).nextElementSibling).toHaveTextContent('2');
    expect(linhaDaPrevia('Fondant Zeta')).toHaveTextContent('Linha 4');
    expect(linhaDaPrevia('Fondant Zeta')).toHaveTextContent('Confeitaria · R$ 35,50 / 1 kg');

    // dá para voltar às colunas sem perder as escolhas
    await u.click(screen.getByRole('button', { name: 'Voltar Às Colunas' }));
    expect(screen.getByLabelText('Nome Do Item')).toHaveDisplayValue('Coluna A: Produto');
    await u.click(screen.getByRole('button', { name: 'Ver Prévia' }));
    await u.click(await screen.findByRole('button', { name: 'Confirmar Importação' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Importação Concluída.');
    expect(screen.getByText('Criados', { selector: 'dt' }).nextElementSibling).toHaveTextContent('2');
    expect((await repos.insumos.listar()).find((i) => i.nome === 'Fondant Zeta')).toMatchObject({ unidade: 'kg', precoPorEmbalagem: 35.5, quantidadeNaEmbalagem: 1 });
  });

  it('a coluna com o mesmo nome do campo já vem escolhida; falha ao confirmar avisa e nada muda de passo', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    repos.importacao.confirmar = () => Promise.reject(new Error('sem conexão'));
    const { u } = await abrirNoAdm('/adm/insumos/importar', repos);
    await enviar(u, arquivoCsv('Nome Do Item;Categoria;Unidade De Medida;Preço Por Embalagem;Quantidade Contida Na Embalagem\nGlucose Zeta;Confeitaria;g;20;1000\n'));
    await screen.findByText('lista.csv');
    expect(screen.getByLabelText('Nome Do Item')).toHaveDisplayValue('Coluna A: Nome Do Item');
    expect(screen.getByLabelText('Quantidade Contida Na Embalagem')).toHaveDisplayValue('Coluna E: Quantidade Contida Na Embalagem');
    expect(screen.getByLabelText('Subcategoria (Opcional)')).toHaveDisplayValue('Não Importar');
    await u.click(screen.getByRole('button', { name: 'Ver Prévia' }));
    await u.click(await screen.findByRole('button', { name: 'Confirmar Importação' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não Foi Possível Importar.');
    expect(passoAtual()).toHaveTextContent('Prévia');
  });
});
