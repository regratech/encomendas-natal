import { describe, expect, it } from 'vitest';
import {
  comCompartilhamento,
  comNovidade,
  diaEmSaoPaulo,
  MAXIMO_DE_NOVIDADES,
  registroGuardado,
  textoSugerido,
  tituloDaNovidade,
  type NovidadeDoRegra3,
  type RegistroDoRegra3,
} from './novidades-do-regra3';
import { NOVIDADES_DO_SISTEMA } from './novidades-do-sistema';

const vazio = (): RegistroDoRegra3 => ({ entradas: [], sistema: {} });

describe('novidades do Regra 3: o registro', () => {
  it('o dia é o de São Paulo (a meia-noite de Brasília, não a de Greenwich)', () => {
    expect(diaEmSaoPaulo('2026-11-10T02:30:00.000Z')).toBe('2026-11-09');
    expect(diaEmSaoPaulo('2026-11-10T03:30:00.000Z')).toBe('2026-11-10');
  });

  it('os títulos sugeridos no desenho', () => {
    const e = (tipo: NovidadeDoRegra3['tipo'], nome = 'panetone trufado') => tituloDaNovidade({ id: 'x', tipo, item: 'produto', itemId: 'p', nome, dia: '', em: '' });
    expect(e('receita-nova')).toBe('Receita nova: Panetone trufado');
    expect(e('produto-novo')).toBe('Produto novo: Panetone trufado');
    expect(e('receita-alterada')).toBe('Receita alterada: Panetone trufado');
    expect(e('produto-alterado')).toBe('Produto alterado: Panetone trufado');
    expect(e('natal-entrou')).toBe('Natal: Panetone trufado entrou');
    expect(e('natal-saiu')).toBe('Natal: Panetone trufado saiu');
    expect(e('receita-oferecida')).toBe('Receita oferecida: Panetone trufado');
  });

  it('um aviso por item por dia: as mudanças do mesmo dia viram uma entrada só, com a hora da última, na frente', () => {
    let r = comNovidade(vazio(), { tipo: 'produto-novo', item: 'produto', itemId: 'p1', nome: 'Torta' }, '2026-11-09T12:00:00.000Z');
    r = comNovidade(r, { tipo: 'receita-alterada', item: 'receita', itemId: 'r1', nome: 'Massa' }, '2026-11-09T12:10:00.000Z');
    r = comNovidade(r, { tipo: 'produto-alterado', item: 'produto', itemId: 'p1', nome: 'Torta nova' }, '2026-11-09T13:00:00.000Z');
    expect(r.entradas.map((e) => [e.itemId, e.tipo, e.nome, e.em])).toEqual([
      // criado e alterado no mesmo dia: continua "novo", com o nome e a hora da última mudança
      ['p1', 'produto-novo', 'Torta nova', '2026-11-09T13:00:00.000Z'],
      ['r1', 'receita-alterada', 'Massa', '2026-11-09T12:10:00.000Z'],
    ]);
    // no outro dia (em São Paulo), entrada nova
    r = comNovidade(r, { tipo: 'produto-alterado', item: 'produto', itemId: 'p1', nome: 'Torta nova' }, '2026-11-10T12:00:00.000Z');
    expect(r.entradas.map((e) => [e.itemId, e.tipo, e.dia])).toEqual([
      ['p1', 'produto-alterado', '2026-11-10'],
      ['p1', 'produto-novo', '2026-11-09'],
      ['r1', 'receita-alterada', '2026-11-09'],
    ]);
  });

  it('o Natal entrou e saiu no mesmo dia: uma entrada, a última; o Natal não se junta com a mudança do produto', () => {
    let r = comNovidade(vazio(), { tipo: 'produto-alterado', item: 'produto', itemId: 'p1', nome: 'Torta' }, '2026-11-09T12:00:00.000Z');
    r = comNovidade(r, { tipo: 'natal-saiu', item: 'produto', itemId: 'p1', nome: 'Torta' }, '2026-11-09T12:01:00.000Z');
    r = comNovidade(r, { tipo: 'natal-entrou', item: 'produto', itemId: 'p1', nome: 'Torta' }, '2026-11-09T12:02:00.000Z');
    expect(r.entradas.map((e) => e.tipo)).toEqual(['natal-entrou', 'produto-alterado']);
  });

  it('depois de compartilhada, a mudança do mesmo dia abre uma entrada nova (a compartilhada fica como foi)', () => {
    let r = comNovidade(vazio(), { tipo: 'produto-alterado', item: 'produto', itemId: 'p1', nome: 'Torta' }, '2026-11-09T12:00:00.000Z');
    const id = r.entradas[0].id;
    r = comCompartilhamento(r, { tipo: 'registro', id }, { em: '2026-11-09T12:30:00.000Z', buffets: 3, avisoId: 'a1' });
    r = comNovidade(r, { tipo: 'produto-alterado', item: 'produto', itemId: 'p1', nome: 'Torta' }, '2026-11-09T13:00:00.000Z');
    expect(r.entradas).toHaveLength(2);
    expect(r.entradas[1]).toMatchObject({ id, em: '2026-11-09T12:00:00.000Z', compartilhado: { buffets: 3, avisoId: 'a1' } });
    expect(r.entradas[0].compartilhado).toBeUndefined();
  });

  it('só as últimas entradas ficam', () => {
    let r = vazio();
    for (let i = 0; i < MAXIMO_DE_NOVIDADES + 5; i++) r = comNovidade(r, { tipo: 'produto-novo', item: 'produto', itemId: `p${i}`, nome: 'X' }, '2026-11-09T12:00:00.000Z');
    expect(r.entradas).toHaveLength(MAXIMO_DE_NOVIDADES);
    expect(r.entradas[0].itemId).toBe(`p${MAXIMO_DE_NOVIDADES + 4}`);
  });

  it('a novidade do sistema compartilhada fica marcada pelo id dela', () => {
    const r = comCompartilhamento(vazio(), { tipo: 'sistema', id: 'n1' }, { em: '2026-11-09T12:00:00.000Z', buffets: 2, avisoId: 'a1' });
    expect(r.sistema).toEqual({ n1: { em: '2026-11-09T12:00:00.000Z', buffets: 2, avisoId: 'a1' } });
  });

  it('o registro guardado estragado vale como vazio', () => {
    expect(registroGuardado(null)).toEqual(vazio());
    expect(registroGuardado('{')).toEqual(vazio());
    expect(registroGuardado(JSON.stringify({ entradas: [{ id: 'a' }, 3, null], sistema: 'x' }))).toEqual({ entradas: [{ id: 'a' }], sistema: {} });
  });

  it('o texto sugerido para compartilhar cada tipo', () => {
    const e = (tipo: NovidadeDoRegra3['tipo']): NovidadeDoRegra3 => ({ id: 'x', tipo, item: 'produto', itemId: 'p', nome: 'Torta', dia: '', em: '' });
    expect(textoSugerido(e('produto-novo'))).toMatch(/Nossos modelos/);
    expect(textoSugerido(e('produto-alterado'))).toBe('Você pode atualizar a sua cópia com a versão do Regra 3 ou continuar com a sua.');
    expect(textoSugerido(e('natal-entrou'))).toMatch(/Natal/);
  });
});

describe('novidades do sistema', () => {
  it('cada uma com id único, data, título e texto', () => {
    expect(NOVIDADES_DO_SISTEMA.length).toBeGreaterThan(0);
    expect(new Set(NOVIDADES_DO_SISTEMA.map((n) => n.id)).size).toBe(NOVIDADES_DO_SISTEMA.length);
    for (const n of NOVIDADES_DO_SISTEMA) {
      expect(n.data).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(n.titulo.trim()).not.toBe('');
      expect(n.texto.trim()).not.toBe('');
    }
  });
});
