// Extrai os produtos e as receitas da página antiga (legado/precificacao-original.html)
// para src/dados/semente/produtos.json e receitas.json. Uso: npm run semente
import { readFileSync, writeFileSync } from 'node:fs';

const html = readFileSync('legado/precificacao-original.html', 'utf8');
const linhas = html.split('\n');

function literal(prefixo) {
  const linha = linhas.find((l) => l.startsWith(prefixo));
  if (!linha) throw new Error(`Linha "${prefixo}" não encontrada no HTML.`);
  const texto = linha.slice(prefixo.length).trimEnd().replace(/;$/, '');
  return JSON.parse(texto);
}

const slug = (s) =>
  s
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const D = literal('const D=');
const RC = literal('const RC=');

const produtos = D.secs.flatMap((sec) =>
  sec.items.map((it) => ({
    id: slug(it.name),
    nome: it.name,
    categoria: sec.name,
    unidade: it.C,
    porPax: it.D,
    pesoUnitario: it.F,
    pesoReceita: it.I,
    custo: it.K,
    percentualVenda: it.M,
    embalagemId: 'embalagem-da-planilha',
    receitaId: slug(it.rec),
  })),
);

const receitas = RC.map((r) => ({
  id: slug(r.sheet),
  titulo: r.title,
  categoria: r.cat,
  blocos: r.blocks.map((b) => ({
    nome: b.name,
    meta: b.meta,
    ingredientes: b.ing,
    total: b.tot,
    resumo: b.res,
    passos: b.steps,
    observacoes: b.obs,
  })),
}));

writeFileSync('src/dados/semente/produtos.json', JSON.stringify(produtos, null, 2) + '\n');
writeFileSync('src/dados/semente/receitas.json', JSON.stringify(receitas, null, 2) + '\n');
console.log(`${produtos.length} produtos, ${receitas.length} receitas.`);
