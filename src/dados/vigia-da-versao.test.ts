import { describe, expect, it } from 'vitest';
import { criarVigiaDaVersao, INTERVALO_DA_VERSAO, INTERVALO_PARADA, lidaDepoisDe, PARADA_DEPOIS, type OpcoesDoVigia } from './vigia-da-versao';

/** Um vigia com relógio e agenda à mão: `versoes` é o que o servidor responde a cada pergunta. */
function montar(versoes: number[], extra: Partial<OpcoesDoVigia> = {}) {
  let relogio = 0;
  let aVista = true;
  const agendados: { ms: number; fazer: () => void; cancelado: boolean }[] = [];
  const eventos: string[] = [];
  let perguntas = 0;
  const vigia = criarVigiaDaVersao({
    lerVersao: async () => versoes[Math.min(perguntas++, versoes.length - 1)],
    releTudo: () => eventos.push('tudo'),
    releAnterioresA: (instante) => eventos.push(`antes de ${instante}`),
    agora: () => relogio,
    aVista: () => aVista,
    agendar: (fazer, ms) => {
      const a = { ms, fazer, cancelado: false };
      agendados.push(a);
      return () => void (a.cancelado = true);
    },
    ...extra,
  });
  const esperar = () => new Promise((r) => setTimeout(r, 0));
  /** Roda a próxima pergunta agendada (o relógio anda o intervalo dela). */
  async function proxima() {
    const a = agendados.filter((x) => !x.cancelado).at(-1)!;
    a.cancelado = true;
    relogio += a.ms;
    a.fazer();
    await esperar();
  }
  return {
    vigia,
    eventos,
    proxima,
    esperar,
    ultimoIntervalo: () => agendados.filter((x) => !x.cancelado).at(-1)?.ms,
    andar: (ms: number) => void (relogio += ms),
    esconder: (sim: boolean) => void (aVista = !sim),
    perguntas: () => perguntas,
  };
}

describe('vigia da versão', () => {
  it('a primeira resposta só guarda a versão; uma mudança de outra pessoa relê tudo', async () => {
    const t = montar([5, 5, 6]);
    t.vigia.conferir();
    await t.esperar();
    expect(t.eventos).toEqual([]);
    await t.proxima();
    expect(t.eventos).toEqual([]);
    await t.proxima();
    expect(t.eventos).toEqual(['tudo']);
  });

  it('a mudança feita só por esta tela relê só o que não foi lido depois da gravação', async () => {
    const t = montar([5, 6]);
    t.vigia.conferir();
    await t.esperar();
    t.andar(100);
    t.vigia.gravou(6); // a resposta da gravação chegou no instante 100
    await t.proxima();
    expect(t.eventos).toEqual(['antes de 100']);
  });

  it('se outra pessoa gravou junto (a versão pulou mais do que as gravações desta tela), relê tudo', async () => {
    const t = montar([5, 7]);
    t.vigia.conferir();
    await t.esperar();
    t.vigia.gravou(6);
    await t.proxima();
    expect(t.eventos).toEqual(['tudo']);
  });

  it('duas gravações desta tela seguidas: relê o que não foi lido depois da última', async () => {
    const t = montar([5, 7]);
    t.vigia.conferir();
    await t.esperar();
    t.andar(10);
    t.vigia.gravou(6);
    t.andar(10);
    t.vigia.gravou(7);
    await t.proxima();
    expect(t.eventos).toEqual(['antes de 20']);
  });

  it('a gravação que chega depois de a pergunta já ter visto a versão nova não engana o vigia (relê tudo, como antes)', async () => {
    const t = montar([5, 6, 6]);
    t.vigia.conferir();
    await t.esperar();
    await t.proxima(); // viu 6 antes da resposta da gravação
    expect(t.eventos).toEqual(['tudo']);
    t.vigia.gravou(6);
    await t.proxima();
    expect(t.eventos).toEqual(['tudo']);
  });

  it('pergunta a cada 4 s com alguém mexendo; parada há 1 minuto ou escondida, a cada 10 s; mexer volta para 4 s', async () => {
    const t = montar([5]);
    t.vigia.conferir();
    await t.esperar();
    expect(t.ultimoIntervalo()).toBe(INTERVALO_DA_VERSAO);
    // sem mudança e sem ninguém mexendo por 1 minuto
    while (t.ultimoIntervalo() === INTERVALO_DA_VERSAO) await t.proxima();
    expect(t.vigia.intervalo()).toBe(INTERVALO_PARADA);
    expect(t.perguntas()).toBeGreaterThanOrEqual(PARADA_DEPOIS / INTERVALO_DA_VERSAO);
    t.vigia.mexeu();
    expect(t.ultimoIntervalo()).toBe(INTERVALO_DA_VERSAO);
    t.esconder(true);
    await t.proxima();
    expect(t.ultimoIntervalo()).toBe(INTERVALO_PARADA);
  });

  it('uma mudança volta a perguntar a cada 4 s; sem conexão, continua tentando', async () => {
    let falhar = true;
    let n = 0;
    const t = montar([], {
      lerVersao: async () => {
        n++;
        if (falhar) throw new Error('sem rede');
        return n;
      },
    });
    t.vigia.conferir();
    await t.esperar();
    await t.proxima();
    expect(n).toBe(2);
    expect(t.eventos).toEqual([]);
    falhar = false;
    t.andar(PARADA_DEPOIS);
    await t.proxima();
    expect(t.ultimoIntervalo()).toBe(INTERVALO_PARADA);
    await t.proxima(); // a versão mudou: relê e volta para 4 s
    expect(t.eventos).toEqual(['tudo']);
    expect(t.ultimoIntervalo()).toBe(INTERVALO_DA_VERSAO);
  });

  it('parado, não pergunta mais', async () => {
    const t = montar([5]);
    t.vigia.conferir();
    await t.esperar();
    t.vigia.parar();
    expect(t.ultimoIntervalo()).toBeUndefined();
    t.vigia.conferir();
    await t.esperar();
    expect(t.perguntas()).toBe(1);
  });
});

describe('consulta lida depois da gravação', () => {
  it('só a que começou a ler depois e terminou bem (ou ainda está lendo) não precisa reler', () => {
    expect(lidaDepoisDe(100, {}, false)).toBe(false);
    expect(lidaDepoisDe(100, { inicio: 90, fimComSucesso: 120 }, false)).toBe(false); // começou antes da gravação
    expect(lidaDepoisDe(100, { inicio: 110, fimComSucesso: 130 }, false)).toBe(true);
    expect(lidaDepoisDe(100, { inicio: 110 }, true)).toBe(true); // ainda lendo, começou depois
    expect(lidaDepoisDe(100, { inicio: 110, fimComSucesso: 105 }, false)).toBe(false); // a leitura depois deu erro
  });
});
