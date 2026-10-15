# Como Ligar o "Entrar com Google"

O sistema já está pronto para entrar com o Google. Falta só criar a "chave" do Google e colar no Supabase. Enquanto isso
não é feito, o botão "Entrar com Google" aparece apagado, com o aviso "Entrar com Google Ainda Não Está Disponível."

Leva uns 15 minutos. Você precisa da conta Google do buffet e do acesso ao painel do Supabase.

## Parte 1: No Google Cloud (criar a chave)

1. Abra <https://console.cloud.google.com> e entre com a conta Google do buffet.
2. No alto da tela, clique na lista de projetos e em **Novo Projeto**. Nome: `Encomendas de Natal`. Clique em **Criar** e
   depois selecione esse projeto.
3. No menu da esquerda, vá em **APIs e Serviços › Tela de Consentimento OAuth** (às vezes aparece como **Google Auth
   Platform › Branding**).
   - Tipo de usuário: **Externo**. Clique em **Criar**.
   - Nome do app: o nome do buffet. E-mail de suporte: o e-mail do buffet.
   - Logotipo: opcional.
   - Domínios autorizados: adicione `supabase.co`.
   - E-mail de contato do desenvolvedor: o e-mail do buffet.
   - Escopos (Data Access): adicione só `openid`, `.../auth/userinfo.email` e `.../auth/userinfo.profile`.
   - Salve. Em **Público-alvo (Audience)**, clique em **Publicar App** (sem publicar, só os e-mails de teste conseguem
     entrar).
4. No menu da esquerda, vá em **APIs e Serviços › Credenciais** (ou **Google Auth Platform › Clients**) e clique em
   **Criar Credenciais › ID do Cliente OAuth**.
   - Tipo de aplicativo: **Aplicativo da Web**.
   - Nome: `Encomendas de Natal (Supabase)`.
   - **Origens JavaScript autorizadas**: pode deixar vazio.
   - **URIs de redirecionamento autorizados**: clique em **Adicionar URI** e cole exatamente:

     ```
     https://rsopsqzzeujvzoakcvwv.supabase.co/auth/v1/callback
     ```

   - Clique em **Criar**.
5. Aparece uma janela com o **ID do cliente** e a **Chave secreta do cliente**. Deixe essa janela aberta (ou baixe o
   arquivo JSON). A chave secreta é como uma senha: não mande por WhatsApp nem e-mail.

## Parte 2: No Supabase (colar a chave)

1. Abra <https://supabase.com/dashboard> e entre no projeto **Encomendas**.
2. Menu da esquerda: **Authentication › Sign In / Providers** (em alguns painéis: **Authentication › Providers**).
3. Na lista, abra **Google**:
   - Ligue **Enable Sign in with Google**.
   - **Client IDs**: cole o **ID do cliente** do Google.
   - **Client Secret (for OAuth)**: cole a **Chave secreta do cliente**.
   - Confira que o **Callback URL** mostrado é `https://rsopsqzzeujvzoakcvwv.supabase.co/auth/v1/callback` (o mesmo da
     Parte 1).
   - Clique em **Save**.
4. Ainda em **Authentication › Sign In / Providers**, na parte de cima (**User Signups**):
   - Ligue **Allow manual linking**. É ele que deixa a equipe e os clientes usarem o "Conectar Conta Google".
   - **Allow new users to sign up**: ligue se quiser que um cliente NOVO crie a conta pelo Google. Desligado, o Google
     funciona só para quem já conectou; o cliente novo vê "Ainda Não Dá para Criar Conta pelo Google".
     (Ligado, o Supabase também aceita cadastros diretos por e-mail feitos fora do sistema; essas contas não abrem nada
     aqui, porque o sistema só deixa entrar quem tem papel gravado pelo servidor.)
   - Clique em **Save**.
5. Menu da esquerda: **Authentication › URL Configuration**. Em **Redirect URLs**, confira que estão os endereços que o
   buffet usa para abrir o sistema, cada um com `/**` no fim. Exemplos:
   - `http://localhost:4330/**`
   - `http://192.168.0.143:4330/**` (o endereço do computador na rede, o mesmo que aparece no console ao ligar o sistema)
   - o endereço da hospedagem, quando houver (ex.: `https://encomendas.seubuffet.com.br/**`)
   Se o endereço não estiver na lista, o Google volta para o endereço principal em vez de voltar para o sistema.

Pronto. Em até 1 minuto o botão "Entrar com Google" fica ativo na página de entrar.

## Como Funciona Depois de Ligado

- **Clientes novos**: clicam em "Entrar com Google", escolhem a conta e confirmam o nome e o WhatsApp. A conta de cliente
  é criada nessa hora.
- **Quem já tem conta com senha** (clientes, cozinha, entregadores e a dona): por segurança, o Google NÃO entra sozinho
  só porque o e-mail é o mesmo. A pessoa entra uma vez com a senha e clica em **Conectar Conta Google**:
  - a dona: em Configurações › Acessos da Equipe › Seu Acesso;
  - a cozinha: no fim da tela Comandas;
  - o entregador: no fim da tela Minhas Entregas;
  - o cliente: no fim de Meus Pedidos.
  Depois disso, pode entrar pelo Google.
- Conta desativada continua sem entrar, pelo Google ou pela senha.

## Se Algo Der Errado

- **"redirect_uri_mismatch" no Google**: o endereço da Parte 1, passo 4, não está igual ao do Supabase. Copie de novo.
- **O botão continua apagado**: confira se o Google foi salvo como ligado no Supabase (Parte 2, passo 3) e espere 1
  minuto.
- **"Conectar Conta Google Ainda Não Está Ligado"**: falta ligar **Allow manual linking** (Parte 2, passo 4).
- **Voltou para a página principal em vez do sistema**: falta o endereço em **Redirect URLs** (Parte 2, passo 5).
