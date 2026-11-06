import { describe, expect, it } from 'vitest';
import { errosDaVitrineAberta, MENSAGEM_VITRINE_FECHADA, situacaoDaVitrine, textoDaVitrineFechada, vitrineAbertaDe, VITRINE_ABERTA_PADRAO } from './vitrine-aberta';

const fechado = { aberto: false, inicio: '', fim: '' };
/** Segunda a sexta das 09:00 às 18:00; sábado e domingo fechados. */
const SEMANA = [fechado, ...Array.from({ length: 5 }, () => ({ aberto: true, inicio: '09:00', fim: '18:00' })), fechado];
const automatica = { ligada: true, automatico: true, dias: SEMANA };
// 06/11/2026 é uma sexta-feira; o horário é o de São Paulo (-03:00)
const em = (quando: string) => new Date(`${quando}-03:00`);

describe('vitrine aberta ou fechada (06/11/2026)', () => {
  it('de fábrica (nada guardado ou algo estranho): ligada e sem o automático, aberta sempre', () => {
    expect(vitrineAbertaDe(undefined)).toEqual(VITRINE_ABERTA_PADRAO);
    expect(vitrineAbertaDe('x')).toEqual(VITRINE_ABERTA_PADRAO);
    expect(situacaoDaVitrine(undefined, em('2026-11-08T03:00'))).toEqual({ aberta: true });
  });

  it('a chave manual desligada fecha a qualquer hora, sem próxima abertura', () => {
    expect(situacaoDaVitrine({ ...automatica, ligada: false }, em('2026-11-06T10:00'))).toEqual({ aberta: false });
    expect(situacaoDaVitrine({ ligada: false, automatico: false, dias: SEMANA }, em('2026-11-06T10:00'))).toEqual({ aberta: false });
  });

  it('com o automático: aberta dentro do horário (o fim já fecha), fechada fora, com a próxima abertura', () => {
    expect(situacaoDaVitrine(automatica, em('2026-11-06T09:00')).aberta).toBe(true);
    expect(situacaoDaVitrine(automatica, em('2026-11-06T17:59')).aberta).toBe(true);
    // sexta antes de abrir: hoje às 09:00
    expect(situacaoDaVitrine(automatica, em('2026-11-06T08:30'))).toEqual({ aberta: false, proxima: { emDias: 0, diaDaSemana: 5, hora: '09:00' } });
    // sexta depois de fechar: a segunda (3 dias)
    expect(situacaoDaVitrine(automatica, em('2026-11-06T18:00'))).toEqual({ aberta: false, proxima: { emDias: 3, diaDaSemana: 1, hora: '09:00' } });
    // domingo: amanhã
    expect(situacaoDaVitrine(automatica, em('2026-11-08T12:00'))).toEqual({ aberta: false, proxima: { emDias: 1, diaDaSemana: 1, hora: '09:00' } });
    // só a sexta aberta, sexta depois de fechar: a próxima sexta (7 dias)
    const soSexta = { ...automatica, dias: SEMANA.map((d, i) => (i === 5 ? d : fechado)) };
    expect(situacaoDaVitrine(soSexta, em('2026-11-06T19:00'))).toEqual({ aberta: false, proxima: { emDias: 7, diaDaSemana: 5, hora: '09:00' } });
    // nenhum dia aberto: fechada sem próxima abertura
    expect(situacaoDaVitrine({ ...automatica, dias: SEMANA.map(() => fechado) }, em('2026-11-06T10:00'))).toEqual({ aberta: false });
  });

  it('o horário é o de São Paulo, qualquer que seja o fuso de quem pergunta', () => {
    // 11:30 UTC = 08:30 em São Paulo: ainda fechada
    expect(situacaoDaVitrine(automatica, new Date('2026-11-06T11:30:00Z')).aberta).toBe(false);
    expect(situacaoDaVitrine(automatica, new Date('2026-11-06T12:30:00Z')).aberta).toBe(true);
  });

  it('o texto da faixa: hoje, amanhã ou o nome do dia; sem próxima abertura, só a primeira frase', () => {
    expect(textoDaVitrineFechada(undefined)).toBe('Vitrine fechada no momento.');
    expect(MENSAGEM_VITRINE_FECHADA).toBe('Vitrine fechada no momento.');
    expect(textoDaVitrineFechada({ emDias: 0, diaDaSemana: 5, hora: '09:00' })).toBe('Vitrine fechada no momento. Abrimos hoje às 09:00.');
    expect(textoDaVitrineFechada({ emDias: 1, diaDaSemana: 1, hora: '09:00' })).toBe('Vitrine fechada no momento. Abrimos amanhã às 09:00.');
    expect(textoDaVitrineFechada({ emDias: 3, diaDaSemana: 1, hora: '10:30' })).toBe('Vitrine fechada no momento. Abrimos segunda-feira às 10:30.');
    expect(textoDaVitrineFechada({ emDias: 2, diaDaSemana: 0, hora: '08:00' })).toBe('Vitrine fechada no momento. Abrimos domingo às 08:00.');
  });

  it('o servidor só grava o formato conhecido, com os horários certos nos dias abertos', () => {
    expect(errosDaVitrineAberta(undefined)).toEqual([]);
    expect(errosDaVitrineAberta(automatica)).toEqual([]);
    expect(errosDaVitrineAberta(VITRINE_ABERTA_PADRAO)).toEqual([]);
    expect(errosDaVitrineAberta({ ...automatica, outro: 1 })).toEqual(['Vitrine aberta inválida.']);
    expect(errosDaVitrineAberta({ ...automatica, ligada: 'sim' })).toEqual(['Vitrine aberta inválida.']);
    expect(errosDaVitrineAberta({ ...automatica, dias: SEMANA.slice(1) })).toEqual(['Vitrine aberta inválida.']);
    const errado = SEMANA.map((d, i) => (i === 1 ? { aberto: true, inicio: '18:00', fim: '09:00' } : d));
    expect(errosDaVitrineAberta({ ...automatica, dias: errado })).toEqual(['Segunda-Feira: o fim precisa ser depois do início.']);
  });
});
