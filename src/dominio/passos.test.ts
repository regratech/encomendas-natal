import { describe, expect, it } from 'vitest';
import { comPassoMovido, comPassoNovo, comPassoTrocado, dividirPasso, passosLimpos, passosParaMostrar, semNumeroInicial, semOPasso, separarPassos, temPassosJuntos } from './passos';

describe('semNumeroInicial', () => {
  it('tira o número do começo do passo', () => {
    expect(semNumeroInicial('1. Cortar o tomate')).toBe('Cortar o tomate');
    expect(semNumeroInicial('2) Misturar')).toBe('Misturar');
    expect(semNumeroInicial('3 - Levar ao forno')).toBe('Levar ao forno');
    expect(semNumeroInicial('10) Assar')).toBe('Assar');
    expect(semNumeroInicial('10. Assar')).toBe('Assar');
    expect(semNumeroInicial('  2.  Leve para assar')).toBe('Leve para assar');
    expect(semNumeroInicial('1.Misturar os secos')).toBe('Misturar os secos');
    expect(semNumeroInicial('5 .Assar')).toBe('Assar');
    expect(semNumeroInicial('7. 5. Assar')).toBe('Assar');
  });
  it('não mexe em passos que começam com quantidade ou sem número', () => {
    expect(semNumeroInicial('Assar a 180')).toBe('Assar a 180');
    expect(semNumeroInicial('180 g de farinha')).toBe('180 g de farinha');
    expect(semNumeroInicial('1,5 kg de carne')).toBe('1,5 kg de carne');
    expect(semNumeroInicial('1.5 kg de carne')).toBe('1.5 kg de carne');
    expect(semNumeroInicial('3 - 5 minutos no forno')).toBe('3 - 5 minutos no forno');
  });
});

describe('um passo de cada vez', () => {
  const guardados = ['1. Assar a base', '', '2) Rechear', '3 - Cobrir'];

  it('os passos que aparecem: na ordem guardada, sem o número digitado, sem os vazios, com a posição guardada', () => {
    expect(passosParaMostrar(guardados)).toEqual([
      { indice: 0, texto: 'Assar a base' },
      { indice: 2, texto: 'Rechear' },
      { indice: 3, texto: 'Cobrir' },
    ]);
    expect(passosParaMostrar(['  ', '4.'])).toEqual([]);
  });

  it('trocar um passo muda só ele (sem o número digitado); os outros ficam como estavam guardados', () => {
    expect(comPassoTrocado(guardados, 2, '5. Rechear com creme ')).toEqual(['1. Assar a base', '', 'Rechear com creme', '3 - Cobrir']);
    expect(comPassoTrocado(guardados, 9, 'Nada')).toEqual(guardados);
  });

  it('remover um passo tira só ele', () => {
    expect(semOPasso(guardados, 2)).toEqual(['1. Assar a base', '', '3 - Cobrir']);
    expect(passosParaMostrar(semOPasso(guardados, 0)).map((p) => p.texto)).toEqual(['Rechear', 'Cobrir']);
  });

  it('subir e descer trocam com o passo vizinho que aparece; nas pontas nada muda', () => {
    expect(comPassoMovido(guardados, 2, -1)).toEqual(['2) Rechear', '', '1. Assar a base', '3 - Cobrir']);
    expect(comPassoMovido(guardados, 2, 1)).toEqual(['1. Assar a base', '', '3 - Cobrir', '2) Rechear']);
    expect(comPassoMovido(guardados, 0, -1)).toEqual(guardados);
    expect(comPassoMovido(guardados, 3, 1)).toEqual(guardados);
  });

  it('o passo novo entra no fim, sem o número digitado; vazio, nada muda', () => {
    expect(comPassoNovo(guardados, ' 4. Servir ')).toEqual([...guardados, 'Servir']);
    expect(comPassoNovo(guardados, '5.')).toEqual(guardados);
  });
});

/**
 * Os passos juntos num só (pedido da dona de 14/11/2026): algumas receitas guardaram vários passos numerados num passo
 * só ("1. Faça X. 2. Faça Y.", ou um por linha). Na tela, no editor e ao salvar, cada um vira um passo.
 */
describe('os passos juntos num só', () => {
  // o Panettone de Choco FV do Gastrôh: na ficha, o passo 3 trazia o 4 dentro (o "3. " já saiu ao subir)
  const DO_FV =
    'Quando as frutas descongelarem  e estiver fervendo, com ajuda de um fouet  mexer e  adicionar a mistura de pectina com o açúcar, deixar apurar.' +
    ' '.repeat(120) +
    '4. É possível deixar a geleia com as frutas inteiras ou bater no liquidificador metade ou todo o preparo. Levar para refrigerar.';

  it('o passo 3 do Panettone FV, com o "4." dentro, vira dois', () => {
    expect(dividirPasso(DO_FV)).toEqual([
      'Quando as frutas descongelarem  e estiver fervendo, com ajuda de um fouet  mexer e  adicionar a mistura de pectina com o açúcar, deixar apurar.',
      'É possível deixar a geleia com as frutas inteiras ou bater no liquidificador metade ou todo o preparo. Levar para refrigerar.',
    ]);
  });

  it('vários passos numerados na mesma linha', () => {
    expect(dividirPasso('1. Faça X. 2. Faça Y.')).toEqual(['Faça X.', 'Faça Y.']);
    expect(dividirPasso('1) Misture os secos 2) Junte os ovos 3) Asse por 40 minutos')).toEqual(['Misture os secos', 'Junte os ovos', 'Asse por 40 minutos']);
    // como nas fichas dos chocotones do Gastrôh, colados num texto só
    expect(
      dividirPasso(
        '1. Preparar o chocottone: Pegue o chocottone festtone e faça uma cavidade ou corte uma tampa na parte superior, reservando-a. 2. Rechear: Preencha a cavidade do chocottone com o brigadeiro ao leite cremoso. Recoloque a tampa do chocottone por cima. 3. Derreter a cobertura: Derreta o chocolate cobertura SICAO conforme as instruções da embalagem para a finalização. 4. Cobrir e decorar: Espalhe o chocolate derretido sobre o topo do chocottone e finalize polvilhando o granulado branco granulé Harald. Deixe secar antes de servir ou fatiar.',
      ),
    ).toEqual([
      'Preparar o chocottone: Pegue o chocottone festtone e faça uma cavidade ou corte uma tampa na parte superior, reservando-a.',
      'Rechear: Preencha a cavidade do chocottone com o brigadeiro ao leite cremoso. Recoloque a tampa do chocottone por cima.',
      'Derreter a cobertura: Derreta o chocolate cobertura SICAO conforme as instruções da embalagem para a finalização.',
      'Cobrir e decorar: Espalhe o chocolate derretido sobre o topo do chocottone e finalize polvilhando o granulado branco granulé Harald. Deixe secar antes de servir ou fatiar.',
    ]);
  });

  it('um passo por linha, com o número no começo de cada uma', () => {
    expect(
      dividirPasso(
        '1. Colocar o chocolate branco em um bowl e derreter no microondas. Em uma panela ferver o creme de leite fresco. \n2. Verter o creme de leite quente sobre o chocolate derretido, adicionar a pasta de pistache e mixar bem a ganache, para deixar bem homogênea. \r\n3. Cobrir a ganache com o filme plástico encostado na superfície. Levar para refrigerar por 24h.',
      ),
    ).toEqual([
      'Colocar o chocolate branco em um bowl e derreter no microondas. Em uma panela ferver o creme de leite fresco.',
      'Verter o creme de leite quente sobre o chocolate derretido, adicionar a pasta de pistache e mixar bem a ganache, para deixar bem homogênea.',
      'Cobrir a ganache com o filme plástico encostado na superfície. Levar para refrigerar por 24h.',
    ]);
  });

  it('não divide o que não é passo: quantidades, temperaturas, números no meio da frase, um passo só', () => {
    for (const passo of [
      'Asse a 180 graus por 40 minutos.',
      'Junte 1.5 kg de farinha e 2 ovos.',
      'Leve ao forno a 180. Depois desenforme.',
      'Use a forma nº 2. Unte bem.',
      'Bata por 3 - 5 minutos.',
      '2) Rechear',
      '7. 5. Assar',
      'Misture bem. 2 colheres de açúcar por cima.',
      'Linha um\nLinha dois sem número',
      // um "1." no meio abre uma lista dentro do passo (o Maxi bis dourado do Regra 3), não é o passo seguinte
      'Erros comuns para evitar: 1. Adicionar o pó cedo demais: se o chocolate estiver a 36°C ou mais, os cristais derretem.',
      'Passo a passo com mycryo 1. Derretimento: derreta o chocolate.',
    ])
      expect(dividirPasso(passo)).toEqual([passo]);
  });

  it('os números fora de ordem não dividem (só a sequência de passos)', () => {
    expect(dividirPasso('1. Misture. 3. Asse.')).toEqual(['1. Misture. 3. Asse.']);
    expect(dividirPasso('1. Misture. 2. Asse. 5. Sirva.')).toEqual(['Misture.', 'Asse. 5. Sirva.']);
  });

  it('a lista: só os passos juntos se dividem; os outros ficam exatamente como estavam guardados', () => {
    const guardados = ['1. Assar a base', '', 'Rechear. 3. Cobrir.', '4) Servir'];
    expect(separarPassos(guardados)).toEqual(['1. Assar a base', '', 'Rechear.', 'Cobrir.', '4) Servir']);
    expect(temPassosJuntos(guardados)).toBe(true);
    expect(temPassosJuntos(['1. Assar a base', '2) Rechear'])).toBe(false);
    expect(separarPassos(['Só um passo.'])).toEqual(['Só um passo.']);
  });

  it('na tela, no editor e ao guardar, cada passo junto vira um passo', () => {
    const guardados = ['Em uma panela, levar as frutas.', DO_FV, 'É possível deixar a geleia com as frutas inteiras. Levar para refrigerar.'];
    expect(passosParaMostrar(guardados).map((p) => p.texto)).toHaveLength(4);
    expect(passosParaMostrar(guardados).map((p) => p.indice)).toEqual([0, 1, 2, 3]);
    expect(passosLimpos(['1. A. 2. B.', '3) C'])).toEqual(['A.', 'B.', 'C']);
    // editar o passo 3 (o que estava dentro do passo junto) guarda a lista já dividida
    expect(comPassoTrocado(guardados, 2, 'Bater metade.')).toEqual([
      'Em uma panela, levar as frutas.',
      'Quando as frutas descongelarem  e estiver fervendo, com ajuda de um fouet  mexer e  adicionar a mistura de pectina com o açúcar, deixar apurar.',
      'Bater metade.',
      'É possível deixar a geleia com as frutas inteiras. Levar para refrigerar.',
    ]);
    expect(semOPasso(['1. A. 2. B.'], 1)).toEqual(['A.']);
    expect(comPassoMovido(['1. A. 2. B.'], 1, -1)).toEqual(['B.', 'A.']);
    expect(comPassoNovo(['1. A. 2. B.'], 'C')).toEqual(['A.', 'B.', 'C']);
    // o texto colado com vários passos vira vários
    expect(comPassoNovo([], '1. A. 2. B.')).toEqual(['A.', 'B.']);
    expect(comPassoTrocado(['X'], 0, '1. A. 2. B.')).toEqual(['A.', 'B.']);
  });
});
