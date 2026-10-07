// Liga cada linha de ingrediente ao preparo (bloco) da mesma receita que ela usa.
// Regra: 1º nome igual (normalizado); 2º preço da linha ≈ custo por kg do preparo (< 0,01); senão null.
// Idempotente: refaz as ligações do zero a cada execução.
import { readFileSync, writeFileSync } from 'node:fs';

const caminho = new URL('../src/dados/semente/receitas.json', import.meta.url);

const normalizarNome = (nome) =>
  nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const pesoDoPreparo = (b) => {
  const linha = b.resumo.find((l) => typeof l[1] === 'number');
  return linha ? linha[1] : b.ingredientes.reduce((s, i) => s + i[1], 0);
};

// Exceções: linhas que NÃO devem ser ligadas a um preparo.
// decisão da dona em 06/10/2026: preço digitado na planilha
const SEM_LIGACAO = [{ receita: 'torta-mousse-de-alho-poro', bloco: 'Tuille de Gergelim', linha: 'Base liquida' }];
const semLigacao = (r, b, linha) =>
  SEM_LIGACAO.some((e) => e.receita === r.id && normalizarNome(e.bloco) === normalizarNome(b.nome) && normalizarNome(e.linha) === normalizarNome(linha[0]));

// Correções de quantidade aplicadas antes de ligar. Idempotentes (valores absolutos).
// decisão da dona em 06/10/2026: quantidade em branco na planilha; 1000 g conforme o passo 2 da receita
const CORRECOES = [
  { receita: 'torta-de-camarao-25cm', bloco: 'Torta salgada de camarão', linha: 'recheio de camarão', qtdLiquida: 1000 },
];

const receitas = JSON.parse(readFileSync(caminho, 'utf8'));
for (const c of CORRECOES) {
  const r = receitas.find((x) => x.id === c.receita);
  const b = r?.blocos.find((x) => normalizarNome(x.nome) === normalizarNome(c.bloco));
  const linha = b?.ingredientes.find((l) => normalizarNome(l[0]) === normalizarNome(c.linha));
  if (!linha) throw new Error(`Correção sem linha: ${c.receita} / ${c.bloco} / ${c.linha}`);
  linha[1] = c.qtdLiquida;
  linha[4] = Math.round(c.qtdLiquida * linha[3] * 1e6) / 1e6; // qtd bruta = líquida × FC
  linha[6] = Math.round(((linha[4] * linha[5]) / 1000) * 1e4) / 1e4; // custo = bruta × preço/kg ÷ 1000
}
// Tira o número do começo de cada passo ("1. ", "2) ", "3 - "); só fica o número do círculo na tela. Idempotente.
// Mesma regra de src/dominio/passos.ts.
const NUMERO_INICIAL = /^(?:\s*\d+(?:\s*[.)](?!\d)|\s*[-–—:]\s+(?=[^\d\s])))+\s*/;
let passosLimpos = 0;
for (const r of receitas)
  for (const b of r.blocos) {
    b.passos = b.passos.map((p) => {
      const novo = p.replace(NUMERO_INICIAL, '').trim();
      if (novo !== p) passosLimpos++;
      return novo;
    });
  }
const criadas = [];

for (const r of receitas) {
  const custoPorKg = r.blocos.map((b) => {
    const peso = pesoDoPreparo(b);
    return peso ? (b.total / peso) * 1000 : 0;
  });
  for (const [i, b] of r.blocos.entries()) {
    b.ligacoes = b.ingredientes.map((linha) => {
      if (semLigacao(r, b, linha)) return null;
      const outros = r.blocos.map((_, k) => k).filter((k) => k !== i);
      let alvo = outros.find((k) => normalizarNome(r.blocos[k].nome) === normalizarNome(linha[0]));
      if (alvo === undefined) alvo = outros.find((k) => Math.abs(custoPorKg[k] - linha[5]) < 0.01);
      if (alvo === undefined) return null;
      criadas.push(`${r.id}: "${linha[0]}" (bloco "${b.nome}") -> "${r.blocos[alvo].nome}"`);
      return alvo;
    });
  }
}

writeFileSync(caminho, JSON.stringify(receitas, null, 2) + '\n');
console.log(criadas.join('\n'));
console.log(`${criadas.length} ligações`);
console.log(`${passosLimpos} passos sem número no começo`);
