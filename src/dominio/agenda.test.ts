import { describe, expect, it } from 'vitest';
import {
  agendaDoRascunho,
  datasDisponiveis,
  encomendasEncerradas,
  erroDoHorario,
  erroDoLimite,
  errosDoRascunho,
  formatarDataCurta,
  mascararHorario,
  pedidosNaData,
  rascunhoDaAgenda,
  rotuloDaEntrega,
  temErros,
  situacaoDasDatas,
  erroDaEntrega,
  mensagemSemDatas,
  type Agenda,
  type DataDaAgenda,
} from './agenda';

// 20/12/2026, 10h (hora local): fixa o "agora" de todos os testes.
const AGORA = new Date(2026, 11, 20, 10, 0);

const data = (d: Partial<DataDaAgenda> & { data: string }): DataDaAgenda => ({ id: d.data, horarios: ['10:00–12:00'], tipos: ['entrega', 'retirada'], ...d });
const pedido = (dataDaEntrega?: string, excluidoEm?: string) => ({ entrega: { tipo: 'entrega' as const, data: dataDaEntrega }, excluidoEm });

describe('agenda: datas disponíveis', () => {
  const agenda: Agenda = {
    enderecoRetirada: 'Rua do Buffet, 1',
    datas: [
      data({ data: '2026-12-24' }),
      data({ data: '2026-12-19' }), // passou
      data({ data: '2026-12-20' }), // hoje não conta como futura
      data({ data: '2026-12-22', tipos: ['retirada'] }),
      data({ data: '2026-12-23', limite: 2 }),
    ],
  };

  it('só datas futuras, do tipo escolhido, em ordem', () => {
    expect(datasDisponiveis(agenda, [], 'entrega', AGORA).map((d) => d.data)).toEqual(['2026-12-23', '2026-12-24']);
    expect(datasDisponiveis(agenda, [], 'retirada', AGORA).map((d) => d.data)).toEqual(['2026-12-22', '2026-12-23', '2026-12-24']);
  });

  it('a data com o limite cheio sai; pedidos na lixeira não ocupam vaga', () => {
    const umPedido = [pedido('2026-12-23')];
    expect(datasDisponiveis(agenda, umPedido, 'entrega', AGORA).map((d) => d.data)).toContain('2026-12-23');
    const cheio = [pedido('2026-12-23'), pedido('2026-12-23')];
    expect(datasDisponiveis(agenda, cheio, 'entrega', AGORA).map((d) => d.data)).toEqual(['2026-12-24']);
    const comExcluido = [pedido('2026-12-23'), pedido('2026-12-23', '2026-12-01T00:00:00.000Z')];
    expect(datasDisponiveis(agenda, comExcluido, 'entrega', AGORA).map((d) => d.data)).toContain('2026-12-23');
  });

  it('sem limite, aceita quantos pedidos vierem', () => {
    const muitos = Array.from({ length: 50 }, () => pedido('2026-12-24'));
    expect(datasDisponiveis(agenda, muitos, 'entrega', AGORA).map((d) => d.data)).toContain('2026-12-24');
  });

  it('conta os pedidos de uma data (sem os da lixeira e sem os antigos, sem entrega)', () => {
    const lista = [pedido('2026-12-23'), pedido('2026-12-23', 'x'), pedido('2026-12-24'), { excluidoEm: undefined }];
    expect(pedidosNaData(lista, '2026-12-23')).toBe(1);
    expect(pedidosNaData(lista, '2026-12-25')).toBe(0);
  });
});

describe('agenda: prazo final', () => {
  it('sem prazo, nunca encerra', () => {
    expect(encomendasEncerradas({ enderecoRetirada: '', datas: [] }, AGORA)).toBe(false);
  });
  it('encerra a partir do prazo', () => {
    expect(encomendasEncerradas({ enderecoRetirada: '', datas: [], prazoFinal: '2026-12-20T10:01' }, AGORA)).toBe(false);
    expect(encomendasEncerradas({ enderecoRetirada: '', datas: [], prazoFinal: '2026-12-20T10:00' }, AGORA)).toBe(true);
    expect(encomendasEncerradas({ enderecoRetirada: '', datas: [], prazoFinal: '2026-12-19T18:00' }, AGORA)).toBe(true);
  });
});

describe('agenda: validações', () => {
  it('horário no formato HH:MM–HH:MM, com o início antes do fim', () => {
    expect(erroDoHorario('10:00–12:00')).toBeUndefined();
    expect(erroDoHorario('10:00-12:00')).toBeUndefined();
    expect(erroDoHorario('10:00')).toBe('Use o formato 10:00–12:00');
    expect(erroDoHorario('25:00–26:00')).toBe('Use o formato 10:00–12:00');
    expect(erroDoHorario('12:00–10:00')).toBe('O fim vem depois do início');
    expect(erroDoHorario('10:00–10:00')).toBe('O fim vem depois do início');
  });

  it('a máscara do horário vai formando enquanto digita', () => {
    expect(mascararHorario('1')).toBe('1');
    expect(mascararHorario('100')).toBe('10:0');
    expect(mascararHorario('1000')).toBe('10:00');
    expect(mascararHorario('10001')).toBe('10:00–1');
    expect(mascararHorario('10001200')).toBe('10:00–12:00');
    expect(mascararHorario('10:00–12:009')).toBe('10:00–12:00');
  });

  it('limite inteiro a partir de 1, ou vazio', () => {
    expect(erroDoLimite('')).toBeUndefined();
    expect(erroDoLimite(' 12 ')).toBeUndefined();
    expect(erroDoLimite('0')).toBe('Número inteiro a partir de 1');
    expect(erroDoLimite('2,5')).toBe('Número inteiro a partir de 1');
    expect(erroDoLimite('abc')).toBe('Número inteiro a partir de 1');
  });

  it('data obrigatória e sem repetir; ao menos um tipo; horários válidos', () => {
    const r = rascunhoDaAgenda({ enderecoRetirada: '', datas: [] });
    r.datas = [
      { id: 'a', data: '', horarios: [], limite: '', tipos: ['entrega'] },
      { id: 'b', data: '2026-12-24', horarios: ['10:00–12:00', '9'], limite: '0', tipos: [] },
      { id: 'c', data: '2026-12-24', horarios: [], limite: '', tipos: ['retirada'] },
    ];
    const erros = errosDoRascunho(r);
    expect(erros.a).toEqual({ data: 'Escolha a data' });
    expect(erros.b).toEqual({ limite: 'Número inteiro a partir de 1', tipos: 'Marque entrega, retirada ou as duas', horarios: { 1: 'Use o formato 10:00–12:00' } });
    expect(erros.c).toEqual({ data: 'Data repetida' });
    expect(temErros(erros)).toBe(true);
    expect(temErros(errosDoRascunho(rascunhoDaAgenda({ enderecoRetirada: '', datas: [data({ data: '2026-12-24' })] })))).toBe(false);
  });

  it('o rascunho vira a agenda guardada: limite em número, horários com o traço, datas em ordem', () => {
    const agenda = agendaDoRascunho({
      prazoFinal: '',
      enderecoRetirada: '  Rua do Buffet, 1 ',
      datas: [
        { id: 'b', data: '2026-12-24', horarios: ['10:00-12:00'], limite: '', tipos: ['entrega'] },
        { id: 'a', data: '2026-12-23', horarios: [], limite: ' 5 ', tipos: ['entrega', 'retirada'] },
      ],
    });
    expect(agenda).toEqual({
      enderecoRetirada: 'Rua do Buffet, 1',
      datas: [
        { id: 'a', data: '2026-12-23', horarios: [], limite: 5, tipos: ['entrega', 'retirada'] },
        { id: 'b', data: '2026-12-24', horarios: ['10:00–12:00'], tipos: ['entrega'] },
      ],
    });
    expect(agendaDoRascunho({ prazoFinal: '2026-12-21T18:00', enderecoRetirada: '', datas: [] }).prazoFinal).toBe('2026-12-21T18:00');
    expect(rascunhoDaAgenda(agenda).datas[0].limite).toBe('5');
  });
});

describe('agenda: como a entrega aparece', () => {
  it('data curta com o dia da semana', () => {
    expect(formatarDataCurta('2026-12-24')).toBe('qui, 24/12');
    expect(formatarDataCurta('2026-12-20')).toBe('dom, 20/12');
  });
  it('tipo, data e horário', () => {
    expect(rotuloDaEntrega({ tipo: 'entrega', data: '2026-12-24', horario: '10:00–12:00' })).toBe('Entrega · qui, 24/12 · 10:00–12:00');
    expect(rotuloDaEntrega({ tipo: 'retirada', data: '2026-12-24' })).toBe('Retirada · qui, 24/12');
    expect(rotuloDaEntrega({ tipo: 'retirada' })).toBe('Retirada');
  });
});

describe('agenda: datas lotadas x sem datas', () => {
  const agenda: Agenda = {
    enderecoRetirada: 'Rua do Buffet, 1',
    datas: [
      data({ data: '2026-12-19', tipos: ['retirada'] }), // passou
      data({ data: '2026-12-23', limite: 1, tipos: ['entrega'] }),
      data({ data: '2026-12-24', horarios: ['10:00–12:00'], tipos: ['entrega'] }),
    ],
  };

  it('sem-datas, disponiveis ou esgotadas (lotadas ou já passadas)', () => {
    expect(situacaoDasDatas({ enderecoRetirada: '', datas: [] }, [], 'entrega', AGORA)).toBe('sem-datas');
    expect(situacaoDasDatas(agenda, [], 'entrega', AGORA)).toBe('disponiveis');
    expect(situacaoDasDatas(agenda, [], 'retirada', AGORA)).toBe('esgotadas');
    const lotada = { ...agenda, datas: [data({ data: '2026-12-23', limite: 1, tipos: ['entrega'] })] };
    expect(situacaoDasDatas(lotada, [pedido('2026-12-23')], 'entrega', AGORA)).toBe('esgotadas');
  });

  it('a mensagem de esgotadas fala do tipo', () => {
    expect(mensagemSemDatas('entrega')).toBe('Não há mais datas disponíveis para entrega.');
    expect(mensagemSemDatas('retirada')).toBe('Não há mais datas disponíveis para retirada.');
  });

  it('erroDaEntrega confere tudo de novo na hora de registrar', () => {
    const ok = { tipo: 'entrega' as const, data: '2026-12-24', horario: '10:00–12:00' };
    expect(erroDaEntrega(agenda, [], ok, AGORA)).toBeUndefined();
    expect(erroDaEntrega({ ...agenda, prazoFinal: '2026-12-20T09:00' }, [], ok, AGORA)).toBe('Encomendas encerradas.');
    // o tipo agora tem datas: sem data não registra
    expect(erroDaEntrega(agenda, [], { tipo: 'entrega' }, AGORA)).toBe('Volte ao passo Entrega e escolha a data.');
    // sem datas configuradas, segue sem data
    expect(erroDaEntrega({ enderecoRetirada: '', datas: [] }, [], { tipo: 'entrega' }, AGORA)).toBeUndefined();
    // data lotada ou removida
    expect(erroDaEntrega(agenda, [pedido('2026-12-23')], { tipo: 'entrega', data: '2026-12-23', horario: '10:00–12:00' }, AGORA)).toBe(
      'Essa data não tem mais vaga. Volte ao passo Entrega e escolha outra.',
    );
    // o horário saiu da data
    expect(erroDaEntrega(agenda, [], { ...ok, horario: '14:00–16:00' }, AGORA)).toBe('Esse horário não está mais disponível. Volte ao passo Entrega e escolha outro.');
    expect(erroDaEntrega(agenda, [], { tipo: 'entrega', data: '2026-12-24' }, AGORA)).toBe('Esse horário não está mais disponível. Volte ao passo Entrega e escolha outro.');
    // retirada desligada
    expect(erroDaEntrega({ ...agenda, enderecoRetirada: ' ' }, [], { tipo: 'retirada' }, AGORA)).toBe(
      'A retirada no local não está mais disponível. Volte ao passo Entrega.',
    );
  });
});
