# Área do cliente repensada, Entregas × Veículos, ingredientes por produto — Plano

Pedido da dona em 07/10/2026. Decisões dela:
- "Clientes" = **área do cliente** (loja, sacola, finalizar, Meus pedidos, pedido, acompanhar, entrar/criar conta): reformular de verdade (organização, hierarquia, espaço, tipografia, filtros/pesquisa, ações, estados vazios, responsividade), elegante e profissional, sem excesso de cards.
- Pagamento: **sai o campo Observações** (do passo de pagamento e de onde aparece: confirmação, pedido do cliente, detalhe do ADM, comanda — pedidos antigos com observação não precisam mostrar). No lugar, ao lado do PIX, uma opção legítima **"Outras formas de pagamento"** com o botão **"Entre em contato conosco"** que abre o WhatsApp do administrador (número de Configurações). Sem cara de erro. A linha antiga "Precisa de outra forma…" sai (não duplicar).
- Login com Google: tirar o texto "Disponível em breve"; botão continua **desabilitado**, com aparência clara de inativo.
- Pedidos (ADM): sai "Avisar cliente no WhatsApp"; no mesmo lugar, **"Entrar em contato"** (abre conversa com o WhatsApp do cliente que está no pedido/cadastro; sem mensagem pronta; não aparece se não houver telefone).
- Entregas × Veículos: a relação já existe (`pedido.veiculoId`, cadastro de veículos em Entregas). Agora, na página Entregas, cada entrega mostra o veículo e permite **escolher/trocar** o veículo direto no cartão (qualquer situação), usando o cadastro existente. Sem estrutura nova de veículos.
- Produção › Ingredientes: os ingredientes ficam **dentro do produto**: a página lista os produtos do dia; ao abrir um produto aparece "Ingredientes necessários" daquele produto (quantidades para as unidades pedidas), com Disponível/Falta/Na lista de compras; a lista de compras continua única e sem duplicar (mesmo ingrediente em dois produtos soma).
- Meus pedidos / pedido do cliente: status claro **✓ Pedido entregue** (com data de entrega se existir) ou **Em andamento** (situação atual) + botão **Acompanhar encomenda** (abre `/acompanhar/:id`). Só com os dados que já existem.

## Global Constraints
- Projeto `C:/Users/regra/Downloads/encomendas-natal`. Nunca mexer em `C:/Users/regra/Downloads/gerador-cardapios`.
- Preservar dados e fluxos; não recriar o que existe; `src/dominio/planilha.test.ts` verde.
- Português; elegante, sofisticado, organizado, intuitivo; visual do Gerador; celular primeiro (360 px sem rolagem lateral).
- Commits em português terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; `npm test` + `npm run tipos` antes de cada commit.

### Parte A — ADM: Entregas × Veículos e "Entrar em contato" (arquivos: `src/adm/entregas.tsx`, `src/adm/escolher-veiculo.tsx`, `src/adm/pedido-adm.tsx`, `src/adm/comanda.tsx`, `src/dominio/aviso-ao-cliente.ts`, testes deles)
### Parte B — Produção: ingredientes por produto (arquivos: `src/adm/producao.tsx`, `src/dominio/producao.ts`, `src/dominio/compras.ts` se preciso, testes)
### Parte C — Área do cliente repensada + pagamento + Google + Meus pedidos (arquivos em `src/cliente/**`, `src/componentes/entrar-com-google.tsx`, `src/componentes/topo.tsx` só na parte do cliente, testes)
