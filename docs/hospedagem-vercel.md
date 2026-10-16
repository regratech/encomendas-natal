# Hospedagem na Vercel

Desde 16/10/2026 o sistema pode ficar no ar na Vercel, sem nenhum computador ligado: as telas são arquivos prontos e a
API roda como função da Vercel, perto do banco (região `gru1`, São Paulo, ao lado do Supabase `sa-east-1`).

## Como a API funciona agora (resumo)

- Nada fica guardado na memória do servidor. A cada chamada, a API lê do banco só o que aquela chamada usa (uma ida ao
  banco), aplica as regras de sempre e grava só o que mudou, tudo de uma vez.
- Se duas pessoas mudarem a mesma coisa ao mesmo tempo, o banco percebe (cada lista tem uma versão) e a segunda chamada
  é refeita sozinha com os dados novos. Nada se perde e nenhum número de pedido se repete.
- Também foram para o banco: as sessões encerradas (sair), a marca de "Google conectado", o cache e o limite do frete e
  a versão que as telas perguntam para se atualizar.
- Nenhum arquivo (foto, vídeo, comprovante, imagem de embalagem, logo) vai dentro de uma chamada à API nem volta
  dentro de uma resposta. Para mandar, a tela pede um endereço curto ao servidor (que confere quem é, o tipo e o tamanho)
  e manda o arquivo direto para o Storage do Supabase; o servidor confere o arquivo de novo antes de gravar. Para ver, a
  tela recebe o endereço do arquivo (`/api/midia/...`), e o servidor manda o navegador buscar no Storage por um endereço
  que vale por pouco tempo. O comprovante só abre para a administradora e para o cliente do próprio pedido.
- A vitrine (os produtos com o preço pronto) é calculada uma vez a cada mudança nos produtos, nas receitas, nos insumos
  ou nas embalagens, e fica guardada no banco: quem abre a loja não espera a conta dos 1.763 insumos.
- Os insumos da planilha não entram mais sozinhos ao ligar. Quando a planilha ou os preços mudarem, rode
  `npm run semear` (veja abaixo).

## O que já foi preparado no projeto

| Arquivo | Para que serve |
| --- | --- |
| `vercel.json` | Região São Paulo, a função da API (`api/index.js`), `/api/...` para a API e o resto para as telas |
| `api/index.js` | A função da Vercel (repassa para `server/vercel.ts`, empacotado pelo `npm run build:api`) |
| `supabase/migrations/20261016120000_api-sem-estado.sql` | Tabelas e funções novas da API sem estado (só acrescenta) |
| `scripts/semear.ts` | `npm run semear`: os insumos da planilha e os preços de base nas tabelas |

## Passo a passo para a dona

### 1. Criar a conta na Vercel

1. Abra https://vercel.com e clique em **Sign Up**.
2. Escolha **Continue with GitHub** e entre com a conta do GitHub que tem o repositório `regratech/encomendas-natal`.
3. O plano **Hobby** (gratuito) serve para começar.

### 2. Importar o projeto

1. Na Vercel, clique em **Add New… › Project**.
2. Em **Import Git Repository**, escolha `regratech/encomendas-natal` (se não aparecer, clique em **Adjust GitHub App
   Permissions** e libere o repositório).
3. Deixe **Framework Preset** como **Vite**. Os comandos já vêm do `vercel.json` (não precisa mudar nada).
4. **Antes de clicar em Deploy**, abra **Environment Variables** e cadastre as variáveis do passo 3.

### 3. Variáveis de ambiente (Settings › Environment Variables)

Copie os valores do arquivo `.env` do computador (nunca mande essas chaves por mensagem nem coloque no GitHub):

| Nome | O que é | Obrigatória |
| --- | --- | --- |
| `SUPABASE_URL` | Endereço do projeto no Supabase | Sim |
| `SUPABASE_PUBLISHABLE_KEY` | Chave publicável do Supabase | Sim |
| `SUPABASE_SECRET_KEY` | Chave secreta do Supabase (só o servidor usa) | Sim |
| `SUPABASE_TABELAS` | Coloque `1` | Sim |
| `ORS_API_KEY` | Chave do OpenRouteService (frete pela distância); sem ela, o frete fica "A Combinar" | Não |

Marque as três opções (**Production**, **Preview** e **Development**) para cada uma.

### 4. Endereço do site no Supabase Auth

No Supabase: **Authentication › URL Configuration**.

1. **Site URL**: o endereço do site na Vercel (por exemplo `https://encomendas-natal.vercel.app`; mais tarde, o domínio
   próprio).
2. **Redirect URLs**: acrescente `https://encomendas-natal.vercel.app/**` (e, quando houver, `https://seu-dominio/**`).
   Sem isso, o "Esqueci Minha Senha" e o "Entrar com Google" não voltam para o site.

### 5. Domínio próprio (depois, quando quiser)

Na Vercel: **Settings › Domains › Add**, digite o domínio e siga as instruções (um registro DNS no lugar onde o
domínio foi comprado). Depois repita o passo 4 com o domínio novo.

## Plano da troca (do computador para a Vercel)

Faça num horário sem pedidos (por exemplo à noite). Leva uns 30 minutos.

1. **Aplicar a migração que falta no Supabase**: `20261016120000_api-sem-estado.sql` (a
   `20261015170000_planos-de-evento-e-responsaveis-das-etapas.sql` já foi aplicada em 15/10). Ela só acrescenta tabelas e
   funções, então pode ser aplicada antes, com o sistema de hoje ligado. Pelo painel do Supabase (**SQL Editor**, colar o
   arquivo e rodar) ou pelo `npx supabase db push` com o projeto ligado.
2. **Desligar o servidor do computador** (a janela do `npm start`: Ctrl+C) e esperar a mensagem de que as últimas
   mudanças foram gravadas. Daqui em diante, ninguém usa o endereço do computador.
3. **Publicar na Vercel**: no projeto, **Deployments › Redeploy** (ou um push na `main`).
4. **Conferir** no endereço da Vercel:
   - a vitrine abre e mostra os produtos com fotos;
   - cadastrar uma foto num produto (vai direto para o Storage) e abrir um comprovante na tela do pedido;
   - entrar como administradora; abrir Pedidos, Insumos e Produção;
   - mudar algo pequeno (um veículo, por exemplo) e ver a mudança em outra aba;
   - "Esqueci Minha Senha" manda o e-mail com o link para o endereço da Vercel;
   - se o Google estiver ligado, "Entrar com Google" volta para o site.
5. **Insumos da planilha** (só quando a planilha ou os preços mudarem): no computador, `npm run semear`.

### Se algo der errado (voltar atrás)

1. Na Vercel, em **Settings › Environment Variables**, apague a `SUPABASE_SECRET_KEY` e faça **Redeploy**: o site da
   Vercel fica sem acesso aos dados (a API responde que não está configurada).
2. No computador, ligue de novo o servidor de antes (`npm start` na pasta do sistema). Os dados são os mesmos (o mesmo
   Supabase); as tabelas novas da migração não atrapalham o servidor antigo.
3. Nunca deixe os dois (o computador com a versão antiga e a Vercel) no ar ao mesmo tempo: a versão antiga guarda tudo
   na memória e não confere as versões, então uma gravação de um pode apagar a do outro. (A versão nova pode rodar no
   computador junto com a Vercel: `SUPABASE_TABELAS=1` no `.env` já usa a API sem estado.)

## Para quem mexe no código

- `npm run dev`: telas e a mesma API (sem estado com `SUPABASE_TABELAS=1`; sem o Supabase, os arquivos de `dados/`).
- `npm test` roda os testes da API duas vezes: do jeito de sempre e pela API sem estado (projeto `sem-estado`, que
  também confere que nenhum método lê uma chave fora do mapa de `server/chaves-dos-metodos.ts`).
- Teste com um Supabase local (Docker): `npx supabase start`, um `.env.local-teste` com o endereço local e
  `SUPABASE_LOCAL=1 npx vitest run --project nucleo server/sem-estado.integracao.test.ts`. O teste recusa qualquer
  endereço que não seja deste computador.
- Um método novo nos repositórios entra no mapa das chaves (`server/chaves-dos-metodos.ts`); o teste avisa.

## Limites que é bom saber

- A Vercel aceita no máximo 4,5 MB por chamada e por resposta. Como os arquivos vão e voltam direto do Storage, isso
  não limita mais fotos, vídeos (até 30 MB) nem comprovantes. Medido com 300 pedidos com comprovante de 1 MB cada: a
  lista do administrador ficou com 151 KB.
- As telas do administrador que mostram custos (insumos, produção, produtos) leem os 1.763 insumos do banco: de 150 a
  250 ms por chamada num Supabase local com uma cópia do catálogo. A vitrine da loja, guardada, fica perto de 70 ms.
- O endereço para mandar um arquivo vale 2 horas; um arquivo mandado e nunca usado fica guardado no Storage (na pasta
  `encomendas/envio`). Pode apagar essa pasta de tempos em tempos pelo painel do Supabase.
