# Entrega em Kanban, pedidos por grupo, loja mais elegante e embalagem com tamanho e foto — Plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pedido com duas situações (pagamento e entrega), entrega em Kanban no ADM, aba Pedidos dividida em grupos, resumo da compra no fim, loja com cartões quadrados e sem "serve X pessoas", embalagem com tamanho e imagem.

**Architecture:** Troca `situacaoDoPedido` por `situacaoDaEntrega` no domínio (com migração dos pedidos já guardados). Telas novas no ADM: `adm/entregas.tsx` (Kanban). Sem banco de dados: tudo continua no navegador.

**Tech Stack:** o do app.

Pedido da dona em 06/10/2026 (decisões dela):
- Pagamento: Aguardando pagamento → Comprovante enviado → Em análise → Confirmado (como hoje).
- Entrega (Kanban): A preparar → Em preparação → Pronto → Em transporte → Entregue.
- Aba Pedidos dividida em: Aguardando pagamento · Pagamento feito · Em transporte · Finalizado.
- Tamanho da embalagem: texto livre. Embalagem com upload de imagem.
- Sem banco de dados agora. GitHub privado `encomendas-natal`.

## Global Constraints

- Projeto `C:/Users/regra/Downloads/encomendas-natal`, branch `etapa-entrega-e-loja`. Nunca mexer em `C:/Users/regra/Downloads/gerador-cardapios`.
- Português em tudo; textos curtos; visual do Gerador (`.cartao`, `.sobretitulo`, `.numeros`, `.campo-caixa`, primary ocre, `font-titulo`); celular primeiro.
- Nada vira pago sozinho; só o comprovante muda o pagamento para "Comprovante enviado". A entrega só muda pelo ADM.
- Cliente nunca vê custo, margem, %, embalagem.
- Commits `feat(…)`/`fix(…)` em português terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. `npm test` e `npm run tipos` verdes antes de cada commit.

---

### Task 1: Situação da entrega no lugar da situação do pedido

**Files:** `src/dominio/pedidos.ts`, `src/dominio/pedidos.test.ts`, `src/dados/repositorios.ts` (+ teste), todas as telas e testes que usam `situacaoDoPedido`/`SITUACOES_DO_PEDIDO` (`grep -rn situacaoDoPedido src testes`), `src/componentes/selo-de-situacao.tsx`.

**Interfaces:**

```ts
export const SITUACOES_DA_ENTREGA = ['A preparar', 'Em preparação', 'Pronto', 'Em transporte', 'Entregue'] as const;
export type SituacaoDaEntrega = (typeof SITUACOES_DA_ENTREGA)[number];
// Pedido: situacaoDoPedido sai; entra situacaoDaEntrega: SituacaoDaEntrega (pedido novo nasce 'A preparar')
export const GRUPOS_DE_PEDIDOS = ['Aguardando pagamento', 'Pagamento feito', 'Em transporte', 'Finalizado'] as const;
export type GrupoDePedidos = (typeof GRUPOS_DE_PEDIDOS)[number];
export function grupoDoPedido(p: Pick<Pedido, 'situacaoDoPagamento' | 'situacaoDaEntrega'>): GrupoDePedidos;
//  'Entregue' → 'Finalizado'; 'Em transporte' → 'Em transporte'; pagamento 'Confirmado' → 'Pagamento feito'; senão → 'Aguardando pagamento'.
```

- Repositório: ao ler pedidos antigos sem `situacaoDaEntrega`, converter: 'Finalizado' → 'Entregue'; 'Pronto' → 'Pronto'; 'Em preparação' → 'Em preparação'; qualquer outra → 'A preparar'; remover `situacaoDoPedido`.
- Selo: tipo `'entrega'` com tons: A preparar = neutro; Em preparação = preparação; Pronto e Em transporte = destaque; Entregue = ok.
- Cliente (Meus pedidos, pedido, confirmação): mostra selo de pagamento e selo de entrega.
- ADM detalhe do pedido: os dois selects passam a ser "Situação do pagamento" e "Situação da entrega".
- Testes: `grupoDoPedido` (os 4 grupos), migração de um pedido antigo, e os testes existentes ajustados (sem enfraquecer).
- Commit `feat(pedidos): situação da entrega separada do pagamento`.

### Task 2: Aba Pedidos por grupo e Kanban da entrega

**Files:** `src/adm/pedidos.tsx`, `src/adm/entregas.tsx` (novo), `src/adm/painel.tsx` (aba nova "Entregas", ícone `Truck`, rota `/adm/entregas`), `src/app.tsx`, testes `src/adm/pedidos.test.tsx`, `src/adm/entregas.test.tsx`.

- **Pedidos:** no topo, 4 pílulas com contagem (Aguardando pagamento · Pagamento feito · Em transporte · Finalizado); a escolhida filtra a lista (padrão: Aguardando pagamento; grupo vazio: "Nenhum pedido aqui."). Na linha: nº, cliente, data, total, selo de pagamento, selo de entrega.
- **Entregas (Kanban):** 5 colunas (SITUACOES_DA_ENTREGA) lado a lado no desktop (rolagem lateral no celular, colunas de ~260px). Cartão: nº, cliente, total, selo de pagamento. Botões "◀" e "▶" (`aria-label` "Voltar para <coluna>" / "Avançar para <coluna>") movem o pedido; arrastar e soltar entre colunas também (HTML5 drag-and-drop nativo). Clique no nº abre o pedido. Cada coluna mostra a contagem. Salva com o mesmo cuidado do detalhe (relê o pedido guardado e muda só a entrega) e invalida as mesmas chaves (['pedidos-adm'], ['pedido', id], ['pedidos-da-conta', contaId]).
- Testes: filtro por grupo; avançar um cartão grava `situacaoDaEntrega` e o pagamento não muda; ao chegar em "Em transporte" o pedido aparece no grupo "Em transporte" da aba Pedidos.
- Commit `feat(adm): pedidos por grupo e entregas em Kanban`.

### Task 3: Loja mais elegante e resumo no fim da compra

**Files:** `src/cliente/loja.tsx`, `src/cliente/cartao-do-produto.tsx`, `src/cliente/confirmacao.tsx`, testes da loja e do finalizar.

- **Cartões quadrados:** grade `grid-cols-2` no celular, `sm:grid-cols-3`, `lg:grid-cols-4`, gap 3–4. Cartão com proporção próxima de quadrado (`aspect-square` na área da imagem quando houver foto; sem foto, um bloco de cor suave `bg-accent/40` com a inicial do produto em `font-titulo` grande, para todos terem a mesma altura). Abaixo: nome (2 linhas no máximo), preço "R$ X" com "/ unidade" pequeno, e "ou R$ Y / pessoa" discreto. Botão **Adicionar** largo no rodapé do cartão; depois de adicionado, o cartão mostra o seletor Unidades/Pessoas e o − número + compactos. Sem "Serve cerca de N pessoas" em lugar nenhum da área do cliente.
- **Resumo na confirmação:** em "Encomenda recebida!", abaixo do quadro Pedido/Total/Forma, um cartão "Sua encomenda" com cada item (nome — quantidade — valor), Subtotal, "Entrega — a combinar", Total (reaproveitar `ResumoDosValores`) e o endereço de entrega em 2 linhas.
- Testes: a loja não mostra "Serve cerca de"; adicionar/trocar modo continuam funcionando; a confirmação mostra os itens comprados e o endereço.
- Commit `feat(cliente): loja com cartões quadrados e resumo da compra na confirmação`.

### Task 4: Embalagem com tamanho e imagem

**Files:** `src/dominio/produtos.ts` (Embalagem ganha `tamanho?: string`, `imagem?: string` dataURL), `src/adm/formulario-embalagem.tsx`, `src/adm/embalagens.tsx`, `src/dados/repositorios.ts` (imagem em chave própria `encomendas:embalagem-imagem:<id>`, como o comprovante), testes.

- Formulário: campo **Tamanho** (texto livre, opcional, ex.: "25 cm", "20 x 20 x 8 cm") e **Imagem** (enviar foto: jpg/png/webp até 1 MB; prévia quadrada pequena; "Trocar imagem" e "Remover"). Erros: "Envie uma imagem JPG, PNG ou WEBP" / "Imagem maior que 1 MB".
- Lista de embalagens: miniatura quadrada (ou ícone `Box` quando não houver), nome, tamanho, custo.
- Erro de espaço do navegador → mensagem em português (ErroDeAcesso).
- Testes: cadastrar com tamanho e imagem grava e mostra a miniatura; arquivo grande recusado.
- Commit `feat(embalagens): tamanho e imagem da embalagem`.

### Task 5: Verificação e GitHub

- `npm test`, `npm run tipos`, `npm run build`; conferir no navegador (porta 4330, celular e desktop).
- Criar o repositório **privado** `regratech/encomendas-natal` (`gh repo create regratech/encomendas-natal --private --source . --push`) e enviar `main`.

---

## Pedidos da dona durante a rodada (06/10/2026)

- "na parte da tabela dos produtos deixe as planilhas organizadas na horizontal" → decisão dela: **a aba Produtos vira a planilha** (uma linha por produto, colunas lado a lado).
- "arrume o campo de embalagem, está bugado" → feito na Task 4 (select cortado e janela com duas rolagens).
- "no passo a passo estão os números repetidos (1 no círculo e outro 1 antes da frase); deixe só os do círculo".
- "lembre sempre de deixar tudo elegante e intuitivo em todas as partes".

### Task 6: Aba Produtos como a planilha

**Files:** `src/adm/produtos.tsx`, `src/adm/produtos.test.tsx` (a página do produto `produto-adm.tsx` continua existindo, aberta pelo nome).

- Uma seção por categoria (título `sobretitulo`), cada uma com uma tabela horizontal: uma linha por produto e as colunas da planilha lado a lado, nesta ordem: Produto (link para a página do produto) · UND · Por pax ✎ · Peso unitário ✎ (g) · Peso da receita (g) · Rendimento · Custo (da receita) · Mark up · % de venda ✎ · Lucro por item · Custo sem embalagem · Embalagem ✎ (select "Nome · R$ x" + "Sem embalagem") · Valor total unitário · Valor por pessoa (PAX 10) · Valor sugerido de venda. Rodapé de cada categoria como na planilha: soma de Custo, Custo sem embalagem e Valor sugerido.
- Os 3 campos e a embalagem editáveis direto na linha (mesmas validações e mensagens, salva ao sair do campo, relendo o produto guardado e mudando só o campo; "Salvo" discreto). Nenhum outro campo editável.
- Tabela com primeira coluna (Produto) fixa (`sticky left-0`) e rolagem lateral dentro do cartão; cabeçalho com nomes curtos e `title` com o nome completo; números alinhados à direita (`numeros`); linhas zebradas suaves.
- Testes: as colunas na ordem; editar % de venda na linha grava e muda o Valor total unitário da linha; só 3 spinbuttons + 1 select por linha; o link do nome abre a página do produto.
- Commit `feat(adm): aba Produtos como a planilha, com as colunas na horizontal`.

### Task 7: Passo a passo sem número repetido e ajustes finais

**Files:** `scripts/ligar-preparos.mjs` (ou script próprio) + `src/dados/semente/receitas.json`, `src/adm/passo-a-passo.tsx`, `src/cliente/cartao-do-produto.tsx`, `src/cliente/confirmacao.tsx`, `src/adm/entregas.tsx`, `src/adm/pedidos.tsx`, testes.

- Passos: tirar o número do começo do texto ("1. ", "2) ", "3 - ") na semente (script idempotente) e também ao mostrar e ao salvar (função `semNumeroInicial` em `src/dominio`), para receitas já guardadas no navegador. Só fica o número do círculo. Teste com "1. Cortar o tomate" → "Cortar o tomate".
- Loja: sem foto, em vez da inicial, um ícone discreto por categoria (lucide: Tortas `PieChart`→ usar `CakeSlice`, Saladas `Salad`, Pratos Principais `UtensilsCrossed`, Acompanhamentos `Croissant`, Sobremesas `IceCreamCone`), mesmo bloco suave, decorativo.
- Confirmação: título do endereço "Endereço de entrega".
- Kanban: ignorar arrastar enquanto um movimento está salvando; pílulas da aba Pedidos num `role="group"` com `aria-label="Grupos de pedidos"`; cabeçalho da coluna de entrega na lista de pedidos "Entrega".
- Commit `fix(…): passo a passo sem número repetido e ajustes finais de elegância`.

**Mudança no item da loja da Task 7 (pedido da dona, 06/10/2026: "retire a opção de colocar fotos dos itens na interface do cliente"):** sem ícone por categoria — o cartão do produto na loja deixa de ter área de foto/capa (nem foto, nem inicial, nem ícone). O cartão continua com proporção próxima de quadrado (`aspect-square` no cartão a partir de 2 colunas, conteúdo distribuído: categoria pequena em `sobretitulo` no topo, nome em `font-titulo` maior, preços, botão no rodapé). O campo `foto` do Produto fica sem uso na tela do cliente.

### Task 8: Aba Produtos em lista + janela com as planilhas (pedido da dona, 07/10/2026)

A dona achou a aba Produtos com as 15 colunas lado a lado "bem feia" (print). Decisões dela: produtos em **lista**; **um clique** abre uma janela no estilo da janela de detalhes dos Adicionais do Gerador (`C:/Users/regra/Downloads/gerador-cardapios/src/features/proposta-cliente/passo-adicionais.tsx`, `DetalhesDoAdicional`, linhas ~237–508: Dialog largo, fundo creme, seções em cartões brancos com ícone num círculo `bg-accent` + título `font-titulo`, tabelas limpas com cabeçalho `sobretitulo`, linha de total em negrito, rodapé fixo com ações à esquerda e **Fechar** à direita). A parte que ela chamou de "planilhas" são as informações da planilha do produto (o que hoje está nas colunas).

**Files:** `src/adm/produtos.tsx`, `src/adm/janela-do-produto.tsx` (novo), `src/adm/produtos.test.tsx`; reaproveitar `linhaDaPlanilha`, `CampoDePreco`, `SeletorDeEmbalagem`, `useSalvarProduto`.

- **Lista (aba Produtos):** uma seção por categoria (`sobretitulo`), um `cartao` com uma linha por produto (botão de linha inteira, foco visível): nome (`font-medium`) à esquerda; à direita, discretos, "Custo R$ x" e "Venda R$ y" (valor total unitário, `numeros`, em destaque) e `ChevronRight`. Linhas separadas por borda fina, hover `bg-muted/50`. Sem campos na lista. Contêiner normal do ADM (sem largura extra).
- **Janela (um clique na linha):** título = nome do produto, categoria em `sobretitulo`. Três seções no estilo do print, cada uma com ícone em círculo e uma tabela de duas colunas (item · valor) com linha de total quando fizer sentido:
  - **Quantidades** (ícone `Scale`): UND; Por pax ✎; Qtde total (PAX 10); Peso unitário ✎ (g); Total (g); FC; Peso da receita (g); Rendimento por pessoas.
  - **Custo e margem** (ícone `Calculator`): Custo (etiqueta "da receita"); Mark up; % de venda ✎; Lucro por item.
  - **Venda** (ícone `Tag`): Custo sem embalagem; Embalagem ✎ (select "Nome · R$ x" + "Sem embalagem"); **Valor total unitário** (linha de total em negrito); Valor por pessoa (PAX 10); Valor sugerido de venda.
  - Campos editáveis compactos alinhados à direita, mesmas validações/mensagens, salva ao sair do campo (relê o produto guardado e muda só o campo), "Salvo" discreto.
  - Rodapé fixo: à esquerda **Abrir receita** (ghost, ícone `BookOpen`, vai para `/adm/receitas/<receitaId>`, só se houver receita); à direita **Fechar** (outline).
  - No celular a janela ocupa a tela quase toda, rolagem única, rodapé fixo.
- A página `/adm/produtos/:id` continua existindo (links antigos), sem link na lista.
- Testes: a lista mostra nome, custo e venda e não tem campos; clicar abre a janela com as três seções; editar % de venda na janela grava e muda o valor total unitário na janela e na lista; só 3 spinbuttons + 1 select na janela; Fechar fecha; "Abrir receita" leva à receita.
- Commit `feat(adm): aba Produtos em lista e janela com as informações da planilha`.

### Task 9: Tudo igual à planilha, inclusive os custos (pedido da dona, 07/10/2026)

Decisões da dona: "reveja a minha planilha e deixe exatamente igual no sistema, inclusive todos os custos"; "os preços e produtos podem mudar, mas de início vamos deixar tudo igual; a parte principal é a conta estar certa". Regra escolhida por ela: o custo do produto começa igual à coluna "Custo" (K) da planilha; **assim que um ingrediente usado pela receita daquele produto tiver preço editado**, o custo do produto passa a vir da receita, sozinho.

Referência: `C:/Users/regra/Downloads/R3 - ENCOMENDAS DE NATAL.xlsx` (aba "ENCOMENDAS DE NATAL" + 14 abas de receita).

**Files:** `src/dominio/custos.ts` (+ teste), `scripts/ligar-preparos.mjs`, `src/dados/semente/receitas.json`, `src/adm/janela-do-produto.tsx` / `src/adm/produto-adm.tsx` (etiqueta), testes que dependem de preços, novo `src/dominio/planilha.test.ts`.

1. **Custo do produto:** `custoDoProduto(p, r, precos)`:
   - sem receita → `p.custo` (planilha);
   - com receita: se nenhum ingrediente **não ligado** de qualquer preparo da receita (seguindo as ligações a partir do preparo principal) tiver preço na tabela `precos` (por `normalizarNome`) → `p.custo` (planilha); senão → custo pela receita (custo/kg do preparo principal × peso da receita).
   - Exportar também `origemDoCusto(p, r, precos): 'planilha' | 'receita'`.
   - A etiqueta ao lado do Custo (janela e página do produto) mostra "da planilha" ou "da receita".
2. **Desfazer as duas correções de dados de ontem** para a receita ficar igual à planilha: tirar a entrada da Torta de Camarão de `CORRECOES` (qtd do "recheio de camarão" volta a ficar em branco → 0/null como na planilha; ajustar o tipo para aceitar `null` se for o caso) e fazer a linha "mignon selado com mostarda dijon" do Beef Wellington ligar ao preparo **Duxelles** (como a fórmula F8 = C34 da planilha), por uma lista explícita de ligações forçadas no script com comentário da decisão. A "Base liquida" do Tuille continua sem ligação (já igual à planilha). Rodar o script, manter idempotente.
3. **Conferência da planilha (07/10):** nenhuma outra diferença de dados (14 produtos, 58 preparos, 291 linhas, 132 passos). Ao tirar a correção do camarão, conferir que o total guardado do preparo e o resumo voltam a bater com a planilha (10,997).
4. **Conferência automática da conta** (`src/dominio/planilha.test.ts`): para os 14 produtos, com a tabela de preços vazia e a embalagem da planilha, conferir contra os valores da planilha (copiar os números da aba principal para uma constante no teste): Custo (K), Custo sem embalagem (O), Mark up (L), Lucro por item (N), Valor total unitário (Q), Valor por pessoa (R — Tortas Q÷PAX, demais O÷PAX), Valor sugerido (S), Qtde total (E), Total (G), Rendimento (J); e os totais por categoria (G, K, O, R, S das linhas "Estimativa"). Tolerância de 1 centavo. E para cada uma das 14 receitas: total do preparo principal e de cada preparo igual ao "Custo total" da planilha (tolerância 0,01).
5. Testes antigos que esperavam preços calculados pela receita (ex.: R$ 395,89) voltam aos valores da planilha (R$ 164,40 etc.), sem enfraquecer. Os testes de "editar um preço de ingrediente muda o preço na loja" continuam (agora: muda E passa a "da receita").
- Commit `fix(custos): tudo igual à planilha, inclusive os custos; custo passa à receita quando um ingrediente é editado`.
