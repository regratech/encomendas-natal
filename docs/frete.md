# Frete pela Distância

> **16/10/2026: o cálculo pela distância está DESLIGADO de fábrica.** A pedido da dona, o Finalizar mostra só **"Frete a Combinar"** (o buffet combina o frete pelo WhatsApp ao fechar o pedido): nenhuma consulta ao mapa (OpenRouteService) e nada somado ao total. Todo o código, a conta e os valores abaixo continuam guardados. Para voltar a calcular: **Configurações › Frete › Calcular Frete por Distância** (marcar e salvar). O liga/desliga de antes (`ligado`, que vinha ligado) não vale mais. Os pedidos já feitos não mudam.

Decisão da dona (15/10/2026): o frete é calculado pela **distância de ida** (não ida e volta), medida pelas ruas pelo **OpenRouteService**, do endereço de saída das entregas até o endereço do cliente. Ela pediu que os valores fossem propostos a partir da região dela (São Paulo) e de como os aplicativos de entrega cobram. Os valores abaixo são **a proposta de fábrica**: ela muda tudo em **Configurações › Frete**, sem mexer no código.

> Pesquisa feita em 15/10/2026. Os aplicativos mudam os preços com frequência e cobram preço dinâmico (horário, demanda). Nenhum deles publica hoje uma tabela completa e atual de moto e carro para São Paulo; por isso a proposta junta as referências públicas que existem, com a data de cada uma.

---

## 1. O que a Pesquisa Encontrou

| Serviço | O que a fonte diz | Data da fonte | Fonte |
|---|---|---|---|
| **Lalamove** (página oficial de preços de São Paulo) | Utilitário: tarifa base **a partir de R$ 27,00 (0 a 2 km)**; **R$ 2,70/km** de 2 a 15 km; **R$ 1,50/km** de 15 a 25 km; **R$ 1,00/km** acima de 25 km. Moto (LalaGo, LalaPro), Carro Hatch e Sedan: "consulte o app" (sem tabela pública). | página © 2026, lida em 15/10/2026 | https://www.lalamove.com/pt-br/detalhes/sao-paulo |
| **Lalamove** (reportagem) | Moto LalaGo: **R$ 9,00 até 4 km + R$ 1,00/km**; Moto LalaPro em São Paulo: **R$ 12,00 até 4 km + R$ 2,00/km**. | 28/02/2020 (atualizada 25/03/2020) | https://www.techtudo.com.br/noticias/2020/02/lalamove-vale-a-pena-conheca-aplicativo-de-delivery-rival-do-rappi.ghtml |
| **iFood** (o que o entregador de moto e carro recebe) | Taxa mínima por entrega de **R$ 7,50** (desde 01/06/2025) e **R$ 1,50 por km** além de 4 km. É o repasse ao entregador: o cliente paga mais que isso. | 29/04/2025 e 30/04/2025 | https://sbtnews.sbt.com.br/noticia/brasil/ifood-anuncia-reajuste-na-taxa-de-entrega-mas-abaixo-do-pleiteado-pela-categoria · https://meutudo.com.br/blog/noticias/2025/04/30/reajuste-nas-taxas-do-ifood-comeca-a-partir-de-junho-entenda/ |
| **Uber Flash** (lançamento da moto em São Paulo) | Moto: preço base R$ 1,40 e R$ 1,01/km; carro: R$ 1,98 e R$ 1,34/km (mais o tempo). Simulação da zona norte até a Avenida Paulista: **cerca de R$ 26 de moto e R$ 34 de carro** (o carro sai uns 30% mais caro). Moto limitada a 10 kg e a uma bolsa de 40 × 38 × 45 cm. | 2021 | https://tecnoblog.net/noticias/uber-flash-moto-chega-a-sao-paulo-rio-de-janeiro-e-mais-20-cidades/ |
| **99 Entrega** | Nenhuma tabela pública atual de preço por km nem de valor mínimo para São Paulo foi encontrada. | 15/10/2026 | (sem fonte confiável) |

**O que se repete nas fontes:** todos cobram uma **taxa de saída que já inclui os primeiros 2 a 4 km** e depois um **valor por km** que fica entre R$ 1,00 e R$ 2,70; o carro sai por volta de **30% mais caro** que a moto.

---

## 2. A Proposta para o Buffet (Valores de Fábrica)

| Campo em Configurações › Frete | Valor de fábrica | Por quê |
|---|---|---|
| **Taxa de Saída** (já cobre os primeiros km) | **R$ 12,00** | É a taxa da moto profissional da Lalamove em São Paulo (R$ 12,00 até 4 km) e fica acima do mínimo que o iFood repassa ao entregador (R$ 7,50), que não inclui a margem do serviço. |
| **Km Incluídos na Taxa de Saída** | **4 km** | Lalamove (moto) e iFood usam 4 km. |
| **Valor por Km Adicional** | **R$ 2,00** | Lalamove LalaPro em São Paulo (R$ 2,00/km), entre o repasse do iFood (R$ 1,50) e o utilitário da Lalamove (R$ 2,70). |
| **Valor Mínimo** | **R$ 12,00** | Igual à taxa de saída (fica como campo à parte para a dona poder subir o mínimo sem mexer na taxa). Vazio = sem mínimo. |
| **Limite de Distância** | **30 km** | Cobre a cidade de São Paulo e boa parte da região metropolitana. Acima disso o frete fica "A Combinar" (a dona combina pelo WhatsApp). A Lalamove muda de faixa em 15 e 25 km, sinal de que viagens longas têm outro custo. Vazio = sem limite. |
| **Arredondar para Cima a Cada** | **R$ 0,50** | Valores redondos para o cliente (R$ 31,20 vira R$ 31,50). 0 = só os centavos. |
| **Veículo das Entregas** | **Carro** | Encomendas de buffet (tortas, travessas, pratos principais) costumam não caber na bolsa de moto (o Uber Flash Moto aceita até 10 kg e 40 × 38 × 45 cm). |
| **Multiplicador do Carro** | **× 1,3** | Na simulação do Uber Flash, o carro saiu cerca de 30% mais caro que a moto (R$ 34 contra R$ 26). Com "Moto", o multiplicador não entra. |
| **Endereço de Saída das Entregas** | vazio | Vazio = o **Endereço de Retirada** (Configurações). Preencha se as entregas saem de outro lugar (a cozinha, por exemplo). |

### Exemplos (com os valores de fábrica, de carro)

| Distância de ida | Conta | Frete |
|---|---|---|
| 3 km | R$ 12,00 × 1,3 = R$ 15,60 | **R$ 16,00** |
| 10 km | (R$ 12,00 + 6 km × R$ 2,00) × 1,3 = R$ 31,20 | **R$ 31,50** |
| 20 km | (R$ 12,00 + 16 km × R$ 2,00) × 1,3 = R$ 57,20 | **R$ 57,50** |
| 35 km | acima de 30 km | **A Combinar** |

---

## 3. Como o Sistema Calcula

Arquivos: `src/dominio/frete.ts` (a conta), `server/frete.ts` (o mapa), `src/dados/repositorios.ts` (`frete.calcular`), `server/politica.ts` (quem pode).

1. **Endereço completo**: precisa de CEP (8 números), rua, número e cidade. Faltando, a tela pede para completar e o frete fica "A Combinar".
2. **Achar o endereço no mapa** (`geocode/search` do OpenRouteService, só no Brasil, perto da saída das entregas): rua, número, bairro, cidade, UF e CEP. Sem resultado (ou com pouca confiança), tenta de novo sem o número.
3. **Medir a ida pelas ruas** (`v2/directions/driving-car`), em km com uma casa.
4. **A conta**: taxa de saída + (km além dos incluídos × valor por km); × multiplicador, se for de carro; no mínimo o valor mínimo; arredondado para cima. Acima do limite: "A Combinar".
5. **No pedido**: o servidor faz a conta **de novo** ao gravar (o valor que a tela manda nunca vale). Se der diferente do que o cliente viu, a encomenda volta para ele conferir o total novo. O pedido guarda a **distância, o valor, a regra usada (todos os números) e a data e hora**. Esse frete **nunca muda depois** (nem se a dona mudar a regra, nem por uma gravação da tela do ADM). Os pedidos de antes desta regra não têm frete guardado e continuam mostrando "A Combinar". Na retirada não há frete.
6. **Se o mapa falhar** (fora do ar, cota esgotada, endereço não achado), a encomenda **não trava**: segue com o frete "A Combinar", como era antes.

### Cache e Limites

- Cada endereço achado e cada distância ficam guardados **30 dias** (o endereço não encontrado, 1 dia), no arquivo `dados/frete.cache` (fora do git). O mesmo endereço escrito de outro jeito (maiúsculas, acentos, espaços, complemento) usa o mesmo cache.
- Cada cliente pode fazer no máximo **15 consultas novas ao mapa a cada 10 minutos** (o que vem do cache não conta). Passando disso, o frete fica "A Combinar" até o tempo passar.
- Cota gratuita do OpenRouteService (plano Standard, lida em 15/10/2026 em https://openrouteservice.org/plans/): **Directions 2.000 por dia e 40 por minuto; Geocoding 1.000 por dia e 100 por minuto**. Cada endereço novo gasta 1 ou 2 buscas e 1 rota.

---

## 4. Como a Dona Liga o Cálculo (a Chave `ORS_API_KEY`)

1. Crie a conta gratuita em https://account.heigit.org (OpenRouteService) e copie a chave (API Key) do painel.
2. No computador do servidor, abra o arquivo `.env` na pasta do sistema (o mesmo das chaves do Supabase; ele fica fora do git) e acrescente uma linha:

   ```
   ORS_API_KEY=cole-a-chave-aqui
   ```

3. Desligue e ligue o servidor de novo (`npm start`, ou `npm run dev`). No console aparece se o frete está ligado; sem a chave aparece "Frete por distância desligado: falta ORS_API_KEY" e as entregas ficam com o frete a combinar.

A chave só é lida pelo servidor: ela **nunca vai para o navegador** (vai no cabeçalho dos pedidos ao mapa, nunca no endereço).

Teste com o mapa de verdade (poucas consultas, nada gravado no sistema):

```
ORS_API_KEY=cole-a-chave-aqui npx vitest run server/frete.integracao.test.ts
```
