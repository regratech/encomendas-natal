# Rodada de 04/11/2026 (8 pedidos) — Plano

> **Para quem executa:** usar superpowers:subagent-driven-development, tarefa por tarefa. Passos com caixas (`- [ ]`).

**Objetivo:** os 8 pedidos da dona de 04/11/2026: e-mail de pedido novo ao ADM; itens no e-mail de atualização ao
cliente; preço nos insumos sem preço; cupom de desconto; sem PAX em Produtos; nomes no padrão de escrita; aviso de
custo ao pôr um produto na vitrine; frete do sistema travado ou frete próprio com valor fixo.

**Tecnologia:** React 18, react-query, Hono (Vercel), Supabase, Resend, Vitest.

**Fonte do frete:** documento da dona "Frete por distância: tabela, cálculo e Google Maps" (03/11/2026): taxa de
saída R$ 12,00 com 4 km incluídos, R$ 2,00 por km a mais, carro × 1,3, mínimo R$ 12,00, limite 30 km, arredondado
para cima de R$ 0,50 em R$ 0,50 (os valores de `REGRA_PADRAO_DO_FRETE` em `src/dominio/frete.ts`).

## Decisões da dona (04/11/2026)
1. Pedido novo: e-mail para o **e-mail de login de cada administrador** do buffet, com **resumo completo** (número,
   cliente e contato, itens com quantidade, total, entrega ou retirada com data, link do pedido no ADM). Sai pelo
   mesmo remetente dos outros e-mails (Resend, `nao-responda@mail.regra3.com.br`, com o nome do buffet).
2. E-mail de atualização ao cliente: **lista dos itens com quantidade e o total**.
3. Insumos sem preço (só insumos; preparos como brigadeiro e variações ficam fora): **pesquisa de mercado com a fonte
   de cada preço**, a dona aprova a lista ANTES de gravar; gravados como "Preço de base".
4. Cupom: **porcentagem ou valor fixo**; regras: **validade, valor mínimo do pedido, limite de usos, ligar/desligar**;
   desconto **só nos produtos** (o frete fica inteiro); criado em Configurações do ADM; usado na sacola da vitrine.
5. Sai o **PAX** da página Produtos do ADM.
6. Nomes no padrão (primeira letra maiúscula) na Lista de compras e no resto do sistema.
7. Produto pondo na vitrine: sem receita → aviso só informativo de que não foi calculado; com receita → mostrar o valor
   calculado.
8. Frete: a **tabela do sistema** (a do documento) fica **travada**; o buffet pode escolher **frete próprio = um valor
   fixo por entrega** (sem medir distância).

## Textos novos (aprovar ANTES de executar)
- E-mail ao ADM, assunto: `Novo pedido {número} de {nome do cliente}`
- E-mail ao ADM, corpo:
  `Chegou um novo pedido no {buffet}.` / `Pedido {número}` / `Cliente: {nome}, {WhatsApp}, {e-mail}` /
  `Itens:` + uma linha por item `{quantidade} x {produto}` / `Total: {valor}` /
  `Entrega em {data e horário}` ou `Retirada em {data e horário}` / botão `Abrir pedido`
- E-mail ao cliente (atualização), bloco novo antes do fim: `Seu pedido:` + `{quantidade} x {produto}` por linha +
  `Total: {valor}`
- Cupom na sacola: campo `Cupom de desconto`, botão `Aplicar`, linha `Desconto ({código})` com o valor negativo,
  botão `Remover cupom`
- Recusas do cupom: `Cupom não encontrado.` / `Este cupom venceu.` / `Este cupom vale para pedidos a partir de {valor}.` /
  `Este cupom já foi usado o número máximo de vezes.`
- Configurações › Cupons: título `Cupons de desconto`; campos `Código`, `Tipo de desconto` (`Porcentagem` /
  `Valor fixo`), `Desconto`, `Válido até`, `Pedido mínimo`, `Limite de usos`, `Ativo`; botão `Novo cupom`;
  coluna `Usos`
- Produto na vitrine sem receita: `Este produto não tem receita, então o custo não foi calculado. Ele pode ir para a
  vitrine mesmo assim.`
- Produto na vitrine com receita: `Valor calculado: {valor}`
- Frete, escolha: `Frete do sistema (pela distância)` / `Frete próprio (valor fixo)`; campo `Valor do frete`; texto
  da tabela travada: `A tabela do sistema é a mesma para todos os buffets e não pode ser alterada.`

## Regras para todas as tarefas
- Só os textos aprovados acima ou textos que já existem no sistema; `node scripts/padrao-dos-textos.mjs` passa.
- Nada de gravar nos dados de verdade do Supabase nos testes. Mudança no banco de verdade (preços, migração) só com a
  autorização da dona, na Tarefa 9.
- Commits em português, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

### Tarefa 1: Sem PAX em Produtos
- Modificar: `src/adm/produtos.tsx` (tirar `BarraDoPax`, `LinhaDoPax`, `JanelaDosIngredientes`, `usePlanoDoPax`,
  `calcularDoPax` da página); apagar `src/adm/pax-dos-produtos.tsx` só se nada mais usar; o método `compras.gerarDoPax`
  fica (pode ser usado por dados antigos).
- Testes: os de Produtos que falam do PAX saem; um teste novo: a página Produtos não mostra o PAX.

### Tarefa 2: Nomes no padrão de escrita
- Lista de compras (`src/adm/compras.tsx`) e onde mais o sistema mostra nome vindo do cadastro (insumos, preparos,
  produtos, categorias) direto do dado: mostrar com `emFrase` (`src/lib/titulo.ts`), sem mudar o dado guardado.
- Varredura: procurar `{i.nome}`, `{p.nome}`, `{item.nome}`, `{x.categoria}` nas telas do ADM, da cozinha e da
  vitrine; listar no relatório cada lugar mudado.
- Teste: na Lista de compras, um insumo guardado como "cenoura cubinhos" aparece "Cenoura cubinhos".

### Tarefa 3: E-mail de pedido novo ao ADM
- Domínio (`src/dominio/notificacoes.ts`): evento `pedido-novo` (só para o ADM, nunca para o cliente), mensagem com os
  textos aprovados.
- Servidor: ao criar um pedido, mandar um e-mail a cada administrador ativo do buffet (e-mail real de login, nunca a
  identidade interna `@contas.encomendas.invalid`); falha no envio nunca impede o pedido.
- Link `Abrir pedido`: `{endereço da loja}/adm/pedidos/{id}`.
- Testes: dois administradores recebem; o cliente não recebe; sem Resend, o pedido é criado do mesmo jeito.

### Tarefa 4: Itens no e-mail de atualização ao cliente
- `mensagemDoEvento`: acrescentar o bloco `Seu pedido:` com as linhas e o total (textos aprovados), em todos os
  avisos.
- Teste: o texto do e-mail de "pagamento confirmado" tem as linhas dos itens e o total.

### Tarefa 5: Cupom de desconto
- Domínio novo `src/dominio/cupons.ts`: tipo, validação (código único sem diferença de maiúsculas, desconto > 0,
  porcentagem até 100), `aplicarCupom(cupom, subtotalDosProdutos, agora, usos)` → desconto ou recusa (textos
  aprovados). O desconto nunca passa do subtotal dos produtos.
- Configurações › `Cupons de desconto` (só ADM): lista, novo, editar, ativo/inativo, coluna `Usos`.
- Sacola/Finalizar: campo do cupom; o desconto aparece antes do frete; o pedido guarda `{ codigo, desconto }`.
- Servidor: ao criar o pedido, refaz a conta do cupom (o valor da tela não vale) e conta o uso de forma segura contra
  dois pedidos ao mesmo tempo; o limite de usos é conferido aí.
- Pedido no ADM, comanda e e-mails mostram a linha do desconto.
- Testes: porcentagem, valor fixo, vencido, abaixo do mínimo, limite atingido, inativo, desconto maior que o
  subtotal, cupom alterado na tela recusado pelo servidor.

### Tarefa 6: Aviso de custo ao pôr o produto na vitrine
- `src/adm/cadastro-do-produto.tsx`: quando a disponibilidade sai de "Fora da vitrine" (ou o produto já está na
  vitrine): sem receita → aviso informativo aprovado (não bloqueia); com receita → `Valor calculado: {valor}` (o mesmo
  cálculo da `ContaDoPrecoCalculado`).
- Testes: os dois casos.

### Tarefa 7: Frete do sistema travado ou frete próprio
- Domínio (`src/dominio/frete.ts`): `ConfiguracaoDoFrete` ganha `modo: 'sistema' | 'proprio'` e `valorProprio`; no
  modo sistema, a regra usada é SEMPRE `REGRA_PADRAO_DO_FRETE` (o que estiver gravado de antes é ignorado); no modo
  próprio, o frete é o valor fixo para qualquer entrega (sem Google), guardado no pedido como hoje.
- Configurações › Frete: a escolha, a tabela do sistema só para leitura com o texto aprovado, o campo `Valor do frete`
  no modo próprio; continuam o endereço de saída e o liga/desliga de hoje.
- Servidor refaz a conta ao gravar o pedido nos dois modos.
- Testes: modo sistema ignora valores antigos gravados; modo próprio cobra o valor fixo; valor próprio inválido é
  recusado.

### Tarefa 8: Preços dos insumos sem preço (pesquisa)
- Listar (só leitura) os insumos sem preço de cada buffet que a dona indicar (Regra 3 primeiro), sem os preparos.
- Pesquisar preço de mercado atual de cada um com a fonte (site e data) e montar uma tabela para a dona aprovar.
- Nada é gravado nesta tarefa.

### Tarefa 9: Gravar os preços aprovados e publicar
- Com a lista aprovada e a autorização da dona, gravar os preços como "Preço de base" (`precoDeBase` com a fonte).
- Publicar (push para `main`, conferir o deploy) e contar à dona.

### Tarefa 10: Resumo dentro do quadro do pagamento (pedido da dona de 04/11/2026, depois do plano)
- `src/cliente/finalizar.tsx` (e o componente do passo Pagamento): no passo 3 (Pagamento), o Resumo (itens, Subtotal,
  Entrega, Total) sai do quadro do lado e entra NO MESMO quadro do pagamento, no alto, ANTES de "PIX / Outras formas de
  pagamento". Nos passos 1 (Seus dados) e 2 (Entrega), o Resumo continua do lado como hoje.
- Sem texto novo: o mesmo conteúdo e os mesmos rótulos do Resumo de hoje.
- No celular, a mesma ordem (Resumo primeiro, depois as formas de pagamento).
- Testes: no passo Pagamento o Resumo está dentro do quadro do pagamento e antes das opções; nos passos 1 e 2 ele
  continua do lado.
