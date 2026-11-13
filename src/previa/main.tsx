/**
 * A PRÉVIA LOCAL (pedido da dona de 10/11/2026), só com `npm run previa` (vite.previa.config.ts, porta 4332): fora do
 * build e das rotas do app. `/preview.html?tela=...` mostra a tela pedida em quadros do tamanho do computador e do
 * celular; cada quadro abre o app de verdade numa rota, com dados de exemplo em memória (nada é gravado).
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { RotasDoApp } from '@/app';
import { registrarAcessoLocal } from '@/autenticacao/acesso';
import { criarAcessoLocal } from '@/autenticacao/acesso-local';
import { ProvedorDeSessao } from '@/autenticacao/sessao';
import { ProvedorDaIdentidade } from '@/componentes/identidade-visual';
import { ProvedorDeDados } from '@/dados/contexto';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { registrarBibliotecaLocal, soDaBiblioteca } from '@/dados/biblioteca';
import type { Embalagem, Produto } from '@/dominio/produtos';
import type { BannerDaVitrine } from '@/dominio/banner-da-vitrine';
import { aplicarTemaGuardado } from '@/lib/tema';
import '@/index.css';
import { avaliacoesDeMentira, CLIENTE_DA_PREVIA, ligarAvaliacoes } from './avaliacoes-de-mentira';
import { avisosDeMentira } from './avisos-de-mentira';
import { modelosDeMentira } from './modelos-de-mentira';
import { embalagensDeMentira } from './embalagens-de-mentira';
import { Painel } from './painel';
import { plataformaDeMentira } from './plataforma-de-mentira';
import { vitrineVivaDeMentira } from './vitrine-viva-de-mentira';

/** Um armazenamento só da memória desta página: a prévia nunca grava nada de verdade. */
function memoria(): Storage {
  const dados = new Map<string, string>();
  return {
    get length() {
      return dados.size;
    },
    clear: () => dados.clear(),
    getItem: (k) => dados.get(k) ?? null,
    key: (i) => [...dados.keys()][i] ?? null,
    removeItem: (k) => void dados.delete(k),
    setItem: (k, v) => void dados.set(k, String(v)),
  };
}

const FOTOS = ['foto-1.svg', 'foto-2.svg', 'foto-3.svg'].map((id) => ({ id, tipo: 'image/png' }));
const BANNERS: Record<string, BannerDaVitrine> = {
  'banner-estatico': { modo: 'estatico', passagem: 'automatica', midias: FOTOS.slice(0, 1) },
  'banner-automatico': { modo: 'carrossel', passagem: 'automatica', midias: FOTOS },
  'banner-manual': { modo: 'carrossel', passagem: 'manual', midias: FOTOS },
};

async function montarApp(busca: URLSearchParams) {
  // o acesso guardado no navegador, como nos testes de tela (só nesta prévia, nunca nas telas publicadas)
  const previa = busca.get('previa') ?? '';
  // os anexos dos avisos (11/11/2026): no Regra 3, a administradora da plataforma (o "Novo aviso" aparece)
  // a Administração geral (11/11/2026): `geral` é a administradora da plataforma no Regra 3 (a Administração geral e a
  // Loja de Testes); `outra-loja` é ela dentro de outra loja (só nesta aba)
  const daPlataforma = previa === 'avisos-regra3' || previa === 'geral';
  registrarAcessoLocal(
    daPlataforma || previa === 'outra-loja'
      ? (repos) => {
          const local = criarAcessoLocal(repos);
          return {
            ...local,
            estado: async (caminho?: string) => ({
              ...(await local.estado(caminho)),
              ...(daPlataforma ? { outrosBuffets: true } : { dentroDoBuffet: { id: 'b1', nome: 'Doces finos' } }),
            }),
          };
        }
      : criarAcessoLocal,
  );
  if (previa === 'avisos' || daPlataforma) avisosDeMentira(daPlataforma);
  const guardado = memoria();
  const logo = busca.get('logo');
  // o desenho da dona (12/11/2026): a vitrine nova no ocre dela
  const modeloDaDona = previa === 'vitrine-modelo' || previa === 'vitrine-modelo-lista';
  guardado.setItem(
    'encomendas:identidade-visual',
    JSON.stringify({
      conjunto: modeloDaDona ? 'ocre' : 'vinho',
      fraseDaVitrine: 'Encomendas de Natal feitas com carinho',
      ...(logo && { logo: { tipo: 'image/svg+xml', versao: `logo-${logo}.svg` } }),
      banner: BANNERS[previa] ?? BANNERS['banner-automatico'],
    }),
  );
  // a vitrine viva (11/11/2026): fotos e ícones das categorias, em cartões ou em lista
  if (previa === 'vitrine-viva' || previa === 'vitrine-viva-lista' || modeloDaDona)
    vitrineVivaDeMentira(guardado, previa === 'vitrine-viva' || previa === 'vitrine-modelo' ? 'cartoes' : 'lista');
  // as avaliações (12/11/2026): pedidos entregues com avaliações e a cliente Ana entrada (Meus pedidos)
  const avaliacoes = previa === 'avaliacoes';
  if (avaliacoes) {
    vitrineVivaDeMentira(guardado, 'cartoes');
    avaliacoesDeMentira(guardado);
  }
  // as avaliações opcionais (13/11/2026): `avaliacoes` e `avaliacoes-vazias` (nenhuma ainda) com elas ligadas;
  // `avaliacoes-desligadas` sem ligar (o padrão das lojas)
  if (previa === 'avaliacoes-vazias' || previa === 'avaliacoes-desligadas') vitrineVivaDeMentira(guardado, 'cartoes');
  if (avaliacoes || previa === 'avaliacoes-vazias') ligarAvaliacoes(guardado);
  const repositorios = criarRepositoriosLocais(guardado);
  // Modelos festa salva (11/11/2026): a lista e as janelas só de leitura com dados de exemplo, numa loja ou no Regra 3
  if (previa === 'modelos' || previa === 'modelos-regra3' || previa === 'geral') await modelosDeMentira(repositorios, previa !== 'modelos');
  if (previa === 'geral' || previa === 'outra-loja') plataformaDeMentira();
  // as embalagens de exemplo (13/11/2026), na loja e na biblioteca
  const comEmbalagens = !!busca.get('embalagens');
  if (comEmbalagens) await embalagensDeMentira(repositorios);
  // a biblioteca dos modelos (12/11/2026): os dados de exemplo da semente, numa memória à parte (nada vai ao servidor)
  if (previa === 'geral') {
    const daBiblioteca = memoria();
    const repos = criarRepositoriosLocais(daBiblioteca);
    if (comEmbalagens) await embalagensDeMentira(repos);
    const lista = <T,>(chave: string, padrao: T[]) => (daBiblioteca.getItem(chave) ? (JSON.parse(daBiblioteca.getItem(chave)!) as T[]) : padrao);
    registrarBibliotecaLocal(() => ({
      repositorios: soDaBiblioteca(repos),
      excluir: async (tipo, id) => {
        if (tipo === 'produto') daBiblioteca.setItem('encomendas:produtos', JSON.stringify(lista<Produto>('encomendas:produtos', await repos.produtos.listar()).filter((p) => p.id !== id)));
        else daBiblioteca.setItem('encomendas:embalagens', JSON.stringify(lista<Embalagem>('encomendas:embalagens', await repos.embalagens.listar()).filter((e) => e.id !== id)));
      },
    }));
  }
  // o administrador entrado (a vitrine do Regra 3 só abre para ele), menos na página de entrar
  try {
    if (busca.get('sem-sessao')) localStorage.removeItem('encomendas:sessao-adm');
    else localStorage.setItem('encomendas:sessao-adm', '1');
    if (avaliacoes) localStorage.setItem('encomendas:sessao-cliente', CLIENTE_DA_PREVIA);
  } catch {
    // sem armazenamento
  }
  aplicarTemaGuardado(window.location.pathname);
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={consultas}>
        <ProvedorDeDados repositorios={repositorios}>
          <ProvedorDeSessao>
            <ProvedorDaIdentidade>
              <BrowserRouter>
                <RotasDoApp />
              </BrowserRouter>
            </ProvedorDaIdentidade>
          </ProvedorDeSessao>
        </ProvedorDeDados>
      </QueryClientProvider>
    </StrictMode>,
  );
}

/**
 * `?clicar=`: clica no botão com este texto assim que ele aparece (ex.: abrir a janela de uma embalagem nova). Vários
 * separados por "|" (11/11/2026): um depois do outro (a aba e depois o botão dentro dela).
 */
function clicarQuandoAparecer(pedido: string | null) {
  if (!pedido) return;
  const [texto, ...depois] = pedido.split('|');
  // 13/11/2026: só na página em que a prévia abriu (se a página mudar, o vigia para e nunca clica em outra) e, com uma
  // janela aberta, só dentro dela (o "Excluir" da janela, não o da lista por trás)
  const pagina = window.location.pathname;
  const vigia = setInterval(() => {
    if (window.location.pathname !== pagina) return clearInterval(vigia);
    // o texto exato ou, sem ele, o botão que tem o texto (o aviso da caixa: o título junto da data)
    const janelas = document.querySelectorAll('[role="dialog"]');
    const botoes = [...(janelas.length ? janelas[janelas.length - 1] : document).querySelectorAll('button')];
    const botao =
      botoes.find((b) => b.textContent?.trim() === texto) ?? botoes.find((b) => b.getAttribute('aria-label') === texto) ?? botoes.find((b) => b.textContent?.includes(texto));
    if (botao) {
      clearInterval(vigia);
      botao.click();
      if (depois.length) clicarQuandoAparecer(depois.join('|'));
    }
  }, 200);
  setTimeout(() => clearInterval(vigia), 120000);
}

const busca = new URLSearchParams(window.location.search);
if (window.location.pathname === '/preview.html' || !busca.get('previa')) createRoot(document.getElementById('root')!).render(<Painel tela={busca.get('tela') ?? ''} />);
else {
  void montarApp(busca);
  clicarQuandoAparecer(busca.get('clicar'));
}
