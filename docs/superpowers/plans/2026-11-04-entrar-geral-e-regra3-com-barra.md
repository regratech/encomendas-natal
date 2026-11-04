# Entrar geral na raiz e Regra 3 com barra — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nos endereços principais (menu.festasalva.com.br, encomendas-natal.vercel.app, o computador) a raiz deixa de ser
a vitrine do Regra 3 e vira a página de entrar geral (só administradores) e o `/adm` do buffet achado por esse login; o
Regra 3 passa a `/regra3` (vitrine) e `/regra3/adm`; "Entrar no buffet" abre `/<nome>/adm`; um e-mail administra um
buffet só; `adm`, `api`, `regra3` reservados; cartão "Sua vitrine" em Configurações › Informações do buffet.

**Architecture:** A raiz vira um modo de endereço no `resolverBuffet`: nos hosts principais, pedido sem `/<nome>` fica
`raiz` e o buffet vem só de um cookie assinado pelo servidor (`ens_raiz`, `Path=/api`, HMAC de `[buffetId, ate]` com o
`segredoDosCookies`). Sem cookie válido, só seis rotas respondem na raiz (sessao GET, versao GET, entrar, esqueci,
criar-senha, sair); o resto dá 401. O login geral reusa as rotas de sessão: acha as participações ADM do e-mail em todos
os buffets (`administradoresPorEmail`), confere a senha em cada identidade e abre a sessão no buffet achado (Regra 3 →
cookie em `/regra3/api` e destino `/regra3/adm/...`; outros → `/api` + `ens_raiz` e destino `/adm/...`). "Entrar no
buffet" ganha o modo caminho (cookie de entrada em `/<nome>/api`, conferido no servidor a cada pedido). `HOSTS_LEGADOS`
mantém o sentido (host → buffet na raiz) mas o padrão fica vazio; os testes antigos do servidor usam
`HOSTS_LEGADOS=localhost=regra3` só no `vitest.config.ts`.

**Tech Stack:** React 18 + Vite + TS, react-query, react-router (basename = prefixo da loja), Hono (server/app.ts; Vercel por
server/sem-estado.ts; computador por server/local.ts), Supabase Auth com tabelas por buffet, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-04-entrar-geral-e-regra3-com-barra-design.md` (aprovado em 04/11/2026, inclui
"Decisões minhas").

## Global Constraints

- Só no worktree `C:\Users\regra\Downloads\encomendas-natal-adm-geral`, ramo `adm-geral`. Sem push, sem mudar Vercel ou domínio.
- Textos da tela em português no padrão `docs/padrao-de-escrita.md`; `node scripts/padrao-dos-textos.mjs` 0/0. Toda
  mensagem nova vem literal na tarefa, marcada **texto novo — mostrar à dona**.
- Só classes do tema (bg-card, bg-background, bg-primary, text-primary, text-foreground, text-muted-foreground,
  border-border, bg-accent…). bg-folha, bg-destaque e text-ok NÃO existem.
- Comentários, nomes, nomes de teste e commits em português.
- Nunca ler nem gravar dados reais do Supabase em testes ou conferências. Testes usam criarAutenticacaoFalsa,
  criarMembrosNaMemoria, criarBancosNaMemoria e criarCatalogoNaMemoria. O script de duplicados (Tarefa 5) é escrito e
  testado, mas NÃO é rodado no projeto real sem a dona pedir.
- Sem migração do banco. Se uma for inevitável, vai em tarefa própria marcada "precisa da aprovação da dona antes".
- Ramo concorrente `rodada-04-11`: não mexer em src/adm/frete.tsx, src/dominio/frete.ts, src/cliente/pagina-da-sacola.tsx,
  src/cliente/sacola.tsx, src/cliente/finalizar.tsx, src/cliente/passo-*.tsx. Em src/adm/configuracoes.tsx, só um import e
  uma linha de JSX (Tarefa 7).
- Um commit por tarefa, em português, terminando com linha em branco e
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nunca `--no-verify`.
- Só a dona faz antes de publicar (o plano não faz; listar no relatório final): (1) conferir que `HOSTS_LEGADOS` na Vercel
  está vazio ou não lista menu.festasalva.com.br nem encomendas-natal.vercel.app; (2) a lista de retorno do Supabase Auth
  aceita `https://menu.festasalva.com.br/regra3/api/sessao/google/retorno`; (3) rodar `npm run conferir:administradores`
  (só leitura) e corrigir duplicados pela ficha.

## Review Focus

1. Cookie da raiz (`ens_raiz`) inventado, vencido, do Regra 3, de buffet suspenso ou desconhecido, ou com
   `x-encomendas-loja` injetado: nunca escolhe dados de buffet. → Tarefa 2 ("cookie inventado, vencido, do Regra 3 ou de
   buffet suspenso não escolhe buffet") e Tarefa 1 ("o cabeçalho da loja vindo de fora não escolhe buffet na raiz").
2. Busca do e-mail entre buffets no login geral (maiúsculas e espaços, ADM em dois buffets, cliente ou equipe, sem conta,
   ADM inativo, senha errada): o login nunca escolhe sozinho; senha errada e "não é administrador" dão a mesma mensagem; a
   de duplicado só depois da senha certa; sessões abertas na conferência são descartadas. → Tarefa 3, testes 3, 4 e 5.
3. Para onde o login geral manda e o `Path` do cookie (`voltar` = `//mal.site`, `https://…`, `/fulano/adm`,
   `/adm/produtos`; Regra 3 em `Path=/regra3/api`, os outros em `Path=/api`). → Tarefa 3, testes 2 e 6.
4. Cookie de entrada da plataforma no caminho do buffet (copiado para outra aba, posto em caminho de outro buffet,
   adulterado, usado depois de sair de `/regra3/adm`, depois de a dona sair da tabela da plataforma, ou por ADM do Regra 3
   que não é da plataforma). → Tarefa 4 ("a entrada pelo caminho nunca vale fora do que o servidor assinou").
5. Cadastro de e-mail de administrador entre buffets ("Novo buffet", "Adicionar administrador", trocar e-mail do
   administrador; maiúsculas e espaços; mesmo e-mail como cliente ou equipe em outro buffet vale; manter o próprio vale).
   → Tarefa 5, testes 1 a 5.

Também protegidos: dados antigos do navegador só sobem em `/regra3` (Tarefa 6); `regra3`, `adm`, `api` reservados (Tarefa 1).

---

### Task 1: A raiz do endereço principal deixa de ser o Regra 3; `regra3` reservado

**Files:** Modify server/buffets.ts (config, `ehHostPrincipal`, `subdominioDoHost`, `aceitaLojaNoCaminho`,
`resolverBuffet`, `ContextVariableMap.raiz`), server/plataforma.ts:30 (`'regra3'` em `SUBDOMINIOS_RESERVADOS`),
server/local.ts:29 e :85, server/sem-estado.ts:42 (assinatura), server/app.ts (guarda logo depois do `resolverBuffet`;
retorno cedo sem buffet em `GET /api/versao`, `GET /api/sessao`, `POST /api/sessao/sair`), vitest.config.ts (`env` nos
projetos `nucleo` e `sem-estado`). Test: create server/raiz-do-endereco.test.ts; update server/loja-com-barra.test.ts
(só as linhas que afirmam raiz = Regra 3 em host principal), server/varios-buffets.test.ts:18,80,133,
server/outros-buffets.test.ts:105 (`'regra3'` na lista de reservados).

**Interfaces:**
- Consumes: `CatalogoDeBuffets.porSubdominio`, `NOME_DA_LOJA`, `CABECALHO_DA_LOJA`, `MENSAGEM_ENTRE_DE_NOVO` (server/app.ts:95).
- Produces: `export const HOSTS_PRINCIPAIS_PADRAO = 'encomendas-natal.vercel.app,menu.festasalva.com.br,localhost,127.0.0.1,[::1]'`
  (substitui `HOSTS_LEGADOS_PADRAO`, que sai); `ConfiguracaoDosEnderecos.hostsPrincipais: ReadonlySet<string>`;
  `subdominioDeQualquerEndereco?` vira `qualquerEnderecoEhPrincipal?: boolean`; `export function lerHostsPrincipais(texto: string): Set<string>`;
  `export function ehHostPrincipal(host: string, config: Pick<ConfiguracaoDosEnderecos, 'dominioPrincipal' | 'hostsLegados' | 'hostsPrincipais' | 'qualquerEnderecoEhPrincipal'>): boolean`;
  `configuracaoDosEnderecos(ambiente)`: `hostsLegados` = `HOSTS_LEGADOS` (padrão `''`), `hostsPrincipais` =
  `HOSTS_PRINCIPAIS` (padrão `HOSTS_PRINCIPAIS_PADRAO`); `ContextVariableMap.raiz: boolean`;
  `criarAppSemEstado(ambiente, enderecos: Pick<ConfiguracaoDosEnderecos, 'qualquerEnderecoEhPrincipal'> = {})`;
  `export const ROTAS_DA_RAIZ_SEM_BUFFET: readonly string[] = ['GET /api/sessao', 'GET /api/versao', 'POST /api/sessao/entrar', 'POST /api/sessao/esqueci', 'POST /api/sessao/criar-senha', 'POST /api/sessao/sair']` (em server/buffets.ts).

- [ ] **Step 1: Testes que falham** em server/raiz-do-endereco.test.ts. Montagem: `PRODUCAO = configuracaoDosEnderecos({ NODE_ENV: 'production' })`;
  catálogo `[{ id: REGRA_3, subdominio: 'regra3' }, { id: FULANO, subdominio: 'fulano' }]`; app sobre
  `criarFonteSemEstado(criarBancosNaMemoria())`; versão geral do FULANO incrementada duas vezes.
  - "a raiz do endereço principal não é mais o Regra 3": `GET http://menu.festasalva.com.br/api/versao` (e o mesmo em
    encomendas-natal.vercel.app e localhost) → `200 { versao: 0 }`.
  - "o Regra 3 abre em /regra3": `/regra3/api/versao` → versão do Regra 3; `/Regra3/api/versao` → igual; `/fulano/api/versao` → a do FULANO.
  - "sem login na raiz, os dados pedem para entrar": `POST /api/repositorio { grupo: 'produtos', metodo: 'listar', args: [] }`
    no host principal → `401 { erro: 'Entre de novo para continuar.', sessao: true }`; `GET /api/midia/x` → 401.
  - "a pergunta de sempre responde na raiz": `GET /api/sessao` → `200 { adm: false, equipe: null, cliente: null, raiz: true }`.
  - "o cabeçalho da loja vindo de fora não escolhe buffet na raiz": `GET http://menu.festasalva.com.br/api/versao` com
    `x-encomendas-loja: fulano` → `{ versao: 0 }`.
  - "HOSTS_LEGADOS continua levando a raiz a um buffet (escolha explícita)": com
    `configuracaoDosEnderecos({ HOSTS_LEGADOS: 'menu.festasalva.com.br=regra3', NODE_ENV: 'production' })`, `/api/versao`
    → versão do Regra 3 e `GET /api/sessao` sem a chave `raiz`.
  - "o computador: qualquer endereço é principal": com `{ ...PRODUCAO, qualquerEnderecoEhPrincipal: true }`,
    `http://192.168.0.10/api/sessao` → `raiz: true`; `http://192.168.0.10/fulano/api/versao` → a do FULANO.
  - "endereço desconhecido em produção: 404": `http://outro.site/api/versao` → `404 { erro: 'Endereço não encontrado' }`.
  - "regra3, adm e api são reservados": `erroDoSubdominio('regra3' | 'adm' | 'api') === MENSAGEM_SUBDOMINIO_RESERVADO`;
    `nomeDaLojaNoCaminho('/regra3/adm') === 'regra3'`.
- [ ] **Step 2:** `npx vitest run server/raiz-do-endereco.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** Ordem do `resolverBuffet`: (1) `?buffet=` (só desenvolvimento); (2) cabeçalho da loja
  (`aceitaLojaNoCaminho` = `hostsLegados.has(host) || ehHostPrincipal(host, config)`); (3) host legado → o subdomínio dele;
  (4) host principal → `c.set('raiz', true)` sem buffet (a Tarefa 2 põe o cookie); (5) subdomínio do `dominioPrincipal`.
  `ehHostPrincipal` é falso para host legado; verdadeiro se o host está em `hostsPrincipais`, é o `dominioPrincipal`, ou
  `qualquerEnderecoEhPrincipal` e não é subdomínio do `dominioPrincipal`. `subdominioDoHost` perde o "qualquer endereço".
  Guarda no app: com `raiz` e sem buffet, `${method} ${path}` tem de estar em `ROTAS_DA_RAIZ_SEM_BUFFET`, senão
  `401 { erro: MENSAGEM_ENTRE_DE_NOVO, sessao: true }`. O middleware da entrada (F4) faz `return next()` sem buffet.
  Retornos sem buffet: versao → `{ versao: 0 }`; sessao → `{ adm: false, equipe: null, cliente: null, raiz: true }`; sair →
  `{ saiu: [] }`; com buffet, `GET /api/sessao` também manda `raiz: true` quando `c.get('raiz')`. local.ts:
  `{ ...configuracaoDosEnderecos(), qualquerEnderecoEhPrincipal: true }` e `criarAppSemEstado(process.env, { qualquerEnderecoEhPrincipal: true })`.
  vitest.config.ts: `env: { HOSTS_LEGADOS: 'localhost=regra3' }` no `nucleo` (e junto do `ENCOMENDAS_SEM_ESTADO` no
  `sem-estado`), com comentário em português.
- [ ] **Step 4:** `npx vitest run server` → PASS; ajustar só as expectativas de raiz = Regra 3 em host principal.
- [ ] **Step 5: Commit** `feat(endereços): a raiz do endereço principal deixa de ser o Regra 3 (só a página de entrar); regra3, adm e api reservados`.

### Task 2: Cookie da raiz e sessão do ADM na raiz

**Files:** Create server/raiz.ts. Modify server/buffets.ts (`OpcoesDoResolvedor.buffetDaRaiz`), server/app.ts (passa
`buffetDaRaiz` ao `resolverBuffet`), testes/navegador.ts (export `navegadorComCaminhos`). Test: server/raiz-do-endereco.test.ts (novo `describe`).

**Interfaces:**
- Consumes: `segredo` (app.ts:209), `catalogo.porId`, `cacheDosBuffets`, `DURACAO_DA_SESSAO.adm`.
- Produces: `export const COOKIE_DA_RAIZ = 'ens_raiz'`; `export interface BuffetDaRaiz { buffetId: string; ate: number }`;
  `export function assinarBuffetDaRaiz(segredo: Uint8Array, b: BuffetDaRaiz): string` (HMAC-SHA256 com prefixo `raiz:`);
  `export function lerBuffetDaRaiz(segredo: Uint8Array, valor: string | undefined, agora: number): BuffetDaRaiz | undefined`;
  `export function gravarCookieDaRaiz(c: Context, segredo: Uint8Array, buffetId: string, ate: number, lembrar: boolean): void`
  (httpOnly, sameSite Strict, path `/api`, secure = `pedidoEmHttps(c)`, maxAge só com `lembrar`);
  `OpcoesDoResolvedor.buffetDaRaiz?: (c: Context) => string | undefined`;
  `export function navegadorComCaminhos(app: AppDeTeste)` → `{ buscar, postar, chamar, cookieEm(caminho: string, nome: string): string | undefined, definir(caminho: string, nome: string, valor: string): void }`
  (só manda cookies cujo `Path` casa com o pedido, RFC 6265).

- [ ] **Step 1: Testes que falham.**
  - "o cookie assinado da raiz abre o ADM do buffet dele": ADM do FULANO via `garantirUsuario(…, { email: 'ana@fulano.com', papel: 'adm', ativo: true, nome: 'Ana' }, { senha: 'senha-ana1', buffet: { id: FULANO, membros } })`
    e produto `Torta do Fulano` no banco do FULANO; `definir('/api', 'ens_raiz', assinarBuffetDaRaiz(SEGREDO, { buffetId: FULANO, ate: agora + 3_600_000 }))`;
    `POST http://menu.festasalva.com.br/api/sessao/adm` → 200 e `Set-Cookie` com `ens_adm_0=` e `Path=/api`;
    `GET /api/sessao` → `{ adm: true, raiz: true }`; listar produtos → `['Torta do Fulano']`.
  - "cookie inventado, vencido, do Regra 3 ou de buffet suspenso não escolhe buffet": para cada um (último caractere da
    assinatura trocado; `ate: agora - 1`; `buffetId: REGRA_3`; `buffetId` de buffet `situacao: 'suspenso'`):
    `GET /api/versao` → `{ versao: 0 }`; `GET /api/sessao` → `{ adm: false, raiz: true }`; listar produtos → 401.
  - "os cookies da raiz não vão para as lojas": depois do primeiro teste, `GET /fulano/api/sessao` (área adm) → `adm: false`.
  - "sair na raiz fecha só a sessão desta aba": `POST /api/sessao/sair { tipo: 'adm' }` → `saiu` contém `'adm'`; depois
    `GET /api/sessao` → `{ adm: false, raiz: true }`.
- [ ] **Step 2:** `npx vitest run server/raiz-do-endereco.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** Com `raiz` e `buffetDaRaiz(c)` com id diferente de `REGRA_3`: `catalogo.porId` (chave de
  cache `#<id>`); existe e está `ativo` → `c.set('buffet', { id, subdominio: subdominios[0] ?? '', situacao })` e
  `c.set('prefixoDaLoja', '')`; senão segue como raiz sem buffet (nunca 423 na raiz). app.ts passa
  `buffetDaRaiz: (c) => lerBuffetDaRaiz(segredo, getCookie(c, COOKIE_DA_RAIZ), agora())?.buffetId`. `ens_raiz` NÃO é
  apagado ao sair (só escolhe o cofre; as outras abas mantêm a sessão); vence junto com a sessão do ADM.
- [ ] **Step 4:** `npx vitest run server` → PASS.
- [ ] **Step 5: Commit** `feat(raiz): cookie assinado da raiz escolhe o buffet do ADM em /adm (sem cookie, só a página de entrar)`.

### Task 3: Login geral, "Esqueci minha senha" e "Criar senha" na raiz

**Files:** Modify server/membros.ts (interface, memória, Supabase), server/ficha-do-buffet.test.ts:156 (método novo no
falso embutido), server/app.ts (ramos da raiz no topo de `POST /api/sessao/entrar` :580, `/esqueci` :678,
`/criar-senha` :701; ajudante `abrirNaRaiz`; duas mensagens). Test: create server/entrada-geral.test.ts.

**Interfaces:**
- Consumes: `identidadeDoEmail`, `autenticacao.entrar`, `autenticacao.criarSenha`, `abrirConferindo(c, 'adm', sessao, msg, lembrar)`,
  `sessoes.descartar`, `sessoes.fechar`, `mandarLinkDeSenha`, `destinoDepoisDeEntrar`, `gravarCookieDaRaiz`, `lerBuffetDaRaiz`, `catalogo.porId`.
- Produces: `MembrosDosBuffets.administradoresPorEmail(email: string): Promise<Membro[]>` (participações ADM em todos os
  buffets, ativas ou não, e-mail normalizado; memória: filtro; Supabase:
  `from('membros_dos_buffets').select(COLUNAS_DO_MEMBRO).eq('email', normalizarEmail(email)).eq('papel', 'adm')`, sem
  filtro de buffet); `async function abrirNaRaiz(c, membro: Membro, sessao: SessaoDoSupabase, lembrar: boolean, voltar: unknown): Promise<{ papel: 'adm'; destino: string }>` (local ao `criarApp`);
  `export const MENSAGEM_ENTRADA_GERAL_INCORRETA = 'E-mail ou senha incorretos. Se você é cliente ou da equipe de um buffet, entre pelo endereço do buffet.'` — **texto novo — mostrar à dona**;
  `export const MENSAGEM_ADMINISTRADOR_EM_DOIS_BUFFETS = 'Este e-mail é administrador de mais de um buffet. Fale com a administradora da plataforma para corrigir.'` — **texto novo — mostrar à dona**.
  Reusadas: `MENSAGEM_BUFFET_INDISPONIVEL`, `MENSAGEM_LINK_ENVIADO`, `'E-mail inválido.'`.

- [ ] **Step 1: Testes que falham** em server/entrada-geral.test.ts. Montagem: catálogo R3 `regra3`, A `buffet-a`, B
  `buffet-b`, S `parado` (suspenso); `navegadorComCaminhos` em `http://menu.festasalva.com.br`; `PRODUCAO`. Contas: Ana ADM
  de A (`ana@a.com` / `senha-ana1`); Rui ADM do R3 (`rui@r3.com` / `senha-rui1`); Cida cliente de A (via
  `POST /buffet-a/api/sessao/cliente/nova`); Duda ADM de A e B (`duda@x.com`, mesma senha); Sil ADM de S.
  1. "administradora de um buffet entra pela raiz e vai para /adm": `POST /api/sessao/entrar { email: ' ANA@a.com ', senha: 'senha-ana1' }`
     → `200 { papel: 'adm', destino: '/adm/pedidos' }`; `cookieEm('/api', 'ens_raiz')` definido e `ens_adm_0` em `/api`;
     `GET /api/sessao` → `{ adm: true, raiz: true }`; listar produtos traz os de A.
  2. "administrador do Regra 3 vai para /regra3/adm": Rui → `{ papel: 'adm', destino: '/regra3/adm/pedidos' }`;
     `ens_adm_0` com `Path=/regra3/api`; sem `ens_raiz`; `GET /regra3/api/sessao` → `adm: true`; `GET /api/sessao` → `{ adm: false, raiz: true }`.
  3. "senha errada, cliente e e-mail sem conta: a mesma mensagem": Ana com `'errada-123'`, Cida com a senha certa e
     `ninguem@x.com` → `400 { erro: MENSAGEM_ENTRADA_GERAL_INCORRETA, acesso: true }`, sem cookie `ens_adm_`.
  4. "e-mail administrador em dois buffets: recusado depois da senha certa, sem escolher": Duda senha certa →
     `400 { erro: MENSAGEM_ADMINISTRADOR_EM_DOIS_BUFFETS, acesso: true }`, sem cookie de sessão; Duda senha errada →
     `MENSAGEM_ENTRADA_GERAL_INCORRETA`.
  5. "buffet suspenso": Sil → `400 { erro: MENSAGEM_BUFFET_INDISPONIVEL, acesso: true }`.
  6. "voltar só dentro do ADM": Ana com `voltar` `'/adm/produtos'` → `destino: '/adm/produtos'`; `'//mal.site'`,
     `'https://mal.site/adm'`, `'/fulano/adm'` → `'/adm/pedidos'`; Rui com `'/adm/produtos'` → `'/regra3/adm/produtos'`.
  7. "Esqueci minha senha na raiz: sempre a mesma resposta" (carteiro falso como em server/carteiro-de-senha.test.ts): Ana
     → `200 { mensagem: MENSAGEM_LINK_ENVIADO }` e um e-mail com link começando em
     `http://menu.festasalva.com.br/criar-senha?token_hash=`; `ninguem@x.com`, Cida e Duda → mesma resposta e nenhum
     e-mail; `'nao-e-email'` → `400 { erro: 'E-mail inválido.' }`.
  8. "Criar senha pela raiz abre o ADM do buffet": token do gerador de links do falso; Ana → `{ papel: 'adm', destino: '/adm/pedidos' }`
     e `ens_raiz` definido; Rui → `{ papel: 'adm', destino: '/regra3/adm/pedidos' }`; Cida → `{ papel: null }`.
  9. "administradoresPorEmail": memória: `administradoresPorEmail(' DUDA@x.com')` → 2 participações; e-mail da Cida → `[]`.
     Supabase: cliente falso que grava a cadeia confirma `eq('email','duda@x.com')`, `eq('papel','adm')` e nenhum `eq('buffet_id', …)`.
- [ ] **Step 2:** `npx vitest run server/entrada-geral.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** Login na raiz: candidatos = participações ativas de `administradoresPorEmail` (nenhum →
  mensagem geral); para cada um, `autenticacao.entrar(identidadeDoEmail(m.buffetId, email), senha)` e junta os acertos
  (`'limite'` e `'indisponivel'` seguem por `responderErroDeEntrada`); nenhum acerto → mensagem geral; dois ou mais
  candidatos → `descartar` todas as sessões abertas e mensagem de duplicado; buffet inativo → `descartar` e
  `MENSAGEM_BUFFET_INDISPONIVEL`; senão `abrirNaRaiz`. `abrirNaRaiz`: se `ens_raiz` aponta outro buffet, antes põe esse
  buffet e `sessoes.fechar(c, 'adm')`; põe `buffet` e `prefixoDaLoja` (`'/regra3'` para `REGRA_3`, senão `''`);
  `abrirConferindo(c, 'adm', sessao, MENSAGEM_ENTRADA_GERAL_INCORRETA, lembrar)`; fora do Regra 3,
  `gravarCookieDaRaiz(c, segredo, id, agora() + DURACAO_DA_SESSAO.adm, lembrar)`; `destino = prefixo + destinoDepoisDeEntrar('adm', voltar)`.
  "Esqueci" na raiz: só manda com exatamente um candidato ativo em buffet ativo; carteiro com `origemDoPedido(c)` (sem
  prefixo); sem carteiro, e-mail do Supabase só para `REGRA_3`; sempre `MENSAGEM_LINK_ENVIADO`. "Criar senha" na raiz:
  depois do `criarSenha`, `membros.doUsuario(d.sub)`; ADM ativo em buffet ativo → `abrirNaRaiz`; senão `descartar` e
  `{ papel: null }`. Limite conhecido: contas antigas do Regra 3 sem participação não são achadas na raiz (a migração F1 criou as participações).
- [ ] **Step 4:** `npx vitest run server` → PASS.
- [ ] **Step 5: Commit** `feat(entrar geral): a raiz acha o buffet do administrador pelo e-mail (Regra 3 vai para /regra3/adm; dois buffets e quem não é administrador são recusados)`.

### Task 4: "Entrar no buffet" abre `/<nome>/adm`, também a partir de `/regra3/adm`

**Files:** Modify server/plataforma.ts:111-147 (`EntradaAssinada`, assinar e ler), server/sessoes.ts (método `aindaVale`),
server/app.ts (`EntradaConferida`, `conferirEntrada` :453, middleware :488, `sairDoBuffetDaAba` :478,
`POST /api/plataforma/buffets/:id/entrar` :1137, `POST /api/plataforma/sair` :1152), src/dados/plataforma.ts (`entrar`
devolve `endereco`; `sair` devolve `voltar`), src/adm/outros-buffets.tsx:68-74, 406-415. Test: server/outros-buffets.test.ts
(novo `describe` com `navegadorComCaminhos`; os testes de subdomínio ficam), src/adm/outros-buffets.test.tsx (só a navegação, se houver).

**Interfaces:**
- Consumes: `navegadorComCaminhos`, `administradores.eh`, `membros.doUsuario`, `registro` (interno ao `criarSessoes`), `entrouEm`, `DURACAO_DA_SESSAO`.
- Produces: `EntradaAssinada` ganha `sessaoId?: string; entrouEm?: number` (tupla de 6 quando os dois existem;
  `lerEntrada` aceita 4 e 6); `sessoes.aindaVale(s: { usuarioId: string; sessaoId: string; entrouEm: number; tipo: TipoDeSessao }): Promise<boolean>`
  (duração, `registro.conferir` não encerrada, `validoDesde`); `EntradaConferida.modo: 'troca' | 'caminho'`;
  `POST /api/plataforma/buffets/:id/entrar` → `{ buffet: { id, nome }, endereco: string }`;
  `POST /api/plataforma/sair` → `{ saiu: boolean, voltar: string }`; cliente: `plataforma.entrar(id): Promise<{ buffet: BuffetDaPlataforma; endereco: string }>`,
  `plataforma.sair(): Promise<{ saiu: boolean; voltar: string }>`.

- [ ] **Step 1: Testes que falham** ("Entrar no buffet pelo endereço com barra"). Montagem: host menu.festasalva.com.br;
  catálogo R3 `regra3` e B `buffet-b` (produto `Torta do B`); a dona com participação no Regra 3 (`garantirUsuario` com
  `buffet: { id: REGRA_3, membros }`) e na tabela `administradores`; entra em `/regra3/api/sessao/adm`, aba `aba-1`.
  - "abre /buffet-b/adm e volta ao Regra 3": `POST /regra3/api/plataforma/buffets/<B>/entrar` → 200,
    `endereco: '/buffet-b/adm/pedidos'`; `ens_plat_aba-1` com `Path=/buffet-b/api`; `GET /buffet-b/api/sessao` (aba-1,
    área adm) → `{ adm: true, dentroDoBuffet: { id: B, nome: 'Buffet B' } }` e sem `outrosBuffets`; listar produtos em
    `/buffet-b/api` → `['Torta do B']`; `GET /regra3/api/sessao` (aba-1) → `{ adm: true, outrosBuffets: true }`;
    `POST /buffet-b/api/plataforma/sair` → `{ saiu: true, voltar: '/regra3/adm/outros-buffets' }` e
    `cookieEm('/buffet-b/api', 'ens_plat_aba-1')` indefinido; o registro termina com `['entrar', B]` e `['sair', B]` com o e-mail da dona.
  - "a entrada pelo caminho nunca vale fora do que o servidor assinou" (cada caso termina com `GET /buffet-b/api/sessao` →
    `adm: false`): cookie copiado para `aba-2`; cookie posto em `/buffet-c/api` e pedido em `/buffet-c/api` (C existe);
    último caractere da assinatura trocado; depois de `POST /regra3/api/sessao/sair { tipo: 'adm' }`; com
    `administradores.eh = async () => false`; outro ADM do Regra 3 fora da tabela → `403` no `entrar`.
  - "o modo de hoje continua no subdomínio": o teste F4 de hoje continua passando, e o `entrar` dele devolve `endereco: '/adm/pedidos'`.
- [ ] **Step 2:** `npx vitest run server/outros-buffets.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** Rota `entrar`, modo caminho (`prefixoDaLoja !== ''`): `slug = buffet.subdominios[0]` (sem →
  `400 MENSAGEM_ENDERECO_NAO_ENCONTRADO`); `ate = min(agora + DURACAO_DA_ENTRADA, entrouEm * 1000 + DURACAO_DA_SESSAO.adm)`;
  cookie em `Path=/${slug}/api` com `sessaoId` (`declaracoes.session_id`) e `entrouEm`; `endereco = /${slug}/adm/pedidos`.
  Modo troca (senão): como hoje, `endereco: '/adm/pedidos'`. `conferirEntrada`: modo `troca` igual (endereço = `REGRA_3`);
  modo `caminho` (endereço não é `REGRA_3`) exige cookie neste caminho, válido, `aba` igual, `buffetId` = buffet do
  endereço, `sessaoId` e `entrouEm` presentes, `administradores.eh`, `membros.doUsuario` ausente (legado) ou
  `{ buffetId: REGRA_3, papel: 'adm', ativo: true }`, e `sessoes.aindaVale(...)`; `SessaoConferida` montada com o
  usuarioId, o e-mail da participação (ou `''`) e declarações mínimas; qualquer outra coisa apaga o cookie
  (`caminhoDosCookies(c)`). Middleware: troca mantém as exclusões de hoje; caminho vale para todo caminho menos
  `/api/plataforma/*` (o `GET /api/sessao` vê `plataforma`). `sairDoBuffetDaAba` funciona no endereço que tem o cookie;
  `voltar` = `'/regra3/adm/outros-buffets'` (caminho) ou `'/adm/outros-buffets'` (troca). Cliente:
  `window.location.assign(endereco)` e `window.location.assign(voltar)`; textos visíveis iguais. Troca aceita: o modo
  caminho não reconfere o token do Supabase a cada pedido; vale a assinatura do servidor + registro de saída/troca de
  senha/desativação + tabela da plataforma + participação.
- [ ] **Step 4:** `npx vitest run server src/adm/outros-buffets.test.tsx` → PASS.
- [ ] **Step 5: Commit** `feat(outros buffets): Entrar no buffet abre /<nome>/adm, também a partir de /regra3/adm (conferido no servidor a cada pedido)`.

### Task 5: Um e-mail, um buffet (cadastro) e o script de duplicados só de leitura

**Files:** Modify server/membros.ts (duas funções), server/contas-de-acesso.ts (mensagem), server/app.ts
(`POST /api/plataforma/buffets` :1089, `POST …/administradores` :1216, `PATCH …/administradores/:usuario` :1240),
package.json (um script). Create scripts/administradores-em-dois-buffets.ts. Test: create server/um-email-um-buffet.test.ts.

**Interfaces:**
- Consumes: `administradoresPorEmail` (Tarefa 3), `lerArquivoDeAmbiente`, `criarClienteDoServidor`.
- Produces: `export async function administradorEmOutroBuffet(membros: MembrosDosBuffets, email: string, foraDe?: string): Promise<boolean>`;
  `export function administradoresEmVariosBuffets(membros: readonly Membro[]): { email: string; buffets: string[] }[]`
  (só ADM; e-mails normalizados e ordenados; ids únicos e ordenados);
  `export const MENSAGEM_EMAIL_ADMINISTRADOR_DE_OUTRO_BUFFET = 'Este e-mail já é administrador de outro buffet.'` — **texto novo — mostrar à dona**;
  script npm `"conferir:administradores": "tsx scripts/administradores-em-dois-buffets.ts"`, saída no console:
  `'E-mails administradores em mais de um buffet:'` + linhas `<e-mail>: <Buffet A>, <Buffet B>`, ou
  `'Nenhum e-mail é administrador de mais de um buffet.'`.

- [ ] **Step 1: Testes que falham** (montagem como `montar()` de server/outros-buffets.test.ts; A tem o ADM `ana@a.com`).
  1. "Novo buffet com administrador de outro buffet: recusado": `administrador.email: 'Ana@A.com '` →
     `400 { erro: MENSAGEM_EMAIL_ADMINISTRADOR_DE_OUTRO_BUFFET, acesso: true }`; `catalogo.listar()` do mesmo tamanho.
  2. "Adicionar administrador": em B com `' ANA@a.com'` → o mesmo 400; `membros.doBuffet(B)` igual.
  3. "Trocar o e-mail do administrador para o de outro buffet": `PATCH` do ADM de B com `email: 'ana@a.com'` → o mesmo 400.
  4. "cliente ou equipe em outro buffet não contam": cliente de A `cida@a.com` → adicionar `cida@a.com` como ADM de B → 200.
  5. "manter o próprio e-mail continua valendo": `PATCH` do ADM de B com o próprio e-mail e nome novo → 200.
  6. "a lista dos duplicados": `administradoresEmVariosBuffets([adm duda@x.com em A, adm DUDA@x.com em B, cliente duda@x.com em C, adm ana@a.com em A])`
     → `[{ email: 'duda@x.com', buffets: [A, B].sort() }]`; `[]` → `[]`.
  7. "o script só lê": o texto de scripts/administradores-em-dois-buffets.ts não casa com `/\.(insert|update|upsert|delete|rpc)\(/`.
- [ ] **Step 2:** `npx vitest run server/um-email-um-buffet.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** As três rotas conferem `administradorEmOutroBuffet` logo depois de validar o formato do
  e-mail e antes de qualquer gravação no Auth ou no catálogo ("Novo buffet" sem `foraDe`; "adicionar" e "editar" com
  `foraDe: buffet.id`; "editar" só confere se o e-mail mudou). Acessos da equipe não cria administradores
  (`PerfilDaEquipe` exclui `'adm'`, src/dominio/usuarios.ts:9): anotar em comentário. Script: lê o ambiente por
  `lerArquivoDeAmbiente`; pagina `membros_dos_buffets` (`select('buffet_id, email, papel').eq('papel','adm')`) de 1000
  em 1000; lê `buffets` (`select('id, nome')`); imprime nomes. Só select; não rodar no projeto real nesta sessão.
- [ ] **Step 4:** `npx vitest run server` → PASS.
- [ ] **Step 5: Commit** `feat(administradores): um e-mail administra um buffet só (novo buffet e ficha) e conferência só de leitura dos duplicados`.

### Task 6: Telas na raiz: página de entrar geral, rotas da raiz e dados antigos

**Files:** Modify src/autenticacao/acesso.ts (`EstadoDaSessao.raiz?: boolean`; `imediato()` ganha `raiz?: boolean`;
`criarSenha` devolve `destino?: string`), src/autenticacao/acesso-local.ts (`raiz: false`), src/dados/remotos.ts:233,279
(ler `raiz` e `destino`), src/autenticacao/sessao.tsx (`raiz` em `useSessao()`), src/app.tsx (rotas da raiz; a árvore do
ADM vira constante compartilhada), src/cliente/criar-senha.tsx:49, src/dados/migracao.ts e src/dados/contexto.tsx:49,
src/dominio/endereco-da-loja.ts (`nomeDoBuffetParaMostrar`). Create src/cliente/entrar-geral.tsx. Test: create
src/cliente/entrar-geral.test.tsx e src/dados/migracao.test.ts; update src/dominio/endereco-da-loja.test.ts.

**Interfaces:**
- Consumes: `GET /api/sessao` `raiz`; `POST /api/sessao/entrar` na raiz → `{ papel, destino }`; `CartaoDeAcesso`, `Campo`,
  `CaixaDeSelecao`, `BotaoVerSenha`, `LINK_DO_RODAPE`, `voltarDoEndereco`, `useSessao().entrar`, `useSessaoAdm().logado`.
- Produces: `export function EntrarGeral(props: { ir?: (destino: string) => void }): JSX.Element` (padrão
  `window.location.assign`, recarga inteira porque o basename pode mudar); `useSessao().raiz: boolean | undefined`;
  `export function deveMigrarDadosAntigos(caminho: string): boolean` (verdadeiro só com `prefixoDaLoja(caminho) === '/regra3'`);
  `nomeDoBuffetParaMostrar(undefined, '/regra3')` → `'Regra 3'`; rotas da raiz: `'/adm'` (a mesma árvore),
  `'/criar-senha'` → `CriarSenha`, `'/recuperar-senha'` → `RecuperarSenha`, `'*'` → `EntrarGeral`. Textos: título
  `'Entrar'`; subtítulo `'Acesso dos administradores dos buffets.'` — **texto novo — mostrar à dona**; rótulos reusados
  `'E-mail'`, `'Senha'`, `'Lembrar de mim'`, `'Esqueceu sua senha?'`, `'Entrar'`, `'E-mail inválido.'`, `'Informe a senha.'`;
  sem Google, sem "Criar conta", sem painel da esquerda.

- [ ] **Step 1: Testes que falham.** entrar-geral.test.tsx (acesso falso com `entrar` → `{ papel: 'adm', destino: '/adm/pedidos' }`, como em testes/renderizar.tsx):
  - "entra e vai para o destino do servidor": `ana@a.com` / `senha-ana1`, "Entrar" → `ir('/adm/pedidos')`; `entrar('ana@a.com', 'senha-ana1', undefined, true)`.
  - "mostra a recusa do servidor": `entrar` rejeita com `ErroDeAcesso(MENSAGEM_ENTRADA_GERAL_INCORRETA)` → o texto aparece; `ir` não é chamado.
  - "não tem Google nem Criar conta": `queryByText('Criar conta')` e `queryByRole('button', { name: /Google/ })` nulos.
  - "com o ADM já aberto, vai para /adm/pedidos": com `logado` verdadeiro, termina na rota `/adm/pedidos`.
  - "na raiz, / é a página de entrar geral e não a loja": `RotasDoApp` com `imediato()` = `{ adm: false, esperarEquipe: false, raiz: true }`
    → título "Entrar" e o subtítulo; sem a busca da vitrine.
  migracao.test.ts: `deveMigrarDadosAntigos('/' | '/adm/pedidos' | '/fulano/adm')` → falso; `('/regra3' | '/regra3/adm')` → verdadeiro.
  endereco-da-loja.test.ts: `nomeDoBuffetParaMostrar(undefined, '/regra3') === 'Regra 3'` e `nomeDoBuffetParaMostrar(' ', '/regra3/sacola') === 'Regra 3'`.
- [ ] **Step 2:** `npx vitest run src/cliente/entrar-geral.test.tsx src/dados/migracao.test.ts src/dominio/endereco-da-loja.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** `RotasDoApp` sempre chama `useRoutes(raiz ? ROTAS_DA_RAIZ : ROTAS_DE_SEMPRE)` (ordem dos
  hooks fixa); enquanto `raiz === undefined` e `prefixoDaLoja(window.location.pathname) === ''`, mostra `<Carregando />`
  (a vitrine não chama a API na raiz). `imediato` leva `raiz`; `ProvedorDeSessao` começa com `imediato?.raiz` e atualiza
  por `estado()`. `CriarSenha` prefere o `destino` do servidor. contexto.tsx só lê dados antigos com
  `deveMigrarDadosAntigos(location.pathname)`. A guarda do ADM na raiz já manda para `/entrar?voltar=…`, que cai no `'*'`
  → `EntrarGeral` (que lê `voltar` por `voltarDoEndereco`).
- [ ] **Step 4:** `npx vitest run src` → PASS.
- [ ] **Step 5: Commit** `feat(telas): página de entrar geral na raiz, Regra 3 só em /regra3 e dados antigos do navegador só no Regra 3`.

### Task 7: Cartão "Sua vitrine" em Configurações › Informações do buffet

**Files:** Modify server/app.ts (`enderecoDaVitrine`; campo no `GET /api/sessao` com `quem.adm`), src/autenticacao/acesso.ts,
src/dados/remotos.ts, src/autenticacao/sessao.tsx (`enderecoDaVitrine` em `useSessaoAdm()`), src/adm/configuracoes.tsx
(um import e `<CartaoDaVitrine />` como primeiro filho do painel `'informacoes-do-buffet'`, antes de `<SecaoPagamento />`).
Create src/adm/cartao-da-vitrine.tsx. Test: create server/vitrine-do-buffet.test.ts e src/adm/cartao-da-vitrine.test.tsx.

**Interfaces:**
- Consumes: `buffetDoPedido(c).subdominio` (no modo troca, vindo de `entrada.buffet.subdominios[0]`), `c.get('raiz')`,
  `c.get('prefixoDaLoja')`, `origemDoPedido`, `enderecos.dominioPrincipal`.
- Produces: `function enderecoDaVitrine(c: Context): string` (raiz ou prefixo não vazio → `${origemDoPedido(c)}/${slug}`;
  senão, com `dominioPrincipal` → `${protocolo}//${slug}.${dominioPrincipal}`; senão `origemDoPedido(c)`);
  `EstadoDaSessao.enderecoDaVitrine?: string`; `export function CartaoDaVitrine(): JSX.Element | null`;
  `export function CartaoDaVitrineComEndereco(props: { endereco: string }): JSX.Element`. Textos: título `'Sua vitrine'`;
  endereço sem protocolo como link para o endereço completo; botões `'Abrir'` (link `target="_blank"`, `rel="noreferrer"`,
  `aria-label="Abrir a vitrine em outra aba"`) e `'Copiar'` (vira `'Copiado'`) — **texto novo — mostrar à dona**. Visual:
  `bg-card`, `border-border`, `text-muted-foreground`; `Button variant="outline" size="sm"`.

- [ ] **Step 1: Testes que falham.** server/vitrine-do-buffet.test.ts: "ADM na raiz" (Ana da Tarefa 3) →
  `enderecoDaVitrine === 'http://menu.festasalva.com.br/buffet-a'`; com `x-forwarded-proto: https` →
  `'https://menu.festasalva.com.br/buffet-a'`. "Regra 3": `GET /regra3/api/sessao` → `'http://menu.festasalva.com.br/regra3'`.
  "a dona dentro de outro buffet": modo caminho em `/buffet-b/api/sessao` → `'http://menu.festasalva.com.br/buffet-b'`;
  modo troca em `regra3.exemplo.test` → `'http://buffet-b.exemplo.test'`. "sem ADM não há endereço": sem a chave para cliente.
  cartao-da-vitrine.test.tsx (`endereco: 'https://menu.festasalva.com.br/buffet-a'`): mostra `'Sua vitrine'`; link com
  texto `'menu.festasalva.com.br/buffet-a'` e `href` completo; "Abrir a vitrine em outra aba" com `target="_blank"`;
  "Copiar" chama `navigator.clipboard.writeText` com o endereço completo e vira "Copiado"; `CartaoDaVitrine` sem endereço na sessão não mostra nada.
- [ ] **Step 2:** `npx vitest run server/vitrine-do-buffet.test.ts src/adm/cartao-da-vitrine.test.tsx` → FAIL.
- [ ] **Step 3: Implementar** como descrito; o servidor é a única fonte do endereço (funciona dentro de Outros buffets).
- [ ] **Step 4:** `npx vitest run src/adm server` → PASS (os testes de Configurações não mudam: o acesso local não dá endereço e o cartão fica escondido).
- [ ] **Step 5: Commit** `feat(configurações): cartão Sua vitrine com o endereço da loja do buffet (abrir e copiar)`.

### Task 8: Conferência completa

- [ ] `npx tsc --noEmit` → 0 erros.
- [ ] `node scripts/padrao-dos-textos.mjs` → 0/0 (e com `--acentos`).
- [ ] `npx vitest run` (nucleo, sem-estado, telas) → tudo passa.
- [ ] `npm run build` → OK.
- [ ] `git diff main --stat`: nenhum arquivo do ramo `rodada-04-11` mexido; src/adm/configuracoes.tsx só +2 linhas.
- [ ] Navegador local sem login (`npm run dev` sem `SUPABASE_*`; painel, computador e celular 375 px):
  1. `/` mostra a página geral ("Entrar" e "Acesso dos administradores dos buffets."), sem vitrine, sacola nem Google.
  2. `/adm` e `/adm/configuracoes` sem sessão mostram a página geral.
  3. `/regra3` mostra a vitrine do Regra 3; `/regra3/sacola` e `/regra3/entrar` funcionam; `/regra3/adm` mostra o login do Regra 3.
  4. Na página geral, "Esqueceu sua senha?" abre a página de troca; enviar mostra a mensagem padrão ou "acesso não configurado", nunca tela branca.
  5. Sem 404 repetidos de `/api/versao` na raiz no console.
- [ ] Fluxos com login para conferir com a dona numa prévia antes de publicar (precisam do Supabase Auth real, que os
  testes não tocam): login geral de administrador → `/adm/pedidos` e o cartão "Sua vitrine"; administrador do Regra 3 na
  raiz → `/regra3/adm/pedidos` já logado; `/regra3/adm` › Outros buffets › "Entrar no buffet" → `/<nome>/adm` com a
  faixa, "Voltar ao Regra 3" → `/regra3/adm/outros-buffets`; Sair em `/adm` → página geral; mensagem de duplicado.
- [ ] No relatório final, os três itens que só a dona faz (Global Constraints).
- [ ] Sem commit, a não ser correções (`fix(...)` em português com a linha Co-Authored-By).
