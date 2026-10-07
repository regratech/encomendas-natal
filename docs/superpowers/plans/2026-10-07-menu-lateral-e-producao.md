# Menu lateral, Produção → Ingredientes → Lista de Compras e ajustes gerais — Plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

Pedido da dona em 07/10/2026 (rodada de ajustes gerais). Decisões dela:
- Tirar o botão do WhatsApp da parte de Entregas (Kanban). O do detalhe do pedido fica.
- **Agenda sai**: some a escolha de data/horário do cliente e a aba Agenda; **"Retirar no local" continua**, e o endereço de retirada passa para a página **Configurações** (a atual "Pagamento", que guarda chave PIX e WhatsApp).
- **PAX**: um campo "PAX (pessoas)" no topo da lista de Produtos; cada produto mostra o valor para essa quantidade de pessoas (valor por pessoa × PAX) e as unidades necessárias (PAX × Por pax). Só visualização, não muda preço.
- **Título**: tirar "Encomendas de Natal" de todo lugar (ADM: logo + "Administração"; loja: só a logo).
- **Lista de Compras**: ver e remover itens.
- Preservar o que funciona; não criar páginas fictícias (nada de "Categorias" ou "Clientes" que não existem).

## Global Constraints
- Projeto `C:/Users/regra/Downloads/encomendas-natal`. Nunca mexer em `C:/Users/regra/Downloads/gerador-cardapios`.
- Português; textos curtos; elegante, moderno, limpo; visual do Gerador (`.cartao`, `.sobretitulo`, `.numeros`, `.campo-caixa`, primary ocre, `font-titulo`); celular primeiro (360 px sem rolagem lateral da página).
- `src/dominio/planilha.test.ts` (225 valores da planilha) continua verde; contas não mudam.
- Dados guardados continuam funcionando (pedidos antigos com data, agenda guardada etc. não quebram nada).
- Nada vira pago sozinho; cliente nunca vê custo/margem/embalagem.
- Commits em português terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; `npm test` e `npm run tipos` verdes antes de cada commit; testes com comportamento real.

---

### Task 1: Navegação lateral, Agenda fora, Veículos dentro de Entregas, Kanban e títulos

- **Menu lateral (ADM)** no lugar das abas de cima: botão ☰ no topo (sempre visível) abre um painel lateral (Radix Dialog como "sheet" à esquerda, fecha com Esc/clique fora/ao escolher); no computador largo (≥ lg) o menu fica fixo à esquerda e o ☰ recolhe/expande. Estrutura baseada no que existe:
  - **Pedidos** — Todos os pedidos (`/adm/pedidos`) · Entregas (`/adm/entregas`) · Lixeira (`/adm/pedidos?aba=lixeira` ou a pílula existente)
  - **Produção** — Ingredientes (`/adm/producao`) · Lista de compras (`/adm/compras`, criada na Task 2 — aqui só o item de menu apontando para a rota)
  - **Cardápio** — Produtos · Receitas · Embalagens
  - **Relatório**
  - **Configurações** (atual "Pagamento": chave PIX, WhatsApp, endereço de retirada)
  Grupos com subitens expandem/recolhem (o grupo da página atual abre sozinho); item ativo destacado (fundo `bg-accent`, texto `primary-forte`, barra à esquerda); ícones lucide; separação clara entre grupo e subitem. Remover a barra de abas antiga (`src/adm/painel.tsx`).
- **Agenda fora**: remover a aba e a página Agenda, a escolha de data/horário do cliente (passo Entrega fica só com Receber em casa / Retirar no local + endereço), os limites/prazo e as referências (Kanban, detalhe, comanda, confirmação, Meus pedidos, acompanhar: mostrar data/horário **só se o pedido antigo tiver**). Endereço de retirada vai para Configurações (migrar o valor de `encomendas:agenda` se existir). Retirada só aparece se houver endereço configurado. Domínio de agenda que ficar sem uso: apagar.
- **Veículos dentro de Entregas**: a aba Veículos sai; na página Entregas, um botão "Veículos" (ícone `Car`) abre um painel lateral/Dialog com o cadastro (mesmo CRUD de hoje). O diálogo "Qual veículo leva?" ao mover para Em transporte continua. Rota `/adm/veiculos` redireciona para `/adm/entregas`.
- **Tirar o botão do WhatsApp do cartão do Kanban** (o do detalhe do pedido fica).
- **Kanban responsivo**: colunas com largura fluida (`minmax(220px,1fr)`) que dividem o espaço disponível; abaixo de ~md, uma coluna por vez com seletor de colunas em pílulas (contagem em cada) e setas, em vez de rolagem lateral; quando ainda precisar rolar (telas médias), barra fina e discreta (`scrollbar-width: thin`) só dentro do quadro e com sombra nas bordas indicando que há mais; a página nunca rola para o lado.
- **Títulos**: tirar "Encomendas de Natal" de todo lugar (topo, `<title>` → "Regra 3", cabeçalho da loja). ADM: logo + "Administração". Loja: só a logo (o h1 da loja vira um título discreto de categoria ou some — manter a página acessível com um h1 visualmente oculto "Produtos").
- **Logo leva sempre ao início**: na loja → `/`; no ADM → `/adm/pedidos`.
- **Setas de voltar** (`ArrowLeft`, "Voltar") onde não há caminho claro: detalhe do pedido (ADM), comanda, receita, produto (página), pedido do cliente, acompanhar, recuperar senha. Volta para a página anterior (`navigate(-1)`), com destino padrão quando não houver histórico. Não duplicar onde já existe "← Pedidos"/"← Receitas" (trocar esses pelo mesmo componente).
- Commit `feat(navegacao): menu lateral, Agenda fora, veículos em Entregas e Kanban responsivo`.

### Task 2: Produção → Ingredientes → Lista de Compras

- Analisar `src/dominio/producao.ts` e `src/adm/producao.tsx` (hoje: produtos do dia + ingredientes a comprar) e preservar o cálculo dos ingredientes (`ingredientesParaComprar`).
- **Produção (Ingredientes)**: escolhe a data ("Sem data" para pedidos sem data; datas vindas dos pedidos existentes) e mostra os produtos do dia (resumo curto) e a tabela **Ingredientes necessários** (nome, quantidade, unidade). Cada ingrediente tem um estado claro: **Disponível** (padrão) · **Falta** · **Na lista de compras**. Marcar "Falta" (caixa de seleção por linha, e "Marcar selecionados como faltando") adiciona à Lista de Compras na hora, sem sair da página; o estado muda para "Na lista de compras" (selo ocre com ícone `ShoppingCart`). Desmarcar remove da lista **só se** o item tiver vindo dessa produção e não tiver outra origem.
- **Lista de Compras** (`/adm/compras`): itens únicos por ingrediente (nome normalizado), quantidade somada por unidade, origem (datas/produções); ação **Remover**; botão **Imprimir**. Selecionar de novo um ingrediente que já está na lista não duplica (soma a quantidade da nova origem, se for outra produção; se for a mesma, nada muda).
- Dados: repositório `compras: { listar, adicionar(item, origem), remover(chave), removerOrigem(chave, origem) }` (chave `encomendas:lista-de-compras`); o estado "Falta" de cada ingrediente por produção também guardado (chave `encomendas:producao-faltas`), para reabrir a página e ver igual.
- A rota/menu "Lista de compras" já existe no menu (Task 1); se a Task 1 ainda não estiver junta, criar a rota em `app.tsx`.
- Remover um item da Lista de Compras desmarca o "Falta" desse ingrediente nas produções de origem (ele volta a "Disponível"), para as duas telas nunca discordarem.
- Testes de comportamento: marcar falta → aparece na lista; marcar de novo / outra produção → sem duplicar (quantidade somada por origem); remover da lista → volta a Disponível na produção; estados visíveis (Disponível · Falta · Na lista de compras).
- Commit `feat(producao): ingredientes com disponível/falta e lista de compras alimentada pela produção`.

### Task 3: Loja em lista, esgotados escondidos, PIX, embalagem sem unidade, Produtos com venda e PAX

- **Loja em lista**: produtos por categoria em lista compacta (linha: nome; preço "R$ x / unidade"; à direita **Adicionar**, que vira − n + quando está na sacola); várias linhas visíveis por tela; bonito no celular e no computador (no computador, lista centralizada com largura confortável). Tirar o cartão quadrado.
- **Esgotado some da loja**: produto com `ativo === false` não aparece para o cliente (nem na lista, nem na busca, nem ao repetir encomenda); a sacola descarta esses itens ao ler (aviso curto "Alguns itens esgotaram e saíram da sacola."), e a criação do pedido recusa produto esgotado mesmo vindo de estado antigo. Quando volta a ficar à venda, reaparece normalmente.
- **PIX**: logo abaixo da opção PIX, linha discreta associada a ela: "Precisa de outra forma de pagamento? **Fale conosco**" (link para o WhatsApp da loja com a mensagem pronta quando houver WhatsApp configurado; senão, só o texto "Entre em contato conosco."). Sem cara de aviso de erro.
- **Embalagem sem "Unidade"**: remover o campo do formulário, da lista e de onde mais aparecer (o dado antigo pode continuar guardado, só não aparece).
- **Lista de Produtos (ADM)**: tirar o custo da linha; deixar só o valor de venda. Campo **PAX (pessoas)** no topo da lista (vazio = desligado): quando preenchido, cada linha mostra também "Para N pessoas: R$ y" (valor por pessoa × N, arredondado) e "≈ U unidades" (N × Por pax). Não muda nenhum preço nem conta existente.
- Commit `feat(loja, adm): loja em lista, esgotados escondidos, PIX com contato, embalagem sem unidade e PAX na lista de produtos`.

### Task 4: Padrão único para seleções e números (depois das Tasks 1–3)

- Componentes em `src/componentes/ui/`: `Seletor` (select estilizado: altura 44 px, borda `input`, ícone `ChevronDown`, hover/focus/selecionado consistentes, opção de ícone à esquerda; nativo `<select>` por baixo para acessibilidade e celular) e `CampoQuantidade` (− valor +: botões de 40–44 px, valor central em destaque `font-semibold numeros`, limites min/max, estados desabilitados, teclado; versão compacta para listas). Substituir todos os `<select>` e controles − + do sistema por esses (loja/sacola, janela do produto, embalagem, detalhe do pedido, veículo, produção, relatório, configurações…).
- Commit `feat(visual): padrão único para seleções e quantidades`.

### Task 5: Revisão geral, conferência no navegador e GitHub
