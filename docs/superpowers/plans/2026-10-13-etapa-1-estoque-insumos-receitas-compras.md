# Etapa 1: Estoque, Insumos, Importação, Ficha Técnica, Receitas e Compras — Plano

Pedido da dona em 13/10/2026 (texto completo dela guardado na conversa; resumo fiel abaixo). Decisões dela:
- Dados continuam no **servidor local** (arquivos em `dados/`, camada `Repositorios`); nada de banco online agora.
- Receitas atuais (planilha R3): **ligar aos insumos sem mudar custo sozinho**. Cada ingrediente vira um insumo com o preço que já está na planilha; o custo só muda quando ela mudar o preço de um insumo ou importar a lista.
- Perfis: **só administrador agora**; deixar a estrutura pronta para funcionário/cozinha/entregador (etapa 2). Telas novas no menu lateral do ADM.
- Ela vai enviar a **lista de precificação** (planilha de itens com custo). Não presumir o formato: importação com mapeamento de colunas configurável e pré-visualização.

## Global Constraints
- Projeto `C:/Users/regra/Downloads/encomendas-natal`. Nunca mexer em `gerador-cardapios`.
- Preservar dados e fluxos; reaproveitar `Repositorios` (local + remoto + servidor Hono), `custos.ts`, `compras.ts`, `producao.ts`, menu lateral, componentes de `src/componentes/ui/`. Dados guardados antigos continuam lendo (migração ao ler, sem apagar nada).
- `src/dominio/planilha.test.ts` (valores da planilha) continua verde: os custos de hoje não mudam enquanto nenhum preço de insumo for alterado.
- Não inventar regra de negócio, produto, preço ou texto de ajuda. Dúvida de regra: marcar `REGRA PENDENTE` e relatar.
- Textos visíveis das telas desta etapa (e do menu lateral): **Primeira Letra De Cada Palavra Em Maiúscula** (como no texto dela: "Peso Por Embalagem Em Gramas"), sem travessão como pontuação, acentos corretos; siglas (PIX, FC, PAX, kg, g, ml, L) e dados digitados ficam como são. Não renomear código/rotas por causa disso.
- **Mudou em 16/10/2026:** a dona trocou a regra acima pela frase (só a primeira letra da frase, do título, do botão e do rótulo em maiúscula; nomes próprios, marcas e siglas continuam como são). Ver `scripts/padrao-dos-textos.mjs`.
- Visual do sistema (`.cartao`, `.sobretitulo`, `.numeros`, `.campo-caixa`, ocre, `font-titulo`), celular primeiro (360 px sem rolagem lateral), estados de carregando/vazio/erro/sucesso.
- `npm test`, `npm run tipos` e `npm run build` verdes antes de cada commit; testes de comportamento. Commits em português terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Task 1 — Domínio e dados (sem telas)
1. **Insumos** (`src/dominio/insumos.ts`): `Insumo { id, nome, categoria, subcategoria?, unidade: 'g'|'kg'|'ml'|'L'|'und', pesoPorEmbalagemG?, precoPorEmbalagem, quantidadeNaEmbalagem (na unidade do insumo), estoqueMinimo?, alertaQuando: 'atingir'|'abaixo', precoDefinido? }`. Saldo em estoque **não** é campo editável solto: é o resultado das movimentações (ver 3), guardado junto para leitura rápida.
   - Grandezas: massa (g, kg), volume (ml, L), unidade (und). Conversão só dentro da mesma grandeza; massa↔volume↔unidade é erro explícito (nunca presumir).
   - Custo proporcional: `precoPorEmbalagem / quantidadeNaEmbalagem × quantidade` (R$ 20 / 1000 g → 100 g = R$ 2,00).
   - Validações: nome/categoria/unidade obrigatórios; preço ≥ 0; quantidade na embalagem > 0; nada negativo; nome duplicado (normalizado) recusado.
2. **Ligação com as receitas atuais**: semente/migração cria um insumo para cada ingrediente (nome normalizado) das receitas que não é ligação a preparo, com o preço da planilha (embalagem de 1 kg / 1 L / 1 und ao preço da linha) e `precoDefinido` falso. A tabela de preços usada por `calcularReceita`/`custoDoProduto` passa a sair dos insumos com `precoDefinido` verdadeiro (preço editado ou importado), convertido para preço por kg/L/und; os preços já editados hoje (`encomendas:precos-ingredientes`) migram para insumos com `precoDefinido` verdadeiro. Assim nada muda de custo sozinho e `origemDoCusto` continua valendo. `precos.definir` (edição na tela da receita) passa a atualizar o insumo.
3. **Movimentações** (`src/dominio/estoque.ts`): `Movimentacao { id, alvo: 'insumo'|'preparo', alvoId, tipo: 'compra'|'producao'|'consumo'|'perda'|'ajuste', quantidade (com sinal ou sentido), unidade, data ISO, origem (texto identificável, ex.: `compra:<chave>`, `manual`, `receita:<id>`), chaveDaOperacao (idempotência: a mesma chave nunca lança duas vezes), responsavel, custoUnitario (retrato do custo no momento), saldoDepois }`. Saldo nunca muda sem movimentação; ajuste e perda exigem responsável; saída maior que o saldo é recusada (sem saldo negativo). Estrutura pronta para a etapa 2 (baixa por pedido/cozinha), sem baixa automática agora.
4. **Preparos prontos** (estoque separado): `Preparo { id, nome, unidade, receitaId?, blocoDaReceita?, custoUnitario (calculado da receita ou registrado), validade?, armazenamento? }`, saldo por movimentações. Receita ≠ preparo pronto.
5. **Receitas novas**: reaproveitar `Receita`/`BlocoDaReceita` (campos novos opcionais) para a dona criar/editar receitas escolhendo insumos e preparos prontos, com quantidade + unidade por componente, descrição opcional e rendimento (quantidade + unidade); custo por componente, total e por unidade de rendimento, calculados dos insumos; unidades incompatíveis são erro, não soma. Retrato de custo guardado nas movimentações de produção (histórico de custos passados).
6. **Alertas e lista de compras**: estender `compras.ts` sem quebrar as origens de produto: origens novas `estoque` (automática: saldo zerou, ou atingiu/ficou abaixo do mínimo conforme `alertaQuando`) e `manual`. A verificação é idempotente (atualiza a necessidade, nunca duplica). Editar quantidade, remover, marcar comprado, e **registrar a entrada no estoque** a partir do comprado (movimentação `compra` com `chaveDaOperacao`, nunca duas vezes). Consolidado por insumo mantendo quais receitas/produtos originaram. Itens que faltam por receita.
7. **Importação** (`src/dominio/importacao.ts`): recebe linhas (matriz) + mapeamento coluna→campo; valida obrigatórios, unidades, números (vírgula decimal, "R$"); aponta erros por linha; detecta duplicados (no arquivo e contra o cadastro); resultado em prévia `criar | atualizar | rejeitar` e só grava ao confirmar; relatório final criados/atualizados/rejeitados. Atualizar um item existente exige marcação explícita na prévia.
8. **Repositórios**: grupos novos em `Repositorios` (`insumos`, `estoque`, `preparos`, importação, compras estendidas) no local e no remoto/servidor, com as regras valendo no servidor. Testes de tudo acima.
9. **Permissões**: um ponto único que diz quais áreas cada perfil acessa (hoje só `adm`), usado pelo menu e pelas rotas, pronto para os perfis da etapa 2.

## Task 2 — Telas: Insumos, Estoque e Importação
Menu lateral: grupo **Estoque** (Insumos · Preparos Prontos · Movimentações) e a importação dentro de Insumos. Lista com busca, filtros por categoria e situação, selo Normal/Baixo/Zerado, custo e unidade claros; formulário de insumo; entrada/perda/ajuste com responsável; histórico por item; importação em passos (arquivo .xlsx/.csv → mapear colunas → prévia com erros e duplicados → confirmar → resultado).

## Task 3 — Telas: Receitas (criar/editar, ficha técnica) e Lista De Compras
Criar/editar receita com insumos e preparos; ficha técnica com todos os ingredientes e quantidades numa tela; custo total e por rendimento. Lista De Compras: motivo de cada item, origem (automático, manual, receita/produto), adicionar manual, editar quantidade, comprado, registrar entrada no estoque, faltas por receita.

## Task 4 — Revisão, conferência no navegador, juntar no main
