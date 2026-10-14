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

/**
 * Os traços como pontuação nos textos da tela (" — ", " – ", " - " entre palavras, o "—" de valor vazio e os intervalos
 * com traço, como "13:00-15:00"): o padrão é escrever a frase sem eles ("Sem Valor", "13:00 a 15:00"). O hífen dentro
 * da palavra ("E-mail"), as classes do visual, as chaves, as datas guardadas e os telefones ficam em paz.
 */
describe('traços como pontuação', () => {
  it('nenhum texto do projeto usa traço como pontuação', () => {
    const saida = execFileSync(process.execPath, ['scripts/padrao-dos-textos.mjs', '--tracos'], { encoding: 'utf8' });
    expect(saida.trim()).toBe('0 traços como pontuação em 0 arquivos.');
  }, 60_000);

  it('a conferência acha o traço da frase e deixa em paz o hífen das palavras, das classes e dos códigos', async () => {
    // @ts-expect-error o script é JavaScript puro, sem tipos
    const { tracosComoPontuacao } = await import('../../scripts/padrao-dos-textos.mjs');
    const fonte = [
      "const a = 'Pedido 12 — Entregue';",
      'const b = <p>Retirada - Loja</p>;',
      "const c = x === null ? '—' : x;",
      'const d = <span>Das 13:00-15:00</span>;',
      "const e = 'Das 13h – 15h';",
      "const f = 'E-mail do Cliente';",
      "const g = 'grid gap-3 max-sm:-mx-4';",
      "const h = data.split('-');",
      "const i = 'calc(100% - 2rem)';",
      "const j = '(11) 91234-5678';",
      "const k = '2026-10-13';",
    ].join('\n');
    const achados = (tracosComoPontuacao(fonte, 'x.tsx') as { linha: number }[]).map((a) => a.linha);
    expect(achados).toEqual([1, 2, 3, 4, 5]);
  });
});

/**
 * As palavras em minúscula nos textos fixos das telas (`.tsx`): fora as palavras de ligação, as unidades, as siglas,
 * o que vem entre aspas e os dados, toda palavra começa com maiúscula ("Criar Conta", não "Criar conta"). As mensagens
 * das regras (`.ts`) são escritas como frase e passam por `emTitulo` na tela; os valores guardados ("A preparar") são
 * comparados no código e também ficam de fora.
 */
describe('palavras em minúscula nos textos das telas', () => {
  it('nenhum texto fixo das telas tem palavra que devia começar com maiúscula', () => {
    const saida = execFileSync(process.execPath, ['scripts/padrao-dos-textos.mjs', '--maiusculas'], { encoding: 'utf8' });
    expect(saida.trim()).toBe('0 palavras em minúscula fora do padrão em 0 arquivos.');
  }, 60_000);

  it('a conferência acha a palavra em minúscula no texto da tela e deixa em paz dados, chaves, unidades e comparações', async () => {
    // @ts-expect-error o script é JavaScript puro, sem tipos
    const { palavrasEmMinuscula } = await import('../../scripts/padrao-dos-textos.mjs');
    const fonte = [
      'const a = <p>Criar conta</p>;',
      'const b = <Campo rotulo="Use pelo menos 6 caracteres" />;',
      "const c = <Button aria-label={ver ? 'Esconder senha' : 'Mostrar Senha'} />;",
      "if (!ok) setErro('Informe a senha.');",
      "const d = p.situacao === 'Em transporte';",
      "const e = <p className=\"grid gap-3\">Peso de 500 g por kg e \"texto entre aspas\"</p>;",
      "const f = { 'A preparar': 1 };",
      "type G = 'Em transporte' | 'Entregue';",
      "const h = emTitulo('frase da regra.');",
      "const i = <a href=\"/entrar\" autoComplete=\"given-name\">E-mail do PIX</a>;",
      'const j = <p>{nome} pedidos</p>;',
    ].join('\n');
    const achados = (palavrasEmMinuscula(fonte, 'x.tsx') as { palavra: string; linha: number }[]).map((a) => `${a.linha}:${a.palavra}`);
    expect(achados).toEqual(['1:conta', '2:menos', '2:caracteres', '3:senha', '4:senha', '11:pedidos']);
  });

  it('as mensagens das regras (.ts) ficam de fora: são frases que passam por emTitulo na tela', async () => {
    // @ts-expect-error o script é JavaScript puro, sem tipos
    const { palavrasEmMinuscula } = await import('../../scripts/padrao-dos-textos.mjs');
    expect(palavrasEmMinuscula("throw new ErroDeAcesso('Pedido não encontrado.');", 'x.ts')).toEqual([]);
  });
});
