import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { gerarModelo } from '@/lib/planilha-de-importacao';
import ExcelJS from 'exceljs';
import { abrirNoAdm, criarInsumo, type Usuario } from '../../testes/estoque';

const csv = (nome: string, texto: string) => new File([texto], nome, { type: 'text/csv' });
const janela = () => within(screen.getByRole('dialog', { name: 'Importar planilha' }));
const grupo = (nome: string) => within(janela().getByRole('region', { name: nome }));

async function abrirImportacao(u: Usuario) {
  await u.click(await screen.findByRole('button', { name: 'Importar planilha' }));
  // a janela carrega ao abrir (import dinâmico)
  await screen.findByRole('dialog', { name: 'Importar planilha' }, { timeout: 10_000 });
  return janela();
}
async function enviar(u: Usuario, arquivo: File) {
  await u.upload(janela().getByLabelText('Arquivo da planilha'), arquivo);
  await janela().findByRole('region', { name: 'Prévia' });
}

const INSUMOS = [
  'Código;Descrição*;Categoria*;Unidade*;Preço de compra (R$)*;Fator de correção;Estoque mínimo',
  ';Exemplo: Açúcar cristal;SECOS;kg;4,59;;',
  'ZT01;Fava zeta;SECOS;kg;R$ 12,50;1,02;1',
  ';farinha  ZETA.;;;"25,00";;',
  ';Mel zeta;SECOS;pote;10;;',
  ';Fava Zeta;SECOS;kg;12,5;;',
].join('\n');

describe('ADM: importar planilha', () => {
  it('insumos: a prévia em grupos, nada gravado antes de confirmar, o resumo; a mesma planilha de novo fica toda sem mudança', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await criarInsumo(repos, { nome: 'Farinha zeta', unidade: 'kg', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1 });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await abrirImportacao(u);
    expect(janela().getByRole('button', { name: 'Insumos', pressed: true })).toBeInTheDocument();
    const antes = JSON.stringify(await repos.insumos.listar());
    await enviar(u, csv('insumos.csv', INSUMOS));

    expect(janela().getByLabelText('Contagem da prévia')).toHaveTextContent('1 novo, 1 para atualizar, 2 com erro e 0 sem mudança. 1 linha de exemplo ou vazia ignorada.');
    expect(grupo('Novos').getByText('Fava zeta')).toBeInTheDocument();
    const atualizar = grupo('Atualizar');
    expect(atualizar.getByText('Farinha zeta')).toBeInTheDocument();
    expect(atualizar.getByText('R$ 20,00 / kg')).toBeInTheDocument();
    expect(atualizar.getByText('R$ 25,00 / kg')).toBeInTheDocument();
    expect(grupo('Com erro').getByText('Unidade inválida: pote (use g, kg, ml, L ou und).')).toBeInTheDocument();
    expect(grupo('Com erro').getByText('Repetido na planilha (linha 3).')).toBeInTheDocument();
    // nada foi gravado só por ver a prévia
    expect(JSON.stringify(await repos.insumos.listar())).toBe(antes);

    await u.click(janela().getByRole('button', { name: 'Confirmar importação (2)' }));
    const resumo = within(await janela().findByRole('region', { name: 'Resumo da importação' }));
    expect(resumo.getByText('Importação concluída.')).toBeInTheDocument();
    expect(resumo.getByText('Criados').nextElementSibling).toHaveTextContent('1');
    expect(resumo.getByText('Atualizados').nextElementSibling).toHaveTextContent('1');
    expect(resumo.getByText('Recusados').nextElementSibling).toHaveTextContent('2');
    expect(resumo.getByRole('button', { name: 'Copiar erros' })).toBeInTheDocument();
    expect(resumo.getByRole('button', { name: 'Baixar erros' })).toBeInTheDocument();
    const todos = await repos.insumos.listar();
    expect(todos.filter((i) => i.nome === 'Fava zeta')).toEqual([expect.objectContaining({ codigo: 'ZT01', fc: 1.02, estoqueMinimo: 1, precoPorEmbalagem: 12.5 })]);
    expect(todos.find((i) => i.nome === 'Farinha zeta')).toMatchObject({ precoPorEmbalagem: 25, precoDefinido: true });

    // a mesma planilha de novo: tudo "Sem mudança" (recolhido) e nada a confirmar
    await enviar(u, csv('insumos.csv', INSUMOS));
    expect(janela().getByLabelText('Contagem da prévia')).toHaveTextContent('0 novos, 0 para atualizar, 2 com erro e 2 sem mudança');
    const semMudanca = janela().getByRole('region', { name: 'Sem mudança' });
    expect(within(semMudanca).getByRole('button', { name: /Sem mudança/ })).toHaveAttribute('aria-expanded', 'false');
    expect(within(semMudanca).queryByText('Fava zeta')).toBeNull();
    expect(janela().getByRole('button', { name: 'Confirmar importação' })).toBeDisabled();
  });

  it('estoque, na página Insumos: a contagem mostra o saldo atual → o novo e vira um ajuste com quem fez', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const fava = await criarInsumo(repos, { nome: 'Fava zeta', unidade: 'kg', precoPorEmbalagem: 12, quantidadeNaEmbalagem: 1 });
    const { u } = await abrirNoAdm('/adm/insumos', repos);
    await abrirImportacao(u);
    await u.click(janela().getByRole('button', { name: 'Estoque' }));
    await enviar(u, csv('contagem.csv', 'Código ou descrição*;Quantidade contada*;Unidade*;Data da contagem\nfava zeta;1500;g;20/10/2026\n'));
    expect(grupo('Atualizar').getByText('0 kg')).toBeInTheDocument();
    expect(grupo('Atualizar').getByText('1,5 kg')).toBeInTheDocument();
    const confirmar = janela().getByRole('button', { name: 'Confirmar importação (1)' });
    expect(confirmar).toBeDisabled();
    await u.type(janela().getByLabelText('Quem fez a contagem'), 'Regina');
    await u.click(confirmar);
    await janela().findByRole('region', { name: 'Resumo da importação' });
    const [mov] = await repos.estoque.movimentacoes({ alvo: 'insumo', alvoId: fava.id });
    expect(mov).toMatchObject({ tipo: 'ajuste', quantidade: 1500, unidade: 'g', motivo: 'Importação de planilha', responsavel: 'Regina', observacao: 'Contagem de 20/10/2026.' });
    expect((await repos.insumos.listar()).find((i) => i.id === fava.id)!.saldo).toBe(1.5);
  });

  it('receitas pelo modelo .xlsx (com o passo a passo); ingrediente que falta recusa só aquela receita', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await criarInsumo(repos, { nome: 'Fava zeta', unidade: 'kg', precoPorEmbalagem: 12, quantidadeNaEmbalagem: 1 });
    const livro = new ExcelJS.Workbook();
    await livro.xlsx.load(await gerarModelo({ categoriasDosInsumos: [], categoriasDosProdutos: await repos.categorias.listar() }));
    livro.getWorksheet('Receitas')!.addRow(['Creme zeta', 'Sobremesas', 1, 'kg', 'Fava zeta', 0.2, 'kg']);
    livro.getWorksheet('Receitas')!.addRow(['Bolo zeta', 'Sobremesas', 1, 'kg', 'Mel silvestre', 1, 'kg']);
    livro.getWorksheet('Passo a passo')!.addRow(['Creme zeta', 1, 'Bata tudo.']);
    const bytes = (await livro.xlsx.writeBuffer()) as ArrayBuffer;
    const { u } = await abrirNoAdm('/adm/receitas', repos);
    await abrirImportacao(u);
    await enviar(u, new File([bytes], 'receitas.xlsx'));
    expect(grupo('Novos').getByText('Creme zeta')).toBeInTheDocument();
    expect(grupo('Com erro').getByText('Ingrediente não encontrado: Mel silvestre.')).toBeInTheDocument();
    await u.click(janela().getByRole('button', { name: 'Confirmar importação (1)' }));
    await janela().findByRole('region', { name: 'Resumo da importação' });
    const criadas = (await repos.receitas.listar()).filter((r) => r.titulo === 'Creme zeta');
    expect(criadas).toEqual([expect.objectContaining({ categoria: 'Sobremesas', passos: ['Bata tudo.'], rendimento: { quantidade: 1, unidade: 'kg' } })]);
    expect((await repos.receitas.listar()).some((r) => r.titulo === 'Bolo zeta')).toBe(false);
    await u.click(janela().getByRole('button', { name: 'Concluir' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('produtos: as colunas que faltam são ditas; o preço calculado pela planilha é ignorado com aviso', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const { u } = await abrirNoAdm('/adm/produtos', repos);
    await abrirImportacao(u);
    await u.upload(janela().getByLabelText('Arquivo da planilha'), csv('produtos.csv', 'Nome\nTorta'));
    expect(await janela().findByText('Faltam colunas na aba "Produtos": Categoria.')).toBeInTheDocument();
    const torta = (await repos.produtos.listar()).find((p) => !p.criadoNoAdm)!;
    await enviar(u, csv('produtos.csv', `Nome*;Categoria*;Preço de venda (R$);Disponibilidade\n${torta.nome.toUpperCase()};;99;Esgotado visível\n`));
    const item = grupo('Atualizar');
    expect(item.getByText('Preço calculado pela planilha: coluna ignorada.')).toBeInTheDocument();
    expect(item.getByText('Esgotado visível')).toBeInTheDocument();
    await u.click(janela().getByRole('button', { name: 'Confirmar importação (1)' }));
    await janela().findByRole('region', { name: 'Resumo da importação' });
    const depois = (await repos.produtos.listar()).filter((p) => p.nome === torta.nome);
    expect(depois).toEqual([expect.objectContaining({ disponibilidade: 'esgotado', custo: torta.custo })]);
    expect(depois[0].modoDePreco ?? 'calculado').toBe('calculado');
  });

  it('produtos: a categoria nova do buffet entra; a que não existe é recusada com as categorias do buffet (04/11/2026)', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.categorias.criar('Bebidas');
    const { u } = await abrirNoAdm('/adm/produtos', repos);
    await abrirImportacao(u);
    await enviar(u, csv('produtos.csv', 'Nome*;Categoria*;Preço de venda (R$)\nSuco zeta;bebidas;12\nRefri zeta;Refrescos;8\n'));
    expect(grupo('Novos').getByText('Suco zeta')).toBeInTheDocument();
    const lista = (await repos.categorias.listar()).join(', ');
    expect(grupo('Com erro').getByText(`Categoria inválida: Refrescos (use ${lista}).`)).toBeInTheDocument();
    await u.click(janela().getByRole('button', { name: 'Confirmar importação (1)' }));
    await janela().findByRole('region', { name: 'Resumo da importação' });
    expect((await repos.produtos.listar()).find((p) => p.nome === 'Suco zeta')).toMatchObject({ categoria: 'Bebidas' });
  });
});
