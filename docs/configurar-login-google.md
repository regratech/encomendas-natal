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
   - **Allow manual linking** não é mais necessário (o "Conectar Conta Google" saiu em 16/10/2026): pode ficar desligado.
   - **Allow new users to sign up**: ligue para que um cliente NOVO crie a conta pelo Google. Desligado, o Google
     funciona só para quem já criou a conta pelo Google; o cliente novo vê "Ainda Não Dá para Criar Conta pelo Google".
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
- **O Google aparece só na página de entrar** (pedido da dona de 16/10/2026). Não há mais "Conectar Conta Google" nas
  telas (Comandas, Minhas Entregas, Meus Pedidos e Configurações › Acessos da Equipe).
- **Quem já tem conta com senha** (clientes, cozinha, entregadores e a dona): continua entrando com o e-mail e a senha.
  Por segurança, o Google NÃO entra sozinho só porque o e-mail é o mesmo: a pessoa vê "Este E-mail Já Tem Conta. Entre
  com o E-mail e a Senha." (a cozinha, os entregadores e a dona nunca são ligados ao Google pelo e-mail).
- Quem criou a conta de cliente pelo Google continua entrando pelo Google.
- Conta desativada continua sem entrar, pelo Google ou pela senha.

## Se Algo Der Errado

- **"redirect_uri_mismatch" no Google**: o endereço da Parte 1, passo 4, não está igual ao do Supabase. Copie de novo.
- **O botão continua apagado**: confira se o Google foi salvo como ligado no Supabase (Parte 2, passo 3) e espere 1
  minuto.
- **Voltou para a página principal em vez do sistema**: falta o endereço em **Redirect URLs** (Parte 2, passo 5).
