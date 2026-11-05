# Produtos Festa salva (05/11/2026)

## Pedido da dona
"Preciso criar rápido uma parte em produto e receita que é um botão chamado Produtos Festa salva: ela importa produtos da
Regra 3 ou exclui produtos da vitrine dela. Outra atualização é a vitrine vir sempre vazia e copiar produtos e receitas do
Regra 3 através desse botão."

Respostas dela:
- O buffet **escolhe da lista** quais produtos do Regra 3 trazer (caixinhas + Importar). Cada produto vem com a receita e
  os insumos dela.
- "Excluir": o produto importado **some do buffet**; receitas e insumos que só ele usava também saem.
- Depois de importado, o produto **fica do buffet** (cópia independente; o buffet muda preço, foto, receita; mudanças no
  Regra 3 não mexem na cópia).
- **Só os buffets novos** começam com a vitrine vazia; os que já existem ficam como estão.

## Como fica
- Em **Produtos** e em **Receitas** do ADM de cada buffet (menos o Regra 3), um botão **"Produtos Festa salva"**.
- O botão abre uma janela com os produtos do Regra 3 (nome e categoria), cada um com uma caixinha, e mostra quais já estão
  no buffet (marcados como "Já no seu cardápio").
  - **Importar**: os marcados que ainda não estão no buffet são copiados, como hoje acontece na criação do buffet
    (produto, fotos e vídeos, receitas, insumos sem saldo, embalagens que eles usam). Nada de pedidos, clientes ou estoque.
  - **Excluir**: os marcados que já estão no buffet (importados do Regra 3) são apagados do buffet, com aviso de confirmação;
    receitas e insumos que só eles usavam também saem. Produtos criados pelo próprio buffet nunca aparecem nem saem por ali.
- **Novo buffet** (Outros buffets › Novo buffet): deixa de oferecer a escolha de produtos; o buffet nasce sem produtos,
  receitas e insumos copiados. O que ele quiser, traz pelo botão.

## Regras
- Reaproveitar o código de cópia que já existe em server/plataforma.ts (`produtosParaCopiar`, a cópia de "Novo buffet").
- Saber quais produtos vieram do Regra 3: guardar no produto copiado a origem (id do produto no Regra 3) — campo opcional,
  sem migração de banco.
- Só o administrador do buffet usa o botão; o Regra 3 não vê o botão.
- Importar o mesmo produto duas vezes não duplica.
- Textos novos (para a dona ver antes de publicar): "Produtos Festa salva", "Importar", "Excluir", "Já no seu cardápio",
  e o aviso de excluir: "Excluir os produtos marcados do seu cardápio? As receitas e os insumos que só eles usam também
  saem."
- Outro ramo (categorias por buffet) está mudando Produtos: importar mantém a categoria do Regra 3; quem juntar por último
  ajusta para a lista de categorias do buffet.

## Ao juntar com o ramo `categorias` (combinado com a outra conversa em 05/11)
- A lista de categorias é do buffet (chave `encomendas:categorias`; sem nada guardado, `CATEGORIAS_DE_FABRICA` em
  src/dominio/categorias.ts; repositório `categorias.listar/criar/renomear/excluir/mover`).
- Produto NOVO com categoria fora da lista é recusado no servidor ("Escolha a categoria do produto."). Então a importação
  precisa, na mesma chamada, acrescentar ao fim da lista do buffet as categorias que faltam antes de gravar os produtos
  (ler `categorias()` e gravar como `categorias.criar` faz), e declarar `categorias` nas chaves do método em
  server/chaves-dos-metodos.ts. Receitas só exigem categoria não vazia.
- A outra conversa publica `categorias` primeiro; este ramo junta depois e liga a importação à lista.

## Revisão (05/11/2026)
- Receitas e insumos trazidos também guardam a origem (`origemNoRegra3`); "Excluir" só tira o que veio do Regra 3. A
  receita do buffet com o mesmo id fica e a trazida ganha outro id; o insumo de mesmo nome que o buffet já tem é o dele.
- O produto com encomenda em aberto (nem entregue, nem cancelada) fica. Texto novo (para a dona ver): "Alguns produtos
  têm encomendas em aberto e continuam no cardápio até serem entregues."
- Os buffets da cópia antiga de "Novo buffet" (sem a marca): o produto com o mesmo id do Regra 3 e não cadastrado à mão
  conta como trazido; a receita da planilha com o mesmo id e título e o insumo com o mesmo id e nome também. Na dúvida, fica.
- Só os produtos da vitrine do Regra 3 aparecem (o trazido que saiu da vitrine depois continua na lista para poder sair).
