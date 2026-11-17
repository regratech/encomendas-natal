import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

/**
 * A conferência do padrão dos textos (`scripts/padrao-dos-textos.mjs`) sobre o projeto inteiro. Desde 16/10/2026 o
 * padrão é o de frase: maiúscula só no começo da frase, do título, do botão e do rótulo, e nos nomes próprios, marcas e
 * siglas ("Clique aqui para salvar o relatório"). Um texto novo fora do padrão faz este teste falhar e diz o arquivo e a
 * linha.
 */
describe('padrão dos textos (frase)', () => {
  it('nenhum texto das telas tem maiúscula fora do padrão', () => {
    const saida = execFileSync(process.execPath, ['scripts/padrao-dos-textos.mjs'], { encoding: 'utf8' });
    // a conferência sem opção também olha os traços como pontuação
    expect(saida.trim().split(/\r?\n/)).toEqual(['0 textos com maiúscula fora do padrão em 0 arquivos.', '0 traços como pontuação em 0 arquivos.']);
  }, 60_000);

  it('a conferência acha a maiúscula do meio da frase e deixa em paz nomes, siglas, dados, chaves e comparações', async () => {
    // @ts-expect-error o script é JavaScript puro, sem tipos
    const { maiusculasForaDoPadrao } = await import('../../scripts/padrao-dos-textos.mjs');
    const fonte = [
      'const a = <p>Criar Conta</p>;',
      'const b = <Campo rotulo="Use Pelo Menos 6 Caracteres" />;',
      "const c = <Button aria-label={ver ? 'Esconder senha' : 'Mostrar Senha'} />;",
      "if (!ok) setErro('Informe a Senha.');",
      "const d = p.situacao === 'Em Andamento';",
      'const e = <p className="grid gap-3">Combine pelo WhatsApp ou pague por PIX pelo Google da Regra 3.</p>;',
      "const f = { 'Em Andamento': 1 };",
      "type G = 'A Fazer' | 'Em Andamento';",
      "const h = 'Entrada. Saída';",
      "throw new ErroDeAcesso('Pedido Não Encontrado.');",
      'const j = <p>{n} Pedidos</p>;',
      "const k = 'Bairro'; // padrão-dos-textos: manter",
      "const l = 'Moto ou Carro'; // padrão-dos-textos: manter",
    ].join('\n');
    const achados = (maiusculasForaDoPadrao(fonte, 'x.tsx') as { novo: string; linha: number }[]).map((a) => `${a.linha}:${a.novo.trim()}`);
    expect(achados).toEqual(['1:Criar conta', '2:Use pelo menos 6 caracteres', '3:Mostrar senha', '4:Informe a senha.', '10:Pedido não encontrado.', '11:pedidos']);
  });

  it('o texto do padrão de frase: começo, separadores e o que fica com maiúscula', async () => {
    // @ts-expect-error o script é JavaScript puro, sem tipos
    const { emFrase } = await import('../../scripts/padrao-dos-textos.mjs');
    expect(emFrase('Clique Aqui Para Salvar O Relatório')).toBe('Clique aqui para salvar o relatório');
    expect(emFrase('Pedido Salvo. Volte À Lista')).toBe('Pedido salvo. Volte à lista');
    expect(emFrase('Preço de Compra (R$) (Opcional)')).toBe('Preço de compra (R$) (opcional)');
    expect(emFrase('Entrega · Qui, 24/12')).toBe('Entrega · Qui, 24/12');
    expect(emFrase('Entrar Com Google ou WhatsApp em São Paulo')).toBe('Entrar com Google ou WhatsApp em São Paulo');
    expect(emFrase('E-Mail Do Cliente')).toBe('E-mail do cliente');
    expect(emFrase('Regra a Conectar · Regra 3')).toBe('Regra a conectar · Regra 3');
    expect(emFrase('A sessão do Regra+ na aba Encomendas da Regra')).toBe('A sessão do Regra+ na aba Encomendas da regra');
    expect(emFrase(' Pedidos Selecionados', true)).toBe(' pedidos selecionados');
  });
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

  it('nos modelos de e-mail, acha o traço do texto e deixa em paz estilos, comentários e o hífen das palavras', async () => {
    // @ts-expect-error o script é JavaScript puro, sem tipos
    const { tracosNoHtml } = await import('../../scripts/padrao-dos-textos.mjs');
    const fonte = [
      '<style>p { margin: 0 - 1px; }</style>',
      '<!-- modelo — confirmação -->',
      '<h1>Confirme seu e-mail</h1>',
      '<p>Olá — {{ .Email }}</p>',
      '<p>Entrar - Encomendas</p>',
    ].join('\n');
    expect((tracosNoHtml(fonte) as { linha: number }[]).map((a) => a.linha)).toEqual([4, 5]);
  });
});
