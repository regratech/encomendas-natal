# Encomendas de Natal — Cliente e ADM — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar a página única de precificação por um app React com área do Cliente (loja de encomendas com conta, sacola, PIX e comprovante) e área ADM (pedidos, produtos com 3 campos de preço, embalagens, receitas, pagamento), com a identidade visual do Gerador de Cardápio e sem banco de dados.

**Architecture:** SPA Vite + React. Regras puras em `src/dominio` (sem React, testadas no Node). Dados no navegador por trás de `src/dados/repositorios.ts` (interface assíncrona; implementação localStorage, trocável por API). Telas do cliente em `src/cliente`, do ADM em `src/adm`, sessão em `src/autenticacao`. Componentes visuais copiados do Gerador em `src/componentes`.

**Tech Stack:** React 18.3, TypeScript ~5.8, Vite 5.4, Tailwind 3.4 + tailwindcss-animate, class-variance-authority, clsx, tailwind-merge, lucide-react 0.462, react-router-dom 6.30, @tanstack/react-query 5, @radix-ui/react-dialog + react-slot, Vitest 3 + Testing Library + jsdom.

Spec: `docs/superpowers/specs/2026-10-06-encomendas-cliente-e-adm-design.md` (ler antes de qualquer tarefa).

## Global Constraints

- Projeto em `C:/Users/regra/Downloads/encomendas-natal` (repositório git próprio, branch `main`). O Gerador (`C:/Users/regra/Downloads/gerador-cardapios`) é só referência: **nunca alterar arquivos dele**, exceto `.claude/launch.json` na Tarefa 1.
- Todo texto de tela, nome de arquivo, função e comentário em **português** (como no Gerador). Textos curtos; nada de parágrafos explicativos na tela.
- Nunca mostrar ao cliente: custo, margem, % de venda, lucro, custo por pax, valor de embalagem, preço sem embalagem.
- No ADM, os **únicos campos editáveis de preço** de um produto são: **% de venda**, **Por pax**, **Peso unitário**. Embalagem é escolhida numa lista (não é campo de preço).
- Regras ainda não passadas pela dona ficam marcadas no código com o comentário `// REGRA PENDENTE: <o que falta>` e, no ADM, com o aviso curto "Regra a conectar". Não inventar regra.
- Nenhuma situação vira "pago/confirmado" sozinha. Só o envio de comprovante muda a situação do pagamento automaticamente (para "Comprovante enviado").
- Visual: tokens, fontes e componentes do Gerador (ver Tarefa 1). Destaque ocre só na ação principal, no escolhido e no total.
- Cliente pensado primeiro para celular (360 px de largura sem rolagem lateral); funciona em tablet e desktop.
- Dinheiro sempre `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`; valores de item arredondados a centavos antes de somar.
- Porta do app: **4330**.
- Commits: mensagem em português no estilo `feat(area): …`, terminando com a linha `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Testes: `npm test` (Vitest, dois projetos: `nucleo` = `src/**/*.test.ts` em Node; `telas` = `src/**/*.test.tsx` em jsdom).

## Mapa de arquivos

```
encomendas-natal/
  package.json, tsconfig.json, vite.config.ts, vitest.config.ts, tailwind.config.ts, postcss.config.js, index.html
  testes/preparar-telas.ts
  scripts/extrair-semente.mjs            lê legado/precificacao-original.html → src/dados/semente/*.json
  legado/precificacao-original.html      página antiga (só referência)
  src/
    main.tsx, app.tsx (rotas), index.css
    lib/utils.ts                          cn()
    assets/fontes/                        Archivo + Inter (woff2) + fontes.css
    componentes/
      ui/button.tsx, ui/input.tsx, ui/label.tsx, ui/dialog.tsx      (copiados do Gerador)
      pagina.tsx (Cabecalho, Alerta, Carregando)                     (copiado)
      trilha-de-passos.tsx                                           (copiado)
      abas.tsx                                                       (copiado de features/proposta/abas.tsx)
      topo.tsx                    Topo da loja e do ADM (selo "Administração")
      campo.tsx                   Rótulo + Input + mensagem de erro
      seletor-de-quantidade.tsx   − número +
      selo-de-situacao.tsx        selo colorido das situações
    dominio/
      dinheiro.ts                 formatarReais, arredondar
      produtos.ts                 tipos Produto, Embalagem
      precificacao.ts             contas da planilha
      pedidos.ts                  tipos, situações, itens, totais, comprovante
      pagamentos.ts               formas de pagamento, WhatsApp
      contas.ts                   dados pessoais, endereço, máscaras, validações
    dados/
      semente/produtos.json, semente/receitas.json, semente/acesso-adm.ts, semente/index.ts
      repositorios.ts             interface Repositorios + criarRepositoriosLocais(storage)
      contexto.tsx                ProvedorDeDados + useRepositorios()
    autenticacao/
      senha.ts                    resumoDaSenha (SHA-256)
      sessao.tsx                  ProvedorDeSessao, useSessaoCliente, useSessaoAdm
    cliente/
      entrar.tsx, criar-conta.tsx, recuperar-senha.tsx, area-de-acesso.tsx
      loja.tsx, cartao-do-produto.tsx, sacola.tsx (store + barra + painel)
      finalizar.tsx, passo-dados.tsx, passo-endereco.tsx, passo-pagamento.tsx
      pagamento-pix.tsx, outra-forma.tsx, enviar-comprovante.tsx
      confirmacao.tsx, meus-pedidos.tsx, pedido-do-cliente.tsx
    adm/
      entrar-adm.tsx, painel.tsx (abas)
      pedidos.tsx, pedido-adm.tsx
      produtos.tsx, produto-adm.tsx
      embalagens.tsx, formulario-embalagem.tsx
      receitas.tsx, receita.tsx
      pagamento-adm.tsx
```

---

### Task 1: Base do app com a identidade do Gerador

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `tailwind.config.ts`, `postcss.config.js`, `index.html`, `testes/preparar-telas.ts`, `src/main.tsx`, `src/app.tsx`, `src/index.css`, `src/lib/utils.ts`, `src/assets/fontes/*`, `src/componentes/ui/{button,input,label,dialog}.tsx`, `src/componentes/{pagina,trilha-de-passos,abas,topo}.tsx`
- Delete: `servidor.js`
- Modify: `C:/Users/regra/Downloads/gerador-cardapios/.claude/launch.json` (entrada `encomendas-natal`)
- Test: `src/app.test.tsx`

**Interfaces:**
- Produces: `cn()` em `@/lib/utils`; `Button` (variants default/outline/secondary/ghost/destructive/link; sizes default/sm/lg/icon); `Input`; `Label`; `Dialog*`; `Cabecalho`, `Alerta`, `Carregando`; `TrilhaDePassos({rotulo, passos, atual, aoEscolher})`; `Abas` (mesma API do Gerador); `Topo({ area: 'cliente' | 'adm', direita?: ReactNode })`; rotas `/` e `/adm/*` em `app.tsx`.

- [ ] **Step 1: package.json**

```json
{
  "name": "encomendas-natal",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite --port 4330 --strictPort",
    "build": "tsc --noEmit && vite build",
    "test": "vitest run",
    "tipos": "tsc --noEmit",
    "semente": "node scripts/extrair-semente.mjs"
  },
  "dependencies": {
    "@radix-ui/react-dialog": "^1.1.23",
    "@radix-ui/react-slot": "^1.3.3",
    "@tanstack/react-query": "^5.103.2",
    "class-variance-authority": "^0.7.1",
    "clsx": "^2.1.1",
    "lucide-react": "^0.462.0",
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "react-router-dom": "^6.30.6",
    "tailwind-merge": "^2.6.1"
  },
  "devDependencies": {
    "@testing-library/dom": "^10.4.2",
    "@testing-library/jest-dom": "^6.9.1",
    "@testing-library/react": "^16.3.3",
    "@testing-library/user-event": "^14.6.7",
    "@types/node": "^22.20.3",
    "@types/react": "^18.3.31",
    "@types/react-dom": "^18.3.7",
    "@vitejs/plugin-react": "^4.7.0",
    "autoprefixer": "^10.6.1",
    "jsdom": "^26.1.0",
    "postcss": "^8.5.28",
    "tailwindcss": "^3.4.19",
    "tailwindcss-animate": "^1.0.7",
    "typescript": "~5.8",
    "vite": "^5.4.21",
    "vitest": "^3.2.7"
  }
}
```

Run: `npm install` (dentro de `encomendas-natal`).

- [ ] **Step 2: Configurações copiadas do Gerador**

- `tailwind.config.ts`, `postcss.config.js`: cópia exata dos do Gerador.
- `tsconfig.json`: cópia do Gerador com `"include": ["src", "scripts", "testes", "vite.config.ts", "vitest.config.ts"]`.
- `vitest.config.ts`: cópia do Gerador com `include` do projeto `nucleo` = `['src/**/*.test.ts']`.
- `testes/preparar-telas.ts`: cópia exata do Gerador, mais `afterEach(() => localStorage.clear())`.
- `vite.config.ts`:

```ts
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
});
```

- `src/index.css`: do Gerador, copiar **só** as diretivas `@tailwind`, o bloco `@layer base` inteiro (tokens claros e escuros, body, h1–h3, ::selection, :focus-visible, reduced-motion) e, de `@layer components`, apenas `.campo-caixa`, `.cartao`, `.sobretitulo`, `.campo-caixa[aria-invalid='true']`, `.numeros`. Primeira linha: `@import './assets/fontes/fontes.css';`
- `src/assets/fontes/`: copiar `archivo-normal-500-700-latin.woff2`, `archivo-normal-500-700-latin-ext.woff2`, `inter-normal-400-600-latin.woff2`, `inter-normal-400-600-latin-ext.woff2`, `OFL.txt`, e de `fontes.css` só os `@font-face` de Archivo e Inter.
- `src/lib/utils.ts`: cópia do Gerador.
- `src/componentes/ui/{button,input,label,dialog}.tsx`, `src/componentes/pagina.tsx`, `src/componentes/trilha-de-passos.tsx`: cópias do Gerador (`src/components/...`), ajustando imports para `@/componentes/...`. `src/componentes/abas.tsx`: cópia de `gerador-cardapios/src/features/proposta/abas.tsx`.
- `index.html`: `lang="pt-BR"`, `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`, `<title>Encomendas de Natal · Regra 3</title>`, `<div id="root">`, `<script type="module" src="/src/main.tsx">`.

- [ ] **Step 3: Topo**

`src/componentes/topo.tsx`, a partir do `topo.tsx` do Gerador: barra `sticky top-0 z-30 h-16 border-b bg-card/95 backdrop-blur`, conteúdo `mx-auto flex h-full max-w-5xl items-center gap-3 px-4 sm:px-6`. À esquerda o quadrado "R3" (`h-8 w-8 rounded-[9px] bg-primary` com `R3` em `font-titulo text-[13px] font-bold text-primary-foreground`) + `Encomendas de Natal` em `font-titulo font-semibold`. Quando `area === 'adm'`: ao lado, selo `Administração` (`rounded-full bg-foreground px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-background`). `direita` alinhado à direita (`ml-auto`).

```tsx
export function Topo(props: { area: 'cliente' | 'adm'; direita?: ReactNode }): JSX.Element
```

- [ ] **Step 4: Teste de fumaça das rotas (falha)**

`src/app.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { RotasDoApp } from './app';

describe('rotas', () => {
  it('a loja não mostra o selo Administração', () => {
    render(<MemoryRouter initialEntries={['/']}><RotasDoApp /></MemoryRouter>);
    expect(screen.getByText('Encomendas de Natal')).toBeInTheDocument();
    expect(screen.queryByText('Administração')).not.toBeInTheDocument();
  });
  it('o ADM mostra o selo Administração', () => {
    render(<MemoryRouter initialEntries={['/adm']}><RotasDoApp /></MemoryRouter>);
    expect(screen.getByText('Administração')).toBeInTheDocument();
  });
});
```

Run: `npm test -- src/app.test.tsx` → FAIL (módulo `./app` não existe).

- [ ] **Step 5: app.tsx e main.tsx**

`src/app.tsx` exporta `RotasDoApp` (usa `useRoutes`): `/*` → `<LayoutCliente>` (Topo `area="cliente"` + `<main className="mx-auto max-w-5xl px-4 pb-28 sm:px-6"><Outlet/></main>`) e `/adm/*` → `<LayoutAdm>` (Topo `area="adm"` + main `max-w-5xl`). Por enquanto cada um mostra um `<Cabecalho titulo="…"/>` provisório ("Produtos" / "Pedidos"); as tarefas seguintes trocam o conteúdo. `src/main.tsx`: `createRoot` + `<BrowserRouter><RotasDoApp/></BrowserRouter>` + import de `./index.css`.

Run: `npm test -- src/app.test.tsx` → PASS.

- [ ] **Step 6: Porta 4330**

Apagar `servidor.js`. No `launch.json` do Gerador, trocar a entrada `encomendas-natal` por:

```json
{
  "name": "encomendas-natal",
  "runtimeExecutable": "npm",
  "runtimeArgs": ["--prefix", "C:/Users/regra/Downloads/encomendas-natal", "run", "dev"],
  "port": 4330
}
```

Run: `npm run tipos` → sem erros.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(base): app React com a identidade visual do Gerador, rotas do Cliente e do ADM na porta 4330"
```

---

### Task 2: Semente da planilha (produtos e receitas)

**Files:**
- Create: `scripts/extrair-semente.mjs`, `src/dados/semente/produtos.json`, `src/dados/semente/receitas.json`, `src/dados/semente/acesso-adm.ts`, `src/dados/semente/index.ts`, `src/dominio/produtos.ts`
- Test: `src/dados/semente/semente.test.ts`

**Interfaces:**
- Produces (`src/dominio/produtos.ts`):

```ts
export const CATEGORIAS = ['Tortas', 'Saladas', 'Pratos Principais', 'Acompanhamentos', 'Sobremesas'] as const;
export type Categoria = (typeof CATEGORIAS)[number];

export interface Produto {
  id: string;              // slug do nome, ex.: 'torta-mousse-de-alho-poro'
  nome: string;
  categoria: Categoria;
  descricao?: string;      // curta, para o cliente (vazia na semente)
  foto?: string;           // URL/dataURL (vazia na semente)
  unidade: string;         // 'G'
  porPax: number;          // D — editável no ADM
  pesoUnitario: number;    // F (g) — editável no ADM
  pesoReceita: number;     // I (g)
  custo: number;           // K (R$) — custo da planilha
  percentualVenda: number; // M — editável no ADM
  embalagemId: string;
  receitaId?: string;      // id em receitas.json
}

export interface Embalagem {
  id: string;
  nome: string;
  custo: number;     // R$ por unidade
  unidade: string;   // ex.: 'unidade'
  descricao?: string;
}

export interface BlocoDaReceita {
  nome: string;
  meta: Record<string, string>;
  ingredientes: [string, number, string, number, number, number, number][]; // nome, qtd líquida, un., FC, qtd bruta, preço/kg, custo
  total: number;
  resumo: (string | number)[][];
  passos: string[];
  observacoes: string[];
}
export interface Receita { id: string; titulo: string; categoria: string; blocos: BlocoDaReceita[] }
```

- Produces (`src/dados/semente/index.ts`): `PRODUTOS_DA_PLANILHA: Produto[]`, `RECEITAS: Receita[]`, `EMBALAGEM_DA_PLANILHA: Embalagem` (`{ id: 'embalagem-da-planilha', nome: 'Embalagem da planilha', custo: 10, unidade: 'unidade' }`), `PAX_BASE_DA_PLANILHA = 10`, `ACESSO_ADM` (de `acesso-adm.ts`).

- [ ] **Step 1: Teste da semente (falha)**

`src/dados/semente/semente.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { PRODUTOS_DA_PLANILHA, RECEITAS, EMBALAGEM_DA_PLANILHA } from './index';

describe('semente da planilha', () => {
  it('tem os 14 produtos nas 5 categorias', () => {
    expect(PRODUTOS_DA_PLANILHA).toHaveLength(14);
    expect(new Set(PRODUTOS_DA_PLANILHA.map((p) => p.categoria)).size).toBe(5);
  });
  it('mantém os números da planilha', () => {
    const beef = PRODUTOS_DA_PLANILHA.find((p) => p.nome === 'Beef Wellington')!;
    expect(beef).toMatchObject({ categoria: 'Pratos Principais', porPax: 1, pesoUnitario: 100, pesoReceita: 1900, custo: 261.11, percentualVenda: 70 });
    expect(PRODUTOS_DA_PLANILHA.every((p) => p.embalagemId === EMBALAGEM_DA_PLANILHA.id)).toBe(true);
  });
  it('liga cada produto à sua receita', () => {
    expect(RECEITAS).toHaveLength(14);
    for (const p of PRODUTOS_DA_PLANILHA) expect(RECEITAS.some((r) => r.id === p.receitaId)).toBe(true);
  });
});
```

Run: `npm test -- src/dados/semente` → FAIL.

- [ ] **Step 2: Script de extração**

`scripts/extrair-semente.mjs` (Node, sem dependências): lê `legado/precificacao-original.html`, pega as linhas que começam com `const D=` e `const RC=`, avalia cada literal com `JSON.parse` do trecho depois de `=` até o `;` final da linha. Para cada item de `D.secs[].items[]` gera um `Produto` (`id` = slug do nome: minúsculas, sem acento via `normalize('NFD').replace(/[\u0300-\u036f]/g,'')`, não alfanumérico → `-`; `categoria` = `sec.name`; `unidade`=C, `porPax`=D, `pesoUnitario`=F, `pesoReceita`=I, `custo`=K, `percentualVenda`=M, `embalagemId`='embalagem-da-planilha', `receitaId` = slug de `rec` com `trim()`). Para cada `RC[]` gera `Receita` (`id` = slug de `sheet.trim()`, `titulo`, `categoria`=`cat`, `blocos` = map de `{name, meta, ing, tot, res, steps, obs}` → `{nome, meta, ingredientes, total, resumo, passos, observacoes}`). Escreve os dois JSON com `JSON.stringify(x, null, 2)`. Antes de escrever, conferir no HTML os nomes exatos das chaves de `RC` (o relatório da análise indica `{id, sheet, title, cat, item, blocks:[{name, meta, ing, tot, res, steps, obs}]}`); se diferirem, ajustar o mapeamento.

Run: `npm run semente` → cria os dois JSON.

- [ ] **Step 3: index.ts e acesso-adm.ts**

`src/dados/semente/acesso-adm.ts`:

```ts
// Acesso de TESTE ao ADM enquanto não há servidor. Trocar pelo login real quando houver banco.
export const ACESSO_ADM = { email: 'adm@encomendas.test', senha: 'natal-teste-2026' } as const;
```

`index.ts` importa os JSON tipados (`as Produto[]`, `as Receita[]`) e exporta as constantes da interface acima.

Run: `npm test -- src/dados/semente` → PASS.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat(dados): semente com os 14 produtos e as receitas da planilha, embalagem da planilha e acesso de teste do ADM"
```

---

### Task 3: Precificação (contas da planilha)

**Files:**
- Create: `src/dominio/dinheiro.ts`, `src/dominio/precificacao.ts`
- Test: `src/dominio/precificacao.test.ts`

**Interfaces:**
- Consumes: `Produto`, `Embalagem`, `PAX_BASE_DA_PLANILHA`.
- Produces:

```ts
// dinheiro.ts
export function arredondar(valor: number): number;           // 2 casas, Math.round(v*100)/100
export function formatarReais(valor: number): string;        // 'R$ 1.234,56'

// precificacao.ts
export function rendimentoEmPessoas(p: Produto): number;      // pesoReceita / pesoUnitario (0 se pesoUnitario 0)
export function precoSemEmbalagem(p: Produto): number;        // custo / (1 - percentualVenda/100)
export function valorUnitario(p: Produto, e?: Embalagem): number;   // precoSemEmbalagem + (e?.custo ?? 0)
export function valorPorPessoa(p: Produto, e?: Embalagem): number;  // ver regra abaixo
export function custoParaPessoas(p: Produto, pessoas: number): { valor: number; provisorio: true };
export function simulacao(p: Produto, e: Embalagem | undefined, pessoas: number): {
  quantidade: number;  // pessoas * porPax
  pesoTotal: number;   // quantidade * pesoUnitario (g)
  custo: { valor: number; provisorio: true };
  precoDeVenda: number; // arredondar(valorPorPessoa * pessoas)
};
```

- [ ] **Step 1: Testes (falham)**

```ts
import { describe, expect, it } from 'vitest';
import { EMBALAGEM_DA_PLANILHA, PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { arredondar, formatarReais } from './dinheiro';
import { custoParaPessoas, precoSemEmbalagem, rendimentoEmPessoas, simulacao, valorPorPessoa, valorUnitario } from './precificacao';

const p = (nome: string) => PRODUTOS_DA_PLANILHA.find((x) => x.nome === nome)!;
const e = EMBALAGEM_DA_PLANILHA;

// "Valor total unitário" (coluna Q) da planilha, PAX 10
const Q: Record<string, number> = {
  'Torta Mousse de Alho Poró': 164.4, 'Torta de Frango - 20cm': 160.85, 'Torta de Camarão - 20cm': 270.65,
  'Torta Brandade de Bacalhau - 25cm': 384.8, 'Galette de Abóboras - 25 cm': 133.65,
  'Couscous marroquino com frutas secas': 192.4, 'Guirlanda de ricota com figo, mel e amêndoas torradas': 218.9,
  'Beef Wellington': 880.37, 'Brie folhado com Mel e Castanhas': 812,
  'Torta de Limão com Merengue Tostado - 20cm': 101.5, 'Torta de maçã quadriculada - 20cm': 121.9,
  'Torta de Frutas Vermelhas Quadriculada - 25cm': 416.95, 'Macaron de Champagne e Morangos': 433.6,
  'Cheesecake de Frutas Vermelhas': 755.15,
};

describe('precificação igual à planilha', () => {
  it.each(Object.entries(Q))('%s → valor unitário %s', (nome, esperado) => {
    expect(arredondar(valorUnitario(p(nome), e))).toBe(esperado);
  });
  it('rendimento = peso da receita ÷ peso unitário', () => {
    expect(rendimentoEmPessoas(p('Torta Mousse de Alho Poró'))).toBe(35);
  });
  it('preço sem embalagem = custo ÷ (1 − % de venda)', () => {
    expect(arredondar(precoSemEmbalagem(p('Beef Wellington')))).toBe(870.37);
  });
  it('valor por pessoa: Tortas com embalagem, demais sem (como a planilha)', () => {
    expect(arredondar(valorPorPessoa(p('Torta Mousse de Alho Poró'), e))).toBe(16.44);
    expect(arredondar(valorPorPessoa(p('Couscous marroquino com frutas secas'), e))).toBe(18.24);
  });
  it('custo por pessoas ainda é o da planilha e vem marcado como provisório', () => {
    expect(custoParaPessoas(p('Beef Wellington'), 50)).toEqual({ valor: 261.11, provisorio: true });
  });
  it('simulação para 50 pessoas', () => {
    const s = simulacao(p('Torta Mousse de Alho Poró'), e, 50);
    expect(s).toMatchObject({ quantidade: 50, pesoTotal: 3500, precoDeVenda: 822 });
  });
  it('formata em reais', () => {
    expect(formatarReais(1234.5).replace(/\s/g, ' ')).toBe('R$ 1.234,50');
  });
});
```

Run: `npm test -- src/dominio/precificacao` → FAIL.

- [ ] **Step 2: Implementação**

```ts
// precificacao.ts
import { PAX_BASE_DA_PLANILHA } from '@/dados/semente';
import type { Embalagem, Produto } from './produtos';
import { arredondar } from './dinheiro';

export function rendimentoEmPessoas(p: Produto) {
  return p.pesoUnitario ? p.pesoReceita / p.pesoUnitario : 0;
}
export function precoSemEmbalagem(p: Produto) {
  return p.custo / (1 - p.percentualVenda / 100);
}
export function valorUnitario(p: Produto, e?: Embalagem) {
  return precoSemEmbalagem(p) + (e?.custo ?? 0);
}
export function valorPorPessoa(p: Produto, e?: Embalagem) {
  // REGRA PENDENTE: preço por pessoa definitivo. Hoje repete a planilha (coluna R, PAX base 10):
  // nas Tortas inclui a embalagem (Q ÷ PAX); nas outras categorias não inclui (O ÷ PAX).
  const base = p.categoria === 'Tortas' ? valorUnitario(p, e) : precoSemEmbalagem(p);
  return base / PAX_BASE_DA_PLANILHA;
}
export function custoParaPessoas(p: Produto, _pessoas: number) {
  // REGRA PENDENTE: custo calculado pela quantidade de pessoas do evento. Hoje é o custo fixo da planilha.
  return { valor: p.custo, provisorio: true as const };
}
export function simulacao(p: Produto, e: Embalagem | undefined, pessoas: number) {
  const quantidade = pessoas * p.porPax;
  return {
    quantidade,
    pesoTotal: quantidade * p.pesoUnitario,
    custo: custoParaPessoas(p, pessoas),
    precoDeVenda: arredondar(valorPorPessoa(p, e) * pessoas),
  };
}
```

`dinheiro.ts`: `arredondar = (v) => Math.round((v + Number.EPSILON) * 100) / 100`; `formatarReais` com `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`.

Run: `npm test -- src/dominio/precificacao` → PASS. (Se `Beef Wellington` der 880.36/880.37 por arredondamento, manter `Number.EPSILON` e conferir: 261.11/0.3 + 10 = 880.3666… → 880.37.)

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(precificacao): contas da planilha (rendimento, preço, valor unitário e por pessoa) com o custo por PAX marcado como regra pendente"
```

---

### Task 4: Pedidos, pagamentos e contas (regras puras)

**Files:**
- Create: `src/dominio/pedidos.ts`, `src/dominio/pagamentos.ts`, `src/dominio/contas.ts`
- Test: `src/dominio/pedidos.test.ts`, `src/dominio/pagamentos.test.ts`, `src/dominio/contas.test.ts`

**Interfaces:**
- Consumes: `Produto`, `Embalagem`, `valorUnitario`, `valorPorPessoa`, `arredondar`, `formatarReais`.
- Produces:

```ts
// contas.ts
export interface DadosPessoais { nomeCompleto: string; email: string; whatsapp: string }
export interface Endereco { cep: string; logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string }
export const UFS: readonly string[]; // 27 siglas
export function emailValido(email: string): boolean;          // /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
export function mascararTelefone(v: string): string;          // '(11) 98765-4321' / '(11) 3456-7890'
export function mascararCep(v: string): string;               // '01234-567'
export function errosDosDados(d: DadosPessoais): Partial<Record<keyof DadosPessoais, string>>;
export function errosDoEndereco(e: Endereco): Partial<Record<keyof Endereco, string>>;
// mensagens: 'Informe seu nome completo' (menos de 2 palavras), 'E-mail inválido', 'WhatsApp com DDD' (10 ou 11 dígitos),
// 'CEP com 8 números', 'Informe o endereço', 'Informe o número', 'Informe o bairro', 'Informe a cidade', 'Escolha o estado'. Complemento é opcional.

// pagamentos.ts
export type FormaDePagamentoId = 'pix' | 'cartao-credito' | 'cartao-debito' | 'transferencia';
export interface FormaDePagamento { id: FormaDePagamentoId; nome: string; ativa: boolean }
export const FORMAS_DE_PAGAMENTO: readonly FormaDePagamento[]; // pix ativa; Cartão de crédito, Cartão de débito, Transferência inativas
// REGRA PENDENTE (comentário): quais formas ligar e com qual gateway.
export function nomeDaForma(id: FormaDePagamentoId): string;
export function mensagemOutraForma(numeroPedido: string, total: number): string;
//  → `Olá! Gostaria de finalizar minha encomenda ${numeroPedido} no valor de ${formatarReais(total)} e gostaria de utilizar outra forma de pagamento.`
//  numeroPedido vazio → 'Olá! Gostaria de finalizar minha encomenda no valor de R$ X e gostaria de utilizar outra forma de pagamento.'
export function linkDoWhatsApp(numero: string, mensagem: string): string | null;
//  dígitos do número; se 10–11 dígitos, prefixa '55'; se 12–13 começando com 55, usa como está; senão null.
//  → `https://wa.me/${digitos}?text=${encodeURIComponent(mensagem)}`

// pedidos.ts
export type ModoDeQuantidade = 'unidades' | 'pessoas';
export const SITUACOES_DO_PEDIDO = ['Novo', 'Aguardando pagamento', 'Pagamento em análise', 'Pagamento confirmado', 'Em preparação', 'Pronto', 'Finalizado'] as const;
export type SituacaoDoPedido = (typeof SITUACOES_DO_PEDIDO)[number];
export const SITUACOES_DO_PAGAMENTO = ['Aguardando pagamento', 'Comprovante enviado', 'Em análise', 'Confirmado'] as const;
export type SituacaoDoPagamento = (typeof SITUACOES_DO_PAGAMENTO)[number];
export interface ItemDoPedido { produtoId: string; nome: string; modo: ModoDeQuantidade; quantidade: number; precoAplicado: number; valor: number }
export interface Comprovante { nomeDoArquivo: string; tipo: string; conteudo: string /* dataURL */; enviadoEm: string }
export interface Pedido {
  id: string; numero: number; contaId: string; criadoEm: string;
  itens: ItemDoPedido[]; subtotal: number; total: number;
  formaDePagamento: FormaDePagamentoId;
  situacaoDoPagamento: SituacaoDoPagamento; situacaoDoPedido: SituacaoDoPedido;
  dados: DadosPessoais; endereco: Endereco; comprovante?: Comprovante;
}
export type NovoPedido = Omit<Pedido, 'id' | 'numero' | 'criadoEm'>;
export function numeroDoPedido(n: number): string;   // '#0001'
export function montarItem(p: Produto, e: Embalagem | undefined, modo: ModoDeQuantidade, quantidade: number): ItemDoPedido;
//  precoAplicado = arredondar(modo === 'unidades' ? valorUnitario : valorPorPessoa); valor = arredondar(precoAplicado * quantidade)
export function totais(itens: ItemDoPedido[]): { subtotal: number; total: number };
//  subtotal = soma dos valores; total = subtotal. REGRA PENDENTE: taxa de entrega ("a combinar") não entra no total.
export function rotuloDaQuantidade(item: Pick<ItemDoPedido, 'modo' | 'quantidade'>): string; // '2 unidades' | '1 unidade' | '30 pessoas'
export function comComprovante(pedido: Pedido, c: Comprovante): Pedido;
//  só aceita se situacaoDoPagamento for 'Aguardando pagamento' ou 'Comprovante enviado' (troca de arquivo); senão lança Error('O pagamento já está em análise.').
//  resultado: comprovante = c, situacaoDoPagamento = 'Comprovante enviado'. Não mexe em situacaoDoPedido.
export const TAMANHO_MAXIMO_DO_COMPROVANTE = 2 * 1024 * 1024;
export const TIPOS_DO_COMPROVANTE = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
```

- [ ] **Step 1: Testes (falham)**

`pedidos.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { EMBALAGEM_DA_PLANILHA as e, PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { comComprovante, montarItem, numeroDoPedido, rotuloDaQuantidade, totais, type Pedido } from './pedidos';

const alho = PRODUTOS_DA_PLANILHA.find((p) => p.nome === 'Torta Mousse de Alho Poró')!;

describe('pedidos', () => {
  it('numera com 4 dígitos', () => expect(numeroDoPedido(7)).toBe('#0007'));
  it('item por unidades usa o valor unitário', () => {
    expect(montarItem(alho, e, 'unidades', 2)).toMatchObject({ precoAplicado: 164.4, valor: 328.8, modo: 'unidades' });
  });
  it('item por pessoas usa o valor por pessoa', () => {
    expect(montarItem(alho, e, 'pessoas', 30)).toMatchObject({ precoAplicado: 16.44, valor: 493.2 });
  });
  it('total = subtotal (entrega a combinar fica fora)', () => {
    const itens = [montarItem(alho, e, 'unidades', 1), montarItem(alho, e, 'pessoas', 10)];
    expect(totais(itens)).toEqual({ subtotal: 328.8, total: 328.8 });
  });
  it('rótulos de quantidade', () => {
    expect(rotuloDaQuantidade({ modo: 'unidades', quantidade: 1 })).toBe('1 unidade');
    expect(rotuloDaQuantidade({ modo: 'unidades', quantidade: 3 })).toBe('3 unidades');
    expect(rotuloDaQuantidade({ modo: 'pessoas', quantidade: 30 })).toBe('30 pessoas');
  });
  it('comprovante muda só o pagamento para "Comprovante enviado"', () => {
    const base = { situacaoDoPagamento: 'Aguardando pagamento', situacaoDoPedido: 'Novo' } as Pedido;
    const c = { nomeDoArquivo: 'pix.png', tipo: 'image/png', conteudo: 'data:', enviadoEm: '2026-12-01T10:00:00Z' };
    expect(comComprovante(base, c)).toMatchObject({ situacaoDoPagamento: 'Comprovante enviado', situacaoDoPedido: 'Novo', comprovante: c });
    expect(() => comComprovante({ ...base, situacaoDoPagamento: 'Em análise' }, c)).toThrow('O pagamento já está em análise.');
  });
});
```

`pagamentos.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { FORMAS_DE_PAGAMENTO, linkDoWhatsApp, mensagemOutraForma } from './pagamentos';

describe('pagamentos', () => {
  it('só o PIX está ativo', () => {
    expect(FORMAS_DE_PAGAMENTO.filter((f) => f.ativa).map((f) => f.id)).toEqual(['pix']);
  });
  it('mensagem do WhatsApp com pedido e valor', () => {
    expect(mensagemOutraForma('#0001', 328.8).replace(/\s/g, ' ')).toBe(
      'Olá! Gostaria de finalizar minha encomenda #0001 no valor de R$ 328,80 e gostaria de utilizar outra forma de pagamento.',
    );
  });
  it('mensagem sem número de pedido', () => {
    expect(mensagemOutraForma('', 10).replace(/\s/g, ' ')).toBe('Olá! Gostaria de finalizar minha encomenda no valor de R$ 10,00 e gostaria de utilizar outra forma de pagamento.');
  });
  it('link do WhatsApp com DDI 55', () => {
    expect(linkDoWhatsApp('(11) 98765-4321', 'oi')).toBe('https://wa.me/5511987654321?text=oi');
    expect(linkDoWhatsApp('5511987654321', 'oi')).toBe('https://wa.me/5511987654321?text=oi');
    expect(linkDoWhatsApp('123', 'oi')).toBeNull();
  });
});
```

`contas.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { emailValido, errosDoEndereco, errosDosDados, mascararCep, mascararTelefone } from './contas';

describe('contas', () => {
  it('máscaras', () => {
    expect(mascararTelefone('11987654321')).toBe('(11) 98765-4321');
    expect(mascararTelefone('1134567890')).toBe('(11) 3456-7890');
    expect(mascararCep('01234567')).toBe('01234-567');
  });
  it('e-mail', () => {
    expect(emailValido('ana@ex.com')).toBe(true);
    expect(emailValido('ana@ex')).toBe(false);
  });
  it('dados pessoais', () => {
    expect(errosDosDados({ nomeCompleto: 'Ana', email: 'x', whatsapp: '119' })).toEqual({
      nomeCompleto: 'Informe seu nome completo', email: 'E-mail inválido', whatsapp: 'WhatsApp com DDD',
    });
    expect(errosDosDados({ nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' })).toEqual({});
  });
  it('endereço: complemento é opcional', () => {
    const ok = { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' };
    expect(errosDoEndereco(ok)).toEqual({});
    expect(errosDoEndereco({ ...ok, cep: '0123', uf: '' })).toEqual({ cep: 'CEP com 8 números', uf: 'Escolha o estado' });
  });
});
```

Run: `npm test -- src/dominio` → FAIL.

- [ ] **Step 2: Implementar os três módulos** conforme as assinaturas e comentários da seção Interfaces.

Run: `npm test -- src/dominio` → PASS.

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(dominio): pedidos com situações e comprovante, PIX como única forma ativa, mensagem do WhatsApp, máscaras e validações do cliente"
```

---

### Task 5: Repositórios no navegador e sessão

**Files:**
- Create: `src/dados/repositorios.ts`, `src/dados/contexto.tsx`, `src/autenticacao/senha.ts`, `src/autenticacao/sessao.tsx`
- Modify: `src/main.tsx` (envolver com `ProvedorDeDados`, `QueryClientProvider`, `ProvedorDeSessao`)
- Test: `src/dados/repositorios.test.ts`, `src/autenticacao/sessao.test.tsx`

**Interfaces:**
- Produces:

```ts
// repositorios.ts — tudo assíncrono para trocar por API sem mexer nas telas
export interface Conta { id: string; nome: string; sobrenome: string; email: string; resumoDaSenha: string; dados?: DadosPessoais; endereco?: Endereco }
export interface Configuracao { chavePix: string; whatsapp: string }
export class ErroDeAcesso extends Error {}
export interface Repositorios {
  produtos: { listar(): Promise<Produto[]>; salvar(p: Produto): Promise<void> };
  embalagens: { listar(): Promise<Embalagem[]>; salvar(e: Embalagem): Promise<void> };
  receitas: { listar(): Promise<Receita[]> };
  pedidos: {
    listar(): Promise<Pedido[]>;                    // mais novo primeiro
    daConta(contaId: string): Promise<Pedido[]>;    // mais novo primeiro
    obter(id: string): Promise<Pedido | undefined>;
    criar(novo: NovoPedido): Promise<Pedido>;       // numero = maior + 1; id = crypto.randomUUID(); criadoEm = new Date().toISOString()
    salvar(p: Pedido): Promise<void>;
  };
  contas: {
    criar(c: { nome: string; sobrenome: string; email: string; senha: string }): Promise<Conta>; // ErroDeAcesso('Já existe uma conta com esse e-mail.')
    entrar(email: string, senha: string): Promise<Conta>;   // ErroDeAcesso('E-mail ou senha incorretos.')
    obter(id: string): Promise<Conta | undefined>;
    salvar(c: Conta): Promise<void>;
  };
  configuracao: { obter(): Promise<Configuracao>; salvar(c: Configuracao): Promise<void> }; // padrão { chavePix: '', whatsapp: '' }
}
export function criarRepositoriosLocais(armazenamento: Storage): Repositorios;
```

Chaves no Storage: `encomendas:produtos`, `encomendas:embalagens`, `encomendas:pedidos`, `encomendas:contas`, `encomendas:configuracao`. Na primeira leitura, `produtos` e `embalagens` vêm da semente (`PRODUTOS_DA_PLANILHA`, `[EMBALAGEM_DA_PLANILHA]`); `receitas` sempre da semente (só leitura). E-mail comparado em minúsculas e sem espaços. Senha guardada como `resumoDaSenha(senha)`.

```ts
// autenticacao/senha.ts
export async function resumoDaSenha(senha: string): Promise<string>; // SHA-256 hex via crypto.subtle
// AVISO no topo do arquivo: proteção só de demonstração; o login real virá do servidor.

// dados/contexto.tsx
export function ProvedorDeDados(props: { repositorios?: Repositorios; children: ReactNode }): JSX.Element; // padrão: criarRepositoriosLocais(localStorage)
export function useRepositorios(): Repositorios;

// autenticacao/sessao.tsx — guarda contaId em localStorage 'encomendas:sessao-cliente' e '1' em 'encomendas:sessao-adm'
export function ProvedorDeSessao(props: { children: ReactNode }): JSX.Element;
export function useSessaoCliente(): { conta: Conta | null; carregando: boolean; entrar(email: string, senha: string): Promise<void>; criarConta(d: { nome: string; sobrenome: string; email: string; senha: string }): Promise<void>; sair(): void; atualizar(c: Conta): Promise<void> };
export function useSessaoAdm(): { logado: boolean; entrar(email: string, senha: string): boolean; sair(): void }; // compara com ACESSO_ADM
```

- [ ] **Step 1: Testes (falham)**

`repositorios.test.ts` (Node; usar um Storage em memória):

```ts
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, ErroDeAcesso } from './repositorios';

function memoria(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
}
const novo = { contaId: 'c1', itens: [], subtotal: 10, total: 10, formaDePagamento: 'pix', situacaoDoPagamento: 'Aguardando pagamento', situacaoDoPedido: 'Novo',
  dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '1', complemento: '', bairro: 'B', cidade: 'C', uf: 'SP' } } as const;

describe('repositórios locais', () => {
  it('começa com os produtos e a embalagem da planilha', async () => {
    const r = criarRepositoriosLocais(memoria());
    expect(await r.produtos.listar()).toHaveLength(14);
    expect((await r.embalagens.listar()).map((e) => e.id)).toEqual(['embalagem-da-planilha']);
  });
  it('numera pedidos em sequência e lista o mais novo primeiro', async () => {
    const r = criarRepositoriosLocais(memoria());
    const a = await r.pedidos.criar({ ...novo });
    const b = await r.pedidos.criar({ ...novo });
    expect([a.numero, b.numero]).toEqual([1, 2]);
    expect((await r.pedidos.daConta('c1')).map((p) => p.numero)).toEqual([2, 1]);
  });
  it('conta: cria, recusa e-mail repetido e entra com a senha certa', async () => {
    const r = criarRepositoriosLocais(memoria());
    await r.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'Ana@Ex.com ', senha: 'segredo1' });
    await expect(r.contas.criar({ nome: 'A', sobrenome: 'B', email: 'ana@ex.com', senha: 'x' })).rejects.toThrow(ErroDeAcesso);
    expect((await r.contas.entrar('ana@ex.com', 'segredo1')).nome).toBe('Ana');
    await expect(r.contas.entrar('ana@ex.com', 'errada')).rejects.toThrow('E-mail ou senha incorretos.');
  });
  it('configuração começa vazia', async () => {
    expect(await criarRepositoriosLocais(memoria()).configuracao.obter()).toEqual({ chavePix: '', whatsapp: '' });
  });
});
```

`sessao.test.tsx`: renderiza um componente de teste dentro de `ProvedorDeDados` + `ProvedorDeSessao` que chama `criarConta` e mostra `conta?.nome`; espera ver "Ana"; recarrega (desmonta e monta de novo) e continua vendo "Ana"; `sair()` → some. E `useSessaoAdm().entrar(ACESSO_ADM.email, ACESSO_ADM.senha)` → `true`; com senha errada → `false`.

Run: `npm test -- src/dados src/autenticacao` → FAIL.

- [ ] **Step 2: Implementar** conforme a seção Interfaces. Em `main.tsx`: `<QueryClientProvider client={new QueryClient()}><ProvedorDeDados><ProvedorDeSessao><BrowserRouter>…`.

Run: `npm test` → PASS (todos).

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(dados): repositórios no navegador prontos para trocar por API, contas do cliente e sessões do cliente e do ADM"
```

---

### Task 6: Cliente — Entrar, Criar conta, Recuperar senha

**Files:**
- Create: `src/componentes/campo.tsx`, `src/cliente/area-de-acesso.tsx`, `src/cliente/entrar.tsx`, `src/cliente/criar-conta.tsx`, `src/cliente/recuperar-senha.tsx`
- Modify: `src/app.tsx`
- Test: `src/cliente/acesso.test.tsx`

**Interfaces:**
- Consumes: `useSessaoCliente`, `emailValido`, `Button`, `Input`, `Label`.
- Produces: `Campo({ rotulo, erro?, ...props do Input })` (rótulo em `Label`, `aria-invalid` e mensagem `text-[13px] text-destructive` abaixo); rotas `/entrar`, `/criar-conta`, `/recuperar-senha`; `ExigeCliente` (componente de rota: sem conta → `<Navigate to="/entrar" state={{ voltar: location.pathname }} />`).

Tela (modelo do ev.regra3.com.br, visual do Gerador): cartão centralizado `cartao mx-auto mt-10 max-w-sm p-6 sm:p-8`; título `h1 text-[24px]`.
- **Entrar**: E-mail, Senha (botão de olho "Mostrar senha"/"Esconder senha"), link "Esqueceu sua senha?" alinhado à direita, botão principal largo **Entrar**, separador "ou", botão `outline` largo **Criar conta**. Erro do servidor em `Alerta`.
- **Criar conta**: Nome, Sobrenome (lado a lado a partir de `sm`), E-mail, Senha (mínimo 6 caracteres: "Use pelo menos 6 caracteres"), botão **Criar conta**, link "Já tenho conta".
- **Recuperar senha**: texto "Informe o e-mail usado no cadastro.", E-mail, botão **Enviar link**. Ao enviar (e-mail válido) troca o formulário pela mensagem "Se houver conta com esse e-mail, o link para trocar a senha chega em instantes." + link "Voltar para entrar". `// REGRA PENDENTE: envio real do e-mail depende do servidor.`
- Depois de entrar/criar: volta para `state.voltar` ou `/`.

- [ ] **Step 1: Testes (falham)** — `acesso.test.tsx`, renderizando `RotasDoApp` com `MemoryRouter` e provedores (criar helper `testes/renderizar.tsx` exportando `renderizarApp(rota: string)` que monta `QueryClientProvider` + `ProvedorDeDados` + `ProvedorDeSessao` + `MemoryRouter`):

```tsx
it('cria conta e entra na loja', async () => {
  const u = userEvent.setup();
  renderizarApp('/criar-conta');
  await u.type(screen.getByLabelText('Nome'), 'Ana');
  await u.type(screen.getByLabelText('Sobrenome'), 'Souza');
  await u.type(screen.getByLabelText('E-mail'), 'ana@ex.com');
  await u.type(screen.getByLabelText('Senha'), 'segredo1');
  await u.click(screen.getByRole('button', { name: 'Criar conta' }));
  expect(await screen.findByRole('heading', { name: 'Encomendas de Natal' })).toBeInTheDocument();
});
it('senha errada mostra o aviso', async () => { /* cria conta pelo repositório, tenta entrar com outra senha, espera 'E-mail ou senha incorretos.' */ });
it('recuperar senha mostra a mensagem neutra', async () => { /* digita e-mail, clica Enviar link, espera o texto 'Se houver conta com esse e-mail' */ });
```

(O título "Encomendas de Natal" como `heading` vem da loja da Tarefa 7; até lá a rota `/` mostra `<Cabecalho titulo="Encomendas de Natal" />`.)

Run → FAIL. **Step 2:** implementar. Run → PASS. **Step 3: Commit** `feat(cliente): entrar, criar conta e recuperar senha no modelo do sistema de eventos`.

---

### Task 7: Cliente — Loja e Sacola

**Files:**
- Create: `src/componentes/seletor-de-quantidade.tsx`, `src/cliente/sacola.tsx`, `src/cliente/loja.tsx`, `src/cliente/cartao-do-produto.tsx`
- Modify: `src/app.tsx`
- Test: `src/cliente/loja.test.tsx`

**Interfaces:**
- Consumes: `useRepositorios().produtos/embalagens`, `valorUnitario`, `valorPorPessoa`, `rendimentoEmPessoas`, `montarItem`, `totais`, `rotuloDaQuantidade`, `formatarReais`.
- Produces:

```ts
// sacola.tsx
export interface LinhaDaSacola { produtoId: string; modo: ModoDeQuantidade; quantidade: number }
export function ProvedorDaSacola(props: { children: ReactNode }): JSX.Element; // guarda em localStorage 'encomendas:sacola'
export function useSacola(): {
  linhas: LinhaDaSacola[];
  definir(produtoId: string, modo: ModoDeQuantidade, quantidade: number): void; // quantidade 0 remove
  limpar(): void;
};
export function useItensDaSacola(): { itens: ItemDoPedido[]; subtotal: number; total: number; carregando: boolean }; // monta com produtos/embalagens atuais
export function BarraDaSacola(): JSX.Element | null;  // fixa no rodapé quando há itens
export function PainelDaSacola(props: { aberto: boolean; aoFechar(): void }): JSX.Element; // Dialog lateral/inferior
export function ResumoDosValores(props: { itens: ItemDoPedido[]; subtotal: number; total: number }): JSX.Element; // reaproveitado no Finalizar e na Confirmação
```

Comportamento:
- **Loja (`/`)**: pública (ver produtos não exige conta). `Cabecalho titulo="Encomendas de Natal"`. Linha de atalhos por categoria (botões pílula `rounded-full border px-3.5 py-1.5 text-[13px]`, rolagem lateral no celular, `scrollIntoView` para a seção). Uma seção por categoria (`h2 sobretitulo` + lista).
- **Cartão do produto**: `cartao p-4 flex gap-4`; foto quadrada 72 px (`rounded-md object-cover`) só se houver `foto`; nome `font-titulo font-semibold`; descrição se houver (`text-[13px] text-muted-foreground line-clamp-2`); linha discreta "Serve cerca de N pessoas" (N = `Math.round(rendimentoEmPessoas)`); preço `font-semibold numeros` "R$ 164,40 / unidade" e abaixo `text-[13px] text-muted-foreground` "ou R$ 16,44 / pessoa". Botão **Adicionar**.
- Ao tocar **Adicionar** (ou se o produto já está na sacola): o cartão mostra um seletor de duas opções "Unidades | Pessoas" (`role="radiogroup"`, pílulas; escolhida com `bg-primary text-primary-foreground`) e o `SeletorDeQuantidade` (− número +, `aria-label` "Diminuir"/"Aumentar", número editável). Padrão: Unidades = 1; ao trocar para Pessoas começa com `rendimento arredondado` (mín. 1). Mostra o valor da linha à direita. Diminuir até 0 remove.
- Um produto tem **uma** linha na sacola (trocar o modo substitui).
- **BarraDaSacola**: `fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 backdrop-blur pb-[env(safe-area-inset-bottom)]`; dentro `max-w-5xl mx-auto flex items-center justify-between px-4 py-3`: à esquerda "N itens" (`text-[13px] text-muted-foreground`) e o total `font-titulo text-lg font-semibold`; à direita botão principal **Ver sacola**.
- **PainelDaSacola** (Dialog): título "Sua encomenda"; linhas "Produto — 2 unidades — R$ 328,80" com botão de remover (ícone `Trash2`, `aria-label="Remover <nome>"`); `ResumoDosValores`: Subtotal, "Entrega — a combinar" (`text-muted-foreground`), separador, **Total** (`font-titulo text-2xl font-semibold text-primary-forte`). Botão principal largo **Finalizar encomenda** → `/finalizar`.

- [ ] **Step 1: Testes (falham)** — `loja.test.tsx`:

```tsx
it('não mostra informação interna ao cliente', async () => {
  renderizarApp('/');
  await screen.findByText('Beef Wellington');
  for (const proibido of [/custo/i, /margem/i, /% de venda/i, /lucro/i, /embalagem/i]) expect(screen.queryByText(proibido)).toBeNull();
});
it('adiciona por unidades e por pessoas e mostra o total', async () => {
  const u = userEvent.setup();
  renderizarApp('/');
  const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
  await u.click(within(cartao).getByRole('button', { name: 'Adicionar' }));
  await u.click(within(cartao).getByRole('button', { name: 'Aumentar' })); // 2 unidades
  expect(screen.getByText('R$ 328,80', { exact: false })).toBeInTheDocument(); // barra
  await u.click(within(cartao).getByRole('radio', { name: 'Pessoas' }));   // vira 35 pessoas
  await u.click(screen.getByRole('button', { name: 'Ver sacola' }));
  const painel = screen.getByRole('dialog');
  expect(within(painel).getByText(/35 pessoas/)).toBeInTheDocument();
  expect(within(painel).getByText('Entrega')).toBeInTheDocument();
  expect(within(painel).getByText('a combinar')).toBeInTheDocument();
});
```

(Cada produto renderizado num `<article>`. Valores: 2 × 164,40 = 328,80; 35 × 16,44 = 575,40.)

Run → FAIL. **Step 2:** implementar (envolver as rotas do cliente com `ProvedorDaSacola`). Run → PASS. **Step 3: Commit** `feat(cliente): loja por categoria e sacola, com compra por unidades ou por pessoas`.

---

### Task 8: Cliente — Finalizar (dados, endereço, pagamento) e confirmação

**Files:**
- Create: `src/cliente/finalizar.tsx`, `src/cliente/passo-dados.tsx`, `src/cliente/passo-endereco.tsx`, `src/cliente/passo-pagamento.tsx`, `src/cliente/pagamento-pix.tsx`, `src/cliente/outra-forma.tsx`, `src/cliente/enviar-comprovante.tsx`, `src/cliente/confirmacao.tsx`
- Modify: `src/app.tsx`
- Test: `src/cliente/finalizar.test.tsx`

**Interfaces:**
- Consumes: `ExigeCliente`, `useSessaoCliente`, `useItensDaSacola`, `useSacola().limpar`, `ResumoDosValores`, `errosDosDados`, `errosDoEndereco`, `mascararTelefone`, `mascararCep`, `UFS`, `FORMAS_DE_PAGAMENTO`, `useRepositorios().pedidos/configuracao/contas`, `numeroDoPedido`, `mensagemOutraForma`, `linkDoWhatsApp`, `comComprovante`, `TrilhaDePassos`, `Campo`.
- Produces (usados também na Tarefa 9):

```ts
export function PagamentoPix(props: { total: number; chavePix: string }): JSX.Element;
//  total em destaque, chave em caixa `font-mono`, botão "Copiar chave" (navigator.clipboard.writeText; vira "Chave copiada" por 2 s),
//  instrução: "Pague no app do seu banco e envie o comprovante." Se chavePix vazia: Alerta tipo 'info' "Os dados de pagamento serão informados em breve."
export function OutraForma(props: { numeroPedido?: string; total: number; whatsapp: string }): JSX.Element | null;
//  "Precisa de outra forma de pagamento?" + botão outline "Falar pelo WhatsApp" (ícone MessageCircle), <a href=linkDoWhatsApp(...) target="_blank" rel="noopener">.
//  Sem número de pedido chama mensagemOutraForma('', total). Retorna null se linkDoWhatsApp der null.
export function EnviarComprovante(props: { pedido: Pedido; aoEnviar(p: Pedido): void }): JSX.Element;
//  input file (aceita TIPOS_DO_COMPROVANTE), recusa > 2 MB ("Arquivo maior que 2 MB") e tipo errado ("Envie uma foto ou PDF");
//  lê como dataURL, aplica comComprovante, salva no repositório e chama aoEnviar. Mostra o nome do arquivo enviado e "Trocar arquivo".
```

Fluxo (`/finalizar`, exige conta; sacola vazia → volta para `/`):
- `Cabecalho titulo="Finalizar encomenda"`, `TrilhaDePassos rotulo="Passos da encomenda"` com 1 Seus dados, 2 Endereço, 3 Pagamento (só volta para passos já feitos).
- Layout: no desktop duas colunas (`lg:grid lg:grid-cols-[1fr_340px] gap-8`): passo à esquerda, `ResumoDosValores` num `cartao p-5` à direita (sticky `top-20`); no celular o resumo vira uma linha recolhível "Total R$ X ▾" acima do passo.
- **Seus dados**: Nome completo, E-mail, WhatsApp (máscara). Pré-preenche com `conta.dados` ou, na primeira vez, nome+sobrenome e e-mail da conta. Botão **Continuar** valida com `errosDosDados`.
- **Endereço**: CEP (máscara, `inputMode="numeric"`), Endereço, Número + Complemento lado a lado, Bairro, Cidade + Estado (`select` com `UFS`) lado a lado. Pré-preenche com `conta.endereco`. **Continuar** valida.
- **Pagamento**: cartões de escolha das formas ativas (só PIX, já escolhido). Abaixo, `OutraForma` sem número de pedido. Botão principal **Confirmar encomenda**: salva `dados` e `endereco` na conta (`atualizar`), cria o pedido (`situacaoDoPedido: 'Novo'`, `situacaoDoPagamento: 'Aguardando pagamento'`, `formaDePagamento: 'pix'`), limpa a sacola e vai para `/pedido/:id/recebido`.
- **Confirmação** (`/pedido/:id/recebido`): ícone `CheckCircle2` ocre, `h1` "Encomenda recebida!", "Sua solicitação foi registrada.", lista curta: Pedido #0001 · Total · Forma de pagamento PIX; `Alerta tipo="aviso"` "Aguardamos a confirmação do pagamento."; depois `PagamentoPix` + `EnviarComprovante` + `OutraForma` (com número); botão `outline` **Ver meus pedidos**. Depois de enviar o comprovante, o aviso troca para "Comprovante enviado. Vamos conferir e confirmar seu pedido."

- [ ] **Step 1: Testes (falham)** — `finalizar.test.tsx` (configurar `chavePix` e `whatsapp` pelo repositório antes; `vi.stubGlobal('navigator', …clipboard)`):

```tsx
it('fluxo completo até a confirmação, sem marcar como pago', async () => {
  // cria conta e entra; adiciona 1 unidade de 'Torta Mousse de Alho Poró' via useSacola/localStorage 'encomendas:sacola'
  // /finalizar → preenche WhatsApp '11987654321' → Continuar → preenche CEP '01234567', Endereço, Número, Bairro, Cidade, Estado 'SP' → Continuar
  // Confirmar encomenda
  expect(await screen.findByRole('heading', { name: 'Encomenda recebida!' })).toBeInTheDocument();
  expect(screen.getByText('#0001')).toBeInTheDocument();
  expect(screen.getByText('Aguardamos a confirmação do pagamento.')).toBeInTheDocument();
  const pedido = (await repos.pedidos.listar())[0];
  expect(pedido.situacaoDoPagamento).toBe('Aguardando pagamento');
  expect(pedido.total).toBe(164.4);
});
it('o link do WhatsApp leva o número do pedido e o valor', async () => {
  // na confirmação: link "Falar pelo WhatsApp" tem href contendo encodeURIComponent('#0001') e 'R%24' e '164%2C40'
});
it('enviar comprovante muda o pagamento para "Comprovante enviado"', async () => {
  // upload de new File(['x'], 'pix.png', { type: 'image/png' }) → espera 'Comprovante enviado. Vamos conferir e confirmar seu pedido.'
  // e repos.pedidos.obter(id) → situacaoDoPagamento 'Comprovante enviado', situacaoDoPedido 'Novo'
});
it('sem chave PIX configurada avisa que os dados virão em breve', async () => { /* configuracao vazia → texto 'Os dados de pagamento serão informados em breve.' */ });
it('campos obrigatórios bloqueiam o avanço', async () => { /* Continuar com WhatsApp vazio → 'WhatsApp com DDD' */ });
```

Run → FAIL. **Step 2:** implementar. Run → PASS. **Step 3: Commit** `feat(cliente): finalizar em 3 passos, PIX com cópia da chave, comprovante, WhatsApp para outra forma e tela de encomenda recebida`.

---

### Task 9: Cliente — Meus pedidos

**Files:**
- Create: `src/componentes/selo-de-situacao.tsx`, `src/cliente/meus-pedidos.tsx`, `src/cliente/pedido-do-cliente.tsx`
- Modify: `src/componentes/topo.tsx` (área cliente: à direita, com conta → link "Meus pedidos" + menu com "Sair"; sem conta → link "Entrar"), `src/app.tsx`
- Test: `src/cliente/meus-pedidos.test.tsx`

**Interfaces:**
- Produces:

```ts
export function SeloDeSituacao(props: { situacao: SituacaoDoPedido | SituacaoDoPagamento; tipo: 'pedido' | 'pagamento' }): JSX.Element;
// pílula `rounded-full px-2.5 py-0.5 text-[12px] font-semibold` com ponto colorido:
// neutro (bg-muted text-muted-foreground): Novo, Aguardando pagamento
// destaque (bg-accent text-accent-foreground): Comprovante enviado, Em análise, Pagamento em análise
// ok (bg-success-suave text-success): Confirmado, Pagamento confirmado, Pronto, Finalizado
// preparação (bg-foreground/10 text-foreground): Em preparação
```

- **Meus pedidos (`/meus-pedidos`, exige conta)**: `Cabecalho titulo="Meus pedidos"`. Lista de `cartao` clicáveis: "#0001" + data curta (`dd/mm/aaaa`) à esquerda; total à direita; abaixo o selo do pedido. Vazio: "Você ainda não fez encomendas." + botão **Ver produtos**.
- **Pedido (`/meus-pedidos/:id`)**: "#0001" + selos (pedido e pagamento); itens (nome — quantidade — valor); `ResumoDosValores`; se pagamento for "Aguardando pagamento" ou "Comprovante enviado": `PagamentoPix`, `EnviarComprovante`, `OutraForma`. Pedido de outra conta → "Pedido não encontrado."

- [ ] **Step 1: Testes (falham)**: lista mostra o pedido criado com "#0001" e selo "Novo"; abrir mostra o PIX; com pagamento "Em análise" não mostra `EnviarComprovante`; vazio mostra "Você ainda não fez encomendas.".
- [ ] **Step 2:** implementar. Run → PASS.
- [ ] **Step 3: Commit** `feat(cliente): meus pedidos com situação, PIX e comprovante pendente`.

---

### Task 10: ADM — Entrar, painel e Pedidos

**Files:**
- Create: `src/adm/entrar-adm.tsx`, `src/adm/painel.tsx`, `src/adm/pedidos.tsx`, `src/adm/pedido-adm.tsx`
- Modify: `src/app.tsx`
- Test: `src/adm/pedidos.test.tsx`

**Interfaces:**
- Consumes: `useSessaoAdm`, `ACESSO_ADM` (só nos testes), `Abas`, `SeloDeSituacao`, `SITUACOES_DO_PEDIDO`, `SITUACOES_DO_PAGAMENTO`, `useRepositorios().pedidos`, `numeroDoPedido`, `rotuloDaQuantidade`, `formatarReais`, `nomeDaForma`.
- Produces: rotas `/adm` (sem sessão → formulário de entrada; com sessão → painel), abas por rota: `/adm/pedidos` (padrão), `/adm/produtos`, `/adm/embalagens`, `/adm/receitas`, `/adm/pagamento`. No Topo do ADM, à direita: botão ghost **Sair**.

- **Entrar no ADM**: cartão como o do cliente, título "Acesso administrativo", E-mail, Senha, **Entrar**. Erro: "E-mail ou senha incorretos.".
- **Painel**: `Abas` com ícones lucide: Pedidos (`ClipboardList`), Produtos (`Package`), Embalagens (`Box`), Receitas (`BookOpen`), Pagamento (`Wallet`). No celular as abas rolam para o lado.
- **Pedidos**: no desktop, tabela simples (`text-sm`, cabeçalho `sobretitulo`): Pedido · Cliente · Data · Total · Pagamento · Pedido. No celular (`< md`), cada pedido vira um `cartao` com as mesmas informações empilhadas. Linha clicável → `/adm/pedidos/:id`. Vazio: "Nenhum pedido ainda.". Sem filtros.
- **Pedido (ADM)**: voltar ("← Pedidos"); "#0001 · data e hora"; bloco Cliente (nome, e-mail, WhatsApp como link `wa.me`), bloco Entrega (endereço em 2 linhas); itens (nome, quantidade, valor) + total; Forma de pagamento; Comprovante (se houver: nome do arquivo, data, botão **Ver comprovante** que abre o dataURL numa nova aba via `URL.createObjectURL(blob)`; se não: "Ainda não enviado"); dois `select` com rótulo: "Situação do pagamento" e "Situação do pedido", cada um salva ao mudar e mostra "Salvo" por 2 s. `// REGRA PENDENTE: regras de aprovação do pagamento (hoje a troca é manual).`

- [ ] **Step 1: Testes (falham)**: sem sessão mostra "Acesso administrativo"; entra com `ACESSO_ADM`; lista mostra pedido "#0001" com nome do cliente e "R$ 164,40"; no detalhe trocar "Situação do pagamento" para "Confirmado" grava no repositório e o pedido do cliente continua com `situacaoDoPedido` inalterado; "Sair" volta para o formulário.
- [ ] **Step 2:** implementar. Run → PASS.
- [ ] **Step 3: Commit** `feat(adm): acesso, painel em abas e pedidos com troca manual das situações`.

---

### Task 11: ADM — Produtos (3 campos) e Embalagens

**Files:**
- Create: `src/adm/produtos.tsx`, `src/adm/produto-adm.tsx`, `src/adm/embalagens.tsx`, `src/adm/formulario-embalagem.tsx`
- Modify: `src/app.tsx`
- Test: `src/adm/produtos.test.tsx`, `src/adm/embalagens.test.tsx`

**Interfaces:**
- Consumes: `useRepositorios().produtos/embalagens`, `valorUnitario`, `rendimentoEmPessoas`, `simulacao`, `formatarReais`, `CATEGORIAS`, `Dialog`.
- Produces: `FormularioEmbalagem(props: { inicial?: Embalagem; aoSalvar(e: Embalagem): void; aoCancelar(): void })` — campos Nome (obrigatório), Custo (R$, número ≥ 0, obrigatório), Unidade (padrão "unidade"), Descrição (opcional); `id` novo = slug do nome + sufixo curto aleatório.

- **Produtos**: lista por categoria (`sobretitulo`), cada linha: nome à esquerda; à direita o valor unitário (`numeros`) e `ChevronRight`. Clique → `/adm/produtos/:id`.
- **Produto (ADM)**: voltar; nome (`h1`, não editável) + categoria.
  - Bloco **Precificação** (`cartao p-5`): exatamente três `Campo` numéricos — **% de venda** (0–99,9; sufixo "%"), **Por pax** (> 0, aceita decimal), **Peso unitário** (> 0; sufixo "g"). Salvam ao sair do campo (blur) se válidos; erro inline se inválidos.
  - Bloco **Embalagem**: `select` "Embalagem" com todas as embalagens (nome — R$ custo); ao lado botão `outline` **+ Cadastrar nova embalagem** abre `Dialog` com `FormularioEmbalagem`; ao salvar, a nova embalagem já fica escolhida no produto.
  - Bloco **Simulação** (`cartao p-5 bg-muted/40`): campo "Pessoas no evento" (padrão 50); linhas somente leitura: Quantidade (N × por pax), Peso total (kg, 1 casa), Custo calculado (R$) com etiqueta pequena "Regra a conectar", Preço de venda (R$, `font-semibold`). Abaixo, linhas só leitura: Valor da unidade (R$) e Rendimento (serve cerca de N pessoas).
  - Nenhum outro campo editável (custo, peso da receita, nome, categoria ficam como texto).
- **Embalagens**: lista (`cartao` por embalagem: nome, unidade, custo, descrição se houver; botão ghost **Editar** abre o formulário em `Dialog`); botão principal **+ Cadastrar nova embalagem** no `Cabecalho`. Embalagens não são apagadas nesta etapa (podem estar em uso).

- [ ] **Step 1: Testes (falham)**

`produtos.test.tsx`:

```tsx
it('só % de venda, Por pax e Peso unitário são editáveis', async () => {
  // entrar no ADM e abrir /adm/produtos/torta-mousse-de-alho-poro
  // os spinbuttons do bloco Precificação são exatamente estes três (o "Pessoas no evento" da simulação fica fora do bloco):
  const bloco = screen.getByRole('region', { name: 'Precificação' });
  expect(within(bloco).getAllByRole('spinbutton').map((c) => (c as HTMLInputElement).labels![0].textContent)).toEqual(['% de venda', 'Por pax', 'Peso unitário']);
});
it('mudar % de venda muda o preço que o cliente vê', async () => {
  // muda % de venda de 80 para 75 e sai do campo → repos.produtos.listar() tem percentualVenda 75
  // valor unitário passa a 30.88/0.25 + 10 = 133,52 → aparece 'R$ 133,52'
});
it('cadastrar nova embalagem pelo produto já a escolhe', async () => {
  // clica '+ Cadastrar nova embalagem', preenche Nome 'Caixa kraft', Custo '12' → Salvar → select 'Embalagem' mostra 'Caixa kraft'
});
it('simulação mostra a regra a conectar', async () => { /* texto 'Regra a conectar' presente; com 50 pessoas aparece 'R$ 822,00' */ });
```

(Cada bloco é `<section aria-labelledby>` com título visível, para o papel `region`.)

`embalagens.test.tsx`: lista começa com "Embalagem da planilha"; cadastrar "Caixa kraft" R$ 12 aparece na lista; editar o custo da embalagem da planilha para 11 → o produto de alho poró passa a valer R$ 165,40 na lista de produtos.

- [ ] **Step 2:** implementar. Run → PASS.
- [ ] **Step 3: Commit** `feat(adm): produtos com só três campos de preço, simulação por pessoas e embalagens com cadastro`.

---

### Task 12: ADM — Receitas e Pagamento

**Files:**
- Create: `src/adm/receitas.tsx`, `src/adm/receita.tsx`, `src/adm/pagamento-adm.tsx`
- Modify: `src/app.tsx`
- Test: `src/adm/receitas.test.tsx`, `src/adm/pagamento-adm.test.tsx`

**Interfaces:**
- Consumes: `useRepositorios().receitas/configuracao`, `mascararTelefone`, `linkDoWhatsApp`.

- **Receitas** (`/adm/receitas`): campo de busca (nome ou ingrediente) + atalhos de categoria (as mesmas pílulas da loja) + lista de `cartao` (título, categoria, nº de preparos). Sem resultados: "Nenhuma receita encontrada.".
- **Receita** (`/adm/receitas/:id`): voltar; título; escala em pílulas ½× · 1× · 2× · 3× (multiplica qtd líquida, qtd bruta e custo); botão ghost **Imprimir** (`window.print()`); um `cartao` por bloco: nome, meta (Produção, Validade, Descongelamento, Regeneração — só as preenchidas), tabela de ingredientes (Ingrediente · Qtd líquida · Un. · FC · Qtd bruta · Preço/kg · Custo; rolagem lateral no celular), total, resumo, modo de preparo (lista numerada), observações. Visual do Gerador; números com `numeros`.
- **Pagamento** (`/adm/pagamento`): `cartao p-5 max-w-lg` com **Chave PIX** (texto livre) e **WhatsApp para contato** (máscara; inválido → "WhatsApp com DDD"); botão **Salvar**; ao salvar mostra "Salvo". Abaixo, linha discreta: "Formas de pagamento: PIX ativo. Cartão e transferência ainda não ligados." `// REGRA PENDENTE: formas de pagamento além do PIX.`

- [ ] **Step 1: Testes (falham)**: busca "damasco" encontra "Couscous…"; abrir receita e escolher 2× dobra a primeira quantidade; salvar chave PIX e WhatsApp grava em `configuracao` e a confirmação do cliente passa a mostrar a chave.
- [ ] **Step 2:** implementar. Run → PASS.
- [ ] **Step 3: Commit** `feat(adm): receitas da planilha para consulta e dados de pagamento (chave PIX e WhatsApp)`.

---

### Task 13: Revisão completa e verificação no navegador

**Files:** ajustes pontuais onde a revisão encontrar problema.

- [ ] **Step 1:** `npm run tipos` e `npm test` → tudo verde. `npm run build` → sem erros.
- [ ] **Step 2:** Subir com `preview_start` `{ name: "encomendas-natal" }` (porta 4330). Percorrer no painel do navegador, em 375 px (`resize_window` preset mobile), 768 px e desktop:
  1. Loja sem conta → adicionar 2 produtos (um por unidades, outro por pessoas) → Ver sacola → Finalizar → cai em Entrar → Criar conta → volta para Finalizar → 3 passos → Confirmar → "Encomenda recebida!" → Copiar chave → enviar uma imagem como comprovante → Meus pedidos.
  2. `/adm` → entrar com o acesso de teste (`src/dados/semente/acesso-adm.ts`) → Pagamento: salvar chave e WhatsApp de teste → Pedidos: abrir o pedido, ver comprovante, trocar situações → Produtos: mudar % de venda e conferir o preço na loja → Embalagens: cadastrar uma → Receitas: abrir uma, escala 2×.
- [ ] **Step 3: Checklist da dona** (anotar o resultado de cada item): consistência visual com o Gerador; responsividade (sem rolagem lateral em 375 px; barra da sacola não cobre o último produto — `pb-28` no main); fluxo do cliente; fluxo do ADM; clareza dos campos (rótulos curtos, erros inline); regras de edição (só 3 campos de preço); pagamento (nada vira pago sozinho); WhatsApp (abre com mensagem certa); autenticação (entrar, criar, recuperar, sair); nenhuma informação interna para o cliente; nenhum texto longo, gráfico ou filtro sobrando; console sem erros (`read_console_messages`).
- [ ] **Step 4:** Corrigir o que falhar (com teste quando for regra). Commit `fix(revisao): …` por correção.
- [ ] **Step 5:** Deixar o painel do navegador em `http://localhost:4330` e fechar abas de teste.
