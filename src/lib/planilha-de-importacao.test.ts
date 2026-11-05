/**
 * Ida e volta do modelo (26/10/2026): gerar o modelo, preencher linhas como a dona faria, ler de novo e fazer a prévia.
 */
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { previaDosInsumos } from '@/dominio/importacao-insumos';
import { previaDoEstoque } from '@/dominio/importacao-estoque';
import { previaDasReceitas } from '@/dominio/importacao-receitas';
import { previaDosProdutos } from '@/dominio/importacao-produtos';
import { CATEGORIAS_DE_FABRICA } from '@/dominio/categorias';
import type { Insumo } from '@/dominio/insumos';
import { gerarModelo, instrucoesDoModelo, lerPlanilha } from './planilha-de-importacao';

const ACUCAR: Insumo = { id: 'acucar', nome: 'Açúcar refinado', categoria: 'SECOS', unidade: 'kg', precoPorEmbalagem: 5, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir', precoDefinido: true, saldo: 1 };

describe('o modelo da importação', () => {
  it('tem as abas, os títulos com asterisco, as listas de escolha e uma linha de exemplo que não é importada', async () => {
    const bytes = await gerarModelo({ categoriasDosInsumos: ['SECOS', 'LATICÍNIOS'], categoriasDosProdutos: ['Bebidas', 'Tortas'] });
    const livro = new ExcelJS.Workbook();
    await livro.xlsx.load(bytes);
    expect(livro.worksheets.map((f) => f.name)).toEqual(['Como preencher', 'Listas', 'Insumos', 'Estoque', 'Receitas', 'Passo a passo', 'Produtos']);
    expect(livro.getWorksheet('Listas')!.state).toBe('veryHidden');
    expect(livro.getWorksheet('Como preencher')!.getCell(1, 1).value).toBe(instrucoesDoModelo(['Bebidas', 'Tortas'])[0]);
    // as categorias dos produtos são as do buffet (04/11/2026): na lista de escolha e no texto da aba Receitas
    const listas = livro.getWorksheet('Listas')!;
    expect([listas.getCell('C2').value, listas.getCell('C3').value, listas.getCell('C4').value]).toEqual(['Bebidas', 'Tortas', null]);
    expect(instrucoesDoModelo(['Bebidas', 'Tortas']).some((t) => t.includes('Categorias: Bebidas, Tortas.'))).toBe(true);
    const insumos = livro.getWorksheet('Insumos')!;
    expect((insumos.getRow(1).values as unknown[]).slice(1)).toEqual(['Código', 'Descrição*', 'Categoria*', 'Unidade*', 'Preço de compra (R$)*', 'Fator de correção', 'Estoque mínimo']);
    const unidade = insumos.getCell('D2').dataValidation;
    expect(unidade).toMatchObject({ type: 'list', formulae: ['Listas!$A$2:$A$6'] });
    expect(livro.getWorksheet('Produtos')!.getCell('H500').dataValidation).toMatchObject({ type: 'list', formulae: ['Listas!$D$2:$D$4'] });
    // a planilha sem nada preenchido: só os exemplos, que não contam
    const lida = await lerPlanilha(bytes);
    expect(previaDosInsumos(lida.insumos!.linhas, { insumos: [], receitas: [], produtos: [] })).toEqual({ tipo: 'insumos', itens: [], ignoradas: 1 });
    expect(lida.receitas!.faltando).toEqual([]);
  });

  it('ida e volta: preencher as abas, ler o arquivo e ver a prévia', async () => {
    const livro = new ExcelJS.Workbook();
    await livro.xlsx.load(await gerarModelo({ categoriasDosInsumos: ['SECOS'], categoriasDosProdutos: CATEGORIAS_DE_FABRICA }));
    const folha = (nome: string) => livro.getWorksheet(nome)!;
    folha('Insumos').addRow(['MP0100', 'Farinha de trigo', 'SECOS', 'kg', 'R$ 5,49', 1.02, 10]);
    folha('Insumos').addRow(['', 'açúcar refinado.', '', '', '6,10']);
    folha('Insumos').addRow(['', 'Açúcar  Refinado', 'SECOS', 'kg', 6.1]);
    folha('Estoque').addRow(['Açúcar refinado', '2500', 'g', new Date(Date.UTC(2026, 9, 20))]);
    folha('Receitas').addRow(['Calda', 'Sobremesas', 1, 'kg', 'Açúcar refinado', { richText: [{ text: '0,8' }] }, 'kg']);
    folha('Passo a passo').addRow(['Calda', 1, 'Ferva.']);
    folha('Produtos').addRow(['Pudim', 'Sobremesas', '', 'R$ 60,00', '', 12, 'unidade', 'Fora da vitrine', 'Calda']);
    const lida = await lerPlanilha((await livro.xlsx.writeBuffer()) as ArrayBuffer);

    const insumos = previaDosInsumos(lida.insumos!.linhas, { insumos: [ACUCAR], receitas: [], produtos: [] });
    expect(insumos.ignoradas).toBe(1);
    expect(insumos.itens.map((i) => [i.linhas[0], i.situacao])).toEqual([
      [3, 'novo'],
      [4, 'atualizar'],
      [5, 'erro'],
    ]);
    expect(insumos.itens[2].erros).toEqual(['Repetido na planilha (linha 4).']);

    const estoque = previaDoEstoque(lida.estoque!.linhas, 'arq', { insumos: [ACUCAR], chavesLancadas: new Set() });
    expect(estoque.itens[0]).toMatchObject({ situacao: 'atualizar', mudancas: [{ campo: 'Saldo', antes: '1 kg', depois: '2,5 kg' }], plano: { observacao: 'Contagem de 20/10/2026.' } });

    const receitas = previaDasReceitas(lida.receitas!.linhas, lida.passos!.linhas, { insumos: [ACUCAR], preparos: [], receitas: [] }, CATEGORIAS_DE_FABRICA);
    expect(receitas.itens[0]).toMatchObject({ situacao: 'novo', plano: { receita: { titulo: 'Calda', passos: ['Ferva.'], componentes: [{ id: 'acucar', quantidade: 0.8 }] } } });

    const produtos = previaDosProdutos(lida.produtos!.linhas, { produtos: [], receitas: [{ id: 'calda', titulo: 'Calda' }], categorias: CATEGORIAS_DE_FABRICA });
    expect(produtos.itens[0]).toMatchObject({ situacao: 'novo', plano: { produto: { nome: 'Pudim', precoInformado: 60, servePessoas: 12, disponibilidade: 'oculto', receitaId: 'calda' } } });
  });

  it('arquivo que não é planilha: a mensagem diz o que usar', async () => {
    await expect(lerPlanilha(new TextEncoder().encode('não sou uma planilha').buffer as ArrayBuffer)).rejects.toThrow('Não foi possível ler o arquivo.');
  });
});
