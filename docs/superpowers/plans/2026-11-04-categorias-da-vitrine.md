# Categorias da vitrine por buffet — Plano

> **Para quem executa:** usar superpowers:subagent-driven-development, tarefa por tarefa. Passos com caixas (`- [ ]`).

**Objetivo:** cada buffet cria, renomeia, exclui e ordena as categorias da vitrine. Hoje elas são fixas no código
(`CATEGORIAS` em `src/dominio/produtos.ts`: Tortas, Saladas, Pratos Principais, Acompanhamentos, Sobremesas) e
iguais para todos.

**Arquitetura:** a lista de categorias passa a ser um dado do buffet (uma chave nova, `encomendas:categorias`, como as
outras chaves por buffet), lida pelos repositórios; sem nada guardado, vale a lista de hoje. `Categoria` deixa de ser
o tipo fixo e vira `string`; tudo que hoje usa `CATEGORIAS` (vitrine, Produtos, cadastro do produto, receitas,
embalagens, importação de planilhas) passa a usar a lista do buffet. Renomear e excluir com mudança são feitos no
servidor numa gravação só (categorias + produtos + receitas + embalagens).

**Tecnologia:** React 18, react-query, Hono (Vercel), Supabase (chaves por buffet), Vitest.

## Decisões da dona (04/11/2026)
- As categorias ficam na página **Produtos**, num botão que abre a lista.
- **Excluir** uma categoria com produtos: o buffet escolhe para qual categoria os produtos (e receitas e embalagens
  dela) vão; só então exclui.
- **Ordem** com setas subir/descer; a ordem da lista é a ordem das abas da vitrine.
- A **mesma lista** vale para receitas, embalagens e importação de planilhas.
- Regras naturais (avisadas à dona): renomear muda o nome em todos os produtos, receitas e embalagens; buffet novo
  começa com as 5 categorias de hoje; a vitrine continua mostrando só as categorias que têm produto à venda.

## Textos novos (aprovar ANTES de executar)
- Botão em Produtos: `Categorias`
- Janela: título `Categorias da vitrine`; botão `Nova categoria`; campo `Nome da categoria`; botões `Salvar`,
  `Renomear`, `Excluir`; setas com rótulo de acessibilidade `Subir {nome}` e `Descer {nome}`
- Excluir sem produtos: `Excluir a categoria {nome}?` com o botão `Excluir`
- Excluir com produtos: `Excluir a categoria {nome}?` + `{n} produtos estão nela. Para qual categoria eles vão?`
  (campo de escolha) + botão `Mover e excluir`
- Recusas: `Dê um nome à categoria.` / `Já existe uma categoria com esse nome.` /
  `Escolha para qual categoria os produtos vão.` / `O buffet precisa ter pelo menos uma categoria.`

## Regras para todas as tarefas
- Só os textos aprovados acima ou textos que já existem; `node scripts/padrao-dos-textos.mjs` passa.
- Nome de categoria: sem espaços nas pontas, sem diferença de maiúsculas para conferir repetido, até 40 letras.
- Produtos, receitas e embalagens antigos com categoria fora da lista (dado antigo) continuam aparecendo: na vitrine,
  no fim; no ADM, numa categoria com o nome que estiver gravado.
- Nada de gravar nos dados de verdade do Supabase nos testes.
- Commits em português, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

### Tarefa 1: A lista de categorias do buffet (domínio, repositório, servidor)
- Domínio `src/dominio/categorias.ts`: `CATEGORIAS_DE_FABRICA` (as 5 de hoje), validação (nome, repetido, mínimo de
  uma), `renomear`, `excluirMovendo`, `mover(acima|abaixo)`.
- `Categoria` vira `string`; `CATEGORIAS` sai do domínio (ou vira só a lista de fábrica).
- Repositório `categorias`: `listar()` (sem nada guardado → de fábrica), `criar(nome)`, `renomear(antigo, novo)` (troca
  em produtos, receitas e embalagens), `excluir(nome, destino?)` (com produtos/receitas/embalagens exige destino e
  move), `mover(nome, 'acima' | 'abaixo')`. Registrar as chaves em `server/chaves-dos-metodos.ts` e a política em
  `server/politica.ts`: `listar` aberto à vitrine (a loja precisa da ordem); o resto só administrador.
- Testes: de fábrica sem nada guardado; criar/repetido/vazio; renomear troca em produtos, receitas e embalagens;
  excluir com destino move tudo; excluir a última recusado; mover muda a ordem; cliente não consegue criar.

### Tarefa 2: As telas usam a lista do buffet
- Vitrine (`src/cliente/loja.tsx`), Produtos (`src/adm/produtos.tsx`), cadastro do produto, receitas, embalagens e a
  importação de planilhas passam a usar `categorias.listar()` no lugar de `CATEGORIAS`.
- A importação de planilhas aceita as categorias do buffet (e recusa as que não existem com a mensagem que já existe).
- Testes: um buffet com uma categoria nova vê a aba dela na vitrine na ordem da lista; o cadastro oferece a nova.

### Tarefa 3: A janela "Categorias da vitrine" em Produtos
- Botão `Categorias` na página Produtos (só administrador) abre a janela com a lista na ordem, setas, renomear,
  excluir (com a escolha do destino quando há produtos) e `Nova categoria`; textos aprovados.
- Testes: criar, renomear, subir/descer, excluir vazia, excluir com produtos movendo, recusas.

### Tarefa 4: Publicar
- Revisão final, push para `main`, conferir o deploy e a vitrine no ar; contar à dona.
