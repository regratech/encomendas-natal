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

/**
 * A acentuação: as palavras comuns escritas sem acento ("nao", "voce", "Configuracoes", "Preparacao", "Agua"…) não podem
 * aparecer em nenhum texto do projeto. A lista fica em `SEM_ACENTO` (scripts/padrao-dos-textos.mjs).
 */
describe('acentuação dos textos', () => {
  it('nenhum texto do projeto tem uma palavra comum escrita sem acento', () => {
    const saida = execFileSync(process.execPath, ['scripts/padrao-dos-textos.mjs', '--acentos'], { encoding: 'utf8' });
    expect(saida.trim()).toBe('0 palavras sem acento em 0 arquivos.');
  }, 60_000);

  it('a conferência acha a palavra sem acento no texto da tela e deixa em paz nomes do código, caminhos e chaves', async () => {
    // @ts-expect-error o script é JavaScript puro, sem tipos
    const { palavrasSemAcento } = await import('../../scripts/padrao-dos-textos.mjs');
    const fonte = [
      "const a = 'Nao Foi Possivel Salvar.';",
      'const b = <p>Configuracoes da Preparacao</p>;',
      "const c = useQuery({ queryKey: ['configuracao'] });",
      "const d = '/adm/configuracoes';",
      "const e = 'encomendas:configuracao';",
      'const numeroDoPedido = 1; // nao é texto',
    ].join('\n');
    const achados = (palavrasSemAcento(fonte, 'x.tsx') as { palavra: string; certo: string }[]).map((a) => `${a.palavra}→${a.certo}`);
    expect(achados).toEqual(['Nao→Não', 'Possivel→Possível', 'Configuracoes→Configurações', 'Preparacao→Preparação']);
  });
});
