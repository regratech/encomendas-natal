# Encomendas de Natal — Cliente e ADM (desenho aprovado em 06/10/2026)

## Objetivo
Transformar a página única de precificação (`legado/precificacao-original.html`) num app com duas áreas — **Cliente** (loja de encomendas) e **ADM** (produtos, preços, embalagens, pedidos, pagamento, receitas) — com a identidade visual do Gerador de Cardápio. Sem banco de dados nesta etapa: os dados ficam no navegador (localStorage) atrás de uma camada de repositórios que será trocada por API/banco depois.

Prioridade: simplicidade → clareza → elegância → facilidade de uso. Menos informação na tela. Nada de regra inventada: onde a regra não foi passada, fica um ponto marcado `REGRA PENDENTE` no código e um aviso curto na tela do ADM.

## Base técnica
- App novo em `C:/Users/regra/Downloads/encomendas-natal`, mesma pilha do Gerador: React 18, TypeScript, Vite 5, Tailwind 3 (tokens HSL de `gerador-cardapios/src/index.css` e `tailwind.config.ts`), lucide-react, react-router-dom 6, zod, Vitest + Testing Library.
- Componentes copiados do Gerador e adaptados: `ui/button`, `ui/input`, `ui/label`, `ui/dialog`, `cartao-de-escolha`, `trilha-de-passos`, `topo`, `pagina` (Cabecalho, Alerta), `abas`, fontes Archivo/Inter (woff2).
- Servido em `http://localhost:4330` (`npm run dev -- --port 4330`), entrada `encomendas-natal` no `.claude/launch.json` do Gerador.
- Rotas: `/` (cliente) e `/adm` (ADM). O topo do ADM tem o selo **Administração**.

## Organização do código
```
src/
  componentes/        visuais compartilhados (copiados do Gerador)
  dominio/            regras puras, sem React
    produtos.ts       tipos Produto, Categoria
    precificacao.ts   contas da planilha + REGRA PENDENTE do custo por PAX
    embalagens.ts
    pedidos.ts        tipos, situações, numeração, total
    pagamentos.ts     formas de pagamento (só PIX ativo), mensagem do WhatsApp
    contas.ts         cliente, dados pessoais, endereço, validações
  dados/
    semente/          produtos e receitas extraídos da planilha/HTML original
    repositorios.ts   interfaces + implementação localStorage (trocável por API)
  autenticacao/       sessão do cliente e do ADM (simulada no navegador)
  cliente/            telas do cliente
  adm/                telas do ADM
```

## Dados de partida (da planilha `R3 - ENCOMENDAS DE NATAL.xlsx`)
14 produtos em 5 categorias (Tortas, Saladas, Pratos Principais, Acompanhamentos, Sobremesas). Por produto: nome, unidade (G), Por pax (D), Peso unitário (F), Peso da receita (I), Custo (K), % de venda (M), embalagem (valor P = R$ 10). PAX base da planilha = 10. Receitas: as 14 do HTML original (`RC`), só leitura.

Embalagens: começa com uma só, **"Embalagem da planilha" — R$ 10,00 / unidade**, ligada a todos os produtos, para os preços baterem com a planilha.

## Contas (iguais à planilha)
- Rendimento (pessoas) J = I ÷ F
- Preço sem embalagem O = K ÷ (1 − M/100)
- Valor total unitário Q = O + valor da embalagem
- Valor por pessoa R = Q ÷ PAX base nas Tortas; O ÷ PAX base nas demais categorias (é como a planilha está hoje; marcado `REGRA PENDENTE`).
- Custo por PAX do evento: **REGRA PENDENTE**. Por enquanto o custo é o K da planilha; a simulação do ADM deixa isso dito.

## Cliente
1. **Entrar / Criar conta / Recuperar senha** (modelo do ev.regra3.com.br): Entrar = e-mail + senha (mostrar senha, "Esqueceu sua senha?"); Criar conta = nome, sobrenome, e-mail, senha; Recuperar = e-mail + mensagem "Se houver conta com esse e-mail, o link chega em instantes" (envio real só com servidor). Sem Google nesta etapa.
2. **Produtos** por categoria (atalhos por categoria no topo). Cada produto: foto se houver, nome, descrição curta se houver, "serve cerca de X pessoas", preço. **Adicionar** → o cliente escolhe **Unidades** ou **Pessoas** e ajusta com − / +.
   - Unidades: Q × quantidade. Pessoas: R × pessoas.
   - Nunca aparecem custo, margem, %, custo por pax, embalagem.
3. **Sacola**: barra fixa no rodapé com quantidade de itens e total; aberta mostra cada linha (produto — quantidade — valor), Subtotal, "Entrega: a combinar", **Total** em destaque.
4. **Finalizar** (trilha de 3 passos): Seus dados (nome completo, e-mail, WhatsApp com máscara) → Endereço (CEP, endereço, número, complemento, bairro, cidade, UF) → Pagamento. Dados guardados na conta e pré-preenchidos depois.
5. **Pagamento**: PIX — total, chave, **Copiar chave**, instrução curta, **Enviar comprovante** (imagem ou PDF, até 2 MB). Formas previstas no código e desligadas: cartão de crédito, cartão de débito, transferência. Abaixo: "Precisa de outra forma de pagamento?" + **Falar pelo WhatsApp** (`https://wa.me/<número>?text=`), mensagem: "Olá! Gostaria de finalizar minha encomenda #NNNN no valor de R$ X e gostaria de utilizar outra forma de pagamento." Se a chave ou o WhatsApp não estiverem preenchidos no ADM, aparece "Os dados de pagamento serão informados em breve" e o botão correspondente some.
6. **Confirmação**: "Encomenda recebida!", "Sua solicitação foi registrada.", Pedido #NNNN, Total, Forma de pagamento, "Aguardamos a confirmação do pagamento." + Ver meus pedidos.
7. **Meus pedidos**: lista com situação; abrir mostra itens, total, situação e, se o pagamento estiver aguardando, a área de PIX/comprovante.

## Situações
- Pagamento: Aguardando pagamento → Comprovante enviado (quando o cliente envia) → Em análise → Confirmado. Só o envio do comprovante muda sozinho; o resto é o ADM. Clicar em botões nunca marca "pago".
- Pedido: Novo, Aguardando pagamento, Pagamento em análise, Pagamento confirmado, Em preparação, Pronto, Finalizado. Muda só pelo ADM. Pedido nasce "Novo".
- Cada situação tem rótulo e cor próprios (componente `SeloDeSituacao`). Regras de aprovação: **REGRA PENDENTE**.
- Numeração: #0001, #0002… sequencial.

## ADM (`/adm`)
- Acesso com login de teste (credencial de teste num arquivo de semente do projeto).
- Abas: **Pedidos · Produtos · Embalagens · Receitas · Pagamento**.
- **Pedidos**: lista (nº, cliente, data, total, pagamento, pedido). Detalhe: cliente e contato, endereço, itens com quantidade (unidades ou pessoas) e valor, total, forma de pagamento, comprovante (ver/abrir), troca das duas situações.
- **Produtos** (Produtos + Precificação): lista por categoria com o preço. Abrir produto: só três campos editáveis — **% de venda**, **Por pax**, **Peso unitário**; escolha de **embalagem** + **+ Cadastrar nova embalagem**; simulação "Para [N] pessoas → Custo calculado → Preço de venda", com aviso de regra pendente.
- **Embalagens**: lista e cadastro/edição (nome, custo, unidade, descrição opcional).
- **Receitas**: as receitas do sistema atual, só consulta (busca, categoria, detalhe com ingredientes, escala ½×–3×, modo de preparo, observações).
- **Pagamento**: chave PIX e WhatsApp (com máscara).

## Responsividade
Cliente pensado primeiro para celular (o acesso vem pelo WhatsApp); funciona em tablet e desktop. ADM: lista vira cartões empilhados no celular.

## Fora desta etapa
Banco de dados e servidor, envio real de e-mail, login com Google, CPF, data de entrega, preenchimento pelo CEP, cadastro de produtos novos, envio de fotos de produto (o campo de foto existe), gateway de pagamento, regras de custo por PAX, taxa de entrega e aprovação de pagamento.

## Testes
Vitest: contas de precificação batendo com a planilha (os 14 produtos), total do pedido, mensagem do WhatsApp, situações, validações de cadastro; telas principais com Testing Library (adicionar à sacola, finalizar, enviar comprovante, editar só os três campos no ADM).
