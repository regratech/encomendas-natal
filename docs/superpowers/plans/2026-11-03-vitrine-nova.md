# Vitrine Nova Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A vitrine que abre sem login, com capa do buffet, categorias presas no alto, cartões com "+" que vira "− n +", sacola completa em página própria (login só ao continuar) e Meu perfil.

**Architecture:** O servidor abre para quem não entrou só as leituras que a vitrine já recebe hoje. A identidade visual ganha foto de capa (arquivo, como o logo) e frase. As telas do cliente trocam o painel da sacola por uma página `/sacola`, ganham um topo novo, a capa, a barra de categorias e a página `/perfil`.

**Tech Stack:** React 18, Vite, TypeScript, react-query, react-router, Tailwind, Hono (server), Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-03-vitrine-nova-design.md` (leia antes; a seção "Decisões minhas" vale como requisito).

## Global Constraints

- Trabalhar só no worktree `C:\Users\regra\Downloads\encomendas-natal-vitrine`, ramo `vitrine-nova`. Nunca escrever nos dados reais do Supabase.
- Cores só pelos tokens do tema (`bg-fundo`, `bg-folha`, `text-tinta`, `bg-destaque`… como o resto de `src/cliente`); nada de cor fixa. Archivo nos títulos (`font-titulo`), Inter no texto.
- Textos em português, no padrão `docs/padrao-de-escrita.md`; `node scripts/padrao-dos-textos.mjs` deve dar 0 e 0 no fim de cada tarefa.
- Comentários e nomes em português, no estilo dos arquivos vizinhos.
- Sem o botão "Calcular taxa de entrega"; sem selo aberto/fechado; sem cupom; sem foto do cliente; um endereço só por cliente.
- O preço e o frete gravados continuam sendo decididos no servidor.
- Commits em português terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Cliente sem login com itens na sacola entra pela janela e cai no Finalizar com a sacola intacta e a escolha de entrega ou retirada mantida (teste na Tarefa 5).
2. Quem não entrou nunca recebe dado do ADM: receitas e preços vazios, produtos só pela projeção da vitrine (teste na Tarefa 1).
3. Buffet sem retirada: a sacola mostra só "Entregar", já marcado, e o Finalizar não oferece retirada (teste na Tarefa 5).
4. Buffet sem foto de capa e sem frase: a capa usa a cor de destaque e não mostra linha vazia (teste na Tarefa 3).
5. Produto esgotado que já estava na sacola: a página da sacola mostra o aviso que o painel mostrava e não deixa continuar com ele (teste na Tarefa 5).

---

### Task 1: Vitrine sem login (servidor e rotas)

**Files:**
- Modify: `server/politica.ts:130-134` (regras `produtos.listar`, `embalagens.listar`, `receitas.listar`, `precos.obter`)
- Modify: `src/app.tsx:190-205` (rotas do cliente)
- Test: `server/politica-matriz.test.ts`, `src/app.test.tsx`

**Interfaces:**
- Produces: as quatro leituras com a chave `anonimo` (mesma função que hoje está em `cliente`); a rota `*` (Loja) fora do `ExigeCliente`; nova rota pública `sacola` (o componente vem na Tarefa 5; até lá, aponte para `<Loja />`).

- [ ] **Step 1: Testes que falham**
  - Em `politica-matriz.test.ts`: `regraPara('produtos', 'listar', {})` e `regraPara('embalagens','listar',{})` existem; `receitas.listar` e `precos.obter` sem login devolvem `[]` e `{}`; `pedidos.criar` e `frete.calcular` sem login continuam `undefined`.
  - Em `app.test.tsx`: `renderizarApp('/')` sem sessão mostra o nome de um produto da vitrine e não vai para `/entrar`; `renderizarApp('/finalizar')` sem sessão continua indo para `/entrar?voltar=%2Ffinalizar`.
- [ ] **Step 2:** `npx vitest run server/politica-matriz.test.ts src/app.test.tsx` → FAIL.
- [ ] **Step 3:** Trocar `cliente:` por `anonimo:` nas quatro regras (o papel `anonimo` vale para todos, como `configuracao.obter`). Em `src/app.tsx`, tirar `{ path: '*', element: <Loja /> }` de dentro do `ExigeCliente` e pôr ao lado das rotas públicas, depois de `acompanhar/:id`. Atualizar o comentário de 26/10 nas duas pontas ("03/11/2026: a vitrine abre sem login; a conta só é pedida ao fechar a compra").
- [ ] **Step 4:** Mesmos testes → PASS; rodar também `npx vitest run src/cliente server` e corrigir testes antigos que esperavam a loja fechada (troque a expectativa, não apague o teste).
- [ ] **Step 5:** Commit `feat(vitrine): abre sem login; a conta só é pedida ao fechar a compra`.

### Task 2: Foto de capa e frase na identidade visual

**Files:**
- Modify: `src/dominio/identidade-visual.ts` (tipos, `enderecoDaCapa`)
- Modify: `src/dados/repositorios.ts` (`CHAVE_DA_CAPA_DO_BUFFET`, `identidade.salvar`)
- Modify: `server/armazenamento-supabase.ts:29` (`CHAVES_DE_ARQUIVO`), `server/app.ts:1015-1030` (rota), `server/chaves-dos-metodos.ts:97-100`
- Modify: `src/adm/identidade-visual.tsx` (campos)
- Test: `src/dados/repositorios-notificacoes-e-identidade.test.ts`, `src/adm/identidade-visual.test.tsx`, `server/armazenamento-supabase.test.ts`

**Interfaces:**
- Produces:
  - `IdentidadeVisual.capa?: { tipo: string; versao: string }` e `IdentidadeVisual.fraseDaVitrine?: string`.
  - `NovaIdentidadeVisual.capa?: string | null` (dataURL, `null` tira) e `NovaIdentidadeVisual.fraseDaVitrine?: string`.
  - `export const CHAVE_DA_CAPA_DO_BUFFET = 'encomendas:capa-do-buffet'`.
  - `export const TAMANHO_MAXIMO_DA_CAPA = 1024 * 1024`; `export const MAXIMO_DA_FRASE_DA_VITRINE = 140`.
  - `enderecoDaCapa(capa: IdentidadeVisual['capa']): string | undefined` → `/api/capa-do-buffet?v=<versao>`.
  - Rota `GET /api/capa-do-buffet`, igual a `/api/logo-do-buffet`.

- [ ] **Step 1: Testes que falham**
  - Repositório: salvar `{ conjunto, capa: <dataURL png pequeno>, fraseDaVitrine: '  Encomendas de Natal  ' }` → `identidade.obter()` traz `capa.tipo === 'image/png'`, `versao` nova, e `fraseDaVitrine === 'Encomendas de Natal'`; salvar `capa: null` tira; frase com 141 caracteres é recusada com "A frase da vitrine tem no máximo 140 caracteres."; capa de tipo `image/svg+xml` recusada pela mesma mensagem do logo (`erroDoLogo`) com o limite da capa.
  - ADM: em Configurações › Identidade visual aparecem "Foto de capa" (enviar e remover, como o logo) e "Frase da vitrine"; salvar grava os dois.
  - Supabase: `CHAVES_DE_ARQUIVO` contém `CHAVE_DA_CAPA_DO_BUFFET`.
- [ ] **Step 2:** Rodar os três arquivos → FAIL.
- [ ] **Step 3:** Implementar copiando o caminho do `logo` em cada ponto (procure `CHAVE_DO_LOGO_DO_BUFFET` e `logoEscuro` em `src` e `server` e faça o mesmo para a capa, inclusive na lista de chaves do método `identidade.salvar`). A frase fica dentro do objeto da identidade (sem chave nova). Validação de tipo da capa reusa `TIPOS_DO_LOGO`.
- [ ] **Step 4:** Rodar os testes → PASS; `npx tsc --noEmit -p .` limpo.
- [ ] **Step 5:** Commit `feat(identidade): foto de capa e frase da vitrine`.

### Task 3: Topo e capa da vitrine

**Files:**
- Create: `src/cliente/capa-da-loja.tsx`, `src/cliente/topo-da-loja.tsx`
- Modify: `src/app.tsx:70-115` (`AcoesDoTopo`, `LayoutCliente`), `src/cliente/loja.tsx` (capa no início; a busca sai da página e vai para o topo)
- Test: `src/cliente/capa-da-loja.test.tsx`, `src/cliente/loja.test.tsx` (ou o arquivo de teste da loja que já existe)

**Interfaces:**
- Consumes: `enderecoDaCapa`, `fraseDaVitrine` (Tarefa 2); `useIdentidadeVisual`, `useConfiguracao`, `useSessaoCliente`, `useSacola`.
- Produces:
  - `CapaDaLoja(): JSX.Element` — foto (ou faixa `bg-destaque`), cartão com logo (`enderecoDoLogo`), nome do buffet (`configuracao.nomeDoBuffet` ou o campo de nome já usado no rodapé), frase, "Entrega" e, se houver retirada (`enderecoRetirada` não vazio), "Retirada".
  - Busca da vitrine controlada pelo topo: `useBuscaDaLoja(): { busca: string; setBusca(t: string): void }` num contexto `ProvedorDaBusca` dentro de `LayoutCliente`.
  - `AcoesDoTopo`: busca (campo no computador, ícone que abre o campo no celular), `BotaoDoTema`, botão da sacola com a bolinha da quantidade de itens (link para `/sacola`), e "Entrar" (sem login, para `paginaDeEntrar(pathname)`) ou o primeiro nome do cliente (link para `/perfil`). O link "Meus pedidos" e o botão "Sair" do topo saem (vão para o perfil).

- [ ] **Step 1: Testes que falham**
  - Capa com foto e frase: `img` com `src` contendo `/api/capa-do-buffet?v=`; aparece a frase; "Entrega" e "Retirada".
  - Capa sem foto e sem frase: nenhum `img` de capa, um elemento com `data-capa-sem-foto`, e nenhum parágrafo vazio.
  - Topo sem login: link "Entrar"; com `entrarComoCliente()`: link com "Clara" que leva a `/perfil`; bolinha da sacola mostra "2" com duas unidades na sacola (`localStorage 'encomendas:sacola'`).
  - Digitar "frango" na busca do topo filtra a vitrine.
  - O texto "Calcular taxa de entrega" não existe na página.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar seguindo o desenho aprovado (`.superpowers/brainstorm/941-1793713930/content/vitrine-v1.html`, partes 1 e 6).
- [ ] **Step 4:** Rodar → PASS, e `npx vitest run src/cliente src/app.test.tsx` sem quebras.
- [ ] **Step 5:** Commit `feat(vitrine): topo com busca, sacola e perfil, e a capa do buffet`.

### Task 4: Categorias presas no alto e cartões novos

**Files:**
- Modify: `src/cliente/loja.tsx`, `src/cliente/linha-do-produto.tsx`, `src/cliente/detalhe-do-produto.tsx:49-75` (`ControleDaSacola`)
- Test: o teste da loja e `src/cliente/linha-do-produto.test.tsx` (se não existir, criar)

**Interfaces:**
- Consumes: `useBuscaDaLoja` (Tarefa 3).
- Produces: `ControleDaSacola({ produto, className?, forma?: 'texto' | 'mais' })` — `'mais'` mostra um botão quadrado "+" (`aria-label="Adicionar <nome>"`) que vira `CampoQuantidade compacto`.

- [ ] **Step 1: Testes que falham**
  - A barra `nav[aria-label="Categorias"]` lista só as categorias com produto, sem o botão "Todas"; clicar em "Sobremesas" chama `scrollIntoView` na seção `#categoria-sobremesas` (mock de `Element.prototype.scrollIntoView`).
  - Todas as seções aparecem ao mesmo tempo (sem filtro por categoria).
  - Cartão: foto, nome, descrição (`resumoDoProduto`), preço e o botão "Adicionar Torta de Frango - 20cm"; depois de clicar, aparece "− 1 +" no lugar.
  - No modo lista (`modoDaVitrine` lista nos dois), a barra de categorias e o "+" também aparecem.
  - Esgotado Visível: cartão com "Esgotado" e sem botão de adicionar.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Barra de categorias `sticky` logo abaixo do topo (`top-16`), rolagem horizontal no celular; categoria marcada ao rolar com `IntersectionObserver` (proteger quando não existir, como no jsdom). Ids das seções: `categoria-<slug>` (sem acento, minúsculo, hífens). Cartões em `grid sm:grid-cols-2`, foto quadrada à esquerda (`enderecoDaMiniatura`), como no desenho aprovado, parte 2.
- [ ] **Step 4:** Rodar → PASS.
- [ ] **Step 5:** Commit `feat(vitrine): categorias presas no alto e cartões com adicionar rápido`.

### Task 5: Sacola completa e entrar só ao continuar

**Files:**
- Create: `src/cliente/pagina-da-sacola.tsx`, `src/cliente/janela-de-entrar.tsx`
- Modify: `src/cliente/sacola.tsx` (`BarraDaSacola` leva a `/sacola`; `PainelDaSacola` sai), `src/app.tsx` (rota `sacola`; a barra aparece também sem login e some em `/sacola` e `/finalizar`), `src/cliente/finalizar.tsx:59` (escolha inicial), `src/cliente/repetir-encomenda.tsx` (navega para `/sacola` com o aviso)
- Test: `src/cliente/pagina-da-sacola.test.tsx`, ajustes em testes que usavam o painel

**Interfaces:**
- Consumes: `useItensDaSacola`, `ResumoDosValores`, `useSacola`, `useSessaoCliente().entrar(email, senha)`, a consulta do frete do Finalizar (extrair `perguntaDoFrete` de `finalizar.tsx:86` para `src/cliente/consulta-do-frete.ts` e usar nas duas telas).
- Produces:
  - `PaginaDaSacola()` em `/sacola`.
  - Estado de navegação para o Finalizar: `{ tipoDeEntrega: TipoDeEntrega }`; o Finalizar usa `location.state?.tipoDeEntrega ?? 'entrega'` como valor inicial.
  - `JanelaDeEntrar({ aberta, aoFechar, aoEntrar }: { aberta: boolean; aoFechar(): void; aoEntrar(): void })`.

- [ ] **Step 1: Testes que falham**
  - `/sacola` sem login com 1 Torta Mousse de Alho Poró: mostra "Sua sacola", o item com "− 1 +", "Adicionar mais itens" (link para `/`), "Como quer receber?" com "Entregar" e "Retirada", "Subtotal", "Calculado no próximo passo" no frete e "Continuar pedido".
  - "Limpar" esvazia e mostra a sacola vazia com link para a vitrine.
  - Escolher "Retirada" mostra "Sem frete" e o total igual ao subtotal.
  - "Continuar pedido" sem login abre a janela "Entrar para continuar"; entrar com `CLIENTE_DE_TESTE` leva a `/finalizar` com a sacola intacta e, se "Retirada" foi escolhida, a retirada já marcada.
  - A janela tem links "Criar conta" e "Esqueci minha senha" que levam a `/criar-conta?voltar=%2Fsacola` e `/recuperar-senha`.
  - Buffet sem retirada (configuração sem `enderecoRetirada`): só "Entregar", já marcado.
  - Com login e endereço completo na conta, e o frete ligado com medidor falso de 10 km: frete "R$ 31,50 (10,0 km)".
  - Produto que esgotou na sacola: aparece `AVISO_DE_ESGOTADOS` e "Continuar pedido" fica desabilitado até tirar o item.
  - `repetir-encomenda` leva a `/sacola` com o aviso que antes ia ao painel.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar seguindo o desenho aprovado, parte 3 e 4 (janela por cima da página, `Dialog` dos componentes do projeto). Barra de baixo da página: total e "Continuar pedido".
- [ ] **Step 4:** `npx vitest run src/cliente src/app.test.tsx` → PASS (ajustar os testes antigos do painel para a página nova).
- [ ] **Step 5:** Commit `feat(vitrine): sacola completa em página própria; login só ao continuar`.

### Task 6: Meu perfil

**Files:**
- Create: `src/cliente/perfil.tsx`
- Modify: `src/app.tsx` (rota `perfil` dentro do `ExigeCliente`), `src/cliente/meus-pedidos.tsx` (exportar a lista para uso dentro do perfil sem o título da página)
- Test: `src/cliente/perfil.test.tsx`

**Interfaces:**
- Consumes: `useSessaoCliente()` (`conta`, `atualizar(c)`, `sair()`), `repositorios.contas.salvar`, `CamposDoEndereco` de `campos-do-endereco.tsx`, `esqueciASenha(email)` do acesso remoto/local.
- Produces: `Perfil()` em `/perfil?aba=dados|endereco|pedidos|senha` (padrão `dados`).

- [ ] **Step 1: Testes que falham**
  - Sem login, `/perfil` vai para `/entrar?voltar=%2Fperfil`.
  - Com `entrarComoCliente()`: abas "Meus dados", "Meu endereço", "Meus pedidos", "Trocar senha" e o botão "Sair"; nenhuma foto.
  - Meus dados: mostra nome, sobrenome, e-mail (sem campo editável) e WhatsApp; "Editar" → trocar o WhatsApp e salvar grava em `conta.dados.whatsapp` e mostra "Dados salvos.".
  - Meu endereço: editar e salvar grava `conta.endereco`; mostra "Endereço salvo.".
  - Meus pedidos: mesma lista de `/meus-pedidos`, com link para `/meus-pedidos/:id`.
  - Trocar senha: botão "Enviar link para trocar a senha" chama `esqueciASenha(conta.email)` e mostra "Enviamos um link para <e-mail>.".
  - "Sair" sai e volta para `/`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar seguindo o desenho aprovado, parte 5 (menu à esquerda no computador, abas em cima no celular).
- [ ] **Step 4:** Rodar → PASS.
- [ ] **Step 5:** Commit `feat(vitrine): Meu perfil (dados, endereço, pedidos e troca de senha)`.

### Task 7: Conferência final

- [ ] **Step 1:** `npx tsc --noEmit -p .`, `npx vitest run` (todo o projeto) e `node scripts/padrao-dos-textos.mjs` → tudo limpo. Testes que só falham sob carga: rodar o arquivo sozinho e anotar.
- [ ] **Step 2:** Abrir o sistema local deste worktree no painel do navegador, no computador e no celular (`resize_window` mobile), e conferir as seis partes contra o desenho aprovado; tirar print de cada uma.
- [ ] **Step 3:** Atualizar a especificação com o que mudou na execução (se mudou) e fazer commit `docs(vitrine): conferência final`.

## Pedidos novos da dona (04/11/2026), depois da revisão final

### Task 8: Rodapé novo da vitrine

"Quero que adicione um rodapé bonito e que combine com a nossa vitrine."

**Files:** Modify `src/cliente/rodape-da-loja.tsx` (e onde ele é montado), Test: `src/cliente/rodape-da-loja.test.tsx` (ou o teste que já existe do rodapé).

- [ ] **Step 1: Testes que falham**
  - O rodapé é uma faixa de ponta a ponta da tela (fora da largura do conteúdo), com fundo do tema (`bg-card` ou `bg-muted`, nada fixo) e a borda de cima.
  - Mostra o logo do buffet (o mesmo componente `Logo` da capa), o nome do buffet (a mesma origem de nome da capa) e a frase da vitrine, se houver.
  - Mostra os contatos que já existem (WhatsApp, telefone, e-mail, endereço, Instagram, Facebook, TikTok, site), cada um com o seu ícone, só os preenchidos, nos grupos que já existem.
  - Mostra "Entrega" e "Retirada" como a capa (Retirada só com endereço de retirada).
  - Última linha pequena: "© <ano atual> <nome do buffet>".
  - Sem nenhum contato preenchido, o rodapé continua aparecendo com logo, nome e a linha do ano (decisão: ele fecha a página).
  - Nenhum texto novo inventado além do "©"; nada de "Calcular taxa de entrega", cupom ou horário.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar; no celular os grupos ficam um embaixo do outro; no computador, logo e nome à esquerda e os grupos em colunas. A barra da sacola presa embaixo não pode cobrir o rodapé (espaço embaixo da página).
- [ ] **Step 4:** Rodar → PASS; tsc; verificador de textos.
- [ ] **Step 5:** Commit `feat(vitrine): rodapé novo, com logo, nome, contatos e formas de receber`.

Junto: o nome do buffet (capa e rodapé) sem `nomeDoBuffet` hoje cai no nome do caminho cru (minúsculo, com hífen). Use o nome cadastrado do buffet se ele já chega à loja por alguma leitura pública; senão, mostre o nome do caminho com espaços no lugar dos hífens e iniciais maiúsculas. Com teste.

### Task 9: Menos margem em telas grandes

"Tenho a impressão que tem muita margem sobrando dos lados... quando passamos para uma tela maior sobra muita margem aos lados."

**Files:** Modify `src/app.tsx` (largura do `main` do cliente), `src/cliente/loja.tsx` (largura da lista e dos cartões), `src/cliente/linha-do-produto.tsx` (grade). Test: o teste da loja.

- [ ] **Step 1: Testes que falham** (classes, porque o jsdom não mede): o `main` do cliente usa `max-w-7xl` a partir de `xl` (até `xl` continua como hoje); a lista de produtos no computador (`lg`) vira 2 colunas de linhas; os cartões ficam em 2 colunas em `sm`/`lg` e 3 em `xl`; a capa e a barra de categorias acompanham a largura do conteúdo.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar. No celular e em telas até `lg` (como no print da dona), nada muda.
- [ ] **Step 4:** Rodar → PASS; tsc; verificador de textos.
- [ ] **Step 5:** Commit `feat(vitrine): mais largura em telas grandes (lista em 2 colunas, cartões em 3)`.
