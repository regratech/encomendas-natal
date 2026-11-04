# Loja de cada buffet com barra no endereço — Plano

> **Para quem executa:** usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans,
> tarefa por tarefa. Os passos usam caixas (`- [ ]`) para acompanhar.

**Objetivo:** cada buffet abre num caminho do endereço principal (`<endereço>/<nome-do-buffet>`, ex.
`encomendas-natal.vercel.app/loja-de-fulano`, depois `encomendas.regra3.com.br/loja-de-fulano`), sem precisar de
domínio próprio nem de subdomínio. O Regra 3 continua na raiz, sem barra.

**Arquitetura:** o nome depois da barra É o endereço do buffet, para as telas e para a API: as telas rodam com
`basename="/<nome>"` e chamam `/<nome>/api/...`. O servidor tira o prefixo na entrada e acha o buffet por ele, do
mesmo jeito que acha pelo subdomínio (continua valendo a regra de 26/10: o buffet vem do ENDEREÇO, nunca de cabeçalho
ou corpo mandado pela tela). Como a API de cada loja fica num caminho próprio, os cookies de sessão passam a ter
`Path=/<nome>/api` e o navegador já os separa por loja, sem mudar o nome dos cookies.

**Tecnologia:** React 18 + react-router (BrowserRouter), Hono (Vercel e `server/local.ts`), Vitest.

**Pedido:** conversa de 03/11/2026 ("colocar uma / para cada cliente no domínio"; "sim, planeje a troca para o modelo
com barra"). Base: `docs/superpowers/plans/2026-10-26-varios-buffets-e-subdominios.md` (como o buffet é achado hoje).

## Decisões (confirmar com a dona antes de executar)
- O nome depois da barra é o **mesmo endereço já cadastrado** de cada buffet (`enderecos_dos_buffets.subdominio`).
- O Regra 3 continua na raiz (`/`, `/adm`, `/entrar`…); nenhum link de hoje muda.
- O subdomínio continua funcionando: quando houver `DOMINIO_PRINCIPAL`, `fulano.<dominio>` e `<principal>/fulano`
  abrem o mesmo buffet.
- "Entrar" em Outros buffets (a dona dentro de outro buffet, pela aba) não muda.

## Regras para todas as tarefas
- O nome da loja segue a regra do subdomínio: `^[a-z0-9]([a-z0-9-]{1,38})[a-z0-9]$` (`NOME_DO_SUBDOMINIO` em
  `server/buffets.ts`).
- Os nomes das páginas do sistema nunca são nome de loja (lista única `NOMES_DO_SISTEMA`, Tarefa 1).
- Textos novos passam em `node scripts/padrao-dos-textos.mjs`.
- Mensagens dos commits em português, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Nada de gravar nos dados de verdade do Supabase durante os testes.

## Pontos para a revisão
1. `/nome-que-nao-existe/...` mostra "Endereço não encontrado" (o 404 do resolvedor), nunca a loja do Regra 3 nem uma
   tela em branco. → teste na Tarefa 2 (servidor) e na Tarefa 4 (tela).
2. A mesma pessoa logada na loja do Regra 3 e em `/fulano`, no mesmo navegador, continua logada nas duas (cookies com
   caminhos diferentes). → teste na Tarefa 3.
3. `/Fulano` (maiúsculas) abre `/fulano`, e `/fulano` sem nada depois abre a vitrine da loja. → testes na Tarefa 1 e na
   Tarefa 4.
4. Buffet suspenso pelo caminho responde 423, como pelo subdomínio. → teste na Tarefa 2.
5. A sacola e as cores de uma loja não aparecem em outra loja aberta no mesmo navegador. → teste na Tarefa 4.

---

### Tarefa 1: O nome da loja no caminho (regra compartilhada)

**Arquivos:**
- Criar: `src/dominio/endereco-da-loja.ts`
- Modificar: `server/plataforma.ts` (`SUBDOMINIOS_RESERVADOS` passa a incluir `NOMES_DO_SISTEMA`)
- Teste: `src/dominio/endereco-da-loja.test.ts`, `server/plataforma.test.ts` (ou o teste da conferência do subdomínio)

**Interfaces:**
- Produz:
  - `NOMES_DO_SISTEMA: readonly string[]`: `api`, `assets`, `adm`, `entregador`, `cozinha`, `entrar`, `criar-conta`,
    `recuperar-senha`, `criar-senha`, `completar-cadastro`, `acompanhar`, `finalizar`, `pedido`, `meus-pedidos` e os
    arquivos de `public/` (`logo-regra3-claro.png`, `logo-regra3-escuro.png`).
  - `nomeDaLojaNoCaminho(caminho: string): string | undefined`: o primeiro pedaço do caminho, em minúsculas, quando
    segue a regra do nome e não está em `NOMES_DO_SISTEMA`.
  - `prefixoDaLoja(caminho: string): string`: `''` ou `'/<nome>'`.
  - `semPrefixoDaLoja(caminho: string): string`: o caminho sem o prefixo (`'/fulano'` → `'/'`).

- [ ] **Passo 1: testes que falham**
  - `nomeDaLojaNoCaminho('/fulano/finalizar')` → `'fulano'`; `('/Fulano')` → `'fulano'`; `('/adm/pedidos')`,
    `('/entrar')`, `('/')`, `('/api/versao')` → `undefined`; `('/a')` (curto demais) → `undefined`.
  - `prefixoDaLoja('/fulano/adm')` → `'/fulano'`; `semPrefixoDaLoja('/fulano/adm')` → `'/adm'`;
    `semPrefixoDaLoja('/fulano')` → `'/'`; `semPrefixoDaLoja('/adm')` → `'/adm'`.
  - Conferência do subdomínio de um buffet novo: `'adm'`, `'finalizar'` e `'meus-pedidos'` respondem
    `MENSAGEM_SUBDOMINIO_RESERVADO`.
- [ ] **Passo 2:** `npx vitest run src/dominio/endereco-da-loja.test.ts server/plataforma.test.ts` → FALHA.
- [ ] **Passo 3:** escrever as funções e juntar `NOMES_DO_SISTEMA` à lista de reservados.
- [ ] **Passo 4:** rodar de novo → PASSA. Conferir, só lendo a lista de Outros buffets no sistema publicado, que nenhum
  buffet já criado usa um nome da lista. Se usar, parar e avisar a dona.
- [ ] **Passo 5:** commit `feat(lojas): a regra do nome da loja no caminho e os nomes reservados do sistema`.

### Tarefa 2: O servidor acha o buffet pelo caminho

**Arquivos:**
- Criar: `server/prefixo-da-loja.ts`
- Modificar: `server/vercel.ts` (ou `api/index.js`, onde o pedido entra), `server/local.ts`, `vite.config.ts`
  (o `apiLocal` também atende `/<nome>/api/`), `vercel.json` (reescrita `/:loja/api/:caminho*` → `/api`, ANTES da regra
  geral), `server/buffets.ts` (`resolverBuffet`)
- Teste: `server/loja-com-barra.test.ts`

**Interfaces:**
- Consome: `nomeDaLojaNoCaminho` (Tarefa 1).
- Produz:
  - `separarPrefixoDaLoja(pedido: Request): { pedido: Request; loja?: string }`: `/<nome>/api/x?y` vira `/api/x?y`
    com `loja: '<nome>'`; sem prefixo, o pedido igual.
  - O cabeçalho interno `x-encomendas-loja` (o servidor apaga o que vier de fora antes de pôr o seu; a tela nunca o
    manda). `resolverBuffet` usa esse nome quando o endereço do pedido é do Regra 3 (um host legado ou o próprio
    `DOMINIO_PRINCIPAL`); no subdomínio de outro buffet, um prefixo dá 404.
  - `c.get('prefixoDaLoja'): string` (`''` ou `'/<nome>'`), para cookies e links (Tarefa 3).

- [ ] **Passo 1: testes que falham** (com o app de testes e o catálogo falso de `server/varios-buffets.test.ts`)
  - `GET /fulano/api/versao` no host `encomendas-natal.vercel.app` responde com os dados do buffet `fulano`.
  - `GET /api/versao` no mesmo host continua sendo o Regra 3.
  - `GET /nao-existe/api/versao` → 404 com `MENSAGEM_ENDERECO_NAO_ENCONTRADO`.
  - Buffet `fulano` suspenso: `GET /fulano/api/versao` → 423 com `indisponivel: true`.
  - Um `x-encomendas-loja: fulano` mandado de fora em `GET /api/versao` é ignorado (continua o Regra 3).
  - `separarPrefixoDaLoja` mantém o método, o corpo e os cabeçalhos do pedido.
- [ ] **Passo 2:** `npx vitest run server/loja-com-barra.test.ts` → FALHA.
- [ ] **Passo 3:** escrever `separarPrefixoDaLoja`, aplicar na entrada da Vercel e do servidor local, e mudar o
  `resolverBuffet`.
- [ ] **Passo 4:** rodar de novo e a suíte do servidor (`npx vitest run server`) → PASSA.
- [ ] **Passo 5:** commit `feat(lojas): o servidor acha o buffet pelo nome depois da barra (/<nome>/api)`.

### Tarefa 3: Cookies e links do e-mail no caminho da loja

**Arquivos:**
- Modificar: `server/sessoes.ts` (os `path: '/api'`), `server/google.ts` (`CAMINHO_DOS_COOKIES` e o endereço de
  volta), `server/app.ts` (os `deleteCookie`/`setCookie` com `/api`, `mandarLinkDeSenha` e a rota
  `/api/plataforma/buffets/:id/administradores/:usuario/link`)
- Teste: `server/loja-com-barra.test.ts`, `server/carteiro-de-senha.test.ts`

**Interfaces:**
- Consome: `c.get('prefixoDaLoja')` (Tarefa 2).
- Produz: `caminhoDosCookies(c): string` = `${prefixoDaLoja}/api`; `enderecoDaLoja(c): string` =
  `origemDoPedido(c) + prefixoDaLoja`.

- [ ] **Passo 1: testes que falham**
  - Entrar em `/fulano/api/sessao/...` devolve `Set-Cookie` com `Path=/fulano/api`; no Regra 3 continua `Path=/api`.
  - Entrar como cliente no Regra 3 e depois em `/fulano`: os dois cookies existem e as duas sessões valem (Pontos 2).
  - "Esqueci minha senha" em `/fulano/api/sessao/esqueci` manda o link `https://<host>/fulano/criar-senha?token_hash=...`.
  - Ficha do buffet, "Enviar link por e-mail", SEM `DOMINIO_PRINCIPAL`: envia com o link
    `<origem do pedido>/<nome>/criar-senha?...` (deixa de recusar com `MENSAGEM_LINK_SEM_DOMINIO`). Com
    `DOMINIO_PRINCIPAL`, continua `https://<nome>.<dominio>`.
  - Entrar com Google em `/fulano`: o endereço de volta é `<origem>/fulano/api/sessao/google/retorno`.
- [ ] **Passo 2:** rodar os dois arquivos → FALHA.
- [ ] **Passo 3:** trocar os `'/api'` fixos por `caminhoDosCookies(c)` e as origens por `enderecoDaLoja(c)`.
  `MENSAGEM_LINK_SEM_DOMINIO` sai, se não sobrar uso.
- [ ] **Passo 4:** `npx vitest run server` → PASSA.
- [ ] **Passo 5:** commit `feat(lojas): sessões e links de e-mail no caminho de cada loja`.

### Tarefa 4: As telas rodam dentro da barra

**Arquivos:**
- Criar: `src/dados/base-da-api.ts`
- Modificar: `src/main.tsx` (`<BrowserRouter basename={prefixoDaLoja(location.pathname)}>` e, com `/Fulano`, troca o
  endereço para minúsculas com `history.replaceState` antes de montar); os lugares com `'/api'` fixo:
  `src/dados/remotos.ts`, `src/dados/plataforma.ts`, `src/lib/midia.ts`, `src/dados/repositorios.ts`
  (`enderecoDoComprovante`, `enderecoDaImagemDaEmbalagem`, `/api/midia/`), `src/dominio/identidade-visual.ts` (logo),
  `src/adm/pedido-adm.tsx`, `src/autenticacao/aba.ts` (`comAbaNoEndereco`); o tema (`index.html` e
  `aplicarTemaGuardado` em `src/lib/tema.ts` usam `semPrefixoDaLoja`); as chaves do navegador por loja:
  `src/cliente/sacola.tsx` (`encomendas:sacola`) e `src/componentes/identidade-visual.tsx`
  (`identidade-visual:ultima`) ganham `@<nome>` no fim só dentro de uma loja (o Regra 3 fica com as chaves de hoje).
- Teste: `src/dados/base-da-api.test.ts`, `src/cliente/loja-com-barra.test.tsx`

**Interfaces:**
- Consome: `prefixoDaLoja`, `semPrefixoDaLoja` (Tarefa 1).
- Produz: `baseDaApi(): string` (`'/api'` ou `'/<nome>/api'`, lido de `location.pathname`) e
  `enderecoDaApi(caminho: string): string` (`enderecoDaApi('/midia/x')` → `'/fulano/api/midia/x'`). Toda tela usa
  essas duas funções; nenhum `'/api'` fixo sobra em `src/` fora delas (conferir com
  `grep -rn "'/api\|\`/api" src --include=*.ts --include=*.tsx`, sem contar os testes).

- [ ] **Passo 1: testes que falham**
  - Com `location.pathname = '/fulano/finalizar'`: `baseDaApi()` → `'/fulano/api'`; com `'/adm'` → `'/api'`.
  - Tela montada em `/fulano`: a vitrine pede `/fulano/api/...`, e o link "Entrar" leva a `/fulano/entrar`.
  - O pedido respondido com 404 (`MENSAGEM_ENDERECO_NAO_ENCONTRADO`) mostra "Endereço não encontrado" (Pontos 1).
  - Sacola com um produto em `/fulano`: em `/` (Regra 3) a sacola está vazia, e vice-versa (Pontos 5).
- [ ] **Passo 2:** rodar → FALHA.
- [ ] **Passo 3:** escrever `base-da-api.ts` e trocar os usos.
- [ ] **Passo 4:** `npx vitest run` (a suíte toda; os de Configurações podem demorar com a máquina carregada: rodar
  sozinhos se der tempo esgotado), `npx tsc --noEmit -p .`, `node scripts/padrao-dos-textos.mjs` e `npm run build`
  → tudo PASSA.
- [ ] **Passo 5:** commit `feat(lojas): as telas abrem dentro da barra de cada loja`.

### Tarefa 5: Outros buffets mostra o endereço com a barra

**Arquivos:**
- Modificar: `src/adm/outros-buffets.tsx` (`enderecoDe`), `src/adm/ficha-do-buffet.tsx` (o endereço mostrado)
- Teste: `src/adm/outros-buffets.test.tsx`, `src/adm/ficha-do-buffet.test.tsx`

**Interfaces:**
- Produz: `enderecoDe(subdominio, dominio)`: sem domínio, `${location.origin}/${subdominio}`; com domínio, como hoje.

- [ ] **Passo 1: testes que falham**: sem domínio, a lista e a ficha mostram
  `http://localhost:3000/fulano` (a origem do teste) como link que abre em outra aba; a prévia de "Novo buffet" mostra
  o mesmo formato.
- [ ] **Passo 2:** rodar → FALHA. **Passo 3:** mudar `enderecoDe` e onde ele aparece. **Passo 4:** rodar → PASSA.
- [ ] **Passo 5:** commit `feat(outros buffets): o endereço de cada buffet com a barra`.

### Tarefa 6: Publicar e conferir no ar

- [ ] **Passo 1:** no Supabase (Authentication › URL Configuration), a lista de endereços de volta precisa aceitar
  `https://encomendas-natal.vercel.app/**` (para o Google voltar em `/<nome>/api/...`). Conferir com a dona; ela faz
  ou autoriza.
- [ ] **Passo 2:** push para `main` e esperar
  `gh api repos/regratech/encomendas-natal/commits/<sha>/status` = `success`.
- [ ] **Passo 3:** no ar, só LENDO: abrir `/` (Regra 3 igual), `/<nome de um buffet de teste que a dona indicar>` (a
  vitrine dele) e `/nao-existe` ("Endereço não encontrado"). Entrar, criar pedido ou mandar e-mail só com a autorização
  da dona.
- [ ] **Passo 4:** atualizar a memória `encomendas-natal.md` e contar para a dona o que mudou e o endereço de cada loja.
