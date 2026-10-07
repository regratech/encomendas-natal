import { describe, expect, it } from 'vitest';
import { adicionarNaLista, chaveDoIngrediente, estadoDoIngrediente, estadoNoProduto, lerOrigem, origemDoProduto, porFalta, quantidadesDoItem, SEM_DATA, tirarOrigem, tirarFaltasDoItem, type ItemDaLista } from './compras';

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

describe('lista de compras por produto (origem = data + produto)', () => {
  const A = origemDoProduto('2026-12-24', 'a');
  const B = origemDoProduto('2026-12-24', 'b');

  it('a origem guarda a data e o produto; a antiga, só do dia, continua lida', () => {
    expect(lerOrigem(A)).toEqual({ data: '2026-12-24', produtoId: 'a' });
    expect(lerOrigem(origemDoProduto(SEM_DATA, 'b'))).toEqual({ data: SEM_DATA, produtoId: 'b' });
    expect(lerOrigem('2026-12-24')).toEqual({ data: '2026-12-24', produtoId: null });
  });

  it('o mesmo ingrediente em dois produtos soma num item só, com duas origens; tirar uma deixa a outra', () => {
    let lista = adicionarNaLista([], { nome: 'Manteiga', unidade: 'g', quantidade: 100 }, A);
    lista = adicionarNaLista(lista, { nome: 'manteiga', unidade: 'g', quantidade: 50 }, B);
    expect(lista).toHaveLength(1);
    expect(quantidadesDoItem(lista[0])).toEqual([{ unidade: 'g', quantidade: 150 }]);
    expect(lista[0].partes.map((p) => p.origem)).toEqual([A, B]);
    expect(tirarOrigem(lista, 'manteiga', A, 'g')[0].partes.map((p) => p.origem)).toEqual([B]);
  });

  it('estado no produto: a marca do produto vale só para ele; a marca antiga do dia vale para todos os produtos da data', () => {
    const lista = adicionarNaLista([], { nome: 'Manteiga', unidade: 'g', quantidade: 100 }, A);
    const faltas = porFalta({}, A, 'manteiga|g');
    expect(estadoNoProduto('manteiga|g', '2026-12-24', 'a', faltas, lista)).toEqual({ estado: 'Na lista de compras', origem: A });
    expect(estadoNoProduto('manteiga|g', '2026-12-24', 'b', faltas, lista)).toEqual({ estado: 'Disponível', origem: null });

    const antigas = { '2026-12-24': ['manteiga|g'] };
    const listaAntiga = adicionarNaLista([], { nome: 'Manteiga', unidade: 'g', quantidade: 150 }, '2026-12-24');
    expect(estadoNoProduto('manteiga|g', '2026-12-24', 'a', antigas, listaAntiga)).toEqual({ estado: 'Na lista de compras', origem: '2026-12-24' });
    expect(estadoNoProduto('manteiga|g', '2026-12-24', 'b', antigas, [])).toEqual({ estado: 'Falta', origem: '2026-12-24' });
    expect(estadoNoProduto('manteiga|g', '2026-12-31', 'a', antigas, listaAntiga).estado).toBe('Disponível');
  });

  it('remover o item da lista volta a Disponível em todas as origens, do produto e antigas', () => {
    const faltas = porFalta(porFalta(porFalta({}, A, 'manteiga|g'), B, 'manteiga|g'), '2026-12-31', 'manteiga|g');
    expect(tirarFaltasDoItem(faltas, 'manteiga')).toEqual({});
  });
});
