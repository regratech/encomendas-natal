import { describe, expect, it } from 'vitest';
import {
  CATEGORIAS_DE_FABRICA,
  categoriasDaTela,
  criar,
  excluirMovendo,
  MENSAGEM_CATEGORIA_REPETIDA,
  MENSAGEM_CATEGORIA_SEM_NOME,
  MENSAGEM_ESCOLHA_O_DESTINO,
  MENSAGEM_NOME_LONGO_DA_CATEGORIA,
  MENSAGEM_PELO_MENOS_UMA_CATEGORIA,
  mesmaCategoria,
  mover,
  renomear,
} from './categorias';
import { MENSAGEM_NOME_LONGO_DO_CONJUNTO } from './identidade-visual';

const LISTA = ['Tortas', 'Saladas', 'Sobremesas'];

describe('as categorias da vitrine (pedido da dona de 04/11/2026)', () => {
  it('a lista de fábrica é a de sempre, com os textos aprovados', () => {
    expect(CATEGORIAS_DE_FABRICA).toEqual(['Tortas', 'Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas']);
    expect(MENSAGEM_CATEGORIA_SEM_NOME).toBe('Dê um nome à categoria.');
    expect(MENSAGEM_CATEGORIA_REPETIDA).toBe('Já existe uma categoria com esse nome.');
    expect(MENSAGEM_ESCOLHA_O_DESTINO).toBe('Escolha para qual categoria os produtos vão.');
    expect(MENSAGEM_PELO_MENOS_UMA_CATEGORIA).toBe('O buffet precisa ter pelo menos uma categoria.');
    // o texto de nome longo é o que já existe nos conjuntos de cores (copiado, sem import, para não dar volta nos imports)
    expect(MENSAGEM_NOME_LONGO_DA_CATEGORIA).toBe(MENSAGEM_NOME_LONGO_DO_CONJUNTO);
  });

  it('o mesmo nome sem olhar maiúsculas nem espaços sobrando', () => {
    expect(mesmaCategoria(' pratos   PRINCIPAIS ', 'Pratos Principais')).toBe(true);
    expect(mesmaCategoria('Tortas', 'Torta')).toBe(false);
  });

  it('criar: entra no fim, sem espaços nas pontas; vazio, repetido ou longo é recusado', () => {
    expect(criar(LISTA, '  Bebidas  ')).toEqual({ lista: [...LISTA, 'Bebidas'] });
    expect(criar(LISTA, '   ')).toEqual({ erro: MENSAGEM_CATEGORIA_SEM_NOME });
    expect(criar(LISTA, 'TORTAS')).toEqual({ erro: MENSAGEM_CATEGORIA_REPETIDA });
    expect(criar(LISTA, 'x'.repeat(41))).toEqual({ erro: MENSAGEM_NOME_LONGO_DA_CATEGORIA });
    expect(criar(LISTA, 'x'.repeat(40))).toEqual({ lista: [...LISTA, 'x'.repeat(40)] });
    expect(criar(LISTA, undefined)).toEqual({ erro: MENSAGEM_CATEGORIA_SEM_NOME });
  });

  it('renomear: fica no mesmo lugar; só mudar as maiúsculas vale; o nome de outra é recusado', () => {
    expect(renomear(LISTA, 'Saladas', ' Saladas frias ')).toEqual({ lista: ['Tortas', 'Saladas frias', 'Sobremesas'], antigo: 'Saladas', novo: 'Saladas frias' });
    expect(renomear(['tortas', 'Saladas'], 'tortas', 'Tortas')).toEqual({ lista: ['Tortas', 'Saladas'], antigo: 'tortas', novo: 'Tortas' });
    expect(renomear(LISTA, 'Saladas', 'sobremesas')).toEqual({ erro: MENSAGEM_CATEGORIA_REPETIDA });
    expect(renomear(LISTA, 'Saladas', '')).toEqual({ erro: MENSAGEM_CATEGORIA_SEM_NOME });
    // a que não está na lista: nada muda
    expect(renomear(LISTA, 'Bebidas', 'Sucos')).toEqual({ lista: LISTA, antigo: 'Bebidas', novo: 'Bebidas' });
  });

  it('excluir: sem uso sai direto; em uso pede o destino; a última não sai', () => {
    expect(excluirMovendo(LISTA, 'Saladas', false)).toEqual({ lista: ['Tortas', 'Sobremesas'] });
    expect(excluirMovendo(LISTA, 'Saladas', true)).toEqual({ erro: MENSAGEM_ESCOLHA_O_DESTINO });
    expect(excluirMovendo(LISTA, 'Saladas', true, 'Saladas')).toEqual({ erro: MENSAGEM_ESCOLHA_O_DESTINO });
    expect(excluirMovendo(LISTA, 'Saladas', true, 'Bebidas')).toEqual({ erro: MENSAGEM_ESCOLHA_O_DESTINO });
    expect(excluirMovendo(LISTA, 'Saladas', true, 'tortas')).toEqual({ lista: ['Tortas', 'Sobremesas'], destino: 'Tortas' });
    expect(excluirMovendo(['Tortas'], 'Tortas', false)).toEqual({ erro: MENSAGEM_PELO_MENOS_UMA_CATEGORIA });
    expect(excluirMovendo(LISTA, 'Bebidas', false)).toEqual({ lista: LISTA });
  });

  it('mover: sobe e desce uma posição; nas pontas nada muda', () => {
    expect(mover(LISTA, 'Saladas', 'acima')).toEqual(['Saladas', 'Tortas', 'Sobremesas']);
    expect(mover(LISTA, 'Saladas', 'abaixo')).toEqual(['Tortas', 'Sobremesas', 'Saladas']);
    expect(mover(LISTA, 'Tortas', 'acima')).toEqual(LISTA);
    expect(mover(LISTA, 'Sobremesas', 'abaixo')).toEqual(LISTA);
    expect(mover(LISTA, 'Bebidas', 'acima')).toEqual(LISTA);
  });

  it('nas telas: as da lista na ordem dela e, no fim, as guardadas fora da lista (dado antigo), uma vez cada', () => {
    expect(categoriasDaTela(LISTA, ['Sobremesas', 'Doces antigos', 'Tortas', 'Doces antigos', 'Bebidas'])).toEqual([...LISTA, 'Doces antigos', 'Bebidas']);
    expect(categoriasDaTela(LISTA, [])).toEqual(LISTA);
  });
});
