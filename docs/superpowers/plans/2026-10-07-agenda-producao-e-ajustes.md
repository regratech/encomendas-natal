# Agenda, produção, veículos e ajustes — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agenda de entregas/retiradas no ADM, retirada no local, CEP que preenche o endereço, observações, acompanhar pelo link, repetir encomenda, lista de produção, comanda, relatório, veículos, aviso no WhatsApp, produtos novos e esgotados, salvar manual na janela do produto, logo da Regra 3, botão do Google preparado, aba "Todos" e lixeira nos pedidos, compra só por unidade, e correções (Kanban, embalagem, escala).

**Architecture:** o mesmo app (React + Vite + TS + Tailwind; dados no navegador por trás de repositórios assíncronos). Regras puras em `src/dominio`; dados em `src/dados/repositorios.ts`; telas em `src/cliente` e `src/adm`.

Pedido da dona em 07/10/2026 — decisões dela:
- Agenda (datas, horários, limite por dia, prazo final) **configurada por ela no ADM**.
- **Sem taxa de entrega por enquanto** (continua "Entrega: a combinar"; nada de tabela de taxa).
- WhatsApp: **um toque no ADM** — botão "Avisar cliente no WhatsApp" com a mensagem pronta (não automático).
- Google: **botão pronto, desligado** ("Disponível em breve") até a hospedagem.
- Veículos: **veículo + motorista, escolhido ao mover para "Em transporte"**.
- Excluir pedido: **lixeira com restaurar** e apagar de vez com aviso.
- Janela do produto: **salvar manual + aviso "Deseja sair sem salvar?"**.
- Logo: **a do Gerador** (`public/logo-regra3-escuro.png` para fundo claro, `public/logo-regra3-claro.png` para fundo escuro — já copiadas).
- Cliente compra **só por unidade** (some a opção Pessoas na loja).
- Área de produtos do ADM: lista; a planilha só aparece ao clicar (já está assim; manter).

## Global Constraints

- Projeto `C:/Users/regra/Downloads/encomendas-natal`, branch `etapa-agenda-e-producao`. Nunca mexer em `C:/Users/regra/Downloads/gerador-cardapios`.
- Português em tudo; textos curtos; **elegante e intuitivo** em todas as partes; visual do Gerador (`.cartao`, `.sobretitulo`, `.numeros`, `.campo-caixa`, primary ocre, `font-titulo`); celular primeiro (360 px sem rolagem lateral).
- Não inventar regra de negócio: o que a dona não definiu fica configurável no ADM ou marcado `// REGRA PENDENTE:`.
- A planilha é a referência: `src/dominio/planilha.test.ts` (225 valores) continua verde.
- Nada vira pago sozinho; entrega só muda pelo ADM; cliente nunca vê custo, margem, %, embalagem.
- Commits `feat(…)`/`fix(…)` em português terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. `npm test` e `npm run tipos` verdes antes de cada commit. Testes com comportamento real.

---

### Task 1: Correções e verificações

- **Kanban** (`src/adm/entregas.tsx`): cartões nunca mais largos que a coluna (`w-full min-w-0`, colunas de largura fixa ~240–260 px com `shrink-0`), valor sem corte (`whitespace-nowrap`, fonte um pouco menor se preciso), selo da situação numa linha (texto compacto), botões ◀ ▶ alinhados à direita; o quadro ocupa a largura da tela no computador (contêiner próprio mais largo) e rola para o lado só dentro dele. Teste: o cartão tem as classes de largura; o valor aparece inteiro.
- **Compra só por unidade** (`src/cliente/cartao-do-produto.tsx`, `sacola.tsx`): tirar o seletor Unidades/Pessoas e a linha "ou R$ x / pessoa"; o cartão mostra "R$ x / unidade". Linhas antigas da sacola em "pessoas" (guardadas no navegador) são descartadas ao ler. O domínio continua aceitando `modo` (pedidos antigos), mas a loja só cria `unidades`.
- **Verificar embalagem → preço** (ADM e cliente): teste de tela que troca a embalagem de um produto no ADM (janela) e confere o novo valor total unitário na lista do ADM **e** na loja (mesmo `repositorios`). Corrigir se não mudar.
- **Verificar escala ½× 2× 3×** da receita: teste que confere quantidades, custos e total de um preparo em ½×, 2× e 3× contra 1× (×0,5, ×2, ×3, arredondado a centavos) e que o preço/kg não muda. Corrigir se algo não acompanhar.
- **Pedidos — aba "Todos" e lixeira** (`src/adm/pedidos.tsx`, `pedido-adm.tsx`, repositório): pílula **Todos** primeiro (padrão), depois os 4 grupos e **Lixeira**. No detalhe do pedido, botão ghost **Excluir** (ícone `Trash2`) → pedido vai para a lixeira (`excluidoEm` no pedido; some das outras abas, do Kanban e do cliente). Na Lixeira: **Restaurar** e **Apagar de vez** (Dialog "Apagar o pedido #0001 para sempre?" — apaga também o comprovante). Repositório: `pedidos.excluir(id)`, `pedidos.restaurar(id)`, `pedidos.apagar(id)`; `listar()` devolve todos com `excluidoEm`; telas filtram.
- Commit `fix(…): Kanban sem cartão cortado, compra por unidade, aba Todos e lixeira de pedidos`.

### Task 2: Logo da Regra 3 e botão do Google

- `src/componentes/topo.tsx`: no lugar do quadrado "R3", a logo (`/logo-regra3-escuro.png`, altura ~22–26 px, `alt="Regra 3"`); no modo escuro do sistema, `/logo-regra3-claro.png` (`<picture>` com `prefers-color-scheme`). Ao lado, "Encomendas de Natal" (cliente) e o selo Administração (ADM) como hoje; no celular, só a logo + selo.
- Telas de Entrar/Criar conta (cliente) e Acesso administrativo: logo centralizada acima do cartão (como no site de eventos).
- Entrar e Criar conta do cliente: separador "ou" e botão **Entrar com o Google** (ícone do Google em SVG inline, `outline`, largo), desligado com o texto pequeno "Disponível em breve" (`// REGRA PENDENTE: login com Google liga na hospedagem`).
- Commit `feat(visual): logo da Regra 3 e botão Entrar com o Google preparado`.

### Task 3: Produtos — salvar manual, novos produtos e esgotado

- **Janela do produto** (`src/adm/janela-do-produto.tsx`) e página do produto: os campos editáveis (Por pax, Peso unitário, % de venda, Embalagem) guardam um **rascunho**; os valores calculados da janela acompanham o rascunho; rodapé ganha **Salvar** (primário, desabilitado sem mudanças) ao lado de Fechar. Fechar/Esc/clique fora/sair da página com mudanças → Dialog "Deseja sair sem salvar?" com **Continuar editando** e **Sair sem salvar**. Salvar: valida, grava só os campos mudados (relendo o produto guardado), "Salvo" e mantém aberta. `beforeunload` também avisa.
- **Esgotado**: cada produto ganha `ativo` (padrão true). Na lista do ADM, um interruptor "À venda / Esgotado" por produto (salva na hora, é um controle de estado e não de preço). Na loja, produto esgotado aparece no fim da categoria, apagado, com "Esgotado" no lugar do botão Adicionar; a sacola remove itens esgotados ao finalizar com aviso curto.
- **Novo produto**: botão **+ Novo produto** na aba Produtos → janela com os campos da planilha: Nome, Categoria (select das 5), UND, Por pax, Peso unitário (g), Peso da receita (g), Custo (R$), % de venda, Embalagem, Receita (select opcional com as receitas; "Sem receita"). Validações iguais às dos campos de preço; nome obrigatório e único. O custo digitado é o "custo da planilha" do produto. Id = slug do nome.
- Commit `feat(adm): salvar manual com aviso, produtos novos e esgotados`.

### Task 4: Agenda, retirada no local e CEP

- **ADM › Agenda** (nova aba, ícone `CalendarDays`, depois de Entregas): 
  - **Prazo final** para encomendas (data e hora; vazio = sem prazo).
  - **Endereço de retirada** (texto; vazio = retirada desligada).
  - **Datas**: lista de datas com, para cada uma, horários (faixas "10:00–12:00", adicionar/remover), **limite de pedidos** (número; vazio = sem limite) e se vale para **Entrega**, **Retirada** ou ambas. Adicionar/remover datas. Mostra quantos pedidos já há em cada data.
  - Repositório `agenda: { obter(), salvar() }` (chave `encomendas:agenda`), começa vazia. `// REGRA PENDENTE:` nada de data fixa inventada.
- **Cliente — finalizar**: passo Endereço vira **Entrega** com: escolha **Receber em casa** / **Retirar no local** (retirada só aparece com endereço de retirada configurado); **data** (só datas futuras com vaga, do tipo escolhido) e **horário**; endereço só para "Receber em casa". Sem datas configuradas: aviso "As datas serão informadas em breve" e segue sem data (como hoje). Depois do prazo final: a loja mostra "Encomendas encerradas" e não deixa finalizar.
- **CEP**: ao completar 8 dígitos, busca no ViaCEP (`https://viacep.com.br/ws/<cep>/json/`) e preenche endereço, bairro, cidade e UF (sem erro: deixa digitar à mão; mensagem curta "CEP não encontrado").
- Pedido guarda `entrega: { tipo: 'entrega' | 'retirada', data?: string, horario?: string }`; aparece na confirmação, em Meus pedidos, no ADM (detalhe, lista e Kanban).
- Commit `feat(agenda): datas e horários configurados no ADM, retirada no local e CEP que preenche o endereço`.

### Task 5: Cliente — observações, acompanhar pelo link e repetir

- **Observações** (textarea opcional, 300 caracteres, "Ex.: sem castanhas") no último passo do finalizar; mostra na confirmação, no pedido do cliente, no detalhe do ADM e na comanda.
- **Acompanhar pelo link**: rota pública `/acompanhar/:id` (não exige conta) com nº do pedido, linha do tempo da entrega (5 etapas, a atual em destaque), situação do pagamento, data/horário e tipo; sem dados pessoais além do primeiro nome. Botão **Copiar link de acompanhamento** na confirmação e no pedido do cliente. (Sem servidor, só abre no mesmo navegador — `// REGRA PENDENTE:` vale para qualquer aparelho quando houver banco.)
- **Repetir encomenda**: em Meus pedidos e no pedido, botão **Repetir encomenda** → coloca os itens (por unidade, produtos ativos, preço de hoje) na sacola e abre a sacola; aviso curto se algum item não estiver mais à venda.
- Commit `feat(cliente): observações, acompanhar pelo link e repetir encomenda`.

### Task 6: Veículos e aviso no WhatsApp

- **ADM › Veículos** (aba, ícone `Car`): cadastro com Nome/modelo, Placa, Motorista (nome) e WhatsApp do motorista; editar; remover (com aviso; não remove dos pedidos já entregues).
- Ao mover um pedido para **Em transporte** (Kanban ou detalhe): Dialog "Qual veículo leva?" com a lista (ou "Sem veículo"); o pedido guarda `veiculoId`; o cartão do Kanban e o detalhe mostram o veículo; o detalhe permite trocar.
- **Avisar cliente no WhatsApp**: no detalhe do pedido e no cartão do Kanban (ícone), link `wa.me` para o WhatsApp do **cliente** com mensagem pronta conforme a situação, ex.: "Olá, <primeiro nome>! Sua encomenda #0001 está <situação da entrega em minúsculas>." (+ "Acompanhe: <link>"). Depois de mudar a situação, um aviso discreto "Avisar cliente no WhatsApp" aparece junto do "Salvo". `// REGRA PENDENTE: envio automático pela API do WhatsApp Business`.
- Commit `feat(adm): veículos com motorista e aviso ao cliente no WhatsApp`.

### Task 7: Produção, comanda e relatório

- **ADM › Produção** (aba, ícone `ChefHat`): escolhe a **data** (da agenda; "Sem data" para pedidos sem data). Mostra:
  - **Produtos**: soma de unidades por produto (pedidos não excluídos daquela data; opção de incluir só pagamento confirmado — padrão: todos).
  - **Ingredientes a comprar**: para cada produto com receita, a receita escalada por `unidades × peso da receita do produto ÷ peso do preparo principal`, descendo pelos preparos ligados, somando cada ingrediente pelo nome (qtd bruta, unidade) e o custo estimado com a tabela de preços atual. Tabela ordenada por nome, com total.
  - Botão **Imprimir** (layout de impressão limpo).
- **Comanda**: no detalhe do pedido, botão **Imprimir comanda** → página `/adm/pedidos/:id/comanda` própria para impressão: logo, nº, data/horário e tipo, cliente e WhatsApp, endereço (ou "Retirada"), itens e quantidades, observações, total, situação do pagamento, veículo.
- **ADM › Relatório** (aba, ícone `BarChart3`): período (de/até, padrão mês atual): nº de pedidos, total vendido (pedidos não excluídos), total com pagamento confirmado, ticket médio; tabela por produto (unidades e valor) e por situação do pagamento. Sem gráficos.
- Commit `feat(adm): lista de produção do dia, comanda e relatório de vendas`.

### Task 8: Verificação e GitHub

- `npm test`, `npm run tipos`, `npm run build`; conferir no navegador (porta 4330, celular e computador) cada tela nova; console sem erros.
- `git push` para `origin` (repositório privado `regratech/encomendas-natal`).
