# Como os Cálculos Funcionam

Este texto explica as contas que o sistema faz hoje, tiradas do código (`src/dominio`). Onde uma conta ainda não existe, está escrito **Não implementado** ou **Regra pendente**.

> Todos os exemplos com números são **fictícios**, só para mostrar a conta. Não são preços nem receitas reais.

---

## 1. Custo do Insumo

Arquivo: `src/dominio/insumos.ts`.

| Campo | Como sai | Função |
|---|---|---|
| **Preço de Compra** (por unidade do insumo) | Preço da embalagem ÷ quantidade na embalagem. Na tela, a dona digita o preço de 1 unidade (embalagem de 1). | `precoPorUnidade` |
| **Fator de Correção (FC)** | Vem da planilha ou é digitado. Sem FC no cadastro, a tela mostra "Sem FC" (nunca presume 1). | `temFC` |
| **Rendimento (%)** | 100 ÷ FC, arredondado para número inteiro. | `rendimentoPercentual` |
| **Custo Líquido** | Preço de Compra × FC, com duas casas. | `custoLiquido` |

**Exemplo fictício:** Preço de Compra R$ 10,00 por kg, FC 1,25.
- Rendimento = 100 ÷ 1,25 = **80%** (de 1 kg comprado, sobram 800 g limpos).
- Custo Líquido = 10,00 × 1,25 = **R$ 12,50** por kg limpo.

**De onde vem o preço** (`situacaoDoPreco`):
- **Sem Preço**: nenhum preço ainda.
- **Preço de Referência**: veio da pesquisa de mercado. É uma estimativa, não um preço garantido. Ele **não entra nas contas das receitas da planilha** (lá só entra o preço definido pela dona, ver `tabelaDePrecosDosInsumos`), mas **entra nas receitas novas**, que usam o preço que estiver no cadastro (`custoProporcional`).
- **Preço Ajustado**: digitado ou confirmado pela dona, ou o das receitas da planilha dela. O registro dos preços de referência **nunca troca** esse preço.

A tela mostra "Atualizado em …" com a data da pesquisa mais nova em uso (`dataDaReferencia`) e avisa quando passou de 30 dias (`referenciaAntiga`). **Não há busca automática de preços**: a referência só muda quando um arquivo novo de preços entra em `dados-origem/precos/`.

---

## 2. Conversão de Unidades

Arquivo: `src/dominio/insumos.ts` (`converter`).

- Só converte dentro da mesma medida: **g ↔ kg** (1 kg = 1.000 g), **ml ↔ L** (1 L = 1.000 ml), **und ↔ und**.
- Entre medidas diferentes (kg ↔ L, g ↔ und) é **erro**, nunca um palpite.
- Exceção nas receitas novas: uma linha em "und" de um insumo comprado por peso ou volume (3 tomates, tomate por kg) pede o **peso (g) ou o volume (ml) de 1 unidade**; a conta usa unidades × peso (`pedePesoDaUnidade`, em `fichas.ts`).
- O aviso de estoque pode ser escrito em outra unidade da mesma medida (500 g num insumo em kg); ele é guardado convertido para a unidade do insumo (`estoqueMinimoPeloAviso`).

**Exemplo fictício:** 250 g de um insumo a R$ 12,00 por kg → 250 ÷ 1.000 × 12,00 = **R$ 3,00** (`custoProporcional`).

---

## 3. Quantidades das Receitas

Há dois tipos de receita, com regras diferentes.

### 3.1 Receitas da Planilha (as que vieram da planilha da dona)

Arquivo: `src/dominio/custos.ts` (`calcularReceita`).

Cada linha guarda o que estava na planilha: nome, **quantidade líquida**, unidade, FC, **quantidade bruta**, preço por kg (ou por unidade) e custo. O sistema **não recalcula a quantidade bruta pelo FC**: usa a bruta que veio da planilha.

- Custo da linha em g ou ml: quantidade bruta × preço por kg ÷ 1.000.
- Custo da linha em "und": quantidade bruta × preço da unidade.
- Linha com custo digitado na planilha: fica o custo digitado.
- O preço usado é o do cadastro de insumos **só se a dona definiu o preço**; senão, o preço da planilha.
- Linha ligada a outro preparo da mesma receita: usa o custo por kg daquele preparo.

### 3.2 Receitas Novas (criadas no sistema)

Arquivo: `src/dominio/fichas.ts` (`calcularFicha`, `necessidadesDaReceita`).

- A quantidade escrita é a **líquida** (limpa, pronta para usar).
- **Custo** da linha = custo proporcional da quantidade × FC (ou seja, pelo Custo Líquido).
- **O que sai do estoque e vai para as compras** = quantidade × FC (a quantidade bruta).
- Insumo "Sem FC" usa fator 1.
- Preparo pronto usado na receita: custo do preparo por unidade × quantidade (`custoDoPreparo`).

**Exemplo fictício:** receita nova pede 400 g de cenoura (líquida). Cenoura a R$ 5,00 por kg, FC 1,20.
- Custo = 400 ÷ 1.000 × 5,00 × 1,20 = **R$ 2,40**.
- Sai do estoque = 400 × 1,20 = **480 g**.

---

## 4. Total da Receita e Custo por Rendimento

- **Receita da planilha**: total = soma dos custos das linhas; **peso do preparo** = o peso do resumo da planilha ou, sem ele, a soma das quantidades líquidas (`pesoDoPreparo`); **custo por kg** = total ÷ peso × 1.000.
- **Receita nova**: total = soma dos componentes (com qualquer erro de unidade, o total fica em branco); **custo por unidade do rendimento** = total ÷ quantidade do Rendimento Total (`custoPorRendimento`).
- **Custo do produto** (`custoDoProduto`): começa igual ao custo da planilha; passa a vir da receita (custo por kg do preparo principal × Peso da Receita do produto ÷ 1.000) assim que algum ingrediente dela tem preço definido pela dona (`origemDoCusto`).

**Exemplo fictício:** receita da planilha com total R$ 30,00 e peso 1.500 g → custo por kg = 30 ÷ 1.500 × 1.000 = **R$ 20,00/kg**. Um produto com Peso da Receita 600 g custa 20 × 600 ÷ 1.000 = **R$ 12,00**.

---

## 5. Perdas

- **Fator de Correção**: é a perda da limpeza (cascas, aparas). Está nas contas dos itens 1 e 3.
- **Perda no estoque** (`src/dominio/estoque.ts`): é um lançamento manual que tira do saldo, com o nome do responsável obrigatório; não pode deixar o saldo negativo. Ela **não muda o custo** de nenhuma receita.
- **Ajuste**: a dona informa o saldo contado e o sistema lança a diferença (`ajusteParaSaldo`). Antes de confirmar, a tela mostra o saldo novo (`previaDoSaldo`).
- **Não implementado**: uma porcentagem de perda geral da produção (sobre a receita inteira) não existe.

---

## 6. Preço de Venda

Arquivo: `src/dominio/precificacao.ts`.

- **Preço Informado**: o valor que a dona digitou, já final (a embalagem não soma).
- **Preço Calculado**, a conta da planilha da dona, a mesma para todos os produtos (decisão de 15/10/2026):
  - preço sem embalagem = custo ÷ (1 − % de venda ÷ 100);
  - preço de uma unidade = preço sem embalagem + custo da embalagem.
- **O custo que entra na conta**:
  - **produtos da planilha**: o custo de sempre (`custoDoProduto`, item 4). Os 14 produtos da planilha continuam com **exatamente** o mesmo preço (os testes da planilha conferem);
  - **produtos cadastrados à mão** (`custoDoProdutoNovo`, em `cadastro-de-produto.ts`): o custo da **receita ligada** inteira. Receita nova: o total da ficha técnica, pelo Custo Líquido dos insumos (item 3.2). Receita da planilha: o total do preparo principal, como sempre. Sem receita, o produto no Preço Calculado só pode ficar Fora da Vitrine; com a receita sem custo (insumos sem preço, ou a receita apagada), ele não aparece na loja e o pedido é recusado.
- **% de venda**: de 0 a 99,9 (100 dividiria por zero). Nos produtos da planilha fica na seção Custo e Margem; nos cadastrados à mão, em Preço de Venda, com a conta aberta linha a linha na janela do produto (Custo da Receita, % de Venda, Preço sem Embalagem, Embalagem, Preço de Venda).
- **Regra pendente**: o valor por pessoa repete a planilha (base de 10 pessoas); nas Tortas inclui a embalagem, nas outras não.

**Exemplo fictício:** custo R$ 12,00, % de venda 40, embalagem R$ 2,00.
- Sem embalagem = 12,00 ÷ (1 − 0,40) = **R$ 20,00**.
- Preço da unidade = 20,00 + 2,00 = **R$ 22,00**.

O mesmo exemplo vale para um produto cadastrado à mão cuja receita ligada custa R$ 12,00 no total.

---

## 7. Frete

Arquivos: `src/dominio/frete.ts` (a conta), `server/frete.ts` (o mapa). Os valores de fábrica, de onde vieram e como ligar a chave do mapa estão em `docs/frete.md`.

- **Distância**: só a **ida**, pelas ruas, medida pelo OpenRouteService do endereço de saída das entregas (ou, sem ele, do endereço de retirada) até o endereço do cliente.
- **Conta** (`valorDoFrete`): taxa de saída (já cobre os primeiros km) + km além dos incluídos × valor por km adicional; × multiplicador do carro, quando as entregas são de carro; no mínimo o valor mínimo; arredondado **para cima** ao múltiplo escolhido (R$ 0,50).
- **Acima do limite de distância**, sem a chave do mapa, com o endereço não encontrado ou com o mapa fora do ar: **"A Combinar"** (fica fora do total e a encomenda segue).
- **Total do pedido** = subtotal dos itens + frete calculado (`totais`). Na retirada não há frete.
- **No pedido**: o servidor refaz a conta ao gravar e guarda a distância, o valor, a regra usada e quando. Esse frete **nunca muda depois**; os pedidos de antes desta regra continuam "A Combinar".
- O frete **não entra** no custo nem no preço de venda dos produtos.

**Exemplo fictício** (valores de fábrica: R$ 12,00 até 4 km, R$ 2,00 por km a mais, carro × 1,3, para cima a R$ 0,50): 10 km de ida → (12,00 + 6 × 2,00) × 1,3 = 31,20 → **R$ 31,50**.

---

## 8. Compras e Produção (de onde vêm as quantidades)

- **Lista de compras pelo estoque** (`compras.ts`): quando o saldo zera ou chega no aviso, o item entra com o que falta para voltar ao aviso (aviso − saldo). **Regra pendente**: quanto sugerir comprar além disso. Insumo desativado não entra.
- **Produção** (`producao.ts`, `tarefas.ts`): só entram pedidos com pagamento confirmado, fora da lixeira e não entregues. A quantidade de cada ingrediente = quantidade bruta da linha × (unidades × Peso da Receita do produto ÷ peso do preparo principal).
- **Produtos com receita nova** (`etapasDoProduto` e `conferirTarefa`, em `tarefas.ts`): a tarefa é o produto inteiro, medida em gramas pelo **peso de 1 unidade do produto**. Uma unidade usa **peso do produto ÷ Rendimento Total da receita** de cada componente: o insumo sai pela quantidade líquida × FC (a mesma conta das necessidades, `necessidadesDaReceita`) e o preparo pronto sai do estoque dele. A baixa segue as mesmas regras das receitas da planilha (aviso de falta, "baixar o que existe", uma baixa só por operação).
  - Sem o peso de 1 unidade do produto, ou com o rendimento em ml, L ou und (não é peso), a tarefa **não baixa** o estoque e o aviso diz o que falta. Tarefas criadas antes dessa regra (14/10/2026) continuam sem baixa.
  - **Exemplo fictício:** torta de 500 g, receita que rende 2 kg com 1.000 g de farinha (FC 1,20). Uma torta usa 500 ÷ 2.000 = **1/4** da receita: 250 g de farinha líquida, e do estoque saem 250 × 1,20 = **300 g**.
- Pedidos antigos "por pessoa" ficam fora.

---

## 9. Rendimento Total da Receita

### O que significa

É **quanto a receita inteira produz** quando feita uma vez, do jeito que está escrita: por exemplo, 2 kg de massa ou 40 unidades de biscoito. Não é o rendimento de um ingrediente (aquele é o Rendimento % do insumo, que vem do FC).

### Como é informado ou calculado

- **Receitas novas**: a dona **informa** no campo "Rendimento Total" (quantidade e unidade: g, kg, ml, L ou und). É obrigatório para salvar.
- **Receitas da planilha**: não há campo; o sistema usa o **peso do preparo**, que vem do resumo da planilha ou, sem ele, da soma das quantidades líquidas (`pesoDoPreparo`), sempre em gramas.

### O que ele muda

1. **Custo por unidade**: custo por unidade = custo total ÷ Rendimento Total. Rendimento maior deixa cada unidade mais barata.
2. **Preparos prontos**: o custo de um preparo pronto ligado a uma receita nova é o total ÷ o rendimento (convertido para a unidade do preparo).
3. **Baixa do estoque pelo peso do produto** (receitas da planilha): para fazer um produto, a receita é escalada por **Peso da Receita do produto ÷ peso do preparo**. Se o peso do preparo estiver errado, a cozinha baixa ingrediente a mais ou a menos.
4. **Baixa do estoque pelo peso do produto** (receitas novas): uma unidade do produto usa **peso de 1 unidade do produto ÷ Rendimento Total** da receita (item 8). Por isso, aqui o rendimento precisa ser em peso (g ou kg); em ml, L ou und, a tarefa não baixa o estoque. Rendimento maior faz cada unidade baixar menos ingrediente.

### Exemplo fictício

Uma receita nova de massa custa **R$ 36,00** no total e rende **3 kg**.
- Custo por kg = 36 ÷ 3 = **R$ 12,00/kg**.
- Se a dona corrigir o rendimento para 4 kg, o custo por kg cai para 36 ÷ 4 = **R$ 9,00/kg**, sem mudar nenhum ingrediente.

Na planilha: um preparo pesa 2.000 g e o produto usa 500 g dele. Para 10 produtos, a receita é feita 10 × 500 ÷ 2.000 = **2,5 vezes**: cada ingrediente sai do estoque multiplicado por 2,5.

### Sugestão de nome mais claro

**"Quanto a Receita Rende"** (ou "Produção da Receita"), com a ajuda "Quanto sai da receita inteira, feita uma vez". O nome **não foi trocado** no sistema; é só uma sugestão para a dona decidir.
