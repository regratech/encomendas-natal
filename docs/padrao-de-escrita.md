# Padrão de escrita das telas

Revisão de 27/10/2026 (item 11 do pedido da dona de 26/10). Vale para todas as telas, mensagens, e-mails e impressões.
A conferência automática é `node scripts/padrao-dos-textos.mjs` (maiúsculas e traços; `--acentos` para os acentos).

## Glossário

| Use | Não use | Por quê |
| --- | --- | --- |
| **Salvar** | Gravar | É o botão de todas as telas. "Gravar" fica só nas mensagens internas do servidor. |
| **Excluir** | Remover, Deletar | Apagar um cadastro (receita, insumo, preparo, conjunto de cores, veículo). O resultado é "excluído". |
| **Remover** | Excluir, Apagar | Tirar de uma lista ou de um campo, sem apagar o cadastro (foto, vídeo, telefone, passo, item da sacola ou da lista de compras). |
| **Mover para a lixeira / Restaurar / Apagar de vez** | Excluir | Só para pedidos, que têm lixeira. "Apagar de vez" é o único apagar sem volta. |
| **Desativar / Reativar** | Inativar | O cadastro sai das listas de escolha e guarda o histórico. |
| **Pedido** | Encomenda | O registro: número, situação, lista, comanda. É o termo do ADM, da cozinha e do entregador. |
| **Encomenda** | Pedido | Só no que a cliente faz na loja: "Finalizar encomenda", "Confirmar encomenda", "Repetir encomenda" (o nome do sistema é Encomendas de Natal). |
| **Loja** | Site | As telas da cliente. **Vitrine** é como os produtos aparecem na loja ("Fora da vitrine"). |
| **Cliente / Entregador / Equipe** | Usuário | "Usuário" só em mensagens técnicas. |
| **Comanda** | Ficha do pedido | O que a cozinha faz e imprime. **Ficha técnica** é a da receita. |
| **Insumo / Preparo pronto** | Ingrediente cadastrado | "Ingrediente" é o que entra numa receita (insumo ou preparo pronto). |
| **Lista de compras** | Compras | Nome da página e do destino dos itens em falta. |
| **Começar / Concluir** | Iniciar / Finalizar | As etapas da cozinha. "Finalizar" fica só para a encomenda da cliente. |
| **PAX** | pax, Pax | Sigla da planilha da dona (pessoas). |
| **pelo menos** | ao menos, mínimo de | "Use pelo menos 6 caracteres". |
| **E-mail inválido. / WhatsApp com DDD.** | Informe um e-mail válido, WhatsApp incompleto | A mesma mensagem para o mesmo erro em todo lugar. |
| **›** | →, "," | Caminho de tela: "Entregas › Veículos", "Configurações › Acessos da equipe". |

## Maiúsculas

- Padrão de frase: maiúscula só na primeira letra e em nomes próprios, marcas e siglas (PIX, PAX, CEP, FC, kg, WhatsApp, Google Maps, Waze, YouTube, Vimeo, Instagram, Facebook, TikTok, Regra 3). Nunca "Primeira Letra De Cada Palavra".
- Nomes de produto, categoria, insumo e receita são dados: ficam como a dona escreveu ("Pratos Principais").
- Valor guardado no padrão antigo ("Em Andamento") não muda nos dados: a tela mostra o rótulo de `rotuloDoValor`/`emFrase` (src/lib/titulo.ts). No meio da frase, em minúscula ("A tarefa está em andamento").

## Pontuação

- Frase completa termina com ponto. Título, botão, rótulo, opção de lista e selo não têm ponto final.
- Sem traço como pontuação (— – ou " - " entre palavras): use vírgula, dois-pontos ou ponto. Intervalo com "a": "13:00 a 15:00", "0 a 99,9". Valor vazio é escrito ("Sem valor"), nunca "—".
- Hífen só dentro da palavra (e-mail, WhatsApp com DDD, 2026-10-27 guardado).
- Botões curtos e começando pelo verbo: "Salvar receita", "Excluir", "Registrar entrada".
- Não acrescentar texto de ajuda: a dona prefere telas limpas. Revisar é corrigir ou esclarecer o que já existe.
- Exceção de verdade: o comentário `padrão-dos-textos: manter` na linha ou na de cima.
