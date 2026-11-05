# Excluídos (3 dias), apagar definitivamente e nada do Regra 3 nos outros buffets

Pedido da dona, 05/11/2026. Encomendas (menu.festasalva.com.br), aba "Outros buffets" do ADM do Regra 3 e os buffets criados por ela.

## Por quê

- Hoje "Excluir" deixa o buffet na mesma lista como "Em exclusão" com prazo de 30 dias, mas **nada apaga de verdade** quando o prazo
  chega, e não há como apagar na hora. A dona quer uma lixeira curta: 3 dias, depois some sozinho, ou ela apaga na mão antes.
- Cada buffet é de outra pessoa: o que se faz dentro dele **nunca** pode mexer no Regra 3, e o buffet **nunca** mostra nada pessoal
  do Regra 3 (logo, nome, textos).

## Parte 1: Excluídos e apagar definitivamente

**Tela "Outros buffets"** (`src/adm/outros-buffets.tsx`):
- Duas abas no alto: **Buffets** (ativos e suspensos, como hoje) e **Excluídos** (os "em exclusao").
- "Excluir" continua pedindo o nome digitado. Texto novo da janela:
  *"O buffet vai para os Excluídos. Depois de 3 dias, ele é apagado de vez. Até lá dá para desfazer."*
- Na aba Excluídos, cada buffet: nome, *"Apaga em 08/11/2026, às 14h"* (data e hora do prazo, hora cheia sem minutos quando 00;
  senão "às 14h30"), botões **Desfazer exclusão** (volta para Buffets, ativo — como hoje) e **Apagar definitivamente**.
- **Apagar definitivamente**: janela com o nome digitado para confirmar. Título *"Apagar o buffet {nome} de vez?"*, texto
  *"Tudo some: produtos, receitas, insumos, encomendas, clientes, equipe e acessos. O endereço fica livre. Isto não tem volta."*,
  botão **Apagar definitivamente** (vermelho). Aba Excluídos vazia: *"Nenhum buffet excluído."*
- O prazo passa de 30 para **3 dias** (servidor: `PRAZO_DA_EXCLUSAO_EM_DIAS`; banco: a função `mudar_situacao_do_buffet`, por
  migração nova — `interval '3 days'`).

**O que "apagar" faz** (decisão da dona: tudo some, o endereço fica livre):
- Todas as linhas do buffet em todas as tabelas com `buffet_id` (as chaves `encomendas:*`, pedidos, contas, equipe, sessões,
  versões, etc.), os endereços dele (`enderecos_dos_buffets`), os membros, e os usuários do Auth que são só desse buffet
  (identidade interna do buffet e contas de clientes dele). Por fim a linha em `buffets`.
- Os **arquivos** do buffet no Storage (`arquivos`, pasta `b/<buffet>/`: logos, fotos, mídias, comprovantes) também somem. Isso
  não cabe na transação do banco: o servidor apaga os arquivos depois das linhas; se falhar, a próxima rodada do cron tenta de novo
  (passo que pode repetir sem estrago). *Escolha minha.*
- O registro de auditoria da plataforma (`acessos_da_plataforma`) **fica**: é o histórico da administradora, não do buffet. A
  migração tira a ligação obrigatória com `buffets` (o id fica como texto, com o nome do buffet nos detalhes) e grava a ação
  "apagar definitivamente" (quem, quando, nome). *Escolha minha.*
- Uma função no banco (migração nova, só `service_role`) faz tudo numa transação; recusa o Regra 3 e recusa buffet que não esteja
  "em exclusao". O servidor ainda confere antes (a mesma regra).
- Rota nova, só para a administradora da plataforma: apagar um buffet "em exclusao" agora.

**Sozinho depois dos 3 dias:** uma vez por dia (Vercel Cron — escolha minha), o servidor apaga os buffets "em exclusao" cujo
`apagar_em` já passou. Pode passar até um dia da hora marcada. A rota do cron só aceita o segredo do cron da Vercel
(`CRON_SECRET`, posto na Vercel — nunca no código nem no chat).

**O "Buffet teste"** (já em exclusão com prazo de 30 dias): passa para a regra nova, apaga em 3 dias a partir da publicação.

## Parte 2: nada feito num buffet mexe no Regra 3

- Apagar (na mão ou sozinho) só toca linhas do buffet escolhido — nunca por id de produto/receita/insumo, porque os trazidos pelo
  "Produtos Festa salva" usam os mesmos ids do Regra 3.
- Revisão de todas as gravações do servidor que partem de um buffet (produtos, receitas, insumos, embalagens, encomendas,
  configuração, identidade visual, logos, categorias, cupons, frete, equipe, fotos/mídias, Produtos Festa salva importar/excluir,
  entrar no buffet pela plataforma): cada uma grava só no buffet da sessão. Achado algum caminho que grave no Regra 3, corrige e
  conta à dona.
- Testes: para cada grupo acima, guardar uma cópia de todos os dados do Regra 3, fazer a ação em outro buffet e conferir que o
  Regra 3 ficou idêntico. O mesmo para apagar definitivamente.

## Parte 3: nenhuma informação pessoal do Regra 3 nos outros buffets

Levantamento (05/11): nenhum buffet tem logo ou texto do Regra 3 gravado; o que aparece vem de sobras do sistema:
- **Logo:** sem logo próprio, `LogoNoFundo`/`Logo` (`src/componentes/logo.tsx`) mostram o logo do Regra 3. Passa a valer só para o
  Regra 3. Nos outros buffets, sem logo:
  - no **painel do administrador** (topo do ADM e as prévias da Identidade visual): um quadro **"Importar logo"** que leva a
    Configurações → Identidade visual;
  - para **clientes** (topo, capa e rodapé da vitrine), **comanda impressa** e **tela do entregador**: o **nome do buffet escrito**.
  - Os textos de ajuda "Sem logo próprio, aparece o logo do sistema" mudam para os buffets que não são o Regra 3:
    *"Sem logo próprio, aparece o nome do buffet."*
- **Sementes:** a leitura sem nada guardado (produtos, receitas, embalagem e insumos da semente do Regra 3) passa a valer só para o
  Regra 3; outro buffet sem a chave vê lista vazia.
- Fica igual: as páginas de Privacidade e Termos (são da plataforma) e a cópia dos insumos ativos para todo buffet (pedido da dona).
- Como tudo isso é sobra do sistema, a correção vale de uma vez para teste-lais, buffet bia e os próximos; nada a apagar nos dados.

## Parte 4: a vitrine do Regra 3 fechada ao público

Pedido da dona (05/11): a vitrine do Regra 3 deixa de ser pública; só os administradores entram.
- Quem não está entrado como administrador do Regra 3 e abre /regra3 (vitrine, sacola, finalizar, meus pedidos, cadastro de
  cliente) vai direto para a tela de entrar do administrador. As contas de cliente do Regra 3 não entram mais na vitrine.
- O servidor também recusa a quem não é administrador as rotas públicas do Regra 3 (lista de produtos, categorias, configuração
  da vitrine, criar encomenda, cadastro de cliente) — não basta esconder na tela.
- O administrador entrado continua vendo a vitrine (para conferir) e o ADM inteiro, como hoje.
- Nada é apagado: clientes, encomendas e produtos do Regra 3 ficam como estão. O "Produtos Festa salva" dos outros buffets
  continua lendo o catálogo do Regra 3 pelo servidor.
- Os outros buffets continuam com a vitrine pública.

## Fora daqui

- A aba do navegador fica como está (decisão da dona: não mexer).
- E-mails: o nome que aparece como remetente já é o do buffet ("Encomendas" quando não tem nome); o endereço por trás continua
  nao-responda@mail.regra3.com.br (a dona aceitou que quem envia seja o Regra 3). Conferir que nenhum e-mail de outro buffet
  mostra "Regra 3" como nome do remetente nem no texto.
- O pedido pausado do "Novo buffet" já foi feito em outra conversa (Produtos Festa salva).

## Para o construtor decidir

- Nome das rotas, da função do banco e da migração; como o cron se protege; como contar as linhas apagadas no registro.
- Visual das abas e do quadro "Importar logo", seguindo os componentes que já existem (`AbasDasSecoes`, `Button`, `Alerta`).
