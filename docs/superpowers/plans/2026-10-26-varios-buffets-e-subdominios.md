# Vários buffets com subdomínio próprio — Plano

Pedido da dona em 26/10/2026 (item 7 de "Atualizações e melhorias"): cada buffet com o próprio endereço, um subdomínio
de um domínio principal (ex.: `regra3.<dominio>.com.br`), criado automaticamente e personalizável em Configurações, com
os dados de cada buffet totalmente separados. Estudo feito sobre o código de `main` em 26/10/2026 (sem mudanças).

## O que o código tem hoje e muda o plano
- Nenhuma coluna de buffet em lugar nenhum: as tabelas usam `id` como chave; `configuracoes`, `colecoes`, `contadores`,
  `versoes_das_chaves`, `lembrancas` e `sessoes_das_abas` são de um buffet só. `gravar_chave` conta as linhas da tabela
  inteira.
- Únicos no banco: `pedidos_numero_unico (numero)` e `movimentacoes_chave_da_operacao_unica`. Os outros (nome de
  insumo etc.) são conferidos nos repositórios, então ficam por buffet de graça quando as chaves forem por buffet.
- Administrador é global (`app_metadata.papel === 'adm'`): precisa virar "administrador deste buffet".
- Sem dado guardado, os repositórios caem na semente (`src/dados/semente`), que é o catálogo do Regra 3.
- Os cookies de sessão já são só do endereço (sem `Domain`): manter e testar.
- A origem dos links (e-mail, volta do Google) já vem do endereço do pedido.

## Decisão técnica
**Separar na fronteira do banco** (`BancoDeChaves`): coluna `buffet_id` obrigatória em todas as tabelas, chaves
compostas `(buffet_id, id)`, toda função do banco recebe o buffet (e recusa sem ele), arquivos no Storage em
`b/<buffet>/…`. Os repositórios e os nomes das chaves (`encomendas:produtos`…) não mudam: o servidor abre os dados já
"do buffet" do endereço. Descartados: prefixo nas chaves (fácil esquecer uma), RLS do Postgres por enquanto (o
servidor usa `service_role`; fica como reforço futuro), um schema por buffet (migrações N vezes).

Tabelas novas (RLS ligada, só `service_role`): `buffets`, `enderecos_dos_buffets` (subdomínio → buffet, situação
ativo / redireciona / quarentena), `membros_dos_buffets` (usuário, buffet, papel, conta, ativo),
`historico_de_enderecos`. Versão geral por buffet (`versoes_gerais`), número de pedido por buffet (o Regra 3 continua
de onde está), cache da vitrine e do frete por buffet.

## Como o servidor sabe qual é o buffet
Middleware antes de tudo em `/api`: lê o endereço (na Vercel, `x-forwarded-host`; fora dela, só `host`), exige
`<nome>.<DOMINIO_PRINCIPAL>`, procura em `enderecos_dos_buffets` (cache de 30 s). Desconhecido: 404; endereço antigo:
redireciona; buffet suspenso: 423. Nunca confia no corpo do pedido nem em cabeçalho mandado pela tela. A sessão guarda o
buffet e a leitura dela confere a participação no buffet do endereço: cookie de um buffet copiado para outro não vale.

## Endereço personalizável (Configurações › Personalização do endereço do sistema)
Nome em minúsculas, letras, números e hífen (3 a 40), lista de nomes reservados (www, api, admin, entrar…), verificação
ao digitar (válido, disponível, prévia `https://nome.<dominio>.com.br`), troca numa transação: o novo fica ativo, o
antigo redireciona por um tempo e depois fica reservado (ninguém pega na hora), no máximo uma troca a cada 30 dias.

## Infraestrutura (quando o domínio existir)
Domínio comprado no Registro.br com os servidores de nome da Vercel (necessário para o certificado do `*`); na Vercel:
o domínio, `www` e `*.<dominio>.com.br`. Depois disso, buffet novo é só uma linha no banco. Supabase Auth: site URL e
`https://*.<dominio>.com.br/**` nos endereços de retorno (confirmar o curinga na hora). Google não muda (volta pelo
Supabase). Uso comercial com vários buffets: plano Pro da Vercel (conferir limites na hora).
Desenvolvimento e testes: `<nome>.localhost:4330`; atalho por `?buffet=` só fora de produção.

## Passagem dos dados de hoje para o buffet nº 1 (Regra 3), sem perder nada
1. Cópia de segurança (banco e arquivos) e contagens/somas de conferência por tabela.
2. Migração aditiva: tabelas novas, Regra 3 com id fixo, `buffet_id` com padrão = Regra 3 em todas as tabelas,
   funções novas ao lado das antigas, participações a partir dos usuários de hoje.
3. Cópia dos arquivos para `b/<regra3>/…`.
4. Publicar o código por buffet (o endereço `.vercel.app` continua sendo o Regra 3); ninguém sai da sessão.
5. Conferir contagens, somas, numeração dos pedidos e cada perfil.
6. Uma semana depois: tirar o padrão do `buffet_id`, as funções antigas e os arquivos no caminho velho.

## Fases
- F0 (sem domínio): migração aditiva, banco por buffet, middleware com o endereço antigo = Regra 3. Nada muda para quem usa.
- F1: participação por buffet, sessão presa ao buffet, contas por buffet, Google com o buffet.
- F2: tela "Personalização do endereço" (funciona em `*.localhost` e nas prévias).
- F3 (domínio comprado): DNS e curinga na Vercel, Supabase, Regra 3 em `regra3.<dominio>`, segundo buffet de teste.
- F4: painel da plataforma (criar, suspender, listar buffets); cadastro aberto depois.
- F5 (opcional): RLS como reforço; nome, ícone e título da aba por buffet.

Testes de isolamento obrigatórios: dois buffets com os mesmos ids, nomes e número de pedido; cada endereço só vê o seu
em todos os métodos (laço gerado do mapa de métodos); cookie de um endereço reaproveitado em outro; cabeçalhos forjados;
administrador de A em B; arquivos de A pedidos por B; cache e versão por buffet; troca de endereço; no banco: toda tabela
com `buffet_id NOT NULL` e toda função recusando buffet vazio; cookies sem `Domain=`.

## Decisões pendentes da dona
1. Quem cria um buffet novo: só a plataforma (você) no começo, cadastro aberto depois?
2. Cliente com conta em dois buffets usa a mesma senha (uma conta na plataforma, perfil em cada buffet)?
3. Troca de endereço: o antigo redireciona por 90 dias, fica reservado mais 180, uma troca a cada 30 dias?
4. Buffet novo começa com o catálogo vazio?
5. Por quanto tempo o endereço `encomendas-natal.vercel.app` continua funcionando antes de redirecionar?
6. Quem é o administrador da plataforma (que cria e suspende buffets, sem ver os dados deles)?
7. Planos/preço por buffet (limites de usuários e arquivos)?
8. E-mails (recuperar senha) com o nome de cada buffet exigem envio próprio (domínio + Resend): fica para depois?

## Respostas da dona (27/10/2026) — valem sobre o que está acima
1. Só o administrador do Regra 3 (a dona, administradora da plataforma) cria buffets novos.
2. Buffets totalmente separados e nada relacionáveis: o mesmo e-mail em dois buffets são DUAS contas diferentes, cada
   uma com a sua senha (não há conta única da plataforma). Consequência técnica: o Supabase Auth aceita um usuário por
   e-mail no projeto inteiro, então a identidade de login precisa ser separada por buffet (ex.: usuário do Auth com um
   e-mail interno por buffet e o e-mail real guardado à parte, com recuperação de senha enviada pelo nosso servidor; ou
   autenticação própria por buffet). Decidir na F1 e testar que nada liga as duas contas.
3. Troca de endereço: explicada à dona (o buffet renomear o próprio subdomínio depois de criado); resposta pendente.
4. Catálogo do buffet novo: quem decide é o administrador da plataforma, na criação: vazio, com alguns produtos
   escolhidos por ele (copiados do catálogo que ele indicar) ou com o que o próprio buffet subir pela planilha.
5. O endereço `encomendas-natal.vercel.app` continua funcionando até a dona trocar para o domínio novo (sem prazo).
6. A administradora da plataforma é a dona e VÊ os dados de todos os buffets (diferente do sugerido acima): o painel da
   plataforma entra em qualquer buffet; registrar cada acesso (quem, quando, qual buffet) para auditoria.
7. Planos/limites por buffet: depois.
8. E-mails com o nome de cada buffet: depois do domínio.

### Pedido da dona (27/10/2026): a aba "Outros buffets" no ADM do Regra 3
O painel da plataforma (F4) não fica num endereço à parte: é uma aba a mais no menu lateral do ADM, SÓ no buffet
Regra 3 e só para a administradora da plataforma, na penúltima posição (logo antes de "Configurações"), com o nome
"Outros buffets". Nela a dona cria buffets (nome, subdomínio, catálogo inicial: vazio / produtos copiados / planilha),
lista e suspende, e ENTRA em qualquer buffet para ver e gerenciar tudo (pedidos, produtos, estoque, configurações…),
com cada entrada registrada em `acessos_da_plataforma`. Os outros buffets nunca veem essa aba.
## F0 feita (27/10/2026, ramo `buffets-f0`) — o que mudou e o que NÃO mudou

O sistema já sabe de qual buffet é cada pedido, por baixo, e o Regra 3 é o buffet nº 1. Para quem usa nada muda: o
mesmo endereço (`encomendas-natal.vercel.app`), as mesmas sessões (o cookie é o mesmo), os mesmos dados e a mesma
numeração dos pedidos.

- Migração `supabase/migrations/20261027120000_varios-buffets-f0.sql` (passo M1, só acrescenta; NÃO aplicada):
  - tabelas novas `buffets`, `enderecos_dos_buffets` (só a situação `ativo` por enquanto: as regras de troca esperam a
    resposta 3), `acessos_da_plataforma` (auditoria; a escrita vem na F4) e `versoes_gerais`;
  - Regra 3 com id fixo `00000000-0000-4000-8000-000000000001`, subdomínio `regra3`, primeiro número 5400;
  - `buffet_id uuid not null default <Regra 3>` (com chave estrangeira para `buffets`) em: `pedidos`, `produtos`,
    `embalagens`, `fornecedores`, `contas`, `receitas`, `insumos`, `preparos`, `movimentacoes`, `veiculos`,
    `itens_da_lista_de_compras`, `tarefas_de_producao`, `equipe`, `equipe_da_cozinha`, `entregadores`, `notificacoes`,
    `conjuntos_de_cores`, `colecao_de_teste`, `planos_de_evento`, `responsaveis_das_etapas`, `configuracoes`,
    `colecoes`, `contadores`, `versoes_das_chaves`, `lembrancas`, `cache_do_frete`, `consultas_do_frete`,
    `sessoes_das_abas` e `documentos` (a da fase A); os únicos por buffet ficam AO LADO dos de hoje (`(buffet_id, id)`,
    `(buffet_id, chave)`, `(buffet_id, numero)`…);
  - fora de propósito: `sessoes_encerradas` e `marcas_dos_usuarios` (as chaves são ids do Supabase Auth, únicos no
    projeto: não se misturam);
  - funções novas com `p_buffet` no começo, que recusam buffet vazio e filtram tudo pelo buffet: `ler_chaves`,
    `gravar_chave`, `gravar_chaves`, `versao_geral`, `subir_versao_geral`, `proximo_numero`, `garantir_ultimo_numero`,
    `ler_sessoes_das_abas`, `guardar_sessao_da_aba`, `trocar_tokens_da_aba`, `apagar_sessao_da_aba`,
    `registrar_consulta_do_frete`. As antigas ficam iguais (o código que está no ar continua funcionando);
  - a versão geral passa a ser de cada buffet (`versoes_gerais`, o Regra 3 começa do número de hoje); as funções novas
    também sobem a sequência antiga `versao_geral` (se o código antigo voltar, as telas dele continuam vendo mudanças).
- Servidor: `server/buffets.ts` (o middleware `resolverBuffet`, primeiro em `/api/*`), `criarBancoSupabase(cliente)
  .doBuffet(id)`, `fonte.abrir(id)` / `versao(id)` / `lembrar(id, …)`, o cofre das sessões, o cache e o limite do frete
  por buffet; os arquivos novos em `b/<buffet>/…` (só o Regra 3 lê também o caminho antigo enquanto a cópia não roda, e
  apagar tira os dois). Os dados locais (`dados/`, `npm run dev` sem Supabase) e o caminho da fase A continuam sendo só
  do Regra 3.
- Variáveis de ambiente (Vercel):
  - `HOSTS_LEGADOS` — endereço inteiro = subdomínio, separados por vírgula. Sem ela, vale o padrão
    `encomendas-natal.vercel.app=regra3,localhost=regra3,127.0.0.1=regra3,[::1]=regra3`. Recomendado pôr o valor
    explícito na Vercel antes de publicar. As prévias da Vercel (`*-git-*.vercel.app`) ficam com 404 se não estiverem
    na lista (de propósito: as prévias usam o banco de verdade).
  - `DOMINIO_PRINCIPAL` — deixar SEM valor até a F3.
  - `BUFFET_PELO_PEDIDO` — NUNCA na Vercel (só no computador e nos testes; mesmo ligada, é ignorada em produção).
  - No servidor do computador (`npm run dev`, `npm start`) qualquer endereço é o Regra 3 (o celular no mesmo Wi-Fi
    abre pelo endereço de rede); isso não existe na Vercel.
- Testes: `server/varios-buffets.test.ts` (dois buffets iguais na memória, todo método do mapa) e
  `server/migracao-buffets.test.ts` (a migração conferida pelo texto). Não há Postgres local: o Docker Desktop existe
  no computador, mas não há o Supabase CLI e nada foi baixado nem ligado. Antes de aplicar, vale rodar a migração
  numa cópia (um projeto Supabase de teste ou `supabase start`, com autorização).

**Antes de um segundo buffet (passo M2, uma semana depois de conferido):** tirar o padrão de `buffet_id`, trocar as
chaves e os únicos antigos (`id`, `chave`, `nome`, `numero`, `chave_da_operacao`, `colecoes.tabela`…) pelos por
buffet, apagar as funções antigas e os arquivos no caminho antigo. Enquanto isso não for feito, o banco recusaria um
segundo buffet com os mesmos ids — por isso nenhum buffet novo entra antes do M2.

### Passo a passo no sistema no ar (com a autorização da dona)

1. **Cópia de segurança** (a cadeia de conexão vem do painel do Supabase › Connect; nunca no git):
   ```
   pg_dump "$URL_DO_BANCO" --schema=public --format=custom --no-owner -f antes-f0-$(date +%Y%m%d-%H%M).dump
   pg_dump "$URL_DO_BANCO" --schema=storage --data-only --table=storage.objects -f antes-f0-objetos.sql
   ```
   Os arquivos do bucket não saem do lugar (a cópia é cópia, não move), mas, se quiser, baixe o bucket `arquivos`
   inteiro pelo painel ou pelo Supabase CLI antes.
2. **Contagens e somas de conferência** (rodar ANTES do M1, guardar o resultado, e de novo depois do passo 6):
   ```sql
   select t.tabela,
     (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', t.tabela), false, true, '')))[1]::text::bigint as linhas,
     (xpath('/row/h/text()', query_to_xml(format(
       'select md5(coalesce(string_agg(id || %L || ordem || %L || dados::text, %L order by id), %L)) as h from public.%I',
       '|', '|', E'\n', '', t.tabela), false, true, '')))[1]::text as soma
   from unnest(array['pedidos','produtos','embalagens','fornecedores','contas','receitas','insumos','preparos',
     'movimentacoes','veiculos','itens_da_lista_de_compras','tarefas_de_producao','equipe','equipe_da_cozinha',
     'entregadores','notificacoes','conjuntos_de_cores','planos_de_evento','responsaveis_das_etapas']) as t(tabela)
   order by 1;

   select count(*), md5(coalesce(string_agg(chave || '|' || coalesce(valor::text, 'null'), E'\n' order by chave), '')) from public.configuracoes;
   select md5(coalesce(string_agg(chave || '|' || tabela || '|' || total, E'\n' order by chave), '')) from public.colecoes;
   select nome, ultimo from public.contadores order by nome;          -- 'pedidos' = o último número usado
   select max(numero) from public.pedidos;
   select count(*) from public.sessoes_das_abas where expira_em > now();
   select last_value from public.versao_geral;
   ```
   Depois do M1, também (tudo tem que dar 0 / o Regra 3):
   ```sql
   select 'pedidos', count(*) from public.pedidos where buffet_id <> '00000000-0000-4000-8000-000000000001'
   union all select 'configuracoes', count(*) from public.configuracoes where buffet_id <> '00000000-0000-4000-8000-000000000001'
   union all select 'sessoes_das_abas', count(*) from public.sessoes_das_abas where buffet_id <> '00000000-0000-4000-8000-000000000001';
   select * from public.buffets;  select * from public.enderecos_dos_buffets;  select * from public.versoes_gerais;
   select buffet_id, nome, ultimo from public.contadores;             -- o mesmo 'ultimo' de antes, agora do Regra 3
   ```
3. **Na Vercel:** pôr `HOSTS_LEGADOS` (valor acima); conferir que `DOMINIO_PRINCIPAL` e `BUFFET_PELO_PEDIDO` NÃO
   existem.
4. **Aplicar o M1** (`20261027120000_varios-buffets-f0.sql`). O código no ar continua funcionando (usa as funções
   antigas; as linhas novas que ele gravar ficam do Regra 3 pelo padrão).
5. **Copiar os arquivos:** `npx tsx scripts/copiar-arquivos-para-buffet.ts` (só mostra) e depois com `--executar`.
6. **Publicar o código** (juntar o ramo e publicar). Logo depois:
   ```sql
   -- o que o código antigo gravou entre o M1 e a publicação: a versão do Regra 3 não fica para trás
   update public.versoes_gerais set versao = greatest(versao, (select last_value from public.versao_geral)) + 1
   where buffet_id = '00000000-0000-4000-8000-000000000001';
   ```
   e rodar a cópia dos arquivos de novo com `--executar` (pega o que foi enviado entre os passos 5 e 6; nunca troca o
   que já está no caminho novo). Entre os passos 5 e 6, evitar trocar o logo e apagar fotos (o que o código antigo
   apagar depois da cópia continuaria no caminho novo; a cópia lista esses arquivos em "Só no caminho novo").
7. **Conferir:** as contagens e somas do passo 2 iguais; `GET https://encomendas-natal.vercel.app/api/versao` responde
   200; quem estava dentro continua dentro (administrador, cozinha, entregador, cliente); fotos, vídeos, logos e
   comprovantes abrem; o próximo pedido de verdade sai com o número seguinte ao último (`contadores`).
8. **Uma semana depois:** o M2 (a escrever, com autorização).

### Desfazer (rollback)

- Voltar o código: na Vercel, promover a publicação anterior. Funciona na hora: as funções, chaves e únicos antigos
  continuam; o que o código novo gravou está nas mesmas tabelas (do Regra 3); as sessões abertas pelo código novo
  continuam valendo (a função antiga lê pela chave); o contador é a mesma linha; a sequência antiga também subiu.
- Os arquivos enviados pelo código novo estão só em `b/<Regra 3>/`: rodar
  `npx tsx scripts/copiar-arquivos-para-buffet.ts --voltar --executar` (copia de volta o que só existe no caminho novo;
  um arquivo trocado no mesmo nome, como o logo, precisa ser enviado de novo pela tela).
- O banco só precisa voltar se quiser limpar: o bloco "DESFAZER" no começo da migração (comentado). Não é preciso
  para o código antigo funcionar.

### Notas para as próximas fases

**F1 — contas por buffet (resposta 2 da dona: o mesmo e-mail em dois buffets são DUAS contas sem ligação).** O
Supabase Auth aceita um usuário por e-mail no projeto inteiro, então a identidade de login tem que ser do buffet.
Proposta: cada conta do Auth com um e-mail interno por buffet (`<id-aleatório>@<buffet>.contas.invalid`, nunca
mostrado) e o e-mail real guardado no cadastro do buffet; entrar = achar a conta pelo e-mail real DENTRO do buffet do
endereço e entrar com o e-mail interno; recuperar a senha = o nosso servidor gera o link (`generateLink`) e manda pelo
e-mail real (depende do envio próprio, resposta 8); `app_metadata` com `buffet_id` e a sessão (cofre, `conferir`)
recusando token de outro buffet; Google: o retorno carrega o buffet no cookie assinado do fluxo e a conta Google
também é por buffet. Teste obrigatório: nada liga as duas contas (senha, sessão, link, Google). Pontos no código
marcados com `TODO(F1)`.

**F4 — "Outros buffets" (pedido da dona de 27/10/2026).** Não é outro endereço: é um item a mais no menu lateral do
administrador, só no buffet Regra 3 e só para a administradora da plataforma, na penúltima posição (antes de
"Configurações"). Ali ela cria buffets (nome, subdomínio, catálogo inicial), lista, suspende e ENTRA em qualquer buffet
para ver e cuidar de tudo. Como a F0 deixa pronto: as rotas tiram o buffet SÓ de `buffetDoPedido(c)` e os dados SÓ de
`fonte.abrir(buffetId)`. "Entrar no buffet X" vai ser o servidor trocar o buffet DOS DADOS daquele pedido para X
(`buffetAlvo`), depois de conferir no servidor a sessão de administradora da plataforma (no Regra 3) e de gravar o
acesso em `acessos_da_plataforma` — nunca por um cabeçalho ou campo mandado pela tela sozinho. O buffet do endereço
continua sendo o Regra 3 (a sessão dela é de lá).

## Ensaio da F0 (27/10/2026, autorizado pela dona)
Supabase local no Docker com as migrações de hoje, os dados do sistema de verdade copiados só lendo (API REST, sem
sessões), a migração F0 aplicada como `postgres`: sem erro; contagens e somas de conferência das 31 tabelas iguais antes
e depois (sem a coluna `buffet_id`); Regra 3 = buffet nº 1 (`regra3`), contador dos pedidos dele em 5403. Servidor novo
contra o banco local: loja recusa anônimo (401), identidade pública, cliente vê os 14 produtos com os mesmos preços do
sistema de verdade, pedido de teste = nº 5404 do Regra 3; ADM vê 1.763 insumos, pedidos, receitas, produtos, preparos e
lista de compras. Volta atrás: o código que está no ar hoje contra o banco já mudado funciona (pedido nº 5405 do Regra
3). Ajuste só do ensaio: a função `public.rls_auto_enable()` existe no hospedado e não no local (stub local, fora do git).
Tudo desligado e apagado no fim (contêineres e volumes, cópias, contas de teste).

## Lições do sistema-regra3 (estudo de 27/10/2026, referência indicada pela dona)
Lá: SaaS com papel de administrador da plataforma (`user_roles`) e RLS com política extra que devolve tudo ao admin;
buffet escolhido num seletor no localStorage; sem subdomínios; sem registro de leitura do admin; um e-mail = um
usuário no projeto inteiro (limite que a resposta 2 da dona nos obriga a resolver).
Aproveitar: situação do buffet (ativo / bloqueado / em exclusão com `apagar_em`, desfazer em 30 dias, frase de
confirmação, buffet principal protegido, rotina que apaga), tabela de auditoria só escrita pelo servidor (estender para
"entrou no buffet"), conferência do administrador da plataforma numa tabela própria no servidor (não `app_metadata`,
nunca tabela que o usuário grava), criar o dono do buffet por convite (sem senha digitada por outro), bloquear no banco
E na conta (Auth) ao suspender.
Fazer diferente: buffet pelo endereço, conferido no servidor (não seletor no navegador nem RLS que devolve tudo);
"Entrar no buffet" como ação explícita do servidor, registrada, com aviso visível na tela; sessão por aba (o seletor
compartilhado do outro sistema vaza entre abas); `buffet_id NOT NULL` em tudo desde já, com teste que lista as tabelas;
a aba "Outros buffets" conferida no servidor (endereço = Regra 3 e usuário administrador da plataforma).
