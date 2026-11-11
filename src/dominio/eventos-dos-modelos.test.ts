import { describe, expect, it } from 'vitest';
import {
  conferirDadosDoEvento,
  eventosGuardados,
  MAXIMO_DA_DESCRICAO_DO_EVENTO,
  MAXIMO_DO_NOME_DO_EVENTO,
  MENSAGEM_DATA_INVALIDA,
  MENSAGEM_EVENTO_SEM_NOME,
  MENSAGEM_FIM_ANTES_DO_INICIO,
  MENSAGEM_NOME_DO_EVENTO_EM_USO,
  periodoDoEvento,
} from './eventos-dos-modelos';

describe('eventos de Modelos festa salva: os dados', () => {
  it('o nome é obrigatório; datas e descrição são opcionais; tudo sem os espaços das pontas e cortado no máximo', () => {
    expect(() => conferirDadosDoEvento({ nome: '   ' }, [])).toThrow(MENSAGEM_EVENTO_SEM_NOME);
    expect(conferirDadosDoEvento({ nome: '  Páscoa  ', descricao: '  ', inicio: '', fim: '' }, [])).toEqual({ nome: 'Páscoa' });
    const longo = conferirDadosDoEvento({ nome: 'x'.repeat(200), descricao: 'y'.repeat(900) }, []);
    expect(longo.nome).toHaveLength(MAXIMO_DO_NOME_DO_EVENTO);
    expect(longo.descricao).toHaveLength(MAXIMO_DA_DESCRICAO_DO_EVENTO);
    expect(conferirDadosDoEvento({ nome: 'Páscoa', inicio: '2027-03-20', fim: '2027-03-28', descricao: 'Ovos e colombas' }, [])).toEqual({
      nome: 'Páscoa',
      inicio: '2027-03-20',
      fim: '2027-03-28',
      descricao: 'Ovos e colombas',
    });
  });

  it('as datas: no formato AAAA-MM-DD e o fim não antes do início', () => {
    expect(() => conferirDadosDoEvento({ nome: 'Páscoa', inicio: '20/03/2027' }, [])).toThrow(MENSAGEM_DATA_INVALIDA);
    expect(() => conferirDadosDoEvento({ nome: 'Páscoa', fim: '2027-02-31' }, [])).toThrow(MENSAGEM_DATA_INVALIDA);
    expect(() => conferirDadosDoEvento({ nome: 'Páscoa', inicio: '2027-03-28', fim: '2027-03-20' }, [])).toThrow(MENSAGEM_FIM_ANTES_DO_INICIO);
    expect(conferirDadosDoEvento({ nome: 'Páscoa', inicio: '2027-03-20', fim: '2027-03-20' }, [])).toMatchObject({ inicio: '2027-03-20', fim: '2027-03-20' });
  });

  it('dois eventos não têm o mesmo nome (sem contar maiúsculas e acentos); o próprio evento pode manter o dele', () => {
    const existentes = [{ id: 'natal', nome: 'Natal' }];
    expect(() => conferirDadosDoEvento({ nome: 'NATAL' }, existentes)).toThrow(MENSAGEM_NOME_DO_EVENTO_EM_USO);
    expect(conferirDadosDoEvento({ nome: 'Natal' }, existentes, 'natal')).toEqual({ nome: 'Natal' });
  });

  it('o período mostrado: as duas datas, só o início ou só o fim; sem datas, nada', () => {
    expect(periodoDoEvento({ inicio: '2026-12-01', fim: '2026-12-25' })).toBe('De 01/12/2026 a 25/12/2026');
    expect(periodoDoEvento({ inicio: '2026-12-01' })).toBe('A partir de 01/12/2026');
    expect(periodoDoEvento({ fim: '2026-12-25' })).toBe('Até 25/12/2026');
    expect(periodoDoEvento({})).toBe('');
  });

  it('os eventos guardados: nada guardado é `undefined` (ainda não criados); um texto estragado vale como nenhum', () => {
    expect(eventosGuardados(null)).toBeUndefined();
    expect(eventosGuardados('{estragado')).toEqual([]);
    expect(eventosGuardados(JSON.stringify([{ id: 'e1', nome: 'Páscoa', produtos: ['p1', 3] }, { nome: 'sem id' }, null]))).toEqual([{ id: 'e1', nome: 'Páscoa', produtos: ['p1'] }]);
  });
});
