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
