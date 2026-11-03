# Inventário na tela e marca "Não uso" — Plano

> **Para quem executa:** usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans,
> tarefa por tarefa. Os passos usam caixas (`- [ ]`) para acompanhar.

**Objetivo:** o buffet novo (que nasce com os insumos sem saldo) informa o estoque de uma vez numa tela de
**Inventário**, e marca como **"Não uso"** os insumos com que não trabalha, que nunca entram sozinhos na Lista de
compras.

**Arquitetura:** o Inventário é uma lista de Insumos com um campo "Contado" por linha; salvar manda só as linhas
preenchidas e diferentes do saldo para um método novo do repositório (`estoque.inventario`), que lança um ajuste até o
saldo contado para cada uma (como a importação da aba Estoque já faz) e atualiza a Lista de compras. "Não uso" é um
campo do insumo (`naoUso?: true`); as funções do domínio que põem itens na lista sozinhas passam a ignorá-lo.

**Tecnologia:** React 18, react-query, Hono, Vitest.

**Pedido:** conversa de 03/11/2026 (memória `encomendas-contagem-e-nao-uso`).

## Decisões da dona (03/11/2026)
- Regra que já vale e continua: insumo **nunca informado** (sem movimentação e sem mínimo) não entra na Lista de
  compras pelo estoque; informado com **0** entra; mínimo atingido entra.
- Inventário: **só o administrador**. Campo em branco = não mexe; **0** = não tem. O motivo de cada ajuste é
  **"Inventário"**.
- "Não uso": o item **não entra** na Lista de compras por nada automático: alerta do estoque, falta de pedido ou da
  Ordem de Produção, receita, evento ou PAX. Mesmo que um pedido precise dele, ele fica fora, e a receita mostra um aviso.
- A planilha pré-preenchida NÃO será feita; o "Baixar modelo" fica como está.

## Textos novos (mostrar à dona para aprovar ANTES de executar)
- Botão em Insumos: `Inventário`
- Título da tela: `Inventário`; colunas: `Insumo`, `Saldo atual`, `Contado`
- Botão: `Salvar inventário`; aviso ao salvar: `Inventário salvo: {n} itens ajustados.`; nada para salvar:
  `Preencha a quantidade contada de pelo menos um item.`
- Busca: o mesmo campo de busca da lista de Insumos
- Ficha do insumo: caixa `Não uso`
- Selo na lista de Insumos: `Não uso`
- Aviso na receita: `Este insumo está marcado como "Não uso" e não entra na lista de compras.`

## Regras para todas as tarefas
- Comentários, nomes e testes em português, no estilo do código em volta.
- Textos só os aprovados acima; `node scripts/padrao-dos-textos.mjs` passa.
- O saldo só muda por movimentação (`estoque.lancar`); salvar o insumo nunca mexe no saldo.
- Commits em português, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Nada de gravar nos dados de verdade do Supabase durante os testes.

## Pontos para a revisão
1. Salvar o Inventário duas vezes (clique duplo, rede lenta) não lança o ajuste duas vezes. → teste na Tarefa 2.
2. O saldo mudou entre abrir o Inventário e salvar (uma venda baixou o estoque): fica o **contado**, como no ajuste de
   hoje (`saldoContado`). → teste na Tarefa 2.
3. Contado em outra unidade da mesma medida (500 g num insumo em kg) é convertido; de outra medida é recusado na linha.
   → teste na Tarefa 2.
4. Marcar "Não uso" num item que já está pendente na Lista de compras por uma origem automática tira essa parte; o que
   já foi comprado e o que a dona pôs à mão ficam. → teste na Tarefa 3.
5. Desmarcar "Não uso" faz o item voltar a seguir as regras normais (o alerta do estoque recalcula). → teste na Tarefa 3.

---

### Tarefa 1: O campo "Não uso" e a regra das compras

**Arquivos:**
- Modificar: `src/dominio/insumos.ts` (campo `naoUso?: true` em `Insumo`, aceito em `DadosDoInsumo`; `alertaDoInsumo`
  devolve `null` quando `naoUso`), `src/dominio/compras.ts`
- Teste: `src/dominio/compras-nao-uso.test.ts`

**Interfaces:**
- Produz:
  - `insumoSemUso(insumos: readonly Pick<Insumo,'nome'|'outrosNomes'|'naoUso'>[], nome: string): boolean` (pelo nome,
    com `insumoPeloNome`, como as contas acham o insumo).
  - `semOsNaoUsados<T extends { nome: string }>(ingredientes: readonly T[], insumos): T[]`.
  - `tirarAutomaticosDoItem(lista: readonly ItemDaLista[], chave: string): ItemDaLista[]`: tira o pendente das partes
    com origem diferente de `ORIGEM_MANUAL` e `ORIGEM_AJUSTE`; o comprado fica (como `tirarPendentes`).

- [ ] **Passo 1: testes que falham**
  - `alertaDoInsumo({ saldo: 0, estoqueMinimo: 5, alertaQuando: …, naoUso: true, ultimaMovimentacaoEm: '…' })` → `null`.
  - `verificarInsumoNaLista` com um insumo `naoUso` zerado não acrescenta nada.
  - `semOsNaoUsados([{nome:'Leite'},{nome:'Açúcar'}], [{nome:'leite', naoUso:true}, {nome:'açúcar'}])` → só Açúcar
    (o nome casa sem acento e sem maiúscula, e por `outrosNomes`).
  - `tirarAutomaticosDoItem`: item com partes pedido (pendente), estoque (comprada 2 de 5), manual (3) → fica a do
    estoque só com 2 comprados e a manual inteira.
- [ ] **Passo 2:** `npx vitest run src/dominio/compras-nao-uso.test.ts` → FALHA.
- [ ] **Passo 3:** escrever o campo e as funções.
- [ ] **Passo 4:** rodar de novo e `npx vitest run src/dominio` → PASSA.
- [ ] **Passo 5:** commit `feat(insumos): o campo Não uso e a regra que o tira das compras automáticas`.

### Tarefa 2: O Inventário (repositório e servidor)

**Arquivos:**
- Modificar: `src/dados/repositorios.ts` (interface `estoque.inventario` e a versão local), `src/dados/remotos.ts` (se
  os métodos são listados lá), `server/chaves-dos-metodos.ts` (as mesmas chaves de `importacao.aplicarEstoque`),
  `server/politica.ts` (só o administrador, como `importacao.aplicarEstoque`), `server/responsavel-da-sessao.ts` (o
  responsável vem da sessão, como na importação)
- Criar: `src/dominio/inventario.ts`
- Teste: `src/dominio/inventario.test.ts`, `src/dados/repositorios-inventario.test.ts`, e o teste de política do
  servidor que já cobre `importacao.aplicarEstoque` (procurar por ele em `server/*.test.ts`)

**Interfaces:**
- Consome: `naoUso` (Tarefa 1).
- Produz:
  - `MOTIVO_DO_INVENTARIO = 'Inventário'`, `ORIGEM_DO_INVENTARIO = 'inventario'`.
  - `LinhaDoInventario = { insumoId: string; contado: number; unidade: Unidade }`.
  - `chaveDaLinhaDoInventario(inventarioId: string, insumoId: string) => \`inventario:${inventarioId}:${insumoId}\``.
  - `movimentacaoDoInventario(inventarioId: string, l: LinhaDoInventario, responsavel: string): NovaMovimentacao` (um
    `ajuste` com `saldoContado`, como `movimentacaoDaContagem` em `src/dominio/importacao-estoque.ts`).
  - `repos.estoque.inventario(dados: { inventarioId: string; linhas: LinhaDoInventario[]; responsavel?: string }):
    Promise<{ ajustados: number; iguais: number; recusados: { insumoId: string; erro: string }[] }>`. Cada linha é
    lançada com `estoque.lancar` (a regra de sempre); linha igual ao saldo conta como `iguais`; erro numa linha não
    para as outras. Depois de lançar, a Lista de compras é verificada para os insumos ajustados (como depois de
    `lancar`).
  - `inventarioId` é sorteado pela tela ao abrir o Inventário (o mesmo id em todas as tentativas de salvar).

- [ ] **Passo 1: testes que falham**
  - Duas linhas (Leite contado 0 L com saldo nunca informado; Açúcar 500 g num insumo em kg com saldo 2 kg) → Leite
    ajustado para 0 e passa a ter `ultimaMovimentacaoEm` (então entra na lista como zerado), Açúcar vai para 0,5 kg; os
    dois ajustes com `motivo: 'Inventário'` e o responsável da sessão.
  - Chamar de novo com o mesmo `inventarioId` e as mesmas linhas: nenhum lançamento novo (Pontos 1).
  - Saldo mudou de 2 para 1,5 kg entre abrir e salvar, contado 0,5 kg: o saldo final é 0,5 kg (Pontos 2).
  - Contado em `un` num insumo em kg: recusado nessa linha com a mensagem que `estoque.lancar` já dá; as outras linhas
    são lançadas (Pontos 3).
  - Contado igual ao saldo: `iguais` +1, nada lançado.
  - Política: conta da cozinha ou do entregador é recusada; administrador passa.
- [ ] **Passo 2:** rodar → FALHA.
- [ ] **Passo 3:** escrever o domínio, o método e os registros do servidor.
- [ ] **Passo 4:** `npx vitest run src/dominio src/dados server` e `npx tsc --noEmit -p .` → PASSA.
- [ ] **Passo 5:** commit `feat(estoque): o inventário lança um ajuste até o contado para cada insumo informado`.

### Tarefa 3: "Não uso" na Lista de compras (os lugares que põem itens sozinhos)

**Arquivos:**
- Modificar: `src/dados/repositorios.ts` (as duas chamadas de `adicionarNaLista` ~1294 e ~1369 filtram com
  `semOsNaoUsados`; salvar um insumo que passou a `naoUso` chama `tirarAutomaticosDoItem` para ele; desmarcar chama
  `verificarInsumoNaLista`), `src/dominio/evento.ts` (~249, a lista do evento e do PAX)
- Teste: `src/dados/repositorios-nao-uso.test.ts`

**Interfaces:**
- Consome: `semOsNaoUsados`, `tirarAutomaticosDoItem`, `naoUso` (Tarefa 1).

- [ ] **Passo 1: testes que falham**
  - Pedido de um produto cuja receita usa "Leite" (`naoUso`) e "Açúcar": a falta da produção põe só o Açúcar na lista.
  - Evento/PAX com os mesmos ingredientes: só o Açúcar.
  - Adicionar "Leite" à mão (`adicionarManual`): entra (a dona pediu).
  - Leite pendente na lista por um pedido e pelo estoque, e 1 L à mão; marcar "Não uso": ficam só o comprado e a parte
    manual (Pontos 4).
  - Desmarcar "Não uso" num Leite zerado e já movimentado: volta para a lista pelo estoque (Pontos 5).
- [ ] **Passo 2:** rodar → FALHA. **Passo 3:** aplicar os filtros. **Passo 4:** `npx vitest run src` → PASSA (os de
  Configurações podem esgotar o tempo com a máquina carregada: rodar sozinhos).
- [ ] **Passo 5:** commit `feat(compras): insumo marcado como Não uso não entra sozinho na lista`.

### Tarefa 4: As telas (Inventário, caixa "Não uso", selo e aviso na receita)

**Arquivos:**
- Criar: `src/adm/inventario.tsx` (janela ou página aberta pelo botão `Inventário` em `src/adm/insumos.tsx`, ao lado do
  botão de importar planilha, só para o administrador)
- Modificar: `src/adm/insumos.tsx` (botão e selo `Não uso`), `src/adm/formulario-insumo.tsx` (caixa `Não uso`),
  a tela da receita que lista os ingredientes (procurar onde a receita mostra os insumos) para o aviso
- Teste: `src/adm/inventario.test.tsx`, `src/adm/insumos-nao-uso.test.tsx`

**Interfaces:**
- Consome: `repos.estoque.inventario` (Tarefa 2), `naoUso` (Tarefa 1).

- [ ] **Passo 1: testes que falham**
  - A tela lista os insumos ativos e sem "Não uso", com `Saldo atual` (o saldo; "—" quando nunca informado) e o campo
    `Contado` em branco; a busca filtra.
  - Digitar 0 no Leite e 3 no Açúcar e `Salvar inventário` chama `estoque.inventario` com só essas duas linhas e mostra
    `Inventário salvo: 2 itens ajustados.`
  - Tudo em branco: o botão mostra `Preencha a quantidade contada de pelo menos um item.` e nada é enviado.
  - Linha recusada pelo servidor: a mensagem aparece nessa linha; as outras salvas somem do formulário.
  - A tela não aparece para a cozinha.
  - Ficha do insumo: marcar `Não uso` e salvar grava `naoUso: true`; desmarcar grava sem o campo.
  - Lista de Insumos: o item com `naoUso` mostra o selo `Não uso`.
  - Receita com um ingrediente `naoUso` mostra `Este insumo está marcado como "Não uso" e não entra na lista de compras.`
- [ ] **Passo 2:** rodar → FALHA. **Passo 3:** escrever as telas (Tab e Enter passam para o próximo campo `Contado`;
  teclado numérico no celular, `inputMode="decimal"`).
- [ ] **Passo 4:** `npx vitest run`, `npx tsc --noEmit -p .`, `node scripts/padrao-dos-textos.mjs`, `npm run build` →
  PASSA.
- [ ] **Passo 5:** commit `feat(insumos): tela de inventário e a marca Não uso`.

### Tarefa 5: Publicar

- [ ] **Passo 1:** push para `main` e esperar
  `gh api repos/regratech/encomendas-natal/commits/<sha>/status` = `success`.
- [ ] **Passo 2:** contar à dona onde fica o Inventário e a caixa "Não uso"; atualizar a memória
  `encomendas-contagem-e-nao-uso.md`.
