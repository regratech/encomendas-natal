# Receitas editáveis, custo ligado e produto em tabela — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Receitas com preço/kg e custo editáveis (tabela única de preços), passo a passo escrito no ADM, custo do produto ligado à receita, produto aberto em tabela com as colunas da planilha e embalagens aplicáveis a produtos existentes.

**Architecture:** Conta pura nova em `src/dominio/custos.ts` (calcula cada preparo, seguindo as ligações entre preparos, e o custo do produto). Repositórios ganham `receitas.salvar` e `precos`. `useProdutos` passa a devolver produtos com `custo` calculado pela receita, então loja, sacola, pedidos e ADM mudam juntos.

**Tech Stack:** o mesmo do app (React 18, TS, Vite, Tailwind, react-query, Vitest + Testing Library).

Spec: `docs/superpowers/specs/2026-10-06-receitas-editaveis-e-tabela-do-produto-design.md`.

## Global Constraints

- Projeto `C:/Users/regra/Downloads/encomendas-natal`, branch `etapa-receitas-e-tabela`. Nunca mexer em `C:/Users/regra/Downloads/gerador-cardapios`.
- Tudo em português (telas, nomes, comentários). Textos curtos. Visual do Gerador (classes `.cartao`, `.campo-caixa`, `.sobretitulo`, `.numeros`; cores primary/accent/muted; `font-titulo`).
- O cliente nunca vê custo, margem, %, embalagem, preço/kg.
- No produto, os únicos campos de preço editáveis continuam: **% de venda**, **Por pax**, **Peso unitário** (+ escolha da embalagem). O custo do produto NÃO é editável no produto: vem da receita.
- Embalagem somada depois da margem: valor total unitário = custo ÷ (1 − % de venda/100) + valor da embalagem (sem embalagem = 0).
- Preço de ingrediente editado vale para todas as linhas com o mesmo nome normalizado (sem acento, minúsculas, espaços únicos). Linha nunca editada usa o preço da planilha daquela linha.
- Dinheiro com `formatarReais`; números pt-BR.
- Commits em português `feat(area): …`/`fix(area): …`, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `npm test` e `npm run tipos` verdes antes de cada commit.

---

### Task 1: Ligações entre preparos e a conta das receitas

**Files:**
- Create: `scripts/ligar-preparos.mjs`, `src/dominio/custos.ts`, `src/dominio/custos.test.ts`
- Modify: `src/dominio/produtos.ts` (campo `ligacoes`), `src/dados/semente/receitas.json` (gerado), `package.json` (script `"ligar": "node scripts/ligar-preparos.mjs"`)

**Interfaces:**
- Produces:

```ts
// produtos.ts — BlocoDaReceita ganha:
ligacoes: (number | null)[]; // por ingrediente: índice do preparo (bloco) da mesma receita que esta linha usa, ou null

// custos.ts
export type TabelaDePrecos = Record<string, number>; // nome normalizado → preço/kg (ou L)
export function normalizarNome(nome: string): string;
export interface LinhaCalculada { nome: string; qtdLiquida: number; unidade: string; fc: number; qtdBruta: number; precoKg: number; custo: number; preparo: number | null }
export interface PreparoCalculado { nome: string; linhas: LinhaCalculada[]; total: number; peso: number; custoPorKg: number }
export function pesoDoPreparo(b: BlocoDaReceita): number;
//  1º item de `resumo` cuja posição [1] é número (ex.: ['Custo total receita', 1800, 31.381] → 1800);
//  sem isso: soma das qtd líquidas.
export function calcularReceita(r: Receita, precos: TabelaDePrecos): PreparoCalculado[];
//  por linha: preparo = b.ligacoes[j] (ignora se for o próprio bloco ou se formar ciclo);
//  precoKg = preparo !== null ? calculado[preparo].custoPorKg : (precos[normalizarNome(nome)] ?? linha[5]);
//  qtdBruta = linha[4]; custo = qtdBruta × precoKg ÷ 1000; total = soma; custoPorKg = peso ? total ÷ peso × 1000 : 0.
export function custoDoProduto(p: Produto, r: Receita | undefined, precos: TabelaDePrecos): number;
//  r e peso > 0 → calcularReceita(r, precos)[0].custoPorKg × p.pesoReceita ÷ 1000; senão p.custo.
export function precoPeloCusto(custo: number, qtdBruta: number): number; // custo ÷ qtdBruta × 1000 (0 se qtdBruta 0)
```

- [ ] **Step 1: Script de ligações.** `scripts/ligar-preparos.mjs` lê `src/dados/semente/receitas.json` e grava de volta com `ligacoes` em cada bloco. Para cada linha de ingrediente do bloco i: (1) índice de outro bloco cujo `normalizarNome(nome)` é igual ao da linha; senão (2) índice de outro bloco cujo `total ÷ peso × 1000` (peso pela regra de `pesoDoPreparo`) difere do preço da linha (`linha[5]`) em menos de 0,01; senão `null`. Rodar `npm run ligar`.
- [ ] **Step 2: Testes (falham)** em `custos.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/dados/semente';
import { arredondar } from './dinheiro';
import { calcularReceita, custoDoProduto, normalizarNome, precoPeloCusto } from './custos';

const receita = (id: string) => RECEITAS.find((r) => r.id === id)!;
const produto = (nome: string) => PRODUTOS_DA_PLANILHA.find((p) => p.nome === nome)!;
const nomeDaLigacao = (id: string, linha: string) => {
  const r = receita(id);
  for (const b of r.blocos) {
    const j = b.ingredientes.findIndex((i) => normalizarNome(i[0]) === normalizarNome(linha));
    if (j >= 0) return b.ligacoes[j] === null ? null : r.blocos[b.ligacoes[j]!].nome;
  }
  throw new Error('linha não encontrada');
};

describe('ligações entre preparos', () => {
  it('liga pelo nome e, sem nome igual, pelo preço', () => {
    expect(nomeDaLigacao('torta-de-limao-e-merengue', 'Base doce assada 25cm')).toBe('Base doce assada 25cm');
    expect(nomeDaLigacao('cheesecake-assada-frutas-vermel', 'base doce  - assar')).toBe('Sablé - Massa doce');
    expect(nomeDaLigacao('beef-wellington', 'mignon selado com mostarda dijon')).toBe('Mignon selado com mostarda dijon');
    expect(nomeDaLigacao('torta-de-limao-e-merengue', 'Farinha de trigo')).toBeNull();
  });
});

describe('conta da receita', () => {
  it('sem preços editados, a Torta de Limão dá o total da planilha', () => {
    const [principal] = calcularReceita(receita('torta-de-limao-e-merengue'), {});
    expect(arredondar(principal.total)).toBe(31.38);
    expect(principal.peso).toBe(1800);
  });
  it('mudar a manteiga muda a base e a torta', () => {
    const [principal] = calcularReceita(receita('torta-de-limao-e-merengue'), { 'manteiga sem sal': 60 });
    expect(arredondar(principal.total)).toBe(32.38); // base: 100 g × R$ 10/kg a mais = + R$ 1,00
  });
  it('custo do produto = custo por kg da receita × peso da receita', () => {
    expect(arredondar(custoDoProduto(produto('Torta de Limão com Merengue Tostado - 20cm'), receita('torta-de-limao-e-merengue'), {}))).toBe(18.31);
  });
  it('sem receita, usa o custo da planilha', () => {
    expect(custoDoProduto({ ...produto('Beef Wellington'), receitaId: undefined }, undefined, {})).toBe(261.11);
  });
  it('preço pelo custo', () => {
    expect(precoPeloCusto(5, 100)).toBe(50);
  });
});
```

- [ ] **Step 3:** implementar `custos.ts` e o campo `ligacoes`. Rodar os testes → PASS. `npm test` + `npm run tipos`.
- [ ] **Step 4: Commit** `feat(receitas): ligações entre preparos e a conta das receitas pela tabela de preços`.

---

### Task 2: Preços e receitas guardados; custo do produto vem da receita

**Files:**
- Modify: `src/dados/repositorios.ts`, `src/dados/repositorios.test.ts`, `src/dados/consultas.ts`, testes que esperam preços da planilha
- Test: `src/dados/repositorios.test.ts`, `src/cliente/loja.test.tsx`

**Interfaces:**
- Produces:

```ts
// Repositorios
receitas: { listar(): Promise<Receita[]>; salvar(r: Receita): Promise<void> }; // chave 'encomendas:receitas', padrão RECEITAS
precos: { obter(): Promise<TabelaDePrecos>; definir(nome: string, precoKg: number): Promise<void> }; // chave 'encomendas:precos-ingredientes', padrão {}; guarda por normalizarNome(nome)
// consultas.ts
useProdutos(); // queryKey ['produtos']; queryFn lê produtos, receitas e precos e devolve cada produto com custo = custoDoProduto(p, receitaDoProduto, precos)
usePrecos();   // queryKey ['precos']
// quem salva receitas ou preços invalida ['receitas'], ['precos'] e ['produtos']
```

- [ ] **Step 1: Testes (falham):** repositório guarda e devolve uma receita editada (passos) e a tabela de preços (`definir('Manteiga  sem SAL', 60)` → `obter()` tem `'manteiga sem sal': 60`). Na loja: a Torta de Limão mostra o valor unitário calculado pela receita (custo 18,306… → `(18.3062 ÷ 0.2) + 10` = R$ 101,53); depois de `precos.definir('Manteiga sem sal', 60)` (via repositório, antes de renderizar) a loja mostra o novo valor (custo 32,381 ÷ 1800 × 1050 = 18,889 → R$ 104,44).
- [ ] **Step 2:** implementar. Os testes antigos que esperam preços da planilha (ex.: R$ 164,40 da Torta de Alho Poró, R$ 328,80, totais de pedidos) passam a usar os valores calculados pela receita: recalcular os números esperados com `calcularReceita`/`custoDoProduto` (não enfraquecer as asserções; trocar só os números). `src/dominio/precificacao.test.ts` continua igual (testa a conta da planilha com o custo K).
- [ ] **Step 3:** `npm test` + `npm run tipos`. **Commit** `feat(custos): custo do produto passa a vir da receita; preços de ingredientes e receitas guardados`.

---

### Task 3: Receitas mais bonitas e editáveis (ADM)

**Files:**
- Modify: `src/adm/receitas.tsx`, `src/adm/receita.tsx`, `src/adm/receitas.test.tsx`

**Interfaces:**
- Consumes: `useReceitas`, `usePrecos`, `calcularReceita`, `precoPeloCusto`, `repositorios.receitas.salvar`, `repositorios.precos.definir`, `formatarReais`.

Tela:
- **Lista:** busca + categorias (como hoje). Cartões em grade (`sm:grid-cols-2`): nome (`font-titulo font-semibold`), categoria (`sobretitulo`), "N preparos" e o custo total da receita (`numeros`, calculado). Visual limpo, sem textos longos.
- **Receita — topo:** voltar; título; categoria; uma faixa (`cartao p-5`) com três números: Rendimento (g), Custo total, Custo por kg (do preparo principal, calculados). Abaixo, a escala em pílulas ½× · 1× · 2× · 3× com o rótulo "Escala" e a dica curta abaixo: "Multiplica quantidades e custos para produzir mais. Não muda preços." Imprimir continua.
- **Cada preparo** (`cartao`, `print:break-inside-avoid` só nos pequenos): título; etiquetas (pílulas `bg-muted`) para Produção, Validade, Descongelamento, Regeneração preenchidas; tabela de ingredientes (Ingrediente · Qtd líquida · Un. · FC · Qtd bruta · Preço/kg · Custo), rolagem lateral no celular, linhas com zebra suave, total do preparo em destaque e "Custo por kg".
- **Edição (só na escala 1×):** Preço/kg e Custo são campos numéricos discretos na tabela (`.campo-caixa` compacto, `inputMode="decimal"`, aceita vírgula). Ao sair do campo, se válido (≥ 0) e mudou: Preço/kg → `precos.definir(nome, valor)`; Custo → `precos.definir(nome, precoPeloCusto(valor, qtdBruta))`. Mostra "Salvo" discreto. Linhas ligadas a outro preparo: valores só de leitura e, abaixo do nome, "do preparo <nome>" (`text-[12px] text-muted-foreground`). Fora da escala 1×: tudo só leitura e uma linha "Para editar, volte à escala 1×.".
- **Passo a passo:** lista numerada (números em círculos ocre pequenos). Vazio: "Passo a passo ainda não cadastrado." Botão ghost **Editar passos** abre um `textarea` (um passo por linha) com **Salvar** / **Cancelar**; salvar grava `receitas.salvar` com os `passos` do bloco (linhas vazias descartadas).
- Observações abaixo, discretas, se houver.
- Resumo antigo do preparo deixa de aparecer (os números recalculados já estão na tabela e no topo).

- [ ] **Step 1: Testes (falham)** em `receitas.test.tsx` (ADM logado): (a) a lista mostra o custo total da Torta de Limão "R$ 31,38"; (b) na Torta de Limão aparece "Passo a passo ainda não cadastrado."; editar passos ("Assar a base\nRechear") e salvar mostra "1" "Assar a base" e grava no repositório; (c) mudar Preço/kg de "Manteiga sem sal" para 60 grava `precos` e o custo total do topo passa a "R$ 32,38"; (d) mudar o Custo de uma linha recalcula o preço/kg gravado; (e) a linha "Base doce assada 25cm" mostra "do preparo Base doce assada 25cm" e não tem campo editável; (f) em 2× não há campos editáveis.
- [ ] **Step 2:** implementar. **Step 3:** `npm test` + `npm run tipos`. **Commit** `feat(receitas): receitas mais bonitas, preço/kg e custo editáveis e passo a passo escrito no ADM`.

---

### Task 4: Produto em tabela; embalagem aplicada a produtos

**Files:**
- Modify: `src/adm/produto-adm.tsx`, `src/adm/produtos.test.tsx`, `src/adm/formulario-embalagem.tsx`, `src/adm/embalagens.tsx`, `src/adm/embalagens.test.tsx`

**Interfaces:**
- Consumes: `useProdutos` (custo já calculado), `useEmbalagens`, `precoSemEmbalagem`, `valorUnitario`, `valorPorPessoa`, `rendimentoEmPessoas`, `PAX_BASE_DA_PLANILHA`, `repositorios.produtos.salvar`.

Produto (substitui os blocos Precificação/Simulação; mantém validações e salvamento ao sair do campo):
- Topo: voltar, nome, categoria; campo **PAX** (padrão 10, inteiro ≥ 1).
- Tabela `<table>` de duas colunas (Coluna da planilha · Valor), com três grupos (linha de grupo em `sobretitulo`): **Quantidades** — UND; Por pax ✎; Qtde total (= PAX × Por pax); Peso unitário ✎ (g); Total (= Qtde total × Peso unitário, g); FC (1); Peso da receita (g); Rendimento por pessoas (1 casa). **Custo e margem** — Custo (R$, da receita, com a etiqueta "da receita"); Mark up (= custo sem embalagem ÷ custo, 2 casas); % de venda ✎; Lucro por item (= custo sem embalagem − custo). **Venda** — Custo sem embalagem (= custo ÷ (1 − %)); Valor embalagem (select: embalagens + "Sem embalagem"; + Cadastrar nova embalagem continua); Valor total unitário; Valor por pessoa (PAX 10, rótulo "(PAX 10)"); Valor sugerido de venda (= valor total unitário × Por pax).
- Campos editáveis só nas três linhas ✎ e na embalagem; o resto é texto. A região "Precificação" deixa de existir; o teste de "só três campos" passa a verificar a tabela: exatamente 3 spinbuttons dentro da tabela (o PAX fica fora dela).
- "Sem embalagem" grava `embalagemId: ''`.

Embalagens:
- `FormularioEmbalagem` ganha a seção "Usar nos produtos": caixas de marcar com todos os produtos (agrupados por categoria, compactos), marcadas as que usam esta embalagem. Ao salvar: produtos marcados recebem `embalagemId` desta embalagem; produtos que usavam esta e foram desmarcados ficam com `''`. Invalida ['produtos'] e ['embalagens'].

- [ ] **Step 1: Testes (falham):** tabela mostra "Valor sugerido de venda" e "Custo" com a etiqueta "da receita"; exatamente 3 spinbuttons na tabela; PAX 50 → "Qtde total" 50 e "Total" 3500 g (Alho Poró); escolher "Sem embalagem" grava `embalagemId: ''` e o valor total unitário cai R$ 10,00; em Embalagens, cadastrar "Caixa kraft" R$ 12 marcando "Torta Mousse de Alho Poró" → o produto passa a usar a caixa e seu valor unitário sobe R$ 2,00 em relação à embalagem da planilha.
- [ ] **Step 2:** implementar. **Step 3:** `npm test` + `npm run tipos`. **Commit** `feat(adm): produto em tabela como a planilha e embalagem aplicada a produtos existentes`.

---

### Task 5: Revisão e verificação no navegador

- [ ] `npm test`, `npm run tipos`, `npm run build` verdes.
- [ ] No navegador (porta 4330, celular e desktop): editar preço de um ingrediente numa receita e ver o preço do produto mudar na loja; escrever passos na Torta de Limão; abrir um produto em tabela; aplicar uma embalagem a um produto pelo cadastro da embalagem. Console sem erros.
