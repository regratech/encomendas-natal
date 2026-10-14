import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { abrirNoAdm, type Usuario } from '../../testes/estoque';
import { criarXlsx } from '../../testes/xlsx';

// As colunas da tabela da dona, com outros títulos e fora de ordem.
const CSV = [
  'Cód;Item;Grupo;Preço;Un;Fator',
  'MPZT001;Glucose Zeta;Confeitaria;R$ 20,00;kg;1,02',
  'MPLT012;Manteiga sem sal;Laticínios;45,90;kg;1',
  'MPZT003;Sem Preço Zeta;Outros;doze;kg;1',
  'MPZT004;glucose zeta;Confeitaria;21;kg;1',
  'MPZT005;Caixa Zeta;Outros;5;caixa;1',
].join('\n');

const arquivoCsv = (texto = CSV, nome = 'lista.csv') => new File([texto], nome, { type: 'text/csv' });
const enviar = (u: Usuario, arquivo: File) => u.upload(screen.getByLabelText('Escolher Arquivo (.xlsx ou .csv)'), arquivo);
const passoAtual = () => within(screen.getByRole('navigation', { name: 'Passos da Importação' })).getByRole('button', { current: 'step' });
const linhaDaPrevia = (nome: string | RegExp) => within(screen.getByRole('list', { name: 'Prévia da Importação' })).getByText(nome).closest('li') as HTMLElement;

async function mapear(u: Usuario, colunas: Record<string, string>) {
  for (const [campo, coluna] of Object.entries(colunas)) await u.selectOptions(screen.getByLabelText(campo), coluna);
}
const COLUNAS_DO_CSV = {
  'Código (Opcional)': 'Coluna A: Cód',
  Descrição: 'Coluna B: Item',
  'Categoria (Opcional)': 'Coluna C: Grupo',
  'Preço de Compra (Opcional)': 'Coluna D: Preço',
  Unidade: 'Coluna E: Un',
  'FC (Opcional)': 'Coluna F: Fator',
};

describe('ADM: Importar Planilha (dentro de Insumos)', () => {
  it('Insumos tem o botão "Importar Planilha"; o primeiro passo diz as colunas: Código, Descrição, Categoria, Unidade, Preço de Compra e FC', async () => {
    const { u } = await abrirNoAdm('/adm/insumos');
    await u.click(await screen.findByRole('link', { name: 'Importar Planilha' }));
    expect(await screen.findByRole('heading', { name: 'Importar Planilha', level: 1 })).toBeInTheDocument();
    expect(passoAtual()).toHaveTextContent('Arquivo');
    expect(within(screen.getByRole('list', { name: 'Colunas Necessárias' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Descrição', 'Unidade']);
    expect(within(screen.getByRole('list', { name: 'Colunas Opcionais' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Código', 'Categoria', 'Preço de Compra', 'FC']);
    // o menu continua em Insumos
    expect(within(screen.getAllByRole('navigation', { name: 'Áreas da Administração' })[0]).getByRole('link', { name: 'Insumos' })).toHaveAttribute('aria-current', 'page');
  });

  it('arquivo que não é .xlsx nem .csv é recusado', async () => {
    await abrirNoAdm('/adm/insumos/importar');
    // arrastado ou escolhido com "todos os arquivos": o filtro da janela de arquivos não segura
    fireEvent.change(await screen.findByLabelText('Escolher Arquivo (.xlsx ou .csv)'), { target: { files: [new File(['x'], 'lista.pdf', { type: 'application/pdf' })] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Escolha um Arquivo .xlsx ou .csv.');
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
    const amostra = within(screen.getByRole('table', { name: 'Primeiras Linhas do Arquivo' }));
    expect(amostra.getByRole('row', { name: /MPZT001 Glucose Zeta Confeitaria R\$ 20,00 kg 1,02/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Descrição')).toHaveValue('');
    expect(screen.getByLabelText('Primeira Linha de Dados')).toHaveValue('2');
    await u.click(screen.getByRole('button', { name: 'Ver Prévia' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Escolha a Coluna ou o Valor Fixo de: Descrição, Unidade.');
    await mapear(u, COLUNAS_DO_CSV);
    await u.click(screen.getByRole('button', { name: 'Ver Prévia' }));

    // passo 3: prévia, nada gravado ainda
    await screen.findByRole('list', { name: 'Prévia da Importação' });
    expect(passoAtual()).toHaveTextContent('Prévia');
    expect(screen.getByText('Criar', { selector: 'dt' }).nextElementSibling).toHaveTextContent('1');
    expect(screen.getByText('Atualizar', { selector: 'dt' }).nextElementSibling).toHaveTextContent('1');
    expect(screen.getByText('Rejeitar', { selector: 'dt' }).nextElementSibling).toHaveTextContent('3');
    expect((await repos.insumos.listar()).some((i) => i.nome === 'Glucose Zeta')).toBe(false);

    const nova = linhaDaPrevia('Glucose Zeta');
    expect(nova).toHaveTextContent('Linha 2');
    expect(within(nova).getByText('Criar')).toBeInTheDocument();
    expect(nova).toHaveTextContent('MPZT001 · Confeitaria · R$ 20,00 / kg · FC 1,02');
    const existente = linhaDaPrevia('Manteiga sem sal');
    expect(within(existente).getByText('Atualizar')).toBeInTheDocument();
    expect(existente).toHaveTextContent('Já Existe no Cadastro.');
    expect(existente).toHaveTextContent(/Muda: Código, Categoria, Preço de Compra, FC\./);
    expect(within(existente).getByRole('checkbox', { name: 'Atualizar: Manteiga sem sal' })).not.toBeChecked();
    expect(linhaDaPrevia('Sem Preço Zeta')).toHaveTextContent('Preço de Compra: "doze" Não É um Número.');
    expect(within(linhaDaPrevia('Sem Preço Zeta')).getByText('Rejeitar')).toBeInTheDocument();
    expect(linhaDaPrevia('glucose zeta')).toHaveTextContent('Nome Repetido no Arquivo (Já Está na Linha 2).');
    expect(linhaDaPrevia('Caixa Zeta')).toHaveTextContent('Unidade Desconhecida: "caixa" (Use g, kg, ml, L ou und).');

    // o filtro mostra só um tipo de linha
    await u.selectOptions(screen.getByRole('combobox', { name: 'Mostrar' }), 'Rejeitar');
    expect(within(screen.getByRole('list', { name: 'Prévia da Importação' })).getAllByRole('listitem')).toHaveLength(3);
    await u.selectOptions(screen.getByRole('combobox', { name: 'Mostrar' }), 'Todas as Linhas');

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
    expect(rejeitados.getByText('Manteiga sem sal').closest('li')).toHaveTextContent('Já Existe no Cadastro e Não Foi Marcado para Atualizar.');

    const depois = await repos.insumos.listar();
    expect(depois.find((i) => i.nome === 'Glucose Zeta')).toMatchObject({ codigo: 'MPZT001', categoria: 'Confeitaria', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1, fc: 1.02, precoDefinido: true, saldo: 0 });
    expect(depois.find((i) => i.id === manteigaAntes.id)).toEqual(manteigaAntes);
    expect(depois.some((i) => /Zeta/.test(i.nome) && i.nome !== 'Glucose Zeta')).toBe(false);

    // dali, "Ver Insumos" mostra o item criado; aberto, a ficha traz as contas da tabela
    await u.click(screen.getByRole('link', { name: 'Ver Insumos' }));
    await u.type(await screen.findByRole('searchbox', { name: 'Buscar por Nome ou Código' }), 'mpzt001');
    await u.click(await screen.findByRole('button', { name: /^Glucose Zeta/ }));
    const ficha = await screen.findByRole('region', { name: 'Detalhes: Glucose Zeta' });
    expect(ficha).toHaveTextContent('98%');
    expect(ficha).toHaveTextContent('R$ 20,40');
  });

  it('atualizar um item que já existe só acontece quando a linha é marcada', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const antes = (await repos.insumos.listar()).find((i) => i.nome.toLowerCase() === 'manteiga sem sal')!;
    const { u } = await abrirNoAdm('/adm/insumos/importar', repos);
    await enviar(u, arquivoCsv('Cód;Item;Grupo;Preço;Un;Fator\nMPLT012;Manteiga sem sal;Laticínios;45,90;kg;1\n'));
    await screen.findByText('lista.csv');
    await mapear(u, COLUNAS_DO_CSV);
    await u.click(screen.getByRole('button', { name: 'Ver Prévia' }));
    await screen.findByRole('list', { name: 'Prévia da Importação' });

    // só há um item, e ele já existe: sem marcar, não há o que gravar
    expect(screen.getByRole('button', { name: 'Confirmar Importação' })).toBeDisabled();
    await u.click(screen.getByRole('checkbox', { name: 'Atualizar: Manteiga sem sal' }));
    expect(screen.getByRole('checkbox', { name: 'Atualizar Todos os que Já Existem' })).toBeChecked();
    await u.click(screen.getByRole('button', { name: 'Confirmar Importação' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Importação Concluída.');
    expect(within(screen.getByRole('list', { name: 'Atualizados' })).getByText(antes.nome)).toBeInTheDocument();
    expect(screen.getByText('Rejeitados', { selector: 'dt' }).nextElementSibling).toHaveTextContent('0');
    expect((await repos.insumos.listar()).find((i) => i.id === antes.id)).toMatchObject({ codigo: 'MPLT012', fc: 1, categoria: 'Laticínios', precoPorEmbalagem: 45.9, precoDefinido: true, saldo: antes.saldo });
  });

  it('.xlsx com título em cima e sem a coluna de unidade: escolhe-se a aba, a primeira linha de dados e um valor fixo; sem preço, o item entra "Sem Preço"', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const { u } = await abrirNoAdm('/adm/insumos/importar', repos);
    await enviar(
      u,
      criarXlsx([
        { nome: 'Capa', linhas: [['Lista de Precificação']] },
        { nome: 'Itens', linhas: [['Lista de Precificação'], ['Produto', 'Setor', 'Custo'], ['Glucose Zeta', 'Confeitaria', 20], ['Fondant Zeta', 'Confeitaria', null]] },
      ]),
    );
    expect(await screen.findByText('lista.xlsx')).toBeInTheDocument();
    await u.selectOptions(screen.getByLabelText('Aba da Planilha'), 'Itens');
    await u.clear(screen.getByLabelText('Primeira Linha de Dados'));
    await u.type(screen.getByLabelText('Primeira Linha de Dados'), '3');
    await mapear(u, { Descrição: 'Coluna A: Produto', 'Categoria (Opcional)': 'Coluna B: Setor', 'Preço de Compra (Opcional)': 'Coluna C: Custo' });
    await u.selectOptions(screen.getByLabelText('Unidade'), 'Valor Fixo');
    // valor fixo escolhido mas vazio ainda não serve
    await u.click(screen.getByRole('button', { name: 'Ver Prévia' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Escolha a Coluna ou o Valor Fixo de: Unidade.');
    await u.selectOptions(screen.getByRole('combobox', { name: 'Valor Fixo: Unidade' }), 'kg');
    await u.click(screen.getByRole('button', { name: 'Ver Prévia' }));

    await screen.findByRole('list', { name: 'Prévia da Importação' });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Criar', { selector: 'dt' }).nextElementSibling).toHaveTextContent('2');
    expect(linhaDaPrevia('Glucose Zeta')).toHaveTextContent('Confeitaria · R$ 20,00 / kg · Sem FC');
    expect(linhaDaPrevia('Fondant Zeta')).toHaveTextContent('Linha 4');
    expect(linhaDaPrevia('Fondant Zeta')).toHaveTextContent('Confeitaria · Sem Preço, por kg · Sem FC');

    // dá para voltar às colunas sem perder as escolhas
    await u.click(screen.getByRole('button', { name: 'Voltar às Colunas' }));
    expect(screen.getByLabelText('Descrição')).toHaveDisplayValue('Coluna A: Produto');
    await u.click(screen.getByRole('button', { name: 'Ver Prévia' }));
    await u.click(await screen.findByRole('button', { name: 'Confirmar Importação' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Importação Concluída.');
    expect(screen.getByText('Criados', { selector: 'dt' }).nextElementSibling).toHaveTextContent('2');
    const insumos = await repos.insumos.listar();
    expect(insumos.find((i) => i.nome === 'Glucose Zeta')).toMatchObject({ unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1, precoDefinido: true });
    expect(insumos.find((i) => i.nome === 'Fondant Zeta')).toMatchObject({ unidade: 'kg', semPreco: true, precoDefinido: false });
  });

  it('a coluna com o mesmo nome do campo já vem escolhida; falha ao confirmar avisa e nada muda de passo', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    repos.importacao.confirmar = () => Promise.reject(new Error('sem conexão'));
    const { u } = await abrirNoAdm('/adm/insumos/importar', repos);
    await enviar(u, arquivoCsv('Código;Descrição;Categoria;Unidade;Preço de Compra;FC\nMPZT001;Glucose Zeta;Confeitaria;kg;20;1,02\n'));
    await screen.findByText('lista.csv');
    expect(screen.getByLabelText('Código (Opcional)')).toHaveDisplayValue('Coluna A: Código');
    expect(screen.getByLabelText('Descrição')).toHaveDisplayValue('Coluna B: Descrição');
    expect(screen.getByLabelText('Unidade')).toHaveDisplayValue('Coluna D: Unidade');
    expect(screen.getByLabelText('Preço de Compra (Opcional)')).toHaveDisplayValue('Coluna E: Preço de Compra');
    expect(screen.getByLabelText('FC (Opcional)')).toHaveDisplayValue('Coluna F: FC');
    await u.click(screen.getByRole('button', { name: 'Ver Prévia' }));
    await u.click(await screen.findByRole('button', { name: 'Confirmar Importação' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não Foi Possível Importar.');
    expect(passoAtual()).toHaveTextContent('Prévia');
  });
});
