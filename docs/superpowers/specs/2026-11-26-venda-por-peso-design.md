# Venda por peso — desenho

**Data:** 26/11/2026. **Pedido da dona:** na loja oficial (Festa Salva), alguns produtos são vendidos por unidade e
outros por peso. Os vendidos por peso têm sempre as mesmas opções: **500 g, 1 kg, 1,5 kg e 2 kg**; a dona escolhe
quais cada produto oferece, e o sistema calcula o preço de cada peso. Na vitrine, como no cardápio que ela mostrou
("R$ 288,00 / kg" · "Pedido mínimo de 1 kg"; "R$ 385,00 / un." · "Peso médio de 1,2 kg").

## Por quê

Hoje todo produto tem um preço só e o cliente compra unidades. A "unidade de venda" é texto livre: dá para escrever
"kg", mas nada é calculado, e o cliente não consegue pedir 1,5 kg. Ela quer vender carnes e assados por peso, com o
preço certo de cada peso, sem fazer conta à mão.

## Metas

- No cadastro do produto, escolher **"Por unidade"** (como hoje) ou **"Por peso"**; em "Por peso", marcar quais dos
  pesos **500 g, 1 kg, 1,5 kg, 2 kg** o produto oferece (pelo menos um).
- No produto por peso, o preço do produto é o **preço do kg**; o preço de cada peso é proporcional (500 g = metade,
  1,5 kg = uma vez e meia, 2 kg = o dobro), arredondado em centavos como os outros preços.
- Vitrine: no cartão, **"R$ X / kg"** e **"Pedido mínimo de {menor peso marcado}"**; o produto por unidade mostra
  **"R$ X / un."**. Ao abrir/adicionar, o cliente escolhe **um dos pesos liberados** e a **quantidade** (ex.: 2 × 1 kg).
- Sacola, pedido, acompanhamento do pedido, e-mails/avisos, ADM (lista, detalhe, comanda), entregas e relatório mostram
  o item por peso como **"2 × 1 kg"** com o valor certo.
- **Produção:** o item por peso conta pelo **peso total** (2 × 1 kg = 2 kg do produto) na Ordem de produção, na Lista de
  compras e nas comandas da cozinha, com as receitas calculadas por esse peso.
- **Caminho A (decisão da dona):** tudo no sistema antigo (cadastro do produto no `/adm`, vitrine, sacola, pedido,
  comanda), e logo em seguida o mesmo campo na tela de Produtos do Regra+ (parte 4), para as duas ficarem iguais.

## Não-metas

- Outros pesos além dos quatro; peso digitado pelo cliente; preço diferente por peso (é sempre proporcional ao kg).
- Mudar os produtos por unidade: continuam como hoje. "Peso médio de 4 kg" e "Peso mínimo a confirmar" continuam sendo o
  texto que a dona escreve em "Peso ou quantidade".
- Pedidos já feitos: não mudam.

## Anti-metas (fracasso mesmo funcionando)

- O cliente pagar um valor diferente do que viu.
- A cozinha ou a lista de compras contarem 2 × 1 kg como 2 unidades de outro tamanho.
- Um produto por peso aparecer na vitrine sem nenhum peso para escolher.

## Restrições

- Os produtos de hoje sem a escolha nova continuam "Por unidade", sem migração.
- O servidor confere o preço do item (como já confere hoje): o valor de um item por peso é recalculado no servidor a
  partir do peso escolhido; peso que o produto não oferece é recusado.
- Textos novos vão para a dona aprovar antes de publicar.
- O Regra+ (parte 4) grava o produto inteiro relido do servidor: o campo novo não pode se perder quando alguém salva
  pelo Regra+ antes da tela de lá ganhar o campo (conferir; a tela do Regra+ ganha o campo nesta mesma entrega).

## Abordagens

- **A (escolhida pela dona):** tudo no sistema antigo, e o mesmo campo no Regra+ logo depois.
- B: cadastro só no Regra+, vitrine no antigo — mais fiel à regra "mudanças só no Regra+", mas a dona não configuraria
  pelo sistema antigo no começo. Recusada.

## Decisões de como (da dona e minhas)

- Da dona: caminho A; o item por peso conta como peso total na produção.
- Minhas (ela pode corrigir):
  - O produto ganha `vendaPorPeso?: { pesos: (500 | 1000 | 1500 | 2000)[] }` (gramas); ausente = por unidade.
  - O item do pedido por peso guarda o peso escolhido em gramas (`pesoEscolhido`), a quantidade de porções e o preço
    aplicado daquele peso; `valor = precoAplicado × quantidade`.
  - Para a produção, o item por peso vira o equivalente em unidades do produto pelo peso: `pesoTotal ÷ pesoUnitario`
    quando o produto tem `pesoUnitario`; o produto por peso precisa ter o peso da unidade cadastrado (ou a conta usa
    1 kg como unidade — o construtor escolhe a que mantém as contas de hoje, e diz qual).
  - Preço do kg (decisão da dona, 26/11): é sempre o preço digitado (modo informado); o cadastro "Por peso" usa o preço informado como preço do kg. A embalagem (decisão da dona, 26/11): não soma — o preço digitado já é final, como em todo preço informado; o preço de cada peso é `preço do kg × gramas ÷ 1000`, arredondado em centavos, e o "R$ X / kg" do cartão é o que se paga por 1 kg.
  - Produção: o item por peso conta pelo peso total em gramas; o equivalente em unidades é `gramas ÷ pesoUnitario`, e
    o cadastro "Por peso" exige o peso da unidade (como o produto com receita já exige) — sem ele, não vai para a vitrine.
  - Só o modo "unidades" vale para o produto por peso (o modo "pessoas" é de pedidos antigos).
  - Na sacola, o mesmo produto no mesmo peso soma na mesma linha; pesos diferentes são linhas diferentes.
  - "Pedido mínimo de …" é só o rótulo do menor peso liberado (ele sempre pode ser escolhido); não é uma trava.
  - Sacola aberta ou "repetir encomenda" com um peso que o produto não oferece mais: no fechamento aparece o aviso de
    produto indisponível de hoje, e o item sai.
  - Relatório: o valor soma como hoje; a quantidade do item por peso aparece em kg.

## O que fica para o construtor

- A forma exata dos campos e dos textos (com `// TEXTO NOVO` para a dona aprovar).
- Onde a escolha do peso aparece na vitrine (cartão, detalhe do produto, sacola), seguindo o desenho atual.
- Testes de ponta a ponta: cadastrar por peso → vitrine → sacola → pedido → comanda → lista de compras.
