// Liga cada linha de ingrediente ao preparo (bloco) da mesma receita que ela usa.
// Regra: 1º nome igual (normalizado); 2º preço da linha ≈ custo por kg do preparo (< 0,01); senão null.
// Idempotente: refaz as ligações do zero a cada execução.
import { readFileSync, writeFileSync } from 'node:fs';

const caminho = new URL('../src/dados/semente/receitas.json', import.meta.url);

const normalizarNome = (nome) =>
  nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const pesoDoPreparo = (b) => {
  const linha = b.resumo.find((l) => typeof l[1] === 'number');
  return linha ? linha[1] : b.ingredientes.reduce((s, i) => s + (i[1] ?? 0), 0);
};

// Exceções: linhas que NÃO devem ser ligadas a um preparo.
// decisão da dona em 06/10/2026: preço digitado na planilha
const SEM_LIGACAO = [{ receita: 'torta-mousse-de-alho-poro', bloco: 'Tuille de Gergelim', linha: 'Base liquida' }];
const semLigacao = (r, b, linha) =>
  SEM_LIGACAO.some((e) => e.receita === r.id && normalizarNome(e.bloco) === normalizarNome(b.nome) && normalizarNome(e.linha) === normalizarNome(linha[0]));

// Ligações forçadas: a linha usa este preparo mesmo com outro nome/preço (igual à fórmula da planilha).
// decisão da dona em 07/10/2026: igual à planilha (Beef Wellington, F8 = C34: o preço do mignon vem do Duxelles)
const FORCADAS = [
  { receita: 'beef-wellington', bloco: 'Montagem Beef Wellington', linha: 'mignon selado com mostarda dijon', preparo: 'Duxelles' },
];
const forcada = (r, b, linha) =>
  FORCADAS.find((e) => e.receita === r.id && normalizarNome(e.bloco) === normalizarNome(b.nome) && normalizarNome(e.linha) === normalizarNome(linha[0]));

// Custos digitados na planilha (a célula de custo não é conta): o sistema guarda o valor e não refaz a conta.
// decisão da dona em 07/10/2026: igual à planilha, inclusive todos os custos (Couscous hidratado, G35 = 3,03 digitado)
const CUSTO_DIGITADO = [{ receita: 'couscous-marroquino-fruta-seca', bloco: 'Couscous marroquino hidratado', linha: 'caldo de legumes artesanal' }];
const custoDigitado = (r, b, linha) =>
  CUSTO_DIGITADO.some((e) => e.receita === r.id && normalizarNome(e.bloco) === normalizarNome(b.nome) && normalizarNome(e.linha) === normalizarNome(linha[0]));

const receitas = JSON.parse(readFileSync(caminho, 'utf8'));
for (const e of [...FORCADAS, ...CUSTO_DIGITADO]) {
  const r = receitas.find((x) => x.id === e.receita);
  const b = r?.blocos.find((x) => normalizarNome(x.nome) === normalizarNome(e.bloco));
  if (!b?.ingredientes.some((l) => normalizarNome(l[0]) === normalizarNome(e.linha))) throw new Error(`Exceção sem linha: ${e.receita} / ${e.bloco} / ${e.linha}`);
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
    const digitados = b.ingredientes.map((linha) => custoDigitado(r, b, linha));
    if (digitados.some(Boolean)) b.custoDigitado = digitados;
    else delete b.custoDigitado;
    b.ligacoes = b.ingredientes.map((linha) => {
      if (semLigacao(r, b, linha)) return null;
      const f = forcada(r, b, linha);
      if (f) {
        const k = r.blocos.findIndex((x) => normalizarNome(x.nome) === normalizarNome(f.preparo));
        if (k < 0 || k === i) throw new Error(`Ligação forçada sem preparo: ${r.id} / ${f.preparo}`);
        criadas.push(`${r.id}: "${linha[0]}" (bloco "${b.nome}") -> "${r.blocos[k].nome}" (forçada)`);
        return k;
      }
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
