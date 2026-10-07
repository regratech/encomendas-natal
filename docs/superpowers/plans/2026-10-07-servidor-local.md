# Servidor local: dados compartilhados entre navegadores e aparelhos — Plano

Pedido da dona em 07/10/2026: o esgotado e os pedidos não "chegavam" porque cada navegador guarda os próprios dados (localStorage). Decisão dela: **servidor local no computador dela** (como o Gerador de Cardápio), sem custo; todos os navegadores e o celular na mesma rede Wi‑Fi enxergam os mesmos dados, na hora. Quando hospedar, troca por banco online.

## Global Constraints
- Projeto `C:/Users/regra/Downloads/encomendas-natal`. Referência (só leitura): `C:/Users/regra/Downloads/gerador-cardapios/server/*` e `vite.config.ts` (plugin `apiLocal`).
- Não mudar telas nem regras: a camada `Repositorios` (src/dados/repositorios.ts, assíncrona) foi feita para ser trocada. Criar `criarRepositoriosRemotos(base = '/api')` com a MESMA interface e usar por padrão no app; `criarRepositoriosLocais(storage)` continua para os testes.
- Regras de negócio que hoje estão no repositório (numeração que nunca repete, recusa de produto esgotado em `pedidos.criar`, comprovante/imagens em chave própria, lixeira, lista de compras sem duplicar, contas com senha em resumo SHA-256, migrações de dados antigos) passam a valer **no servidor** (reaproveitar o mesmo código: o servidor usa `criarRepositoriosLocais` sobre um Storage gravado em arquivos JSON em `dados/`). A tela nunca decide sozinha.
- Sessões (quem está logado) continuam no navegador. Sacola continua no navegador.
- Dados de teste/semente iguais aos de hoje na primeira vez (`dados/` vazio → semente da planilha). `dados/` no `.gitignore`.
- **Migração**: na primeira vez que um navegador abrir o app com dados antigos no localStorage e o servidor estiver vazio para aquela chave, oferecer/fazer a importação (enviar ao servidor) para não perder pedidos/ajustes já feitos nos testes; depois disso o localStorage não é mais usado para dados.
- **Atualização na hora**: o servidor expõe `GET /api/versao` (número que aumenta a cada gravação) e o app consulta a cada 3–5 s (e ao voltar o foco) e invalida as consultas quando muda — esgotado some e pedido novo aparece sem recarregar. (Simples e confiável; sem WebSocket.)
- `npm run dev` sobe telas + API na porta 4330 (plugin Vite como no Gerador); `npm run build && npm start` serve tudo na porta 4330 também, escutando em `0.0.0.0` para o celular na mesma rede acessar pelo IP do computador (mostrar o endereço no console).
- Testes: repositório remoto contra o app Hono em memória (fetch do Hono), migração, versão; todos os testes atuais continuam verdes (usam o repositório local). `src/dominio/planilha.test.ts` verde.
- Commits em português terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
