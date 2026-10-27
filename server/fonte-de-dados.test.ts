/**
 * A fonte sem estado (hospedagem na Vercel) sobre o banco de mentira: lê só as chaves previstas numa ida, grava só o que
 * mudou numa transação, confere as versões (conflito → lê de novo e refaz a chamada), não gasta outro número de pedido
 * ao refazer, tolera a chave esquecida no mapa e não deixa mídia solta depois de um conflito.
 */
import { describe, expect, it } from 'vitest';
import { PREFIXO_DAS_MIDIAS } from '@/dominio/produtos';
import { criarArmazenamento } from './armazenamento';
import { ErroDeContagem } from './armazenamento-em-tabelas';
import { aplicarMudanca, chavesDaResposta, criarBancoNaMemoria, type BancoDeChaves } from './banco-de-chaves';
import { REGRA_3 } from './buffets';
import { CHAVES_DE_QUEM_PEDE } from './chaves-dos-metodos';
import { ArmazenamentoDoPedido, criarFonteSemEstado, ErroDeConcorrencia, TENTATIVAS_NO_CONFLITO } from './fonte-de-dados';
import { estadoDoValor, mudancaDaChave, textoDoEstado, type Mudanca } from './tabelas';

const opcoes = { esperar: async () => undefined, avisar: () => undefined };
const PEDIDOS = 'encomendas:pedidos';
const VEICULOS = 'encomendas:veiculos';

function comDados(dados: Record<string, unknown>) {
  const armazenamento = criarArmazenamento();
  for (const [chave, valor] of Object.entries(dados)) armazenamento.setItem(chave, JSON.stringify(valor));
  return armazenamento;
}

describe('fonte sem estado', () => {
  it('lê as chaves previstas numa ida só e não grava nada numa leitura', async () => {
    const banco = criarBancoNaMemoria(comDados({ [VEICULOS]: [{ id: 'v1', nome: 'Fiorino', placa: 'ABC1D23' }], 'encomendas:descricoes-semeadas': true }));
    const fonte = criarFonteSemEstado(banco, { ...opcoes, estrito: true });
    const exec = fonte.abrir(REGRA_3);
    await exec.precarregar(['encomendas:descricoes-semeadas', 'encomendas:produtos', VEICULOS]);
    const lista = await exec.executar((repos) => repos.veiculos.listar());
    expect(lista.map((v) => v.id)).toEqual(['v1']);
    expect(banco.chamadas).toMatchObject({ ler: 1, gravar: 0 });
    // de novo no mesmo pedido: nada mais vai ao banco
    await exec.executar((repos) => repos.veiculos.listar());
    expect(banco.chamadas.ler).toBe(1);
  });

  it('grava só as linhas que mudaram, numa transação, e sobe a versão da chave e a geral', async () => {
    const armazenamento = comDados({ [VEICULOS]: [{ id: 'v1', nome: 'A', placa: 'AAA1A11' }, { id: 'v2', nome: 'B', placa: 'BBB2B22' }] });
    const gravadas: Mudanca[][] = [];
    const base = criarBancoNaMemoria(armazenamento);
    const banco: BancoDeChaves = { ...base, gravar: (m, v) => (gravadas.push(m), base.gravar(m, v)) };
    const fonte = criarFonteSemEstado(banco, opcoes);
    const antes = await fonte.versao(REGRA_3);
    const exec = fonte.abrir(REGRA_3);
    await exec.precarregar([...CHAVES_DE_QUEM_PEDE, VEICULOS]);
    await exec.executar((repos) => repos.veiculos.salvar({ id: 'v2', nome: 'B novo', placa: 'BBB2B22' } as never));
    expect(gravadas).toHaveLength(1);
    expect(gravadas[0]).toMatchObject([{ operacao: 'colecao', chave: VEICULOS, apagar: [], ordens: [] }]);
    expect((gravadas[0][0] as Extract<Mudanca, { operacao: 'colecao' }>).gravar.map((l) => l.id)).toEqual(['v2']);
    expect(base.versoes.get(VEICULOS)).toBe(1);
    expect(await fonte.versao(REGRA_3)).toBeGreaterThan(antes);
    expect(JSON.parse(armazenamento.getItem(VEICULOS)!)[1].nome).toBe('B novo');
  });

  it('conflito: outra instância mudou a chave no meio; a chamada lê de novo, refaz e as duas mudanças ficam', async () => {
    const armazenamento = comDados({ [VEICULOS]: [{ id: 'v1', nome: 'A', placa: 'AAA1A11' }] });
    let porFora = true;
    const banco = criarBancoNaMemoria(armazenamento, {
      antesDeGravar: async () => {
        if (!porFora) return;
        porFora = false;
        // a outra instância grava v9 pela própria fonte, entre a leitura e a gravação desta chamada
        const outra = criarFonteSemEstado(banco, opcoes).abrir(REGRA_3);
        await outra.precarregar([...CHAVES_DE_QUEM_PEDE, VEICULOS]);
        await outra.executar((repos) => repos.veiculos.salvar({ id: 'v9', nome: 'Outra', placa: 'ZZZ9Z99' } as never));
      },
    });
    const exec = criarFonteSemEstado(banco, opcoes).abrir(REGRA_3);
    await exec.precarregar([...CHAVES_DE_QUEM_PEDE, VEICULOS]);
    let rodadas = 0;
    await exec.executar((repos) => {
      rodadas++;
      return repos.veiculos.salvar({ id: 'v2', nome: 'Esta', placa: 'BBB2B22' } as never);
    });
    expect(rodadas).toBe(2);
    expect(JSON.parse(armazenamento.getItem(VEICULOS)!).map((v: { id: string }) => v.id)).toEqual(['v1', 'v9', 'v2']);
    expect(banco.versoes.get(VEICULOS)).toBe(2);
  });

  it('a versão de uma chave só LIDA também é conferida (a regra decidiu com o que leu)', async () => {
    const banco = criarBancoNaMemoria(comDados({ [VEICULOS]: [], [PEDIDOS]: [] }));
    const exec = criarFonteSemEstado(banco, opcoes).abrir(REGRA_3);
    await exec.precarregar([VEICULOS, PEDIDOS]);
    let primeira = true;
    await exec.executar(async (_repos, armazenamento) => {
      armazenamento.getItem(PEDIDOS);
      if (primeira) {
        primeira = false;
        // alguém grava os pedidos por fora depois da leitura
        await banco.gravar([{ operacao: 'valor', chave: PEDIDOS, valor: '[]' }], { [PEDIDOS]: 0 });
      }
      armazenamento.setItem(VEICULOS, '[]');
      armazenamento.setItem(VEICULOS, JSON.stringify([{ id: 'n', nome: 'N', placa: 'NNN1N11' }]));
    });
    expect(primeira).toBe(false);
    expect(banco.versoes.get(VEICULOS)).toBe(1);
  });

  it('muitas criações ao mesmo tempo: nenhum número repete e refazer não gasta outro número', async () => {
    const banco = criarBancoNaMemoria(comDados({ [PEDIDOS]: [] }));
    const reservados: number[] = [];
    const contador: BancoDeChaves = { ...banco, proximoNumeroDoPedido: async (m) => (reservados.push(await banco.proximoNumeroDoPedido(m)), reservados.at(-1)!) };
    const fonte = criarFonteSemEstado(contador, opcoes);
    const novo = { contaId: 'c1', itens: [], subtotal: 0, total: 0, formaDePagamento: 'dinheiro' } as never;
    const criados = await Promise.all(
      Array.from({ length: 6 }, async () => {
        const exec = fonte.abrir(REGRA_3);
        await exec.precarregar(['encomendas:descricoes-semeadas', 'encomendas:produtos', PEDIDOS, 'encomendas:ultimo-numero']);
        return exec.executar((repos) => repos.pedidos.criar(novo));
      }),
    );
    const numeros = criados.map((p) => p.numero).sort((a, b) => a - b);
    expect(new Set(numeros).size).toBe(6);
    // um número por pedido criado, mais no máximo os que outra criação passou na frente
    expect(reservados.length).toBeLessThanOrEqual(6 + 15);
  });

  it('desiste depois de muitos conflitos seguidos (o erro diz para tentar de novo)', async () => {
    const base = criarBancoNaMemoria(comDados({ [VEICULOS]: [] }));
    const banco: BancoDeChaves = { ...base, gravar: async () => ({ conflito: [VEICULOS] }) };
    const exec = criarFonteSemEstado(banco, opcoes).abrir(REGRA_3);
    await exec.precarregar([...CHAVES_DE_QUEM_PEDE, VEICULOS]);
    let rodadas = 0;
    await expect(
      exec.executar(async (repos) => {
        rodadas++;
        await repos.veiculos.salvar({ id: 'v', nome: 'V', placa: 'VVV1V11' } as never);
      }),
    ).rejects.toBeInstanceOf(ErroDeConcorrencia);
    expect(rodadas).toBe(TENTATIVAS_NO_CONFLITO);
  });

  it('contagem diferente no banco: nada fica gravado e a coleção vai completa na tentativa seguinte', async () => {
    const base = criarBancoNaMemoria(comDados({ [VEICULOS]: [{ id: 'v1', nome: 'A', placa: 'AAA1A11' }] }));
    const recebidas: Mudanca[] = [];
    let primeira = true;
    const banco: BancoDeChaves = {
      ...base,
      gravar: async (m, v) => {
        recebidas.push(...m);
        if (primeira) {
          primeira = false;
          throw new ErroDeContagem('contagem diferente');
        }
        return base.gravar(m, v);
      },
    };
    const exec = criarFonteSemEstado(banco, opcoes).abrir(REGRA_3);
    await exec.precarregar([...CHAVES_DE_QUEM_PEDE, VEICULOS]);
    await exec.executar((repos) => repos.veiculos.salvar({ id: 'v2', nome: 'B', placa: 'BBB2B22' } as never));
    expect(recebidas.map((m) => (m as { completa?: boolean }).completa)).toEqual([false, true]);
    expect(base.versoes.get(VEICULOS)).toBe(1);
  });

  it('uma chave esquecida no mapa: a rodada é descartada, a chave é lida e a chamada roda de novo', async () => {
    const banco = criarBancoNaMemoria(comDados({ [VEICULOS]: [{ id: 'v1', nome: 'A', placa: 'AAA1A11' }] }));
    const avisos: string[] = [];
    const fonte = criarFonteSemEstado(banco, { ...opcoes, avisar: (m) => avisos.push(m) });
    const exec = fonte.abrir(REGRA_3);
    exec.rotulo = 'veiculos.listar';
    const lista = await exec.executar((repos) => repos.veiculos.listar());
    expect(lista).toHaveLength(1);
    expect(avisos.some((a) => a.includes('veiculos.listar') && a.includes(VEICULOS))).toBe(true);
    expect([...(fonte.imprevistas?.get('veiculos.listar') ?? [])]).toContain(VEICULOS);
    // estrita (os testes): a mesma coisa vira erro
    const estrita = criarFonteSemEstado(banco, { ...opcoes, estrito: true }).abrir(REGRA_3);
    await expect(estrita.executar((repos) => repos.veiculos.listar())).rejects.toThrow(/fora do previsto/);
  });

  it('arquivos: enviados antes dos dados, os que saem apagados depois; num conflito, a mídia nova não fica solta', async () => {
    const armazenamento = comDados({ [VEICULOS]: [] });
    const banco = criarBancoNaMemoria(armazenamento);
    let conflitos = 1;
    const comConflito: BancoDeChaves = {
      ...banco,
      gravar: async (m, v) => (conflitos-- > 0 ? { conflito: [VEICULOS] } : banco.gravar(m, v)),
    };
    const exec = criarFonteSemEstado(comConflito, opcoes).abrir(REGRA_3);
    await exec.precarregar([...CHAVES_DE_QUEM_PEDE, VEICULOS]);
    const ids: string[] = [];
    await exec.executar(async (_repos, a) => {
      const id = `m${ids.length}`;
      ids.push(id);
      a.setItem(PREFIXO_DAS_MIDIAS + id, JSON.stringify('data:image/png;base64,iVBORw0KGgo='));
      a.setItem(VEICULOS, JSON.stringify([{ id: 'v', nome: id, placa: 'X' }]));
    });
    expect(ids).toEqual(['m0', 'm1']);
    expect(armazenamento.getItem(PREFIXO_DAS_MIDIAS + 'm0')).toBeNull(); // a da rodada que perdeu saiu
    expect(armazenamento.getItem(PREFIXO_DAS_MIDIAS + 'm1')).toBe(JSON.stringify('data:image/png;base64,iVBORw0KGgo='));
  });

  it('o Storage do pedido não percorre nem apaga tudo (as regras nunca precisam disso)', () => {
    const a = new ArmazenamentoDoPedido(new Map());
    expect(() => a.length).toThrow();
    expect(() => a.key()).toThrow();
    expect(() => a.clear()).toThrow();
    expect(a.getItem('encomendas:x')).toBeNull();
    expect([...a.faltas]).toEqual(['encomendas:x']);
    expect(() => a.setItem('encomendas:y', 'não é json')).toThrow();
  });
});

describe('resultado guardado (a vitrine)', () => {
  it('volta o guardado sem ler os dados enquanto as versões não mudam; uma gravação numa das chaves refaz a conta', async () => {
    const banco = criarBancoNaMemoria(comDados({ [VEICULOS]: [{ id: 'v1', nome: 'A', placa: 'AAA1A11' }] }));
    const fonte = criarFonteSemEstado(banco, opcoes);
    let contas = 0;
    const calcular = async (exec: ReturnType<typeof fonte.abrir>) => {
      contas++;
      await exec.precarregar([...CHAVES_DE_QUEM_PEDE, VEICULOS]);
      return exec.executar(async (repos) => (await repos.veiculos.listar()).map((v) => v.nome));
    };
    expect(await fonte.lembrar!(REGRA_3, 'nomes', [VEICULOS], calcular)).toEqual(['A']);
    const leituras = banco.chamadas.ler;
    expect(await fonte.lembrar!(REGRA_3, 'nomes', [VEICULOS], calcular)).toEqual(['A']);
    expect(contas).toBe(1);
    expect(banco.chamadas.ler).toBe(leituras); // nenhum dado lido: só as versões
    const exec = fonte.abrir(REGRA_3);
    await exec.precarregar([...CHAVES_DE_QUEM_PEDE, VEICULOS]);
    await exec.executar((repos) => repos.veiculos.salvar({ id: 'v2', nome: 'B', placa: 'BBB2B22' } as never));
    expect(await fonte.lembrar!(REGRA_3, 'nomes', [VEICULOS], calcular)).toEqual(['A', 'B']);
    expect(contas).toBe(2);
    // e vence com o tempo, mesmo sem mudança (segurança)
    const curta = criarFonteSemEstado(banco, { ...opcoes, validadeDaLembranca: 0 });
    await curta.lembrar!(REGRA_3, 'nomes', [VEICULOS], calcular);
    expect(contas).toBe(3);
  });
});

describe('banco de chaves', () => {
  it('a leitura do banco (ler_chaves) vira os estados de sempre; o valor avulso vale sobre a coleção', () => {
    const lidas = chavesDaResposta(['a', 'b', 'c', 'd'], {
      versoes: { a: 3, b: 1 },
      valores: { a: '{"x":1}', d: 'null' },
      colecoes: {
        a: { tabela: 't', total: 0, linhas: [] },
        b: { tabela: 'veiculos', total: 3, linhas: [['v2', 1, '{"id":"v2"}'], ['v1', 0, '{"id": "v1"}']] },
      },
    });
    expect(lidas.get('a')).toEqual({ estado: { tipo: 'valor', texto: '{"x":1}' }, versao: 3, divergente: false });
    expect(textoDoEstado(lidas.get('b')!.estado!)).toBe('[{"id": "v1"},{"id":"v2"}]'); // o texto do banco, como veio
    expect(lidas.get('b')!.divergente).toBe(true); // 2 linhas, a marca diz 3
    expect(lidas.get('c')).toEqual({ estado: undefined, versao: 0, divergente: false });
    expect(lidas.get('d')!.estado).toEqual({ tipo: 'valor', texto: 'null' });
  });

  it('aplicar a mudança calculada leva o estado do banco ao valor desejado (o que a gravar_chave faz)', () => {
    const antes = estadoDoValor(VEICULOS, JSON.stringify([{ id: 'a' }, { id: 'b' }, { id: 'c' }]));
    const depois = estadoDoValor(VEICULOS, JSON.stringify([{ id: 'c' }, { id: 'a', n: 1 }, { id: 'd' }]));
    const mudanca = mudancaDaChave(VEICULOS, antes, depois)!;
    expect(textoDoEstado(aplicarMudanca(antes, mudanca)!)).toBe(textoDoEstado(depois!));
    expect(aplicarMudanca(antes, mudancaDaChave(VEICULOS, antes, undefined)!)).toBeUndefined();
  });

  it('o banco de mentira recusa gravar uma chave sem a versão lida e confere todas as versões', async () => {
    const banco = criarBancoNaMemoria(criarArmazenamento());
    await expect(banco.gravar([{ operacao: 'valor', chave: 'k', valor: '1' }], {})).rejects.toThrow(/versão lida/);
    expect(await banco.gravar([{ operacao: 'valor', chave: 'k', valor: '1' }], { k: 0, outra: 0 })).toMatchObject({ versoes: { k: 1 } });
    expect(await banco.gravar([{ operacao: 'valor', chave: 'k', valor: '2' }], { k: 0 })).toEqual({ conflito: ['k'] });
  });
});
