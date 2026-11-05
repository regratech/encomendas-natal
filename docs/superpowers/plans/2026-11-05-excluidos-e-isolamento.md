# Excluídos (3 dias), apagar definitivamente e nada do Regra 3 nos outros buffets — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Na aba "Outros buffets", "Excluir" manda o buffet para a aba Excluídos por 3 dias; depois disso (cron diário) ou
na mão ("Apagar definitivamente") tudo do buffet some e o endereço fica livre. Nada feito num buffet mexe no Regra 3, os
outros buffets não mostram logo nem nome do Regra 3 (nem as sementes dele), e a vitrine do Regra 3 só abre para os
administradores.

**Architecture:** O banco ganha `apagar_buffet_de_vez(p_buffet)` (uma transação: todas as tabelas com `buffet_id`, menos
`acessos_da_plataforma`, e por fim `buffets`), o prazo de 3 dias em `mudar_situacao_do_buffet` e a auditoria sem ligação
obrigatória com `buffets`. No servidor, `server/apagar-buffet.ts` faz a ordem que pode repetir sem estrago: confere →
apaga os usuários do Auth do buffet (com a linha do buffet ainda lá, para a próxima rodada achar) → função do banco →
registro → arquivos de `b/<buffet>/` (falhou: a próxima rodada do cron varre as pastas sem buffet). A rota da dona e a
rota do cron (`Authorization: Bearer ${CRON_SECRET}`, registrada antes do `resolverBuffet`) chamam o mesmo módulo. Na
tela, quem é o Regra 3 sai do caminho e da sessão (`ehORegra3NaTela`); sem logo próprio, os outros buffets mostram
"Importar logo" no ADM e o nome escrito para clientes. A vitrine do Regra 3 fecha por uma opção do app
(`vitrineDoRegra3SoParaAdministradores`, ligada só em `criarAppSemEstado`), para os testes antigos (que usam o Regra 3
como loja) não mudarem.

**Tech Stack:** React 18 + Vite + TS, react-query, react-router; Hono (server/app.ts; Vercel por server/sem-estado.ts e
api/index.js); Supabase (tabelas por buffet, bucket `arquivos`, Auth); Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-05-excluidos-e-isolamento-design.md` (aprovada pela dona em 05/11/2026).

## Global Constraints

- Textos da tela SÓ os da especificação, literais (nunca inventar). Os novos, um por linha:
  `Buffets` · `Excluídos` · `O buffet vai para os Excluídos. Depois de 3 dias, ele é apagado de vez. Até lá dá para desfazer.` ·
  `Apaga em {dd/mm/aaaa}, às {H}h` ou `às {H}h{mm}` · `Desfazer exclusão` (já existe) · `Apagar definitivamente` ·
  `Apagar o buffet {nome} de vez?` ·
  `Tudo some: produtos, receitas, insumos, encomendas, clientes, equipe e acessos. O endereço fica livre. Isto não tem volta.` ·
  `Nenhum buffet excluído.` · `Importar logo` · `Sem logo próprio, aparece o nome do buffet.`
  Recusas do servidor: só mensagens que já existem (`MENSAGEM_ENTRE_DE_NOVO`, `MENSAGEM_SEM_PERMISSAO`,
  `MENSAGEM_BUFFET_PROTEGIDO`, `MENSAGEM_SITUACAO_JA_MUDOU`, `MENSAGEM_CONFIRME_O_NOME`, `'Buffet não encontrado.'`).
- Padrão de escrita da dona (`docs/padrao-de-escrita.md`): nos textos novos só a primeira letra maiúscula (e nomes
  próprios); `node scripts/padrao-dos-textos.mjs` termina 0/0. Valores guardados sem acento levam o comentário
  `// padrão-dos-textos: manter (o valor guardado no banco, sem acento)`.
- Nunca tocar dados do Regra 3: nenhuma rota, função do banco ou varredura apaga ou grava no Regra 3
  (`REGRA_3 = '00000000-0000-4000-8000-000000000001'`, server/buffets.ts:30). Apagar é sempre por `buffet_id` / `b/<buffet>/`,
  nunca por id de produto, receita ou insumo (os do "Produtos Festa salva" usam os ids do Regra 3).
- Testes nunca leem nem gravam o Supabase de verdade: só `criarAutenticacaoFalsa`, `criarMembrosNaMemoria`,
  `criarAdministradoresNaMemoria`, `criarBancosNaMemoria`, `criarCatalogoNaMemoria`, `criarRegistroDaPlataformaNaMemoria`
  e clientes falsos. A migração é conferida pelo TEXTO (como server/migracao-buffets-f4.test.ts).
- A migração no banco do ar, o `CRON_SECRET` na Vercel, a publicação e o prazo do "Buffet teste" são da Tarefa 11, só
  do controlador depois da revisão, com a autorização da dona. Nenhum subagente aplica migração nem mexe na Vercel.
- `CRON_SECRET` nunca no código, nos testes de verdade (os testes usam `'segredo-de-teste'`), no chat nem em commit.
- Fuso dos horários na tela: `America/Sao_Paulo` (como src/dominio/retirada.ts:102).
- Comentários, nomes, nomes de teste e commits em português. Um commit por tarefa, só pelos caminhos da tarefa
  (`git add <caminhos>`; nunca `git add -A`), mensagem terminando com linha em branco e
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nunca `--no-verify`.
- Menos alterações: só o decidido aqui; a ficha do buffet (src/adm/ficha-do-buffet.tsx) e as páginas de Privacidade e
  Termos ficam como estão.

## Review Focus

1. Produtos, receitas e insumos de B com os MESMOS ids do Regra 3 (trazidos pelo "Produtos Festa salva"), e insumo de B
   excluído com o id de um do Regra 3: apagar B e excluir em B nunca tiram nada do Regra 3. → Tarefa 3 (teste 1) e
   Tarefa 5 ("insumos.excluir com o id de um insumo do Regra 3").
2. O cron chamado sem o cabeçalho, com segredo errado, com o app sem `CRON_SECRET` configurado, ou num endereço que o
   `resolverBuffet` não conhece (a Vercel chama o endereço do projeto): nunca apaga sem o segredo certo e responde mesmo
   em host desconhecido. → Tarefa 3 (teste 4).
3. Falha no meio do apagar (Auth fora do ar, Storage recusando): nada fica pela metade sem volta; a próxima rodada
   termina. → Tarefa 2 ("a falha nos usuários deixa o buffet nos Excluídos"; "os arquivos que ficaram saem na próxima rodada").
4. A vitrine do Regra 3 com o administrador entrado (pedidos com área `cliente`, que não leem a sessão do ADM) e a
   equipe do Regra 3 (cozinha, entregador) continuando a trabalhar. → Tarefa 8 (testes 3 e 4).
5. O ADM de outro buffet na raiz do endereço principal (sem `/<nome>` no caminho, `raiz: true`) e a aba que entrou em
   outro buffet (`dentroDoBuffet`): nunca mostram o logo nem o nome "Regra 3". → Tarefa 7 (teste 1, casos da raiz e
   da entrada).

---

### Task 1: A migração: 3 dias, auditoria sem ligação obrigatória e a função de apagar

**Files:** Create `supabase/migrations/20261105120000_excluidos-e-apagar-de-vez.sql`. Test: create `server/migracao-excluidos.test.ts`
(o mesmo jeito de server/migracao-buffets-f4.test.ts:1-16: lê o arquivo, tira os comentários).

**Interfaces:**
- Consumes: `buffets`, `apagar_em`, `mudar_situacao_do_buffet(uuid, text)` (20261028130000_varios-buffets-f4.sql:73-99);
  `acessos_da_plataforma.buffet_id uuid not null references public.buffets (id)` (20261027120000_varios-buffets-f0.sql:84-93).
- Produces: `public.apagar_buffet_de_vez(p_buffet uuid) returns json` — `{ "<tabela>": <linhas apagadas>, … }`; recusa
  `p_buffet` nulo, o Regra 3 e buffet que não esteja `'em exclusao'` (lido `for update`); `mudar_situacao_do_buffet`
  com `interval '3 days'`; `acessos_da_plataforma.buffet_id` vira `text` sem a chave estrangeira.

- [ ] **Step 1: Testes que falham** em `server/migracao-excluidos.test.ts`:
  - "troca só o prazo, a ligação da auditoria e cria a função; o desfazer está escrito": `codigo` contém
    `create or replace function public.mudar_situacao_do_buffet(p_buffet uuid, p_situacao text)` e
    `now() + interval '3 days'`, não contém `interval '30 days'`; os `drop` são exatamente
    `['drop constraint acessos_da_plataforma_buffet_id_fkey']`; contém `alter column buffet_id type text using buffet_id::text`;
    não contém `truncate` nem `\brename\b`; `sql` contém `DESFAZER (rollback)`.
  - "a função de apagar recusa o vazio, o Regra 3 e quem não está em exclusão": o corpo de
    `create function public.apagar_buffet_de_vez(` começa com `if p_buffet is null then raise exception`; contém
    `if p_buffet = '${REGRA_3}' then`, `for update` e `<> 'em exclusao'`; `language plpgsql security invoker set search_path = ''`.
  - "apaga em todas as tabelas com buffet_id, menos a auditoria, e a linha do buffet por último": contém
    `information_schema.columns`, `column_name = 'buffet_id'`, `table_type = 'BASE TABLE'`,
    `not in ('buffets', 'acessos_da_plataforma')`, `format('delete from public.%I where buffet_id = $1', `; a última
    linha `delete from` do corpo é `delete from public.buffets where id = p_buffet`.
  - "só o service_role executa": contém `revoke execute on function public.apagar_buffet_de_vez(uuid) from public, anon, authenticated`
    e `grant execute on function public.apagar_buffet_de_vez(uuid) to service_role`.
- [ ] **Step 2:** `npx vitest run server/migracao-excluidos.test.ts` → FAIL (arquivo não existe).
- [ ] **Step 3: Escrever a migração.** Cabeçalho no padrão da F4 (o que faz, que precisa da F4, "Como as outras do
  projeto: RLS ligada sem política"), seção DESFAZER (voltar `interval '30 days'`; `acessos_da_plataforma`: só voltar o
  tipo e a chave se não houver id de buffet apagado; `drop function public.apagar_buffet_de_vez(uuid)`). Na função:
  `select situacao into v_situacao from public.buffets where id = p_buffet for update`; não achou ou ≠ `'em exclusao'`
  → `raise exception`; laço sobre as tabelas base de `public` com coluna `buffet_id` (menos as duas), `execute … using p_buffet`
  e `get diagnostics v_n = row_count` juntando em `jsonb_build_object`; por fim `delete from public.buffets where id = p_buffet`
  e devolve o json. A auditoria: `drop constraint acessos_da_plataforma_buffet_id_fkey` e o `alter column … type text`.
- [ ] **Step 4:** `npx vitest run server/migracao-excluidos.test.ts server/migracao-buffets-f4.test.ts` → PASS.
- [ ] **Step 5: Commit** `git add supabase/migrations/20261105120000_excluidos-e-apagar-de-vez.sql server/migracao-excluidos.test.ts`
  — `feat(banco): Excluídos em 3 dias e a função que apaga um buffet de vez (a auditoria da plataforma fica)`.

### Task 2: Apagar um buffet de vez, no servidor (sem rotas)

**Files:** Create `server/apagar-buffet.ts`. Modify `server/buffets.ts:71-73,93,105-148,187-193` (prazo, `apagarDeVez`
no catálogo da memória e no do Supabase), `server/banco-de-chaves.ts:67-69,121-205,316-345` (arquivos do buffet),
`server/plataforma.ts:52-70` (ação nova). Test: create `server/apagar-buffet.test.ts`.

**Interfaces:**
- Consumes: `MembrosDosBuffets.doBuffet/doUsuario/apagar` (server/membros.ts:59-75), `ServicoDeAutenticacao.admin.listar/apagar`
  (server/autenticacao.ts:136-148), `RegistroDaPlataforma.registrar`, `ehChaveDeArquivo` (server/armazenamento-supabase.ts:30),
  `PREFIXO_DOS_BUFFETS_NO_BUCKET` (server/banco-de-chaves.ts:81). A função do banco da Tarefa 1.
- Produces:
  - `PRAZO_DA_EXCLUSAO_EM_DIAS = 3`.
  - `CatalogoDeBuffets.apagarDeVez?(id: string): Promise<Record<string, number>>` — Supabase:
    `cliente.rpc('apagar_buffet_de_vez', { p_buffet: id })`; memória: recusa `REGRA_3` (`MENSAGEM_BUFFET_PROTEGIDO`) e
    situação ≠ `'em exclusao'`, tira da lista (o endereço fica livre), chama `opcoes.aoApagarDeVez?.(id)` e devolve `{}`.
  - `criarCatalogoNaMemoria(buffets?, agora?, opcoes: { aoApagarDeVez?(id: string): void } = {})`.
  - `BancoDosBuffets.apagarArquivosDoBuffet?(buffetId: string): Promise<number>` (recusa `REGRA_3`; Supabase: percorre
    `b/<buffet>/` com `list` em todas as subpastas e remove em lotes de 1000; nunca outro caminho) e
    `BancoDosBuffets.buffetsComArquivos?(): Promise<string[]>` (os ids das pastas em `b/`).
  - `BancosNaMemoria.esquecerDados(buffetId: string): void` (tira as chaves que não são de arquivo: o papel da função
    do banco nos testes); na memória, `apagarArquivosDoBuffet` tira as chaves de arquivo e `buffetsComArquivos` lista
    os buffets que ainda têm alguma.
  - `ACOES_DA_PLATAFORMA` ganha `'apagar definitivamente'`.
  - Em `server/apagar-buffet.ts`:
    ```ts
    export interface DependenciasDoApagar { catalogo: CatalogoDeBuffets; bancos?: BancoDosBuffets; membros: MembrosDosBuffets; autenticacao: ServicoDeAutenticacao; registro: RegistroDaPlataforma }
    export interface QuemApaga { usuarioId: string; email: string }
    export const QUEM_APAGA_SOZINHO: QuemApaga = { usuarioId: 'cron', email: '' };
    export class ErroDoApagar extends Error { constructor(readonly motivo: 'protegido' | 'situacao' | 'desconhecido') }
    export async function apagarBuffetDeVez(d: DependenciasDoApagar, buffetId: string, quem: QuemApaga): Promise<{ nome: string; linhas: Record<string, number> }>
    export async function apagarVencidos(d: DependenciasDoApagar, agora: number): Promise<{ apagados: string[]; falharam: string[] }>
    ```

- [ ] **Step 1: Testes que falham** em `server/apagar-buffet.test.ts` (catálogo da memória com
  `aoApagarDeVez: (id) => bancos.esquecerDados(id)`; B com produto, foto `encomendas:produto-midia:f1`, membro adm
  (identidade interna) e cliente; um usuário do Auth só com `appMetadata.buffet_id = B` e sem participação):
  - "apagar B tira os dados, os arquivos, os membros, os usuários do Auth e a linha; o Regra 3 fica igual":
    `bancos.armazenamentoDe(B).length === 0`; `await membros.doBuffet(B)` → `[]`; nenhum usuário do falso com
    `appMetadata.buffet_id === B` nem e-mail `identidadeDoEmail(B, …)`; `await catalogo.porId(B)` → `undefined`;
    `await catalogo.subdominioEmUso('buffet-b')` → `false`; a fotografia do armazenamento do Regra 3 (todas as chaves,
    ordenadas) e `membros.doBuffet(REGRA_3)` iguais às de antes; o registro termina com
    `{ acao: 'apagar definitivamente', buffetId: B, usuarioId: 'u-dona', detalhes: { nome: 'Buffet B', linhas: {} } }`.
  - "recusa o Regra 3, o buffet ativo e o desconhecido": `rejects.toMatchObject({ motivo: 'protegido' | 'situacao' | 'desconhecido' })`,
    nada apagado.
  - "a falha nos usuários deixa o buffet nos Excluídos (a próxima rodada tenta de novo)": `autenticacao.admin.apagar`
    lança na primeira vez → `apagarBuffetDeVez` rejeita; `catalogo.porId(B)` ainda `'em exclusao'`; a segunda chamada apaga.
  - "os arquivos que ficaram saem na próxima rodada": `bancos.apagarArquivosDoBuffet` lança uma vez → `apagarBuffetDeVez`
    resolve (as linhas saíram); a foto ainda está; `apagarVencidos(d, agora)` → a foto sai (`buffetsComArquivos()` → `[]`)
    e o Regra 3 nunca é varrido (com arquivo no Regra 3, `apagarArquivosDoBuffet` nunca é chamado com `REGRA_3`).
  - "sozinho: só os vencidos": dois buffets em exclusão (um com `apagarEm` no passado, outro no futuro) e um ativo →
    `{ apagados: [vencido], falharam: [] }`; um que falha vai para `falharam` sem parar os outros; o registro usa
    `QUEM_APAGA_SOZINHO`.
  - "o prazo é de 3 dias": `mudarSituacao(B, 'em exclusao')` → `Date.parse(apagarEm) - agora === 3 * 24 * 60 * 60 * 1000`.
  - "o catálogo do Supabase chama a função com o nome do parâmetro": cliente falso que guarda `rpc(nome, args)` →
    `['apagar_buffet_de_vez', { p_buffet: B }]`.
- [ ] **Step 2:** `npx vitest run server/apagar-buffet.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** `apagarBuffetDeVez`: `porId` (sem → `desconhecido`; `REGRA_3` → `protegido`; situação ≠
  `'em exclusao'` → `situacao`); usuários = `membros.doBuffet(id)` ∪ `admin.listar()` com `appMetadata.buffet_id === id`
  (pular quem tem participação em OUTRO buffet); para cada um `admin.apagar` e `membros.apagar` (erro sobe); depois
  `catalogo.apagarDeVez(id)`; `registro.registrar({ …quem, buffetId: id, acao: 'apagar definitivamente', detalhes: { nome, linhas } })`;
  por fim `bancos?.apagarArquivosDoBuffet?.(id)` num `try/catch` que só registra no console. `apagarVencidos`: da
  `listar()`, os `'em exclusao'` com `Date.parse(apagarEm) <= agora` (nunca `REGRA_3`), um por vez, cada um no seu
  `try/catch`; depois a varredura: `buffetsComArquivos()` sem os ids da lista e sem `REGRA_3` → `apagarArquivosDoBuffet`.
  Atualizar o comentário de `mudarSituacao` (30 → 3 dias).
- [ ] **Step 4:** `npx vitest run server/apagar-buffet.test.ts server/varios-buffets.test.ts` → PASS.
- [ ] **Step 5: Commit** `git add server/apagar-buffet.ts server/apagar-buffet.test.ts server/buffets.ts server/banco-de-chaves.ts server/plataforma.ts`
  — `feat(buffets): apagar um buffet de vez (dados, arquivos, membros e acessos; o endereço fica livre) e os vencidos sozinhos`.

### Task 3: As rotas: apagar definitivamente (a dona) e o cron diário

**Files:** Modify `server/app.ts:135-177` (`OpcoesDoApp.segredoDoCron?: string`), `:642-646` (a rota do cron logo depois
do `medirPedidos`, antes do `resolverBuffet`), `:1724-1750` (a rota da dona antes da genérica `/:id/:mudanca`),
`server/sem-estado.ts:58-80` (`segredoDoCron: ambiente.CRON_SECRET` e `bancos`: o mesmo `criarBancoSupabase(cliente)` da fonte), `vercel.json` (`crons`). Também `OpcoesDoApp.bancos?: BancoDosBuffets` (os arquivos do apagar). Test: modify
`server/outros-buffets.test.ts:426-447` (30 → 3 dias) e acrescentar o `describe('apagar definitivamente e o cron')`.

**Interfaces:**
- Consumes: `apagarBuffetDeVez`, `apagarVencidos`, `ErroDoApagar`, `DependenciasDoApagar` (Tarefa 2); `daPlataforma`
  (server/app.ts:381-387); `MENSAGEM_CONFIRME_O_NOME`, `MENSAGEM_SITUACAO_JA_MUDOU` (server/app.ts:207-208);
  `cacheDosBuffets` (server/app.ts:238). O banco do app: `ehBancoDosBuffets(fonte…)` não existe na fonte — passar
  `OpcoesDoApp.bancos?: BancoDosBuffets` (sem-estado: o mesmo `criarBancoSupabase(cliente)` da fonte).
- Produces: `POST /api/plataforma/buffets/:id/apagar-definitivamente` (corpo `{ confirmacao }`) → `200 { apagado: true }`;
  `GET /api/plataforma/cron/apagar-vencidos` → `200 { apagados: string[], falharam: string[] }` ou `401 { erro: MENSAGEM_ENTRE_DE_NOVO }`;
  `export const CAMINHO_DO_CRON = '/api/plataforma/cron/apagar-vencidos'`.

- [ ] **Step 1: Testes que falham** (o `montar()` de server/outros-buffets.test.ts:31-72 com relógio que avança,
  `segredoDoCron: 'segredo-de-teste'`, `bancos` e o catálogo com `aoApagarDeVez: (id) => bancos.esquecerDados(id)`):
  1. "a dona apaga um buffet excluído: tudo de B some, o Regra 3 fica igual e o endereço volta a servir": B criado,
     produtos P1 e P2 trazidos por `POST /api/produtos-festasalva/importar` (mesmos ids do Regra 3), um cliente de B
     (`/api/sessao/cliente/nova` no endereço de B) com pedido, equipe salva; fotografia do Regra 3 (todas as chaves de
     `r3`, `membros.doBuffet(REGRA_3)`, `catalogo.porId(REGRA_3)`); `excluir` → `apagar-definitivamente` com
     `{ confirmacao: 'Buffet B' }` → `200 { apagado: true }`; fotografia igual; `bancos.armazenamentoDe(B).length === 0`;
     sem membros nem usuários de B; o endereço de B → 404 `Endereço não encontrado`; `criarBuffet(n, { nome: 'Buffet B2', subdominio: 'buffet-b' })` → 200;
     `registro.todos().map((a) => a.acao)` termina com `'excluir', 'apagar definitivamente'`.
  2. "só depois de excluir, com o nome digitado, nunca o Regra 3": B ativo → `400 { erro: MENSAGEM_SITUACAO_JA_MUDOU }`;
     em exclusão sem nome ou com outro → `400 { erro: MENSAGEM_CONFIRME_O_NOME }`; `REGRA_3` → `400 { erro: MENSAGEM_BUFFET_PROTEGIDO }`;
     id desconhecido → `404 { erro: 'Buffet não encontrado.' }`; o administrador de B (no endereço de B) → 404; sem sessão → 401.
  3. "excluir marca 3 dias" (o teste de :426 com `dias` entre 2.99 e 3.01).
  4. "o cron só com o segredo, em qualquer endereço": sem `Authorization`, `Bearer errado`, e um app sem `segredoDoCron`
     com `Bearer undefined` → 401 e nada apagado; com `Bearer segredo-de-teste` em `http://encomendas-natal-abc123.vercel.app`
     (host desconhecido em produção) → 200; antes dos 3 dias `{ apagados: [] }`; relógio + 3 dias + 1 ms →
     `{ apagados: [B], falharam: [] }` e o registro com `usuarioId: 'cron'`.
- [ ] **Step 2:** `npx vitest run server/outros-buffets.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** Rota do cron: compara `Authorization` com `Bearer ${segredoDoCron}` por `timingSafeEqual`
  (sem segredo configurado, sempre 401); chama `apagarVencidos(deps, agora())`; `cacheDosBuffets.clear()`. Rota da dona:
  `daPlataforma`; `porId` (sem → 404); `REGRA_3` → `MENSAGEM_BUFFET_PROTEGIDO`; situação ≠ `'em exclusao'` →
  `MENSAGEM_SITUACAO_JA_MUDOU`; nome → `MENSAGEM_CONFIRME_O_NOME`; `apagarBuffetDeVez(deps, id, { usuarioId: sessao.usuarioId, email: sessao.email })`;
  `ErroDoApagar` vira a mesma recusa; `cacheDosBuffets.clear()`. `vercel.json`:
  `"crons": [{ "path": "/api/plataforma/cron/apagar-vencidos", "schedule": "0 9 * * *" }]` (uma vez por dia, 6h em Brasília).
- [ ] **Step 4:** `npx vitest run server` → PASS.
- [ ] **Step 5: Commit** `git add server/app.ts server/sem-estado.ts vercel.json server/outros-buffets.test.ts`
  — `feat(plataforma): "Apagar definitivamente" para a dona e o cron diário que apaga os excluídos vencidos`.

### Task 4: A tela: abas Buffets e Excluídos, e a janela de apagar

**Files:** Modify `src/adm/outros-buffets.tsx:26-33,48-236`, `src/dados/plataforma.ts:31,73-130`,
`src/adm/secao-de-configuracao.tsx:72-104` (props novas do `AbasDasSecoes`). Test: `src/adm/outros-buffets.test.tsx:33-56,104-142`.

**Interfaces:**
- Consumes: `POST /api/plataforma/buffets/:id/apagar-definitivamente` (Tarefa 3); `pedir` (src/dados/plataforma.ts:54).
- Produces: `plataforma.apagarDeVez(id: string, confirmacao: string): Promise<void>`;
  `export function textoDoPrazo(apagarEm: string): string` (em outros-buffets.tsx);
  `AbasDasSecoes({ …, rotulo = 'Páginas das configurações', deitadas = false })` (`deitadas`: as abas lado a lado em
  qualquer largura, sem a coluna do `lg`).

- [ ] **Step 1: Testes que falham** (o servidor de mentira ganha `/excluir`, `/apagar-definitivamente` e o
  `apagarEm` de Casa Doce passa a `'2026-11-27T17:00:00.000Z'`):
  - "`textoDoPrazo`: hora cheia sem minutos, senão com os minutos, no horário de Brasília":
    `'2026-11-08T17:00:00.000Z'` → `'Apaga em 08/11/2026, às 14h'`; `'2026-11-08T17:30:00.000Z'` → `'Apaga em 08/11/2026, às 14h30'`;
    `'2026-11-08T12:05:00.000Z'` → `'Apaga em 08/11/2026, às 9h05'`.
  - "duas abas: Buffets com os ativos e suspensos, Excluídos com os em exclusão": `getByRole('tab', { name: 'Buffets' })`
    selecionada; a lista tem Regra 3 e Buffet Bela (sem Casa Doce); clicar `Excluídos` → um item "Casa Doce" com
    `Apaga em 27/11/2026, às 14h` e os botões `Desfazer exclusão` e `Apagar definitivamente`.
  - "Excluir: o texto novo da janela": abrir Excluir de Buffet Bela → a descrição é exatamente
    `O buffet vai para os Excluídos. Depois de 3 dias, ele é apagado de vez. Até lá dá para desfazer.`
  - "Apagar definitivamente pede o nome e manda a confirmação": título `Apagar o buffet Casa Doce de vez?`, descrição
    exatamente `Tudo some: produtos, receitas, insumos, encomendas, clientes, equipe e acessos. O endereço fica livre. Isto não tem volta.`,
    o botão `Apagar definitivamente` (variante `destructive`) desabilitado até digitar `Casa Doce` em
    `Digite o nome do buffet para confirmar`; o pedido vai para `/api/plataforma/buffets/b2/apagar-definitivamente`
    com `{ confirmacao: 'Casa Doce' }` e a lista é pedida de novo.
  - "Excluídos vazio": servidor sem buffet em exclusão → `Nenhum buffet excluído.`
  - Ajustar o teste de :104: a linha `Em exclusão, apaga em …` sai (Casa Doce não está mais na aba Buffets).
- [ ] **Step 2:** `npx vitest run src/adm/outros-buffets.test.tsx` → FAIL.
- [ ] **Step 3: Implementar.** Estado `aba: 'buffets' | 'excluidos'`; a busca filtra a aba aberta; `AbasDasSecoes` com
  `rotulo="Outros buffets"`, `deitadas`, partes `[{ id: 'buffets', titulo: 'Buffets', icone: Building2 }, { id: 'excluidos', titulo: 'Excluídos', icone: Trash2 }]`
  (só a aba; sem `?aba=` no endereço); a janela `Confirmacao` ganha o tipo `'apagar'` (título, texto e botão da
  especificação); `textoDoPrazo` com `Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', … })`, hora sem
  zero à esquerda e minutos só quando ≠ 00. `textoDaSituacao` e `dataCurta` ficam (a ficha usa).
- [ ] **Step 4:** `npx vitest run src/adm` e `node scripts/padrao-dos-textos.mjs` → PASS e 0/0.
- [ ] **Step 5: Commit** `git add src/adm/outros-buffets.tsx src/adm/outros-buffets.test.tsx src/dados/plataforma.ts src/adm/secao-de-configuracao.tsx`
  — `feat(outros buffets): abas Buffets e Excluídos, prazo com data e hora e "Apagar definitivamente" com o nome digitado`.

### Task 5: Nada feito num buffet mexe no Regra 3 (revisão e testes)

**Files:** Create `server/isolamento-do-regra3.test.ts`. Modify só o que a revisão achar (e contar no relatório).

**Interfaces:**
- Consumes: o `montar()`/`criarBuffet` de server/outros-buffets.test.ts:31-72; `criarRepositoriosRemotos(base, buscar)`
  (src/dados/remotos.ts); `usuariosDoBuffet` (server/membros.ts:253); `criarEnviadoresResend` (server/enviador-de-email.ts:21),
  o carteiro falso de server/carteiro-de-senha.test.ts:93.
- Produces: `async function fotografiaDoRegra3(): Promise<unknown>` (no teste) = `{ chaves: [...entradas de bancos.armazenamentoDe(REGRA_3)].sort(), versao: await bancos.doBuffet(REGRA_3).versaoGeral(), membros: await membros.doBuffet(REGRA_3), usuarios: (await usuariosDoBuffet(falsa.servico, membros, REGRA_3)).usuarios, buffet: await catalogo.porId(REGRA_3) }`.

- [ ] **Step 1: Revisão dos caminhos que gravam** (anotar no relatório cada um com "só no buffet da sessão" ou o que
  corrigiu): `execucaoDo` (server/app.ts:307, todo `/api/repositorio` :1130); `/api/migrar` :1205; `/api/envios` :1228
  e `PUT` :1244; `/api/sessao/cliente/nova` :964; `sincronizarAcesso` :1092; Produtos Festa salva :1421-1450 e
  server/plataforma.ts:374-543 (leitura do Regra 3 por `lerCatalogoDoRegra3` :198 e `lerArquivosDoRegra3` :270 — conferir que
  `executar` sem `setItem` não grava); criar buffet :1455 e `gravarDadosIniciais` server/plataforma.ts:290; entrar no
  buffet :1498; ficha e administradores :1566-1734; Google `concluir` (server/google.ts:324-326 grava `REGRA_3` fixo, mas
  só responde no Regra 3 pela guarda de :97 — confirmar e anotar).
- [ ] **Step 2: Testes que falham ou passam** (cada um com `montar()` novo, fotografia tirada depois de criar B e entrar
  como o administrador de B, e `expect(await fotografiaDoRegra3()).toEqual(antes)` no fim). Um `it` por grupo:
  "produtos (criar, salvar, com o id de um produto do Regra 3)", "receitas (criar, salvar, excluir)",
  "insumos (salvar; insumos.excluir com o id de um insumo do Regra 3)", "embalagens", "configuração, contatos e frete
  (configuracao.salvar, contatoDoBuffet.salvar, frete.salvar)", "identidade visual e logos (identidade.salvar com logo
  em dataURL, salvarConjunto)", "categorias (criar, renomear, excluir) e cupons.salvar", "equipe (usuarios.salvar,
  entregadores.salvar)", "fotos e mídias (`/api/envios` + `PUT` + produtos.salvar com a foto)",
  "encomendas (o cliente de B: cliente/nova, pedidos.criar; o ADM de B: pedidos.salvar)",
  "Produtos Festa salva (importar P1 e P2, depois excluir)", "a dona entra em B pela plataforma e grava lá
  (produtos.salvar na aba)", "apagar B de vez" (excluir + apagar-definitivamente).
- [ ] **Step 3:** "os e-mails de outro buffet não dizem Regra 3": o enviador do Resend de B (com nome `'Buffet B'` e
  sem nome) e o carteiro de senha de B: em cada corpo mandado, `from`, `subject`, `text` e `html` não contêm `'Regra 3'`
  (sem nome, o remetente é `Encomendas <nao-responda@mail.regra3.com.br>`); o aviso de pedido novo ao ADM de B idem
  (montagem de server/pedido-novo-ao-adm.test.ts:64).
- [ ] **Step 4:** `npx vitest run server/isolamento-do-regra3.test.ts` → PASS. Algum falhou: corrigir no servidor
  (mudança mínima, gravando só no buffet da sessão), anotar para o relatório e rodar `npx vitest run server`.
- [ ] **Step 5: Commit** `git add server/isolamento-do-regra3.test.ts` (e os arquivos corrigidos, se houver)
  — `test(buffets): nada feito em outro buffet muda o Regra 3 (cada gravação, apagar de vez e os e-mails)`.

### Task 6: As sementes só no Regra 3

**Files:** Modify `src/dados/repositorios.ts:487-507` (`OpcoesDosRepositorios.semSemente?: boolean`), `:600`, `:618`,
`:675`, `:691`, `:707`; `server/fonte-de-dados.ts:236-240`. Test: create `server/sementes-so-do-regra3.test.ts`.

**Interfaces:**
- Produces: `OpcoesDosRepositorios.semSemente?: boolean` — com ele, chave faltando dá `[]` em produtos, receitas,
  embalagens e insumos (sem `PRODUTOS_DA_PLANILHA`, `RECEITAS`, `EMBALAGEM_DA_PLANILHA` nem os insumos das receitas da
  semente). A fonte sem estado passa `semSemente: buffetId !== REGRA_3`. O navegador e a fonte local (só Regra 3) não mudam.

- [ ] **Step 1: Testes que falham:** "outro buffet sem a chave vê lista vazia": banco de B vazio, ADM de B →
  `produtos.listar`, `receitas.listar`, `embalagens.listar`, `insumos.listar` → `[]`. "o Regra 3 sem a chave continua
  com a semente": `produtos.listar` no Regra 3 vazio → `PRODUTOS_DA_PLANILHA.length` itens. "nada é gravado só por ler":
  depois das leituras, `bancos.armazenamentoDe(B).length === 0`.
- [ ] **Step 2:** `npx vitest run server/sementes-so-do-regra3.test.ts` → FAIL.
- [ ] **Step 3: Implementar** (cada `padrao` das cinco leituras vira `opcoes.semSemente ? [] : <semente>`).
- [ ] **Step 4:** `npx vitest run` → PASS; se um teste de outro buffet contava com a semente, ajustar só a expectativa
  (ou gravar a chave no começo do teste) e anotar.
- [ ] **Step 5: Commit** `git add src/dados/repositorios.ts server/fonte-de-dados.ts server/sementes-so-do-regra3.test.ts` (+ testes ajustados)
  — `fix(buffets): as sementes do Regra 3 (produtos, receitas, embalagem e insumos) só valem no Regra 3`.

### Task 7: Sem logo próprio: "Importar logo" no ADM e o nome do buffet para os clientes

**Files:** Modify `src/dominio/endereco-da-loja.ts:62-77`, `src/autenticacao/sessao.tsx:303-314`,
`src/componentes/logo.tsx:15-96`, `src/componentes/topo.tsx:14-28`, `src/cliente/nome-do-buffet.ts`,
`src/adm/identidade-visual.tsx:48-57,93-131,450-473`, `src/adm/comanda.tsx:69`, `src/entregador/area-do-entregador.tsx:471,479,503`.
Test: create `src/componentes/logo-dos-outros-buffets.test.tsx`; acrescentar casos em `src/dominio/endereco-da-loja.test.ts`.

**Interfaces:**
- Produces:
  - `export function ehORegra3NaTela(t: { caminho: string; raiz: boolean | undefined; dentroDoBuffet: boolean }): boolean`
    (em endereco-da-loja.ts) = `!t.dentroDoBuffet && (nomeDaLojaNoCaminho(t.caminho) === 'regra3' || (!nomeDaLojaNoCaminho(t.caminho) && t.raiz !== true))`.
  - `export function useEhORegra3(): boolean` (em sessao.tsx; fora do provedor, pelo caminho com `raiz: false`).
  - `nomeDoBuffetParaMostrar(cadastrado, caminho, ehRegra3 = true)`: `'Regra 3'` só com `ehRegra3`; sem nome e sem loja
    no caminho fora do Regra 3 → `''`.
  - Em logo.tsx: `export function QuadroImportarLogo({ altura }: { altura?: number })` — `<Link to="/adm/configuracoes?aba=identidade-visual">Importar logo</Link>`
    num quadro tracejado da altura do logo (`Button`/classes do tema); `export function NomeDoBuffetEscrito(props: PropsDoLogo)`
    (o nome de `useNomeDoBuffet`, em `font-titulo`; vazio → nada); `LogoNoFundo` ganha `semLogo?: ReactNode` (no lugar do
    `LogoDoSistema`); `Logo` ganha `semLogo?: 'importar' | 'nome'` (padrão: `'importar'` na área `adm` por `areaDoCaminho`,
    senão `'nome'`), e só no Regra 3 continua o `LogoDoSistema`.
  - `export const DICA_SEM_LOGO_DOS_OUTROS = 'Sem logo próprio, aparece o nome do buffet.'`.

- [ ] **Step 1: Testes que falham:**
  1. `ehORegra3NaTela`: `/regra3/adm` → true; `/` com `raiz: false` → true; `/adm/pedidos` com `raiz: true` → false;
     `/fulano/adm` → false; `/regra3/adm` com `dentroDoBuffet: true` → false. `nomeDoBuffetParaMostrar(undefined, '/adm/pedidos', false)` → `''`;
     `(undefined, '/buffet-da-bia/', false)` → `'Buffet Da Bia'`; `(undefined, '/regra3/', true)` → `'Regra 3'`.
  2. "ADM de outro buffet sem logo: o quadro Importar logo no topo, fora do link do início": `location.pathname`
     `'/fulano/adm/pedidos'` (stub como em src/adm/outros-buffets.test.tsx:63), entrar como ADM →
     `within(banner).getByRole('link', { name: 'Importar logo' })` com `href` `'/adm/configuracoes?aba=identidade-visual'`,
     nenhum `img` com nome `Regra 3`, nenhum `a` dentro de `a`.
  3. "a prévia e as dicas da Identidade visual": em `/fulano/adm/configuracoes?aba=identidade-visual` sem logo, a prévia
     mostra `Importar logo`; as dicas: `Aparece no modo claro. Sem logo próprio, aparece o nome do buffet. JPG, PNG ou WEBP, até 500 KB.`
     e `Opcional. Aparece no modo escuro. Sem logo próprio, aparece o nome do buffet. JPG, PNG ou WEBP, até 500 KB.`
     No Regra 3, as dicas de hoje ficam (src/adm/identidade-visual.test.tsx:121 continua passando).
  4. "clientes de outro buffet sem logo: o nome escrito no topo, na capa e no rodapé": `pathname` `'/buffet-da-bia/'`,
     `configuracao.nomeDoBuffet = 'Casa da Bia'` → `Casa da Bia` no banner, na capa e no rodapé; nenhum `img` `Regra 3`.
  5. "comanda e entregador de outro buffet: o nome escrito": comanda (montagem de src/adm/producao-comanda-relatorio.test.tsx:283-290
     com `pathname` `'/fulano/adm/…'`) → `within(comanda).getByText('Casa da Bia')`, sem `img` `Regra 3`; entregador sem
     `buffet` no painel → o nome.
  6. Os testes de hoje do Regra 3 (src/app.test.tsx:51-58, src/adm/identidade-visual.test.tsx, src/adm/producao-comanda-relatorio.test.tsx:290)
     continuam passando sem mudança.
- [ ] **Step 2:** `npx vitest run src/componentes src/dominio/endereco-da-loja.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** `LogoDoInicio`: fora do Regra 3, sem logo próprio e na área `adm`, mostra o
  `QuadroImportarLogo` no lugar do link (nunca link dentro de link). Comanda: `<Logo altura={22} semLogo="nome" />`.
  Identidade visual: `semLogo={ehRegra3 ? undefined : <QuadroImportarLogo />}` nas duas prévias e as dicas de :453 e :472
  com `DICA_SEM_LOGO_DOS_OUTROS` fora do Regra 3. `useNomeDoBuffet` passa `useEhORegra3()`.
- [ ] **Step 4:** `npx vitest run src` e `node scripts/padrao-dos-textos.mjs` → PASS e 0/0.
- [ ] **Step 5: Commit** (os arquivos acima) — `feat(identidade visual): fora do Regra 3, sem logo próprio, "Importar logo" no ADM e o nome do buffet para os clientes`.

### Task 8: A vitrine do Regra 3 fechada, no servidor

**Files:** Modify `server/app.ts:135-177` (`OpcoesDoApp.vitrineDoRegra3SoParaAdministradores?: boolean`), `:444-465`
(`abrirConferindo`), `:964-1000` (`cliente/nova`), `:1130-1146` (`/api/repositorio`), `server/google.ts:302`
(`concluir`, pela dependência nova `d.fechadoAosClientes(c)`), `server/sem-estado.ts:58` (`vitrineDoRegra3SoParaAdministradores: true`).
Test: create `server/vitrine-do-regra3-fechada.test.ts`.

**Interfaces:**
- Consumes: `recusar` (server/app.ts:401-405), `sessoes.ler(c, 'adm', false)`, `MENSAGEM_SEM_PERMISSAO`.
- Produces: `export const METODOS_ABERTOS_NO_REGRA_3: readonly string[] = ['identidade.obter']` (as cores e o logo da
  página de entrar); `async function fechadoAoPublico(c: Context, quem: QuemPede): Promise<boolean>` = opção ligada,
  `buffetDoPedido(c).id === REGRA_3`, sem `c.get('plataforma')`, sem `quem.adm`, sem `quem.membro` e sem sessão de
  ADM do Regra 3 nesta aba (`sessoes.ler(c, 'adm', false)` com `buffetId === REGRA_3` e `papel === 'adm'`).

- [ ] **Step 1: Testes que falham** (app com a opção ligada; Regra 3 em `/regra3/api` e Fulano em `/fulano/api` no host
  principal, como server/raiz-do-endereco.test.ts):
  1. "anônimo no Regra 3: lista de produtos, categorias, configuração, embalagens, andamento do pedido e frete →
     `401 { erro: 'Entre de novo para continuar.', sessao: true }`; `identidade.obter` → 200".
  2. "cliente do Regra 3 não entra nem se cadastra": `/api/sessao/cliente` e `/api/sessao/entrar` com a senha certa de
     um cliente → `403 { erro: MENSAGEM_SEM_PERMISSAO }` e nenhum cookie `cookieDaSessao('cliente')` (`ens_cliente_0`); `/api/sessao/cliente/nova` → 403 e
     nenhum usuário novo no Auth falso; um cookie de cliente antigo → `pedidos.criar` e `pedidos.daConta` → 403; o Google
     `concluir` → 403.
  3. "o administrador do Regra 3 continua vendo a vitrine": entrado como ADM, `produtos.listar` com
     `X-Area-Da-Tela: cliente` → 200 com os produtos.
  4. "a equipe do Regra 3 continua": cozinha `tarefas.comandas` e entregador `entregador.painel` → 200.
  5. "os outros buffets continuam públicos e o Produtos Festa salva lê o Regra 3": anônimo em Fulano `produtos.listar` → 200;
     `cliente/nova` em Fulano → 200; ADM de Fulano `GET /api/produtos-festasalva` → a lista do Regra 3.
  6. "sem a opção (os testes antigos e o computador), nada muda": anônimo no Regra 3 `produtos.listar` → 200.
  7. "na Vercel, a opção vem ligada": o texto de server/sem-estado.ts contém `vitrineDoRegra3SoParaAdministradores: true`.
- [ ] **Step 2:** `npx vitest run server/vitrine-do-regra3-fechada.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** `/api/repositorio`: depois do `quemPede`, se `!quem.adm && !METODOS_ABERTOS_NO_REGRA_3.includes(\`${grupo}.${metodo}\`) && await fechadoAoPublico(c, quem)`
  → `recusar(c, quem)`. `abrirConferindo`: papel `cliente` com a opção ligada no Regra 3 → `sessoes.descartar(sessao)`
  e `throw new ErroDeAcesso(MENSAGEM_SEM_PERMISSAO)` (cobre `/cliente`, `/entrar` e o retorno do Google);
  `cliente/nova` e Google `concluir`: no começo, `403 { erro: MENSAGEM_SEM_PERMISSAO, acesso: true }`. Nada é apagado
  (clientes, pedidos e produtos do Regra 3 ficam).
- [ ] **Step 4:** `npx vitest run server` → PASS (os testes antigos sem a opção não mudam).
- [ ] **Step 5: Commit** `git add server/app.ts server/google.ts server/sem-estado.ts server/vitrine-do-regra3-fechada.test.ts`
  — `feat(regra 3): a vitrine do Regra 3 só para os administradores (o servidor recusa a lista, o cadastro e as encomendas de quem não é)`.

### Task 9: A vitrine do Regra 3 fechada, na tela

**Files:** Modify `src/app.tsx:149-185` (o elemento de `'/*'` nas `ROTAS_DE_SEMPRE`), `src/cliente/area-de-acesso.tsx`
(o componente novo). Test: create `src/cliente/vitrine-do-regra3-fechada.test.tsx`.

**Interfaces:**
- Consumes: `nomeDaLojaNoCaminho` (src/dominio/endereco-da-loja.ts:37), `useSessaoAdm().logado/carregando`,
  `paginaDeEntrar` (src/dominio/destinos.ts:86), `Carregando`.
- Produces: `export const PAGINAS_ABERTAS_NO_REGRA_3 = ['/entrar', '/recuperar-senha', '/criar-senha']`;
  `export function SoAdministradoresNoRegra3({ children }: { children: ReactNode })` — com `nomeDaLojaNoCaminho(location.pathname) === 'regra3'`,
  fora de `PAGINAS_ABERTAS_NO_REGRA_3` e sem o ADM entrado: `<Navigate to={paginaDeEntrar('/adm/pedidos')} replace />`
  (sem texto novo); carregando: `<Carregando />`; senão `children`.

- [ ] **Step 1: Testes que falham** (`location.pathname` em `/regra3/…`):
  1. "sem o ADM, a vitrine, a sacola, o finalizar, meus pedidos e o cadastro levam à página de entrar do administrador":
     para `/`, `/sacola`, `/finalizar`, `/meus-pedidos`, `/criar-conta` → aparecem `E-mail` e `Senha` da página de
     entrar e nenhum produto da semente (`PRODUTOS_DA_PLANILHA[0].nome`).
  2. "a página de entrar, recuperar e criar senha continuam abrindo": `/entrar`, `/recuperar-senha`.
  3. "o administrador entrado vê a vitrine": entrar como ADM, depois `/` → o produto aparece.
  4. "nos outros buffets nada muda": `pathname` `/fulano/` → a vitrine abre sem entrar.
  5. "fora de `/regra3` (os testes de sempre na raiz local), nada muda": `/` sem prefixo → a vitrine abre.
- [ ] **Step 2:** `npx vitest run src/cliente/vitrine-do-regra3-fechada.test.tsx` → FAIL.
- [ ] **Step 3: Implementar** (envolver o `LayoutCliente` de `'/*'`).
- [ ] **Step 4:** `npx vitest run src` → PASS.
- [ ] **Step 5: Commit** `git add src/app.tsx src/cliente/area-de-acesso.tsx src/cliente/vitrine-do-regra3-fechada.test.tsx`
  — `feat(regra 3): na tela, quem não é administrador e abre /regra3 vai para a página de entrar do administrador`.

### Task 10: Conferência final do ramo

**Files:** nenhum novo (só correções pequenas que a conferência achar).

- [ ] **Step 1:** `npx vitest run` → PASS; `npm run tipos` → sem erro; `node scripts/padrao-dos-textos.mjs` → 0/0;
  `npm run build` e `npm run build:api` → sem erro.
- [ ] **Step 2:** `rg -n "30 dias|30 days" src server` → só a migração antiga (F4) e o teste dela.
- [ ] **Step 3:** No servidor do computador (sem o Supabase de verdade), abrir `/regra3` sem entrar → página de entrar;
  o ADM do Regra 3 → "Outros buffets" com as duas abas. Deixar o painel do navegador em `localhost:4330` e fechar as abas de teste.
- [ ] **Step 4: Commit** só se houve correção, pelos caminhos dela.

### Task 11: No ar (só o controlador, depois da revisão, com a autorização da dona)

Não é tarefa de subagente. Na ordem:
1. Cópia de segurança (`pg_dump` de `public`, como no plano 2026-10-26-varios-buffets-e-subdominios.md:441-470) e as
   contagens das tabelas do Regra 3.
2. Aplicar `20261105120000_excluidos-e-apagar-de-vez.sql` (SQL Editor do Supabase ou `npx supabase db push`, como em
   docs/hospedagem-vercel.md:81-84). Conferir: `select pg_get_functiondef('public.mudar_situacao_do_buffet(uuid, text)'::regprocedure)`
   tem `3 days`; `acessos_da_plataforma.buffet_id` é `text`; as contagens do Regra 3 iguais.
3. A dona cria `CRON_SECRET` na Vercel (Settings › Environment Variables, Production) — o valor nunca passa pelo chat.
4. Publicar (push na `main`; o cron aparece em Settings › Cron Jobs).
5. O "Buffet teste": `update public.buffets set apagar_em = now() + interval '3 days' where nome = 'Buffet teste' and situacao = 'em exclusao';`
   (uma linha; conferir antes com `select id, nome, situacao, apagar_em from public.buffets`).
6. Conferir no ar: `/regra3` sem entrar → página de entrar do ADM; a vitrine de teste-lais e buffet bia sem o logo do
   Regra 3; "Outros buffets" › Excluídos mostra o Buffet teste com a data nova.
7. Relatório à dona: o que foi achado na revisão da Tarefa 5 (se algo gravava no Regra 3) e as escolhas marcadas abaixo.

Escolhas deste plano para contar à dona: a ordem do apagar (os acessos do Auth antes da função do banco, para a
próxima rodada achar quem falta; os arquivos depois, com a varredura das pastas sem buffet); a página de entrar do
Regra 3 continua lendo as cores e o logo (`identidade.obter`); a hora do prazo sem zero à esquerda ("às 9h"); as fotos
e os logos do Regra 3 (`/api/midia`, `/api/logo-do-buffet`) continuam abrindo pelo endereço; a dica do logo para fundo
escuro também vira "Sem logo próprio, aparece o nome do buffet."; o ADM de outro buffet na raiz, sem nome cadastrado,
não mostra nome na comanda; a página de entrar geral da raiz continua com o logo de hoje.
