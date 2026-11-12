/**
 * `npm run insumos`: registra no cadastro os insumos da planilha da dona (`dados-origem/insumos-da-planilha.json`) e
 * aplica os preços de base (`dados-origem/precos/*.json`), mostrando o relatório completo. Rode com o servidor
 * desligado (ele guarda os dados na memória enquanto está ligado); ao ligar, o servidor faz o mesmo sozinho.
 * Pode rodar quantas vezes for: não duplica, não mexe em saldo e nunca troca um preço digitado pela dona.
 *
 * Desde 12/11/2026 (decisão 6.7 da dona) vai para a biblioteca dos modelos (`dados/biblioteca`), não para a loja Regra 3.
 * Outra pasta de dados ou de origem: `npm run insumos -- --dados <pasta> --origem <pasta>`.
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { criarArmazenamento } from '../server/armazenamento';
import { semearInsumos, textoDoResultado } from '../server/semear-insumos';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const opcao = (nome: string, padrao: string) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return resolve(raiz, indice >= 0 && process.argv[indice + 1] ? process.argv[indice + 1] : padrao);
};

const resultado = await semearInsumos(criarArmazenamento(opcao('dados', 'dados/biblioteca')), opcao('origem', 'dados-origem'));
console.log(textoDoResultado(resultado));
