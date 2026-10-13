import { describe, expect, it } from 'vitest';
import { ErroDeAcesso } from '@/dominio/erros';
import { criarXlsx } from '../../testes/xlsx';
import { lerPlanilha, MENSAGEM_ARQUIVO_ILEGIVEL, MENSAGEM_ARQUIVO_VAZIO, MENSAGEM_TIPO_DE_ARQUIVO } from './ler-planilha';

describe('lerPlanilha', () => {
  it('lê um .xlsx de verdade: todas as abas, com textos e números como estão', async () => {
    const arquivo = criarXlsx([
      { nome: 'Itens', linhas: [['Item', 'Preço', 'Un'], ['Açúcar & Cia', 12.5, 'kg'], ['Leite', null, 'L']] },
      { nome: 'Outra', linhas: [['A'], [1]] },
    ]);
    expect(await lerPlanilha(arquivo)).toEqual([
      { nome: 'Itens', linhas: [['Item', 'Preço', 'Un'], ['Açúcar & Cia', 12.5, 'kg'], ['Leite', null, 'L']] },
      { nome: 'Outra', linhas: [['A'], [1]] },
    ]);
  });

  it('lê um .csv com ponto e vírgula, em UTF-8 ou no Windows-1252 do Excel', async () => {
    const utf8 = new File(['Item;Preço\nAçúcar;12,50\n'], 'lista.CSV', { type: 'text/csv' });
    expect(await lerPlanilha(utf8)).toEqual([{ nome: 'lista.CSV', linhas: [['Item', 'Preço'], ['Açúcar', '12,50']] }]);
    // "Açúcar;Pão" gravado pelo Excel: ç = E7, ú = FA, ã = E3
    const excel = new File([new Uint8Array([0x41, 0xe7, 0xfa, 0x63, 0x61, 0x72, 0x3b, 0x50, 0xe3, 0x6f])], 'excel.csv');
    expect((await lerPlanilha(excel))[0].linhas).toEqual([['Açúcar', 'Pão']]);
  });

  it('outro tipo de arquivo, arquivo que não abre e arquivo sem linhas: erro com a mensagem para a tela', async () => {
    await expect(lerPlanilha(new File(['x'], 'lista.pdf'))).rejects.toThrow(new ErroDeAcesso(MENSAGEM_TIPO_DE_ARQUIVO));
    await expect(lerPlanilha(new File(['isto não é um xlsx'], 'lista.xlsx'))).rejects.toThrow(new ErroDeAcesso(MENSAGEM_ARQUIVO_ILEGIVEL));
    await expect(lerPlanilha(new File(['\n\n'], 'vazio.csv'))).rejects.toThrow(new ErroDeAcesso(MENSAGEM_ARQUIVO_VAZIO));
  });
});
