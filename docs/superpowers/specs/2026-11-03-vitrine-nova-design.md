# Vitrine nova (03/11/2026)

## Por que

A dona quer uma vitrine mais bonita e mais fácil de comprar, inspirada no cardápio do Lili Quitutes
(https://menu.blipero.com/lili-quitutres), mantendo as cores, as letras e o jeito do nosso sistema. Ela aprovou o
desenho de todas as partes (`.superpowers/brainstorm/.../vitrine-v1.html`), tirando o botão "Calcular taxa de entrega".

A outra mudança grande do pedido: **a vitrine abre sem login**. O login só é pedido quando o cliente quer fechar a
compra. Isso desfaz a decisão de 26/10/2026 (a loja exigia a conta).

## O que ela pediu, nas palavras dela

- O banner logo quando entra na vitrine.
- A organização por categoria.
- A aba Meu perfil com as informações de cada cliente, sem foto.
- O carrinho completo.
- Manter o padrão de cores e layout do nosso sistema.
- Abrir direto, sem login; login só para efetuar a compra.
- Sem o botão "Calcular taxa de entrega" no topo.

## Partes

### 1. Topo
- Logo pequeno ou nome do buffet à esquerda; busca no cardápio; tema claro e escuro (o botão que já existe); sacola
  com a bolinha da quantidade; "Entrar" (sem login) ou o primeiro nome do cliente, que abre Meu perfil.
- Sem o botão "Calcular taxa de entrega".

### 2. Capa (banner)
- Foto de capa larga do buffet, cantos arredondados, com um cartão branco embaixo: o logo por cima da foto, o nome do
  buffet, uma frase curta e "Entrega" / "Retirada" conforme o buffet oferece.
- **Novo em Configurações › Identidade visual:** "Foto de capa" (JPG, PNG ou WebP, como o logo) e "Frase da vitrine"
  (texto curto). Sem foto de capa, a faixa usa a cor de destaque do conjunto de cores do buffet. Sem frase, a linha
  não aparece.
- O selo "Aberto/Fechado" do Lili **não entra**: o nosso sistema não tem horário de abertura da loja (decisão minha,
  para não inventar regra).

### 3. Categorias e produtos
- Botões das categorias (só as que têm produto na vitrine), presos no alto ao rolar. Clicar leva até a categoria; ao
  rolar, a categoria do trecho visível fica marcada. Todas as categorias aparecem na página, uma seção por categoria
  com o título e uma linha fina.
- Cartões em duas colunas no computador e uma no celular: foto, nome, descrição curta (a informação de venda que já
  existe no produto), preço e o botão "+". Depois de adicionar, o "+" vira "− 1 +" ali mesmo.
- Esgotado Visível: cartão apagado, selo "Esgotado", sem "+". Fora da vitrine: não aparece. (Como hoje.)
- Clicar no cartão abre o detalhe do produto que já existe.
- A escolha "lista ou cartões" de Configurações continua valendo (decisão minha: a lista atual fica como está para
  quem escolheu lista; os cartões novos substituem os cartões atuais).
- Barra escura presa embaixo quando a sacola tem item: quantidade, total e "Ver sacola".

### 4. Sacola completa (página `/sacola`)
- Título "Sua sacola", voltar, "Limpar".
- Cada item: foto, nome, unidade de venda, "− n +", preço da linha.
- "+ Adicionar mais itens" volta para a vitrine.
- "Como quer receber?": Entregar ou Retirada (só as que o buffet oferece). A escolha segue para o Finalizar.
- Subtotal, frete e total. Frete: na retirada, "Sem frete"; na entrega, se o cliente já entrou e tem endereço
  guardado, o frete calculado; senão, "Calculado no próximo passo".
- Barra de baixo: total e "Continuar pedido".
- Ao continuar sem login: a janela "Entrar para continuar" abre por cima (e-mail, senha, Esqueci a senha, Entrar com
  Google quando estiver ligado, Criar conta). A sacola não se perde. Depois de entrar, segue para o Finalizar.

### 5. Meu perfil (sem foto)
- Menu: Meus dados, Meu endereço, Meus pedidos, Trocar senha, Sair.
- Meus dados: nome, sobrenome, e-mail (só leitura) e WhatsApp, com "Editar".
- Meu endereço: o endereço de entrega guardado na conta, com "Editar". **Um endereço só**, como a conta guarda hoje
  (decisão minha, para não mudar o banco; mais de um endereço fica para depois, se ela quiser).
- Meus pedidos: a lista que já existe (número, data, total, situação), abrindo o pedido.
- Trocar senha: o fluxo de troca que já existe.

### 6. Celular
- As mesmas partes em uma coluna; no topo, ícones de busca, sacola e perfil.

## O que muda no servidor (autorizado por ela ao pedir a vitrine sem login)

- Ler sem login: produtos da vitrine, embalagens da vitrine e as respostas vazias de receitas e preços (as mesmas
  regras de hoje para o cliente, abertas para quem não entrou). Nada do ADM sai.
- Identidade visual: guardar a foto de capa (como o logo) e a frase da vitrine.
- Nenhuma tabela nova; nenhuma migração do banco, se a identidade continuar no mesmo lugar onde já está guardada.

## Decisões minhas (para a dona conferir)

1. **Entrega ou retirada:** a escolha da sacola vem marcada no Finalizar, que continua deixando trocar. Se o buffet só
   oferece um dos dois, a sacola mostra só esse, já marcado.
2. **Frete na sacola:** só calcula quando o cliente já entrou e tem endereço completo guardado; usa o mesmo cálculo do
   Finalizar (a resposta fica guardada, então voltar à sacola não gasta consulta nova). Endereço incompleto, cálculo
   desligado ou falha: "Calculado no próximo passo".
3. **Sem login:** as leituras abertas usam exatamente as mesmas respostas que o cliente recebe hoje (`vitrine(r)`,
   embalagens da vitrine, receitas e preços vazios). Criar pedido, calcular frete e o resto continuam só com login.
4. **Páginas públicas:** a vitrine, o detalhe do produto e a sacola. Meu perfil, Finalizar e os pedidos pedem login.
   "Entrar" no topo vai para a página de entrar, que volta para onde a pessoa estava.
5. **Janela de entrar na sacola:** e-mail e senha ali mesmo. "Criar conta" e "Esqueci minha senha" abrem as páginas que
   já existem e voltam para a sacola depois; a sacola fica guardada no navegador, então nada se perde.
6. **Foto de capa:** guardada como o logo (mesmo tipo de arquivo, até 1 MB; frase até 140 caracteres, como combinado no plano, endereço com versão para não
   mostrar a foto antiga), uma por buffet, sem versão para o modo escuro. A frase fica junto da identidade visual.
7. **Meu perfil:** uma página `/perfil` com as abas; `/meus-pedidos` e `/meus-pedidos/:id` continuam funcionando,
   porque os e-mails apontam para eles.
8. **Modo lista:** também ganha a barra de categorias presa no alto, a barra da sacola embaixo e o "− 1 +".

## Fora do escopo

- Botão de calcular taxa no topo (ela tirou).
- Selo aberto/fechado e horário da loja.
- Cupom de desconto (aparece no Lili, ela não pediu).
- Foto do cliente no perfil.
- Mais de um endereço por cliente.
- Mudanças no Finalizar além de receber a escolha de entrega ou retirada vinda da sacola.

## Regras que ficam

- Cores só pelos tokens do tema (cada buffet tem o seu conjunto de cores e o modo escuro).
- Letras: Archivo nos títulos, Inter no texto.
- Textos no padrão de escrita do projeto (`docs/padrao-de-escrita.md`, verificador `scripts/padrao-dos-textos.mjs`).
- O preço sempre vem pronto do servidor; o frete do pedido continua sendo recalculado no servidor ao gravar.
- Esta mudança é feita no ramo `vitrine-nova`. O ramo `loja-com-barra` (endereço de cada buffet com barra) mexe nas
  mesmas telas: quem publicar depois junta os dois.
