/**
 * A prévia dos layouts novos de "Nossos modelos" e da janela "Categorias da vitrine" (10/11/2026: a dona quer ver antes
 * de aplicar). Só para o computador: `npm run previa` (porta 4331) abre `previa.html`; `?tela=` escolhe a tela. As telas
 * de verdade rodam com dados de exemplo (o catálogo da semente, numa memória do navegador que some ao recarregar) e
 * respostas de mentira para `/api/...`, como nos testes. Nada é gravado e nada vai para o build de produção.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { JanelaDasCategorias } from '@/adm/janela-das-categorias';
import { RotasDoApp } from '@/app';
import { criarAcessoLocal } from '@/autenticacao/acesso-local';
import { ProvedorDeSessao } from '@/autenticacao/sessao';
import { ProvedorDaIdentidade } from '@/componentes/identidade-visual';
import { useProdutos } from '@/dados/consultas';
import { ProvedorDeDados } from '@/dados/contexto';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { NOME_DOS_MODELOS } from '@/dominio/nome-dos-modelos';
import '@/index.css';

/** As telas da prévia: o endereço dentro do app, se é o Regra 3, e o que abrir depois de montar. */
const TELAS = {
  'modelos-produtos': { titulo: `${NOME_DOS_MODELOS}: produtos (outra loja)`, rota: '/adm/nossos-modelos', regra3: false },
  'modelos-receitas': { titulo: `${NOME_DOS_MODELOS}: receitas (outra loja)`, rota: '/adm/nossos-modelos?aba=receitas', regra3: false },
  'modelos-eventos': { titulo: `${NOME_DOS_MODELOS}: eventos (outra loja)`, rota: '/adm/nossos-modelos?aba=eventos', regra3: false },
  'modelos-eventos-escolher': { titulo: `${NOME_DOS_MODELOS}: eventos com "Escolher itens" aberto (outra loja)`, rota: '/adm/nossos-modelos?aba=eventos', regra3: false, clicar: 'Escolher itens' },
  'regra3-produtos': { titulo: `${NOME_DOS_MODELOS}: produtos (Regra 3)`, rota: '/adm/nossos-modelos', regra3: true },
  'regra3-receitas': { titulo: `${NOME_DOS_MODELOS}: receitas (Regra 3)`, rota: '/adm/nossos-modelos?aba=receitas', regra3: true },
  'regra3-eventos': { titulo: `${NOME_DOS_MODELOS}: eventos (Regra 3)`, rota: '/adm/nossos-modelos?aba=eventos', regra3: true },
  categorias: { titulo: 'Janela "Categorias da vitrine"', rota: '/adm/produtos', regra3: true, categorias: true },
} as const satisfies Record<string, { titulo: string; rota: string; regra3: boolean; clicar?: string; categorias?: boolean }>;
type Tela = keyof typeof TELAS;

/** Uma memória no lugar do `localStorage`: cada carregamento começa do zero e nada fica gravado no navegador. */
class Memoria implements Storage {
  private dados = new Map<string, string>();
  get length() {
    return this.dados.size;
  }
  clear() {
    this.dados.clear();
  }
  getItem(chave: string) {
    return this.dados.get(chave) ?? null;
  }
  key(indice: number) {
    return [...this.dados.keys()][indice] ?? null;
  }
  removeItem(chave: string) {
    this.dados.delete(chave);
  }
  setItem(chave: string, valor: string) {
    this.dados.set(chave, String(valor));
  }
}

const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'Content-Type': 'application/json' } });

/**
 * As respostas de mentira de `/api/...`: o catálogo de "Nossos modelos" (os produtos e as receitas da semente, com
 * alguns já no buffet e alguns do Natal), copiar, excluir, as marcas e a janela "Compartilhar". O resto responde 404.
 */
async function servidorDeMentira(repos: Repositorios, regra3: boolean) {
  const produtos = await repos.produtos.listar();
  const receitas = await repos.receitas.listar();
  const noBuffet = new Set<string>([...produtos.filter((_, i) => i % 4 === 0).map((p) => p.id), ...receitas.filter((_, i) => i % 3 === 0).map((r) => r.id)]);
  const natal = new Set(produtos.filter((_, i) => i % 3 !== 2).map((p) => p.id));
  const oferecidas = new Set(receitas.filter((_, i) => i % 2 === 0).map((r) => r.id));
  const original = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (entrada: RequestInfo | URL, opcoes: RequestInit = {}) => {
    const endereco = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.pathname + entrada.search : entrada.url;
    if (!endereco.startsWith('/api/')) return original(entrada, opcoes);
    const corpo = opcoes.body ? JSON.parse(String(opcoes.body)) : {};
    const caminho = endereco.split('?')[0];
    if (caminho === '/api/nossos-modelos')
      return json({
        regra3,
        produtos: produtos.map((p) => ({ id: p.id, nome: p.nome, categoria: p.categoria, natal: natal.has(p.id), noBuffet: !regra3 && noBuffet.has(p.id) })),
        receitas: receitas.map((r) => ({
          id: r.id,
          titulo: r.titulo,
          categoria: r.categoria ?? 'Sem categoria',
          noBuffet: !regra3 && noBuffet.has(r.id),
          ...(regra3 && { oferecida: oferecidas.has(r.id) }),
        })),
      });
    if (caminho === '/api/produtos-festasalva/importar' || caminho === '/api/nossos-modelos/receitas/copiar') {
      (corpo.ids as string[]).forEach((id) => noBuffet.add(id));
      return json({ ok: true });
    }
    if (caminho === '/api/produtos-festasalva/excluir') {
      (corpo.ids as string[]).forEach((id) => noBuffet.delete(id));
      return json({ excluidos: { mantidos: [] } });
    }
    if (caminho === '/api/nossos-modelos/natal') {
      if (corpo.natal) natal.add(corpo.id);
      else natal.delete(corpo.id);
      return json({ ok: true });
    }
    if (caminho === '/api/nossos-modelos/receitas/oferecer') {
      if (corpo.oferecida) oferecidas.add(corpo.id);
      else oferecidas.delete(corpo.id);
      return json({ ok: true });
    }
    if (caminho === '/api/plataforma/destinatarios')
      return json({ buffets: [{ id: 'b1', nome: 'Loja um', temCopia: true }, { id: 'b2', nome: 'Loja dois', temCopia: false }] });
    if (caminho === '/api/plataforma/compartilhar') return json({ aviso: { id: 'a1' }, buffets: corpo.para === 'todos' ? 2 : corpo.para.length });
    return json({ erro: 'Endereço não encontrado' }, 404);
  };
}

/** Clica no botão com este texto assim que ele aparecer (ex.: "Escolher itens"). */
function useClicarQuandoAparecer(texto: string | undefined) {
  useEffect(() => {
    if (!texto) return;
    const vigia = setInterval(() => {
      const botao = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === texto);
      if (botao) {
        clearInterval(vigia);
        botao.click();
      }
    }, 200);
    return () => clearInterval(vigia);
  }, [texto]);
}

/** A janela "Categorias da vitrine" aberta por cima de Produtos, com os produtos do exemplo. */
function CategoriasAbertas() {
  const produtos = useProdutos();
  return produtos.data ? <JanelaDasCategorias produtos={produtos.data} aoFechar={() => undefined} /> : null;
}

function Prevista({ tela, repos, consultas }: { tela: Tela; repos: Repositorios; consultas: QueryClient }) {
  const t: (typeof TELAS)[Tela] = TELAS[tela];
  useClicarQuandoAparecer('clicar' in t ? t.clicar : undefined);
  const local = criarAcessoLocal(repos);
  // o administrador já entrou; no Regra 3, a administradora da plataforma (com "Avisar os buffets")
  const acesso = {
    ...local,
    imediato: () => ({ adm: true, esperarEquipe: false, raiz: false }),
    estado: async (caminho?: string) => ({ ...(await local.estado(caminho)), adm: true, outrosBuffets: t.regra3 }),
  };
  return (
    <QueryClientProvider client={consultas}>
      <ProvedorDeDados repositorios={repos} acesso={acesso}>
        <ProvedorDeSessao>
          <ProvedorDaIdentidade>
            <MemoryRouter initialEntries={[t.rota]}>
              <RotasDoApp />
              {'categorias' in t && <CategoriasAbertas />}
            </MemoryRouter>
          </ProvedorDaIdentidade>
        </ProvedorDeSessao>
      </ProvedorDeDados>
    </QueryClientProvider>
  );
}

/** Sem `?tela=`: a lista das telas da prévia. */
function Indice() {
  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <h1 className="mb-6 text-[26px] font-semibold">Prévia dos layouts</h1>
      <ul className="cartao overflow-hidden">
        {(Object.keys(TELAS) as Tela[]).map((id) => (
          <li key={id} className="border-t border-border/60 first:border-t-0">
            <a className="block px-4 py-3 font-medium hover:bg-muted/50" href={`?tela=${id}`}>
              {TELAS[id].titulo}
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}

const escolhida = new URLSearchParams(window.location.search).get('tela');
const raiz = createRoot(document.getElementById('root')!);
if (escolhida && escolhida in TELAS) {
  const tela = escolhida as Tela;
  const repos = criarRepositoriosLocais(new Memoria());
  await servidorDeMentira(repos, TELAS[tela].regra3);
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
  raiz.render(
    <StrictMode>
      <Prevista tela={tela} repos={repos} consultas={consultas} />
    </StrictMode>,
  );
} else {
  raiz.render(<Indice />);
}
