# Receitas editáveis, custo ligado e produto em tabela (desenho aprovado em 06/10/2026)

Pedido da dona depois da primeira etapa. Decisões dela (perguntas com opções):
- Passos que não existem na planilha (ex.: Torta de Limão não tem modo de preparo) → **escritos no ADM**, um campo por preparo; vazio mostra "Passo a passo ainda não cadastrado".
- Mudar preço/kg ou custo de um ingrediente muda o custo da receita **e o custo do produto** (e o preço do cliente): custo do produto = custo por kg do preparo principal × peso da receita (I). Ela aceitou que vários preços mudam em relação à planilha.
- Preço de ingrediente vale para **todas as receitas** com o mesmo nome (tabela única). Ingrediente nunca editado mantém o preço da planilha daquela linha.
- Embalagem continua **como a planilha**: somada depois da margem (Q = O + P).

## Receitas (ADM)
- Lista mais bonita: cartões com nome, categoria, nº de preparos e custo total.
- Receita: topo com rendimento (g), custo total e custo por kg + escala ½×/1×/2×/3× com a explicação curta "Escala: multiplica quantidades e custos para produzir mais (não muda preços)". Cada preparo é uma seção: etiquetas de informação (Produção, Validade, Descongelamento, Regeneração), tabela de ingredientes, passo a passo numerado, observações.
- Em cada ingrediente, **Preço/kg** e **Custo** editáveis (na escala 1×): editar o custo recalcula o preço/kg (preço = custo ÷ qtd bruta × 1000). Grava na tabela única de preços.
- Ingrediente que é outro preparo da mesma receita (ligação gravada na semente): preço/kg = custo por kg desse preparo, não editável, com a indicação "do preparo X".
- Passo a passo editável por preparo (um passo por linha).
- Resumo do preparo recalculado (custo total, custo por kg).

## Produto (ADM)
- Ao abrir, **tabela** com as colunas da planilha, nesta ordem: UND, Por pax ✎, Qtde total, Peso unitário ✎, Total (g), FC, Peso da receita, Rendimento por pessoas, Custo, Mark up, % de venda ✎, Lucro por item, Custo sem embalagem, Valor embalagem (escolha), Valor total unitário, Valor por pessoa, Valor sugerido de venda.
- Campo **PAX** no topo (padrão 10) muda Qtde total e Total. Valor por pessoa continua com PAX base 10 (o que o cliente vê).
- Continuam editáveis só % de venda, Por pax, Peso unitário e a embalagem (agora com a opção "Sem embalagem").
- Desktop e celular: tabela de duas colunas (coluna da planilha · valor), agrupada em Quantidades / Custo e margem / Venda.

## Embalagens
- No formulário da embalagem, "Usar nos produtos": lista de produtos com caixa de marcar. Marcar troca a embalagem do produto para esta; desmarcar deixa o produto "Sem embalagem". O preço muda na hora.

## Fora
Cadastro de ingredientes novos, unidades além de g/ml, ligação de custo ao PAX (continua REGRA PENDENTE).
