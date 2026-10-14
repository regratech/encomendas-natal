import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

/**
 * A conferência do padrão dos textos (`scripts/padrao-dos-textos.mjs`) sobre o projeto inteiro: nenhum texto escrito à
 * mão nas telas, nas mensagens e nos testes pode ter uma palavra de ligação com maiúscula no meio da frase
 * ("Todos Os Pedidos"). Um texto novo fora do padrão faz este teste falhar e diz o arquivo e a linha.
 */
describe('padrão dos textos (palavras de ligação em minúscula)', () => {
  it('nenhum texto do projeto está fora do padrão', () => {
    const saida = execFileSync(process.execPath, ['scripts/padrao-dos-textos.mjs'], { encoding: 'utf8' });
    expect(saida.trim()).toBe('0 palavras de ligação fora do padrão em 0 arquivos.');
  }, 60_000);
});
