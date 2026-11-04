# Entrar geral na raiz e Regra 3 com barra (04/11/2026)

## Por que

O sistema agora tem o domínio próprio `menu.festasalva.com.br`. A dona quer que a raiz deixe de ser a vitrine do
Regra 3 e vire a porta de entrada dos administradores dos buffets, e que o Regra 3 passe a ser um buffet com endereço
próprio, como os outros.

## O que ela pediu e respondeu

- "O domínio menu.festasalva.com.br, ao invés de entrar direto na vitrine, entra na parte de login geral; e quando
  precisar fazer login por um buffet específico aparece a barra com o nome do buffet."
- "O adm Regra 3 é o único que vai ter nome regra3 na parte de adm. Os demais seguem o mesmo domínio
  menu.festasalva.com.br/adm; o que diferencia é os logins."
- "Coloque também em todas as páginas de buffet em Configurações um link para a vitrine daquele buffet."
- Raiz: **página de entrar geral**; a vitrine do Regra 3 vai para `/regra3`.
- ADM do Regra 3: **endereço próprio** `/regra3/adm`; os outros buffets usam `/adm`.
- Quem entra pela página geral: **só administradores**.
- Mesmo e-mail administrador em dois buffets: **não permitir**.
- Links antigos do Regra 3 na raiz: **"exclui ele"** — não serão redirecionados (leitura minha: os endereços antigos
  deixam de abrir a vitrine; nada de Vercel ou domínio é apagado sem ela pedir de novo).

## Como fica

| Endereço | O que abre |
| --- | --- |
| `https://menu.festasalva.com.br` | Página de entrar geral, só para administradores |
| `menu.festasalva.com.br/adm` | ADM do buffet de quem entrou pela página geral |
| `menu.festasalva.com.br/regra3` | Vitrine do Regra 3 (como qualquer buffet) |
| `menu.festasalva.com.br/regra3/adm` | ADM do Regra 3, com o login do Regra 3 |
| `menu.festasalva.com.br/<nome>` | Vitrine do buffet; os clientes entram e compram ali |
| `menu.festasalva.com.br/<nome>/cozinha`, `/<nome>/entregador` | Cozinha e entregador, como hoje |

### Página de entrar geral (raiz)
- E-mail e senha. O sistema descobre de qual buffet a pessoa é administradora e abre `/adm` desse buffet.
- E-mail de administrador do Regra 3: vai para `/regra3/adm` (o login do Regra 3).
- E-mail que não é administrador de nenhum buffet (cliente, cozinha, entregador): mensagem dizendo para entrar pelo
  endereço do buffet. Texto a mostrar para a dona antes de publicar.
- "Esqueci minha senha" também funciona na página geral (o link do e-mail volta para a página geral).

### ADM em `/adm`
- É o mesmo ADM de hoje; o buffet vem do login feito na página geral, não do endereço.
- Sem login, `/adm` leva à página de entrar geral.

### Regra 3 em `/regra3`
- Vitrine, sacola, perfil, pedidos e e-mails do Regra 3 passam a usar `/regra3/...`.
- A dona (dona da plataforma) entra no ADM do Regra 3 por `/regra3/adm`; "Outros buffets" e "Entrar no buffet"
  continuam funcionando a partir daí.

### Um e-mail, um buffet
- Ao cadastrar um administrador (Acessos da equipe e a ficha do buffet em Outros buffets), um e-mail que já é
  administrador de outro buffet é recusado, com mensagem.
- Se já existir algum caso assim nos dados, a página geral recusa a entrada com mensagem (sem escolher sozinha), e a
  dona resolve pela ficha.

### Link da vitrine em Configurações
- Em Configurações, no alto de "Informações do buffet", um cartão "Sua vitrine" com o endereço completo
  (`menu.festasalva.com.br/<nome>`), botão de abrir em outra aba e de copiar. O endereço vem do servidor (o sistema
  sabe o nome de cada buffet), para funcionar também quando a dona entra num buffet por Outros buffets.

## Decisões minhas (para a dona conferir)

1. **`/<nome>/adm` continua funcionando** para cada buffet, ao lado do `/adm` geral: links já mandados por e-mail aos
   administradores e a ficha do buffet não quebram.
2. **"Entrar no buffet" (Outros buffets)** abre o ADM daquele buffet no endereço dele (`/<nome>/adm`), não no `/adm`
   geral: assim não se mistura com o login de um administrador que esteja aberto no `/adm` do mesmo navegador.
3. **Administrador** = quem tem acesso ao ADM (perfil administrador). Cozinha e entregador não entram pela página geral
   e não contam para a regra de um e-mail por buffet.
4. **Endereços antigos** (`encomendas-natal.vercel.app` e o computador local) se comportam como o domínio novo: a raiz é
   a página de entrar geral e o Regra 3 fica em `/regra3`.
5. **Duplicados:** a regra de um e-mail por buffet é conferida pelo sistema ao cadastrar (sem mudar o banco). Antes de
   publicar, uma leitura dos dados (sem gravar nada) lista se já existe algum e-mail administrador em dois buffets.
6. `adm`, `api` e `regra3` ficam reservados: nenhum buffet novo pode ter esses nomes.
7. "Esqueci minha senha" na página geral dá sempre a mesma resposta, para não revelar quem é administrador.

## Fora do escopo
- Apagar o endereço antigo `encomendas-natal.vercel.app` ou mudar algo na Vercel/domínio (só se ela pedir).
- Login geral para cozinha, entregador e clientes.
- Escolher entre buffets no login.

## Cuidados
- A outra conversa está mexendo em Configurações › Frete, sacola, Finalizar e cupom (ramo rodada-04-11). Este trabalho
  fica no ramo `adm-geral`; quem publicar depois junta os dois.
- Nunca mexer nos dados reais do Supabase nos testes. Se for preciso mudar o banco (por exemplo, garantir um e-mail
  por buffet), a migração é mostrada à dona antes.

## Aprovação

A dona aprovou em 04/11/2026 ("o restante está certo"), inclusive a consequência: quem estiver logado no Regra 3
precisa entrar de novo uma vez, e links antigos do Regra 3 em e-mails já enviados abrem a página de entrar geral.
