/**
 * O mapa das chaves de cada método (API sem estado da Vercel): todo método da API está nele, e nenhum método lê uma
 * chave de dados fora do previsto (a fonte sem estado roda em modo estrito sobre um banco de mentira). Os testes de
 * sempre da API também rodam assim (projeto `sem-estado` do vitest), com dados de verdade nos caminhos.
 */
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { PREFIXO_DAS_MIDIAS } from '@/dominio/produtos';
import { criarArmazenamento } from './armazenamento';
import { criarBancoNaMemoria } from './banco-de-chaves';
import { CHAVES_DE_QUEM_PEDE, chavesPrevistas, METODOS_PREVISTOS } from './chaves-dos-metodos';
import { criarFonteSemEstado } from './fonte-de-dados';

const forma = criarRepositoriosLocais(criarArmazenamento()) as unknown as Record<string, Record<string, unknown>>;
const metodos = Object.entries(forma).flatMap(([g, o]) =>
  Object.entries(o)
    .filter(([, f]) => typeof f === 'function')
    .map(([m]) => `${g}.${m}`),
);

describe('chaves previstas de cada método', () => {
  it('todo método da API tem as suas chaves no mapa (e o mapa não tem método que não existe)', () => {
    expect(metodos.filter((m) => !METODOS_PREVISTOS.includes(m))).toEqual([]);
    expect(METODOS_PREVISTOS.filter((m) => !metodos.includes(m))).toEqual([]);
  });

  it('o arquivo pedido pelo id já vai junto (comprovante do pedido, mídia do produto)', () => {
    expect(chavesPrevistas('pedidos', 'obter', ['p1'])).toContain('encomendas:comprovante:p1');
    expect(chavesPrevistas('produtos', 'midia', ['m1'])).toEqual([PREFIXO_DAS_MIDIAS + 'm1']);
    expect(chavesPrevistas('nada', 'constructor', [])).toEqual([]);
    expect(chavesPrevistas('pedidos', 'toString', [])).toEqual([]);
  });

  it('nenhum método lê uma chave de dados fora do previsto (mesmo recusando os argumentos)', async () => {
    const fonte = criarFonteSemEstado(criarBancoNaMemoria(criarArmazenamento()), { estrito: true, avisar: () => undefined, esperar: async () => undefined });
    const fora: string[] = [];
    for (const nome of metodos) {
      const [grupo, metodo] = nome.split('.');
      for (const args of [[], ['x', 'y']]) {
        const exec = fonte.abrir();
        exec.rotulo = nome;
        await exec.precarregar([...CHAVES_DE_QUEM_PEDE, ...chavesPrevistas(grupo, metodo, args)]);
        try {
          await exec.executar(async (repos) => (repos as unknown as Record<string, Record<string, (...a: unknown[]) => unknown>>)[grupo][metodo](...args));
        } catch (erro) {
          if (erro instanceof Error && erro.message.includes('fora do previsto')) fora.push(erro.message);
        }
      }
    }
    expect(fora).toEqual([]);
  });
});
