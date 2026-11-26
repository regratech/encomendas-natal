# Venda por peso — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o produto pode ser vendido "Por peso" (500 g, 1 kg, 1,5 kg, 2 kg, os que a dona marcar), com o preço de cada
peso proporcional ao preço do kg, escolhido pelo cliente na vitrine, mostrado como "2 × 1 kg" em todo lugar e contado
pelo peso total na produção — no sistema das Encomendas e, em seguida, na tela de Produtos do Regra+.

**Architecture:** o domínio ganha o campo do produto e o peso escolhido no item do pedido; tudo o que monta, confere,
mostra ou conta um item passa a respeitar o peso (o servidor recalcula o preço como hoje). As telas de cliente e de ADM
usam as funções novas do domínio. No Regra+, os módulos de domínio copiados nas partes 2–4 são copiados de novo
(literais) e a tela de Produtos ganha o mesmo campo.

**Tech Stack:** Encomendas: React, Hono, Vitest. Regra+: React, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-26-venda-por-peso-design.md` (neste repositório).

**Repositórios e ramos:**
- Encomendas: worktree `C:\Users\regra\Downloads\encomendas\ramos\venda-por-peso`, ramo `venda-por-peso` (já criado a
  partir de `origin/main`) (tarefas 1–5). Nunca copiar o `.env`; `npm ci` se faltar `node_modules`.
- Regra+: `C:\dev\sistema-regra3`, ramo novo `venda-por-peso` a partir de `origin/master` (tarefa 6). O ramo
  `encomendas-parte-5` (só o plano da parte 5) fica parado.

## Global Constraints

- Pesos permitidos, em gramas: `[500, 1000, 1500, 2000]`; rótulos "500 g", "1 kg", "1,5 kg", "2 kg".
- Produto sem `vendaPorPeso` = "Por unidade", exatamente como hoje (sem migração; nada muda para ele).
- Preço de um peso = `arredondar(precoDoKg × gramas ÷ 1000)`, com `precoDoKg = valorUnitario(produto, embalagem)` de
  hoje (a embalagem entra no preço do kg e acompanha o peso — decisão da dona).
- Item do pedido por peso: `modo: 'unidades'`, `quantidade` = número de porções, `pesoEscolhido` = gramas,
  `precoAplicado` = preço daquele peso, `valor = arredondar(precoAplicado × quantidade)`.
- Rótulo do item por peso: `"{quantidade} × {rótulo do peso}"` (ex.: "2 × 1 kg"); o do item por unidade, como hoje.
- Produção: o equivalente em unidades de um item por peso é `quantidade × pesoEscolhido ÷ pesoUnitario`; "Por peso"
  exige `pesoUnitario > 0` no cadastro, e sem ele o produto não aparece na vitrine.
- Vitrine: cartão do produto por peso "R$ {preço do kg} / kg" e "Pedido mínimo de {menor peso marcado}"; o produto por
  unidade continua como hoje.
- Textos novos com `// TEXTO NOVO`, listados para a dona aprovar (tarefa 7). Testes sem rede e sem dados reais; os
  servidores de mentira devolvem a forma real do repositório. Encomendas: `npm test` e `npm run tipos` verdes;
  Regra+: `npm test`, `npm run typecheck`, lint limpo nos arquivos tocados.
- Publicação só com o ok da dona, depois da prévia. Encomendas primeiro, depois o Regra+.

## Review Focus

1. Preço: o valor que o cliente vê no cartão e na escolha do peso é exatamente o que o servidor grava — teste nas tarefas 1 e 2.
2. Peso que o produto não oferece (sacola antiga, "repetir encomenda", pedido forjado): o servidor recusa, e a sacola
   mostra o aviso de indisponível de hoje e tira o item — testes nas tarefas 2 e 4.
3. Produção: 2 × 1 kg de um produto de unidade 500 g conta como 4 unidades na Ordem de produção, nas comandas e na
   Lista de compras — teste na tarefa 1 (domínio) e na tarefa 5 (telas).
4. Produto que muda de "Por unidade" para "Por peso" com pedidos antigos: os pedidos antigos continuam mostrando
   "2 unidades" e contando como antes — teste na tarefa 1.
5. O Regra+ não apaga o campo novo ao salvar um produto pela tela dele, e mostra "2 × 1 kg" nas telas de pedidos e de
   produção — teste na tarefa 6.

---

### Task 1: Domínio — produto por peso, preço, item e produção

**Files:**
- Modify: `src/dominio/produtos.ts`, `src/dominio/precificacao.ts`, `src/dominio/pedidos.ts`, `src/dominio/tarefas.ts`
  (e `comandas.ts`, `preparos.ts`, `producao.ts`, `compras.ts`, `relatorio.ts`, `notificacoes.ts` só onde contam ou
  escrevem a quantidade de um item)
- Test: `src/dominio/venda-por-peso.test.ts`

**Interfaces:**
- Produces:
  - `export const PESOS_DE_VENDA = [500, 1000, 1500, 2000] as const; export type PesoDeVenda = (typeof PESOS_DE_VENDA)[number];`
  - em `Produto`: `vendaPorPeso?: { pesos: PesoDeVenda[] }`
  - `rotuloDoPeso(g: PesoDeVenda): string` → "500 g" | "1 kg" | "1,5 kg" | "2 kg"
  - `vendidoPorPeso(p): boolean`; `pesosDe(p): PesoDeVenda[]` (ordenados); `menorPeso(p): PesoDeVenda | undefined`
  - `precoDoPeso(p, e, g): number` (Global Constraints)
  - em `ItemDoPedido`: `pesoEscolhido?: PesoDeVenda`
  - `montarItem(p, e, modo, quantidade, pesoEscolhido?)` (com peso → preço do peso; sem peso → como hoje)
  - `rotuloDaQuantidade(item)` passa a dar "2 × 1 kg" para o item com `pesoEscolhido`
  - `unidadesDoItem(pedido, produtoId, produto?)`: soma `quantidade × pesoEscolhido ÷ pesoUnitario` para os itens por
    peso (com o `pesoUnitario` do produto) e `quantidade` para os outros, como hoje. Ajustar os chamadores para
    passarem o produto.

- [ ] **Step 1: Testes que falham:** `precoDoPeso` (288/kg → 500 g = 144, 1,5 kg = 432; com embalagem calculada, o kg inclui a embalagem e os 500 g levam metade); `montarItem` por peso dá `precoAplicado` e `valor` certos (Review Focus 1); `rotuloDaQuantidade({ quantidade: 2, pesoEscolhido: 1000 })` = "2 × 1 kg"; `unidadesDoItem` com 2 × 1 kg e `pesoUnitario` 500 = 4 (Review Focus 3); item antigo sem `pesoEscolhido` conta como hoje (Review Focus 4); um produto "Por peso" sem `pesoUnitario` não aparece na vitrine (`apareceNaLoja` ou equivalente).
- [ ] **Step 2: Rodar** `npx vitest run src/dominio/venda-por-peso.test.ts` → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** o arquivo, os testes de domínio e `npm run tipos` → verde.
- [ ] **Step 5: Commit** `feat(dominio): venda por peso (500 g, 1 kg, 1,5 kg, 2 kg) no produto, no item e na produção`.

### Task 2: Servidor — conferir o item por peso

**Files:**
- Modify: `server/politica.ts` (a montagem do item do pedido novo, ~linhas 121–140), e o que mais montar item no servidor
- Test: `server/venda-por-peso.test.ts`

**Interfaces:**
- Consumes: tarefa 1.
- Produces: o pedido novo com item `{ produtoId, modo: 'unidades', quantidade, pesoEscolhido }` é gravado com o preço
  recalculado do peso; peso fora de `pesosDe(produto)`, ou peso num produto por unidade, é recusado com a mensagem de
  produto indisponível de hoje.

- [ ] **Step 1: Testes que falham:** pedido com 2 × 1 kg grava `precoAplicado` e `valor` do servidor mesmo se o cliente mandar outro preço (Review Focus 1); peso não oferecido → recusado (Review Focus 2); produto por unidade com peso → recusado; pedido de hoje sem peso → igual a hoje.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** o arquivo e o `npm test` inteiro → verde.
- [ ] **Step 5: Commit** `feat(servidor): o item por peso é conferido e recalculado`.

### Task 3: ADM — "Por unidade" ou "Por peso" no cadastro do produto

**Files:**
- Modify: `src/adm/cadastro-do-produto.tsx` (e `rascunho-do-produto.tsx`/`cadastro-de-produto.ts` do domínio, onde o
  rascunho é lido e gravado), `src/adm/janela-do-produto.tsx`, `src/adm/produto-adm.tsx` (rótulo do preço "por kg")
- Test: `src/adm/venda-por-peso-cadastro.test.tsx`

**Interfaces:**
- Consumes: tarefa 1.
- Produces: o cadastro grava `vendaPorPeso: { pesos }` (ou o remove em "Por unidade").

- [ ] **Step 1: Testes que falham:** escolher "Por peso" mostra as quatro caixas (500 g, 1 kg, 1,5 kg, 2 kg); salvar sem nenhuma marcada mostra o erro e não grava; salvar sem o peso da unidade mostra o erro e não grava; com 1 kg e 2 kg marcados grava `vendaPorPeso: { pesos: [1000, 2000] }`; o preço aparece como "do kg" e a tela mostra o preço de cada peso marcado; voltar a "Por unidade" remove o campo.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar** (textos novos marcados).
- [ ] **Step 4: Rodar** → verde; `npm run tipos`.
- [ ] **Step 5: Commit** `feat(adm): o produto pode ser vendido por peso`.

### Task 4: Vitrine — cartão, escolha do peso, sacola e pedido do cliente

**Files:**
- Modify: `src/cliente/linha-do-produto.tsx`, `src/cliente/detalhe-do-produto.tsx` (preço "/ kg", "Pedido mínimo de …",
  escolha do peso), `src/cliente/sacola.tsx` (`LinhaDaSacola.pesoEscolhido?`, a validação da linha guardada, a chave
  que soma: produto + peso), `src/cliente/pagina-da-sacola.tsx`, `src/cliente/finalizar.tsx`, `src/cliente/confirmacao.tsx`,
  `src/cliente/meus-pedidos.tsx` / `pedido-do-cliente.tsx` (repetir encomenda), `src/cliente/acompanhar.tsx`
- Test: `src/cliente/venda-por-peso.test.tsx`

**Interfaces:**
- Consumes: tarefas 1 e 2.

- [ ] **Step 1: Testes que falham:** cartão "R$ 288,00 / kg" e "Pedido mínimo de 1 kg" (com 1 kg e 2 kg marcados); o produto por unidade igual a hoje; no detalhe, escolher "2 kg" e 2 porções põe na sacola uma linha "2 × 2 kg" com o valor certo; adicionar de novo o mesmo peso soma na mesma linha; outro peso é outra linha; a sacola guardada com um peso que o produto não oferece mais tira o item e mostra o aviso de hoje (Review Focus 2); "repetir encomenda" de um pedido por peso refaz as linhas com os pesos; o pedido enviado leva `pesoEscolhido`; confirmação e acompanhamento mostram "2 × 2 kg".
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; `npm run tipos`.
- [ ] **Step 5: Commit** `feat(vitrine): escolher o peso do produto e comprar por peso`.

### Task 5: ADM e cozinha — pedidos, comanda, produção, entregas e relatório

**Files:**
- Modify: só onde a tela escreve a quantidade por conta própria em vez de `rotuloDaQuantidade`, ou conta unidades
  sem `unidadesDoItem` (grep `quantidade` nas telas de `src/adm`, `src/cozinha`, `src/entregador`): `pedido-adm.tsx`,
  `comanda.tsx`, `producao.tsx`, `relatorio.tsx`, `area-do-entregador.tsx`, `cozinha/*`
- Test: `src/adm/venda-por-peso-telas.test.tsx`

**Interfaces:**
- Consumes: tarefa 1.

- [ ] **Step 1: Testes que falham:** um pedido com 2 × 1 kg aparece assim no detalhe do pedido, na comanda, na Ordem de produção, na tela da cozinha e na do entregador; a Ordem de produção e a Lista de compras contam 4 unidades para um produto de unidade 500 g (Review Focus 3); o relatório soma o valor e mostra a quantidade em kg.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; `npm test` inteiro, `npm run tipos`.
- [ ] **Step 5: Commit** `feat(adm): o item por peso nos pedidos, na comanda, na produção e no relatório`.

### Task 6: Regra+ — o mesmo nas telas que já vieram

**Files:**
- Modify: em `src/encomendas/dominio/`, copiar de novo, literalmente, cada módulo de domínio mudado nas tarefas 1–5
  (só os imports mudam); `src/encomendas/telas/produtos/cadastro-do-produto.tsx` (e `cadastro-regras.ts`) com o campo
  da tarefa 3; as telas de pedidos/produção do Regra+ onde a quantidade é escrita à mão
- Test: `src/test/encomendas-venda-por-peso.test.tsx`

**Interfaces:**
- Consumes: as tarefas 1, 3 e 5 (no repositório das Encomendas, ramo `venda-por-peso`).

- [ ] **Step 1: Testes que falham:** os testes de domínio novos copiados passam; salvar um produto com `vendaPorPeso` pelo Regra+ mantém o campo (Review Focus 5); o cadastro do Regra+ tem "Por unidade"/"Por peso" como o do sistema antigo (para a leitura, só leitura); um pedido com 2 × 1 kg aparece assim na lista e no detalhe de pedidos, na comanda e na Ordem de produção do Regra+, e conta 4 unidades na produção.
- [ ] **Step 2: Rodar** → falha.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → verde; `npm test`, typecheck, lint.
- [ ] **Step 5: Commit** `feat(encomendas): venda por peso também no Regra+`.

### Task 7: Prévia, textos, revisão e publicação

- [ ] Prévia com dados de mentira: o cadastro "Por peso" (sistema antigo e Regra+), o cartão e o detalhe na vitrine
  (computador e celular), a sacola com dois pesos, a comanda e a Ordem de produção.
- [ ] Lista dos `// TEXTO NOVO` para a dona aprovar.
- [ ] Revisão final dos dois ramos e uma rodada de correções.
- [ ] Mostrar à dona; publicar só com o ok dela (Encomendas primeiro, depois o Regra+), conferir o deploy.
