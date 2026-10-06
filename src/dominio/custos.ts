import type { BlocoDaReceita, Produto, Receita } from './produtos';

export type TabelaDePrecos = Record<string, number>; // nome normalizado → preço/kg (ou L)

export function normalizarNome(nome: string): string {
  return nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export interface LinhaCalculada {
  nome: string;
  qtdLiquida: number;
  unidade: string;
  fc: number;
  qtdBruta: number;
  precoKg: number;
  custo: number;
  preparo: number | null;
}

export interface PreparoCalculado {
  nome: string;
  linhas: LinhaCalculada[];
  total: number;
  peso: number;
  custoPorKg: number;
}

export function pesoDoPreparo(b: BlocoDaReceita): number {
  const linha = b.resumo.find((l) => typeof l[1] === 'number');
  return linha ? (linha[1] as number) : b.ingredientes.reduce((s, i) => s + i[1], 0);
}

export function calcularReceita(r: Receita, precos: TabelaDePrecos): PreparoCalculado[] {
  const feitos = new Map<number, PreparoCalculado>();

  const calcular = (i: number, emCurso: Set<number>): PreparoCalculado => {
    const pronto = feitos.get(i);
    if (pronto) return pronto;
    const b = r.blocos[i];
    const caminho = new Set(emCurso).add(i);
    const linhas = b.ingredientes.map((l, j): LinhaCalculada => {
      const alvo = b.ligacoes?.[j] ?? null;
      const ligado = alvo !== null && alvo !== i && r.blocos[alvo] !== undefined && !caminho.has(alvo);
      const precoKg = ligado ? calcular(alvo, caminho).custoPorKg : (precos[normalizarNome(l[0])] ?? l[5]);
      return {
        nome: l[0],
        qtdLiquida: l[1],
        unidade: l[2],
        fc: l[3],
        qtdBruta: l[4],
        precoKg,
        custo: (l[4] * precoKg) / 1000,
        preparo: ligado ? alvo : null,
      };
    });
    const total = linhas.reduce((s, l) => s + l.custo, 0);
    const peso = pesoDoPreparo(b);
    const calculado = { nome: b.nome, linhas, total, peso, custoPorKg: peso ? (total / peso) * 1000 : 0 };
    // Só guarda quando não há ciclo em curso, para o resultado não depender da ordem de cálculo.
    if (emCurso.size === 0) feitos.set(i, calculado);
    return calculado;
  };

  return r.blocos.map((_, i) => calcular(i, new Set()));
}

export function custoDoProduto(p: Produto, r: Receita | undefined, precos: TabelaDePrecos): number {
  if (r && p.pesoReceita > 0) return (calcularReceita(r, precos)[0].custoPorKg * p.pesoReceita) / 1000;
  return p.custo;
}

export function precoPeloCusto(custo: number, qtdBruta: number): number {
  return qtdBruta ? (custo / qtdBruta) * 1000 : 0;
}
