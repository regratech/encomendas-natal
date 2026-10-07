import { describe, expect, it } from 'vitest';
import { adicionarNaLista, chaveDoIngrediente, estadoDoIngrediente, quantidadesDoItem, tirarOrigem, tirarFaltasDoItem, type ItemDaLista } from './compras';

const acucar = { nome: 'Açúcar refinado', unidade: 'g', quantidade: 560 };

describe('lista de compras', () => {
  it('um ingrediente novo entra com a sua origem', () => {
    const lista = adicionarNaLista([], acucar, '2026-12-24');
    expect(lista).toEqual([{ chave: 'acucar refinado', nome: 'Açúcar refinado', partes: [{ origem: '2026-12-24', unidade: 'g', quantidade: 560 }] }]);
  });

  it('a mesma produção de novo não muda nada; outra produção soma, com duas origens', () => {
    let lista: ItemDaLista[] = adicionarNaLista([], acucar, '2026-12-24');
    lista = adicionarNaLista(lista, { ...acucar, quantidade: 999 }, '2026-12-24');
    expect(lista).toHaveLength(1);
    expect(quantidadesDoItem(lista[0])).toEqual([{ unidade: 'g', quantidade: 560 }]);
    // nome escrito diferente é o mesmo ingrediente
    lista = adicionarNaLista(lista, { nome: 'ACUCAR  refinado', unidade: 'g', quantidade: 280 }, '2026-12-31');
    expect(lista).toHaveLength(1);
    expect(quantidadesDoItem(lista[0])).toEqual([{ unidade: 'g', quantidade: 840 }]);
    expect(lista[0].partes.map((p) => p.origem)).toEqual(['2026-12-24', '2026-12-31']);
  });

  it('unidades diferentes ficam separadas na quantidade do mesmo item', () => {
    let lista = adicionarNaLista([], { nome: 'Ovos', unidade: 'un', quantidade: 6 }, 'sem-data');
    lista = adicionarNaLista(lista, { nome: 'Ovos', unidade: 'g', quantidade: 100 }, 'sem-data');
    expect(lista).toHaveLength(1);
    expect(quantidadesDoItem(lista[0])).toEqual([
      { unidade: 'un', quantidade: 6 },
      { unidade: 'g', quantidade: 100 },
    ]);
  });

  it('tirar a origem de uma produção mantém as outras; sem origem nenhuma, o item sai', () => {
    let lista = adicionarNaLista([], acucar, '2026-12-24');
    lista = adicionarNaLista(lista, { ...acucar, quantidade: 280 }, '2026-12-31');
    lista = tirarOrigem(lista, 'acucar refinado', '2026-12-24', 'g');
    expect(quantidadesDoItem(lista[0])).toEqual([{ unidade: 'g', quantidade: 280 }]);
    expect(tirarOrigem(lista, 'acucar refinado', '2026-12-31', 'g')).toEqual([]);
  });

  it('remover o item desmarca a falta dele em todas as produções, e só dele', () => {
    const faltas = { '2026-12-24': ['acucar refinado|g', 'claras|g'], '2026-12-31': ['acucar refinado|g'] };
    expect(tirarFaltasDoItem(faltas, 'acucar refinado')).toEqual({ '2026-12-24': ['claras|g'] });
  });

  it('estado: Disponível, Falta (marcada e fora da lista) ou Na lista de compras', () => {
    const lista = adicionarNaLista([], acucar, '2026-12-24');
    const chave = chaveDoIngrediente('Açúcar refinado', 'g');
    expect(estadoDoIngrediente(chave, '2026-12-24', {}, lista)).toBe('Disponível');
    expect(estadoDoIngrediente(chave, '2026-12-24', { '2026-12-24': [chave] }, lista)).toBe('Na lista de compras');
    expect(estadoDoIngrediente(chave, '2026-12-31', { '2026-12-31': [chave] }, lista)).toBe('Falta');
  });
});
