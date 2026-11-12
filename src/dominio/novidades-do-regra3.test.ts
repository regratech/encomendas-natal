import { describe, expect, it } from 'vitest';
import {
  novidadesRecentes,
  comNovidadeExcluida,
  registroGuardado as registroLido,
  camposQueMudaram,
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
    expect(tituloDaNovidade({ id: 'x', tipo: 'evento-novo', item: 'evento', itemId: 'e1', nome: 'páscoa', dia: '', em: '' })).toBe('Evento novo: Páscoa');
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
    expect(textoSugerido(e('produto-novo'))).toMatch(/Modelos festa salva/);
    expect(textoSugerido(e('produto-alterado'))).toBe('Você pode atualizar a sua cópia com a versão do Festa salva ou continuar com a sua.');
    expect(textoSugerido(e('natal-entrou'))).toMatch(/Natal/);
    expect(textoSugerido({ ...e('evento-novo'), item: 'evento', nome: 'Páscoa' })).toBe(
      'Veja o evento "Páscoa" em "Modelos festa salva", na aba "Eventos". Você pode adicionar todos os itens à sua loja ou escolher os que quiser.',
    );
  });

  it('o evento novo não se junta com outra entrada do mesmo id', () => {
    const r = comNovidade(comNovidade(vazio(), { tipo: 'evento-novo', item: 'evento', itemId: 'e1', nome: 'Páscoa' }, '2026-11-11T12:00:00.000Z'), { tipo: 'produto-novo', item: 'produto', itemId: 'e1', nome: 'Torta' }, '2026-11-11T13:00:00.000Z');
    expect(r.entradas.map((x) => x.tipo)).toEqual(['produto-novo', 'evento-novo']);
  });

  it('o que mudou no produto e na receita: uma lista curta, sem repetir, na ordem de sempre', () => {
    const antes = { id: 'p', nome: 'Torta', categoria: 'Doces', percentualVenda: 2, fotos: [{ id: 'f1', tipo: 'image/png' }], disponibilidade: 'a-venda' };
    expect(camposQueMudaram('produto', antes, { ...antes, percentualVenda: 3, precoInformado: 10, fotos: [] })).toEqual(['preço', 'fotos']);
    // a vitrine (esgotado, fora da vitrine) não é mudança
    expect(camposQueMudaram('produto', antes, { ...antes, disponibilidade: 'esgotado' })).toEqual([]);
    expect(camposQueMudaram('produto', antes, { ...antes, pesoUnitario: 80, servePessoas: 4 })).toEqual(['peso', 'outros detalhes']);
    const receita = { id: 'r', titulo: 'Torta', categoria: 'Doces', blocos: [], passos: ['Assar'] };
    expect(camposQueMudaram('receita', receita, { ...receita, titulo: 'Torta da casa', passos: ['Assar', 'Servir'], blocos: [{ nome: 'Massa' }] })).toEqual([
      'nome',
      'itens da receita',
      'passo a passo',
    ]);
  });

  it('a entrada alterada junta o que mudou no dia; o texto sugerido diz o que mudou', () => {
    const r1 = comNovidade(vazio(), { tipo: 'produto-alterado', item: 'produto', itemId: 'p', nome: 'Torta', mudou: ['fotos'] }, '2026-11-09T15:00:00.000Z');
    const r2 = comNovidade(r1, { tipo: 'produto-alterado', item: 'produto', itemId: 'p', nome: 'Torta', mudou: ['preço', 'fotos'] }, '2026-11-09T16:00:00.000Z');
    expect(r2.entradas).toHaveLength(1);
    expect(r2.entradas[0].mudou).toEqual(['preço', 'fotos']);
    expect(textoSugerido(r2.entradas[0])).toBe('Mudou: preço e fotos. Você pode atualizar a sua cópia com a versão do Festa salva ou continuar com a sua.');
    expect(textoSugerido({ ...r2.entradas[0], mudou: ['nome', 'preço', 'fotos'] })).toMatch(/^Mudou: nome, preço e fotos\. /);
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

describe('a lista de Novidades da Administração geral (11/11/2026)', () => {
  const entrada = (id: string, compartilhadoEm?: string) => ({
    id,
    tipo: 'produto-novo' as const,
    item: 'produto' as const,
    itemId: id,
    nome: id,
    dia: '2026-11-01',
    em: '2026-11-01T12:00:00.000Z',
    ...(compartilhadoEm && { compartilhado: { em: compartilhadoEm, buffets: 1, avisoId: 'a' } }),
  });

  it('só as do sistema dos últimos 30 dias e as entradas já compartilhadas nos últimos 30 dias', () => {
    const sistema = [
      { id: 'nova', data: '2026-11-10' },
      { id: 'limite', data: '2026-10-12' },
      { id: 'velha', data: '2026-10-11' },
    ];
    const entradas = [entrada('sem-compartilhar'), entrada('compartilhada', '2026-11-02T12:00:00.000Z'), entrada('antiga', '2026-09-01T12:00:00.000Z')];
    const r = novidadesRecentes({ sistema, entradas }, '2026-11-11T12:00:00.000Z');
    expect(r.sistema.map((n) => n.id)).toEqual(['nova', 'limite']);
    expect(r.entradas.map((e) => e.id)).toEqual(['compartilhada']);
  });

  it('a marca de excluída fica no registro (uma vez só) e sobrevive à leitura', () => {
    const r = comNovidadeExcluida(comNovidadeExcluida({ entradas: [], sistema: {} }, 'x'), 'x');
    expect(r.excluidas).toEqual(['x']);
    expect(registroLido(JSON.stringify(r)).excluidas).toEqual(['x']);
    expect(registroLido(JSON.stringify({ entradas: [], sistema: {} })).excluidas).toBeUndefined();
  });
});
