/**
 * O vigia da versão (análise de desempenho de 28/10/2026): a tela pergunta ao servidor o número que muda a cada
 * gravação (`GET /api/versao`) e, quando ele muda, as consultas são relidas. Antes, era a cada 4 s sempre (também com a
 * aba escondida) e qualquer mudança relia TUDO, inclusive logo depois de uma gravação desta mesma tela, que já tinha
 * relido o que mudou (a lista de quase dois mil insumos vinha duas vezes a cada "Salvar"). Agora:
 *
 * - com a tela à vista e alguém mexendo, pergunta a cada 4 s, como antes;
 * - sem mudança e sem ninguém mexendo há 1 minuto, ou com a aba escondida, a cada 10 s (a mesma frequência com que a
 *   lista de Pedidos se relia sozinha, também escondida, para o aviso de pedido novo); qualquer toque, tecla, volta à
 *   aba ou gravação volta para 4 s, e voltar à aba pergunta na hora;
 * - a mudança que veio só das gravações desta tela (o servidor devolve a versão nova junto com a gravação) não relê
 *   tudo: relê só as consultas que não foram lidas de novo depois da gravação. Se outra pessoa gravou no meio, relê
 *   tudo, como antes.
 */

/** Com a tela à vista e alguém mexendo. */
export const INTERVALO_DA_VERSAO = 4_000;
/** Sem ninguém mexendo há `PARADA_DEPOIS`, ou com a aba escondida. */
export const INTERVALO_PARADA = 10_000;
/** Quanto tempo sem mudança e sem ninguém mexendo até perguntar menos. */
export const PARADA_DEPOIS = 60_000;

export interface OpcoesDoVigia {
  lerVersao(): Promise<number>;
  /** Relê todas as consultas. */
  releTudo(): void;
  /** Relê as consultas que não foram lidas de novo desde `instante` (o relógio de `agora`). */
  releAnterioresA(instante: number): void;
  /** O relógio (ms); padrão: `performance.now()`. */
  agora?: () => number;
  /** A tela está à vista? Padrão: `document.visibilityState`. */
  aVista?: () => boolean;
  agendar?: (fazer: () => void, ms: number) => () => void;
}

export interface VigiaDaVersao {
  /** Pergunta agora (ao abrir, ao voltar para a aba). */
  conferir(): void;
  /** Esta tela gravou e o servidor respondeu com esta versão. */
  gravou(versao: number): void;
  /** Alguém mexeu na tela (toque, tecla): volta a perguntar a cada 4 s. */
  mexeu(): void;
  /** O intervalo até a próxima pergunta, pelo que se sabe agora. */
  intervalo(): number;
  parar(): void;
}

export function criarVigiaDaVersao(o: OpcoesDoVigia): VigiaDaVersao {
  const agora = o.agora ?? (() => performance.now());
  const aVista = o.aVista ?? (() => typeof document === 'undefined' || document.visibilityState !== 'hidden');
  const agendar =
    o.agendar ??
    ((fazer: () => void, ms: number) => {
      const t = setTimeout(fazer, ms);
      return () => clearTimeout(t);
    });
  let ultima: number | undefined;
  /** As versões que vieram das gravações desta tela, com o instante da resposta. */
  const proprias = new Map<number, number>();
  let ultimoMovimento = agora();
  let perguntando = false;
  let parado = false;
  let cancelar: (() => void) | undefined;
  let agendadoPara = 0;

  const intervalo = () => (!aVista() || agora() - ultimoMovimento >= PARADA_DEPOIS ? INTERVALO_PARADA : INTERVALO_DA_VERSAO);

  function agendarProxima(ms = intervalo()) {
    cancelar?.();
    if (parado) return;
    agendadoPara = agora() + ms;
    cancelar = agendar(conferir, ms);
  }

  function chegou(versao: number) {
    if (ultima === undefined || versao === ultima) {
      ultima = versao;
      return;
    }
    // só as gravações desta tela explicam o salto (cada gravação sobe a versão em um)?
    let todasProprias = versao > ultima;
    let instante = -Infinity;
    for (let v = ultima + 1; todasProprias && v <= versao; v++) {
      const quando = proprias.get(v);
      if (quando === undefined) todasProprias = false;
      else instante = Math.max(instante, quando);
    }
    if (todasProprias) o.releAnterioresA(instante);
    else o.releTudo();
    ultima = versao;
    for (const v of [...proprias.keys()]) if (v <= versao) proprias.delete(v);
    ultimoMovimento = agora(); // algo mudou: volta a perguntar a cada 4 s
  }

  function conferir() {
    if (parado || perguntando) return;
    perguntando = true;
    o.lerVersao()
      .then(chegou, () => undefined) // sem conexão agora: tenta de novo na próxima
      .finally(() => {
        perguntando = false;
        agendarProxima();
      });
  }

  return {
    conferir,
    gravou(versao) {
      if (ultima === undefined || versao > ultima) proprias.set(versao, agora());
      this.mexeu();
    },
    mexeu() {
      ultimoMovimento = agora();
      // estava esperando mais que 4 s: a próxima pergunta vem em no máximo 4 s
      if (!perguntando && !parado && agendadoPara - agora() > INTERVALO_DA_VERSAO && aVista()) agendarProxima(INTERVALO_DA_VERSAO);
    },
    intervalo,
    parar() {
      parado = true;
      cancelar?.();
    },
  };
}

/**
 * A consulta foi lida de novo depois de `instante` (a última leitura começou depois dele e terminou bem, ou ainda está
 * lendo)? Então já traz a gravação desta tela e não precisa reler. `leitura`: quando a última leitura começou e quando
 * a última leitura que deu certo terminou (o relógio de `agora`).
 */
export function lidaDepoisDe(instante: number, leitura: { inicio?: number; fimComSucesso?: number }, lendoAgora: boolean): boolean {
  if (leitura.inicio === undefined || leitura.inicio <= instante) return false;
  return lendoAgora || (leitura.fimComSucesso !== undefined && leitura.fimComSucesso >= leitura.inicio);
}
