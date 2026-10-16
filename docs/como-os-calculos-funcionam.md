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
- Preparo pronto usado na receita: custo do preparo por unidade × quantidade (`custoDoPreparo`): o custo real das produções registradas, ou, sem elas, o da receita dele (item 10). Os insumos do preparo não entram de novo.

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

## 5. Entrada, Perda e Ajuste (lançamentos à mão no estoque)

Arquivo: `src/dominio/estoque.ts` (`aplicarMovimentacao`). Revisto em 16/10/2026.

- **Fator de Correção**: é a perda da limpeza (cascas, aparas). Está nas contas dos itens 1 e 3.
- **Entrada**: recebimento ou compra. **Soma** a quantidade ao saldo. Pode ser escrita em outra unidade da mesma medida (2 kg num insumo em g entra como 2.000 g).
- **Perda**: descarte, vencimento, deterioração ou outro motivo. **Tira** a quantidade do saldo.
  - O **motivo é obrigatório**: escolhe-se *Descarte*, *Vencimento*, *Deterioração* ou *Outro Motivo* (este pede o texto); um detalhe opcional fica junto ("Vencimento: lote de 10/10").
  - **Nunca mais que o saldo**: não há regra que deixe o saldo ficar negativo. A recusa diz quanto há ("A perda é maior que o saldo em estoque (2 kg)").
- **Ajuste**: corrige o saldo para o que foi **contado**. A pessoa digita a **quantidade FINAL contada** (não a diferença). A tela mostra *Saldo Atual → Novo Saldo* e a diferença antes de confirmar; quem lança a diferença é o servidor, pelo saldo do momento (`saldoContado`): se o saldo mudou entre abrir a janela e confirmar, o que fica é sempre o contado. O **motivo é obrigatório** (texto). Contado igual ao saldo é recusado.
- **Unidades**: a quantidade pode vir em qualquer unidade da mesma medida (g ↔ kg, ml ↔ L); outra medida é recusada (item 2).
- **Histórico** de cada insumo e preparo: data, quantidade com sinal (+ entra, − sai), unidade, motivo, responsável, observação e o saldo depois.
- **Responsável**: quem entrou (o e-mail do administrador na sessão do servidor). O nome digitado só vale quando não há sessão (reserva).
- **Uma vez só**: cada lançamento tem a sua chave da operação; repetir (dois cliques, tentar de novo depois de uma falha) não lança de novo.
- **Custo**: a perda e o ajuste **não mudam o custo** de nenhuma receita; cada movimentação guarda o retrato do custo da época.
- As baixas e devoluções automáticas (cozinha, produção de preparos) têm a origem delas e não pedem motivo.
- **Não implementado**: uma porcentagem de perda geral da produção (sobre a receita inteira) não existe.

**Exemplo fictício:** saldo 1.800 g, contagem 1,5 kg. O ajuste lança **−300 g** (−0,3 kg) e o saldo fica 1.500 g.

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
2. **Preparos prontos**: o custo de um preparo pronto ligado a uma receita nova é o total ÷ o rendimento (convertido para a unidade do preparo), até a primeira produção registrada; depois vale o custo real (item 10).
3. **Baixa do estoque pelo peso do produto** (receitas da planilha): para fazer um produto, a receita é escalada por **Peso da Receita do produto ÷ peso do preparo**. Se o peso do preparo estiver errado, a cozinha baixa ingrediente a mais ou a menos.
4. **Baixa do estoque pelo peso do produto** (receitas novas): uma unidade do produto usa **peso de 1 unidade do produto ÷ Rendimento Total** da receita (item 8). Por isso, aqui o rendimento precisa ser em peso (g ou kg); em ml, L ou und, a tarefa não baixa o estoque. Rendimento maior faz cada unidade baixar menos ingrediente.

### Exemplo fictício

Uma receita nova de massa custa **R$ 36,00** no total e rende **3 kg**.
- Custo por kg = 36 ÷ 3 = **R$ 12,00/kg**.
- Se a dona corrigir o rendimento para 4 kg, o custo por kg cai para 36 ÷ 4 = **R$ 9,00/kg**, sem mudar nenhum ingrediente.

Na planilha: um preparo pesa 2.000 g e o produto usa 500 g dele. Para 10 produtos, a receita é feita 10 × 500 ÷ 2.000 = **2,5 vezes**: cada ingrediente sai do estoque multiplicado por 2,5.

### Sugestão de nome mais claro

**"Quanto a Receita Rende"** (ou "Produção da Receita"), com a ajuda "Quanto sai da receita inteira, feita uma vez". O nome **não foi trocado** no sistema; é só uma sugestão para a dona decidir.

---

## 10. Preparos Prontos (preparações intermediárias)

Arquivos: `src/dominio/preparos.ts` e `src/dominio/fichas.ts` (`custoDoPreparo`). Desde 16/10/2026.

Um preparo pronto é algo feito antes e guardado (massa, creme, recheio). **Não é um segundo estoque**: é um item com saldo próprio, ligado à **receita que o produz** (uma receita nova, com insumos e outros preparos, ou um preparo — bloco — de uma receita da planilha).

- **Rendimento**: quanto a receita do preparo rende, feita uma vez: na receita nova, o Rendimento Total; no preparo da planilha, o peso dele (g). Sempre convertido para a unidade do preparo.
- **Produzir** (botão "Produzir"): a pessoa diz **quantas vezes fez a receita** (planejado = vezes × rendimento) e **quanto de fato saiu**.
  - Baixa do estoque os insumos (e os preparos usados) da receita **feita** (× vezes), uma vez só (cada baixa tem a sua chave; repetir não baixa de novo).
  - Põe no saldo do preparo **o que de fato saiu**. Nada fica disponível antes de produzido.
  - Com **falta** de algum insumo, recusa sem mudar nada e diz o que falta.
  - Preparo **sem receita**: a produção entra sem baixar insumo (custo = o registrado).
- **Custo real**: custo de 1 unidade = **custo dos insumos baixados ÷ quantidade produzida**. Se rendeu menos que o planejado, cada unidade fica mais cara. Com saldo antes, vale a **média ponderada** (`custoMedio`): (saldo antes × custo antes + produzido × custo da produção) ÷ (saldo antes + produzido).
- **Quem consome paga o custo real**: a cozinha (e as receitas que usam o preparo) usa o custo guardado do preparo; os insumos dele **não entram de novo** (nem no custo, nem no estoque). Sem produção registrada, vale o custo pela receita ou o registrado.
- **Na cozinha**: a etapa que usa o preparo o desconta do saldo (a baixa de sempre, `conferirTarefa`); a etapa que o produz o registra. A produção da cozinha sem custo informado entra pelo custo da receita do momento e entra na média.
- **Perda e Ajuste** do preparo: as regras do item 5 (a entrada é só por Produzir).
- **Precisa produzir**: quando o saldo não cobre **o que os pedidos em produção ainda vão usar** mais o **estoque mínimo** (opcional). Sugestão = demanda + mínimo − saldo. A demanda conta as unidades dos pedidos com pagamento confirmado, fora da lixeira, não cancelados e não entregues, menos as que a cozinha já começou na etapa que usa o preparo.
- **Quem usa**: as receitas novas que têm o preparo como componente, a receita da planilha do bloco e os produtos dessas receitas.
- **Dados antigos**: os preparos já guardados continuam como estão (os campos novos — estoque mínimo e custo real — são opcionais e nascem na primeira gravação ou produção). O antigo "Registrar Pronto" (que entrava sem baixar insumo) virou "Produzir".

**Exemplo fictício:** massa com 500 g de farinha (R$ 20/kg) e 2 ovos (R$ 1 cada), rende 1 kg. Feita 2 vezes: baixa 1 kg de farinha e 4 ovos = **R$ 24**. Saiu 1.600 g (não os 2.000 g planejados): custo real = 24 ÷ 1.600 = **R$ 0,015 por g**.

---

## 11. Planejar um Evento pelo PAX

Arquivo: `src/dominio/evento.ts` (a conta) e `src/adm/pax-dos-produtos.tsx` (a tela). Tela: **Cardápio › Produtos, campo "PAX (Pessoas)"** no alto da lista. A tela Produção › Planejar Evento saiu em 16/10/2026 (a dona planeja pelo PAX); a conta é a mesma.

Com o PAX preenchido, cada produto mostra o **Consumo por Pessoa** (editável na linha e guardado no produto) e a **Quantidade para N Pessoas**; as caixas escolhem os produtos do plano, e **"Ingredientes para N Pessoas"** abre o necessário, o que tem no estoque e o que comprar. O Por Pax da planilha continua guardado para a conta da planilha.

1. **Consumo por pessoa** de cada produto, nesta ordem (nada inventado):
   1. o informado no produto (Consumo por Pessoa: g, ml ou und por pessoa, ou Pessoas por Unidade);
   2. "Serve Pessoas" do cadastro do produto (pessoas por unidade);
   3. nos produtos da planilha, o **Peso Unitário** da planilha de produtos (coluna F, gramas por pessoa — a mesma conta do Rendimento em Pessoas);
   4. os **gramas por pessoa** do resumo da ficha da receita da planilha (preparo principal), quando se sabe o peso de 1 unidade do produto;
   5. nenhum: a tela pede para preencher.

   Na linha do produto dá para trocar o consumo: fica guardado no produto.
2. **Unidades** = convidados × consumo ÷ peso de 1 unidade (ou convidados ÷ pessoas por unidade), **arredondadas para cima só no fim**. Dá para editar as unidades.
3. **Ingredientes**: pelas fichas técnicas (as mesmas contas da produção): receita da planilha pelo Peso da Receita; receita nova pelo peso de 1 unidade ÷ Rendimento Total (com o FC dos insumos).
4. **Preparos prontos**: entram como preparos (o que está pronto não conta os insumos de novo). **Só o que falta** de cada preparo é desmontado nos insumos da receita dele (também preparo dentro de preparo).
5. **Junta** os insumos repetidos entre os produtos (na unidade do cadastro: 300 g + 0,2 kg = 0,5 kg) e compara com o saldo.
6. **Comprar** = necessário − saldo, **arredondado para cima** (g, ml e und inteiros; kg e L no grama). Dá para editar.
7. **Gerar Lista de Compras** põe os insumos na lista com a origem **"PAX: N Pessoas"**, sem duplicar: gerar de novo troca a quantidade; o que saiu do plano deixa de pedir; o já comprado fica. Uma lista de PAX por vez: gerar com outro número de pessoas troca o que estava pendente do anterior.
8. **Planejar nunca baixa o estoque.** Nada do plano fica guardado além do consumo por pessoa de cada produto e da lista de compras gerada. Os planos guardados pela tela antiga só são lidos (para o nome das compras antigas "Evento: <nome>").

**Exemplo (dados da planilha):** Torta de Limão com Merengue 20 cm: 1.050 g por unidade, 70 g por pessoa. Para 30 convidados: 30 × 70 ÷ 1.050 = **2 tortas**; para 31: 2,07 → **3 tortas**. O leite condensado de 2 tortas: 2.100 g de torta × (1.000 g de creme ÷ 1.800 g) × (750 g ÷ 1.000 g) ≈ **875 g**.

**Regra pendente (dona decidir):** nos produtos da planilha, o Peso Unitário (coluna F) e os gramas por pessoa da ficha da receita podem ser diferentes (ex.: Torta de Frango 20 cm: 40 g na planilha de produtos, 220 g na ficha). O sistema usa o da planilha de produtos, que é o do produto; a dona pode trocar na linha do produto (PAX).
