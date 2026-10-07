/** A hora "de agora" das telas; os testes trocam `relogio.agora` para fixar o dia. */
export const relogio = {
  agora: (): Date => new Date(),
};
