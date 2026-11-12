import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen, render, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RotasDoApp } from '@/app';
import { ProvedorDeSessao } from '@/autenticacao/sessao';
import { ProvedorDaIdentidade } from '@/componentes/identidade-visual';
import { ProvedorDeDados } from '@/dados/contexto';
import { criarAcessoRemoto, criarRepositoriosRemotos } from '@/dados/remotos';
import { criarRepositoriosLocais, type Conta } from '@/dados/repositorios';
import { MENSAGEM_ENDERECO_NAO_ENCONTRADO, prefixoDaLoja } from '@/dominio/endereco-da-loja';
import { entrarComoCliente } from '../../testes/cliente';
import { renderizarApp } from '../../testes/renderizar';
import { readFileSync } from 'node:fs';
import { aplicarTema, aplicarTemaGuardado, chaveDoTema } from '@/lib/tema';

/**
 * A loja aberta pela barra (pedido da dona de 03/11/2026): `<endereço principal>/<nome-do-buffet>`. As telas pedem a API
 * da barra da loja, os links ficam dentro dela, e a sacola de uma loja não aparece em outra.
 */

const abrirEm = (caminho: string) => window.history.replaceState(null, '', caminho);
afterEach(() => abrirEm('/'));

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

/** Um servidor falso para a loja `fulano`: responde pelos repositórios locais e anota cada endereço pedido. */
function servidorDaLoja(cliente: Conta | null) {
  const repositorios = criarRepositoriosLocais(localStorage);
  const pedidos: string[] = [];
  const buscar = vi.fn(async (endereco: string, opcoes?: RequestInit) => {
    pedidos.push(endereco);
    if (!endereco.startsWith('/fulano/api/')) return json({ erro: MENSAGEM_ENDERECO_NAO_ENCONTRADO }, 404);
    const caminho = endereco.slice('/fulano/api'.length).split('?')[0];
    if (caminho === '/sessao') return json({ adm: false, equipe: null, cliente });
    if (caminho === '/repositorio') {
      const { grupo, metodo, args } = JSON.parse(String(opcoes?.body)) as { grupo: string; metodo: string; args: unknown[] };
      const grupoLocal = (repositorios as unknown as Record<string, Record<string, (...a: unknown[]) => Promise<unknown>>>)[grupo];
      const resultado = await grupoLocal[metodo](...args);
      return json(resultado === undefined ? { vazio: true } : { resultado });
    }
    return json({ erro: MENSAGEM_ENDERECO_NAO_ENCONTRADO }, 404);
  });
  vi.stubGlobal('fetch', buscar);
  return pedidos;
}

/** O app como o `main.tsx` monta: pelo servidor, com o roteador dentro da barra da loja. */
function montarComoNoNavegador() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ProvedorDeDados repositorios={criarRepositoriosRemotos()} acesso={criarAcessoRemoto()}>
        <ProvedorDaIdentidade>
          <ProvedorDeSessao>
            <BrowserRouter basename={prefixoDaLoja(window.location.pathname)}>
              <RotasDoApp />
            </BrowserRouter>
          </ProvedorDeSessao>
        </ProvedorDaIdentidade>
      </ProvedorDeDados>
    </QueryClientProvider>,
  );
}

describe('a loja aberta pela barra', () => {
  it('em /fulano, a vitrine pede tudo à API da barra da loja (nunca à do Regra 3)', async () => {
    const conta = await entrarComoCliente();
    const pedidos = servidorDaLoja(conta);
    abrirEm('/fulano');
    montarComoNoNavegador();
    expect(await screen.findByText('Torta Mousse de Alho Poró')).toBeInTheDocument();
    expect(pedidos.length).toBeGreaterThan(0);
    expect(pedidos.filter((p) => !p.startsWith('/fulano/api/'))).toEqual([]);
    expect(window.location.pathname).toBe('/fulano');
  });

  it('em /fulano, as abas vêm da lista de categorias desse buffet, pedida à API dele (04/11/2026)', async () => {
    const conta = await entrarComoCliente();
    const pedidos = servidorDaLoja(conta);
    // a lista guardada no servidor de fulano: uma categoria só dele, em primeiro
    const doFulano = criarRepositoriosLocais(localStorage);
    await doFulano.categorias.criar('Pratos Especiais');
    for (let i = 0; i < 5; i++) await doFulano.categorias.mover('Pratos Especiais', 'acima');
    const beef = (await doFulano.produtos.listar()).find((p) => p.id === 'beef-wellington')!;
    await doFulano.produtos.salvar({ ...beef, categoria: 'Pratos Especiais' });
    abrirEm('/fulano');
    montarComoNoNavegador();
    await screen.findByText('Beef Wellington');
    const barra = screen.getByRole('navigation', { name: 'Categorias' });
    // depois do "Todas" (12/11/2026)
    expect(within(barra).getAllByRole('button')[1]).toHaveTextContent('Pratos Especiais');
    const corpos = vi.mocked(fetch).mock.calls.map(([endereco, opcoes]) => [String(endereco), String(opcoes?.body ?? '')]);
    const daLista = corpos.filter(([, corpo]) => corpo.includes('"grupo":"categorias"')).map(([endereco]) => endereco);
    expect(daLista.length).toBeGreaterThan(0);
    expect(new Set(daLista)).toEqual(new Set(['/fulano/api/repositorio']));
    expect(pedidos.filter((p) => !p.startsWith('/fulano/api/'))).toEqual([]);
  });

  it('sem conta, a vitrine abre dentro da barra, e o entrar e o criar conta continuam nela', async () => {
    servidorDaLoja(null);
    abrirEm('/fulano');
    montarComoNoNavegador();
    const usuario = userEvent.setup();
    const entrar = await screen.findByRole('link', { name: 'Entrar' });
    expect(window.location.pathname).toBe('/fulano');
    expect(entrar).toHaveAttribute('href', '/fulano/entrar');
    await usuario.click(entrar);
    await waitFor(() => expect(window.location.pathname).toBe('/fulano/entrar'));
    const criar = await screen.findByRole('link', { name: /criar conta/i });
    expect(criar.getAttribute('href')).toMatch(/^\/fulano\/criar-conta/);
    await usuario.click(criar);
    await waitFor(() => expect(window.location.pathname).toBe('/fulano/criar-conta'));
  });

  // a vitrine nova: o "Entrar" do topo volta para onde a pessoa estava, dentro da loja
  it('o "Entrar" do topo leva a /fulano/entrar e volta para a página da loja', async () => {
    servidorDaLoja(null);
    abrirEm('/fulano/acompanhar/nao-existe');
    montarComoNoNavegador();
    const entrar = await screen.findByRole('link', { name: 'Entrar' });
    expect(entrar).toHaveAttribute('href', '/fulano/entrar?voltar=%2Facompanhar%2Fnao-existe');
  });

  it('uma loja que não existe mostra "Endereço não encontrado" (nunca a loja do Regra 3 nem a página de entrar)', async () => {
    servidorDaLoja(null);
    abrirEm('/nome-que-nao-existe');
    montarComoNoNavegador();
    expect(await screen.findByText(MENSAGEM_ENDERECO_NAO_ENCONTRADO)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Entrar' })).toBeNull();
    expect(window.location.pathname).toBe('/nome-que-nao-existe');
  });
});

// o rodapé é de cada buffet: nome, e-mail, endereço, WhatsApp e a linha do ano vêm da configuração da loja aberta
describe('o rodapé de cada loja', () => {
  const rodapeDe = () => within(document.querySelector<HTMLElement>('footer[aria-label="Contatos da loja"]')!);
  const configurar = (repos: ReturnType<typeof criarRepositoriosLocais>, nome: string, email: string, endereco: string, whatsapp: string) =>
    repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp, nomeDoBuffet: nome, enderecoRetirada: '', contatoPublico: { email, endereco } });

  it('em /fulano, o rodapé é do Fulano; na raiz, é do Regra 3 (nada de um na loja do outro)', async () => {
    const ano = new Date().getFullYear();
    const repos = criarRepositoriosLocais(localStorage);
    await configurar(repos, 'Fulano', 'oi@fulano.com', 'Rua do Fulano, 10', '11911112222');
    servidorDaLoja(null);
    abrirEm('/fulano');
    const { unmount } = montarComoNoNavegador();
    await waitFor(() => expect(document.querySelector('footer[aria-label="Contatos da loja"]')).not.toBeNull());
    expect(await rodapeDe().findByText('Fulano')).toBeInTheDocument();
    expect(rodapeDe().getByText('oi@fulano.com')).toBeInTheDocument();
    expect(rodapeDe().getByText('Rua do Fulano, 10')).toBeInTheDocument();
    expect(rodapeDe().getByText('(11) 91111-2222')).toBeInTheDocument();
    expect(rodapeDe().getByText(`© ${ano} Fulano. Todos os direitos reservados.`)).toBeInTheDocument();
    expect(document.querySelector('footer')!.textContent).not.toContain('Regra 3');
    unmount();
    vi.unstubAllGlobals();

    abrirEm('/');
    await configurar(repos, 'Regra 3', 'oi@regra3.com', 'Rua da Regra, 3', '11933334444');
    renderizarApp('/', { repositorios: repos });
    await waitFor(() => expect(document.querySelector('footer[aria-label="Contatos da loja"]')).not.toBeNull());
    expect(await rodapeDe().findByText('oi@regra3.com')).toBeInTheDocument();
    expect(rodapeDe().getByText('Rua da Regra, 3')).toBeInTheDocument();
    expect(rodapeDe().getByText(`© ${ano} Regra 3. Todos os direitos reservados.`)).toBeInTheDocument();
    expect(document.querySelector('footer')!.textContent).not.toMatch(/Fulano/);
  });
});

describe('a sacola é de cada loja', () => {
  it('a sacola de /fulano não aparece no Regra 3, e a do Regra 3 não aparece em /fulano', async () => {
    const usuario = userEvent.setup();
    await entrarComoCliente();
    abrirEm('/fulano');
    const { unmount } = renderizarApp('/');
    const cartao = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    await usuario.click(within(cartao).getByRole('button', { name: /^Adicionar/ }));
    expect(within(await screen.findByRole('region', { name: 'Sacola' })).getByText('1 item')).toBeInTheDocument();
    expect(localStorage.getItem('encomendas:sacola')).toBeNull();
    unmount();

    abrirEm('/');
    const outra = renderizarApp('/');
    await screen.findByText('Torta Mousse de Alho Poró');
    expect(screen.queryByRole('region', { name: 'Sacola' })).toBeNull();
    const beef = (await screen.findByText('Beef Wellington')).closest('article')!;
    await usuario.click(within(beef).getByRole('button', { name: /^Adicionar/ }));
    expect(within(await screen.findByRole('region', { name: 'Sacola' })).getByText('1 item')).toBeInTheDocument();
    outra.unmount();

    abrirEm('/fulano');
    renderizarApp('/');
    const torta = (await screen.findByText('Torta Mousse de Alho Poró')).closest('article')!;
    // a da loja continua com a torta, só ela
    expect(within(torta).queryByRole('button', { name: /^Adicionar/ })).toBeNull();
    const deNovo = (await screen.findByText('Beef Wellington')).closest('article')!;
    expect(within(deNovo).getByRole('button', { name: /^Adicionar/ })).toBeInTheDocument();
  });
});

// a vitrine nova (03/11/2026): a sacola e o perfil têm páginas próprias, também dentro da barra da loja
describe('a sacola e o perfil dentro da loja', () => {
  it('em /fulano/sacola, a página mostra a sacola dessa loja (não a do Regra 3)', async () => {
    servidorDaLoja(null);
    localStorage.setItem('encomendas:sacola@fulano', JSON.stringify([{ produtoId: 'torta-mousse-de-alho-poro', modo: 'unidades', quantidade: 1 }]));
    localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: 'beef-wellington', modo: 'unidades', quantidade: 1 }]));
    abrirEm('/fulano/sacola');
    montarComoNoNavegador();
    expect(await screen.findByRole('heading', { name: 'Sua sacola' })).toBeInTheDocument();
    expect(await screen.findByText('Torta Mousse de Alho Poró')).toBeInTheDocument();
    expect(screen.queryByText('Beef Wellington')).toBeNull();
    expect(window.location.pathname).toBe('/fulano/sacola');
  });

  it('os links do topo (sacola e perfil) ficam dentro da barra da loja', async () => {
    const conta = await entrarComoCliente();
    servidorDaLoja(conta);
    abrirEm('/fulano');
    montarComoNoNavegador();
    expect(await screen.findByRole('link', { name: /^Perfil de/ })).toHaveAttribute('href', '/fulano/perfil');
    expect(screen.getByRole('link', { name: /^Sacola/ })).toHaveAttribute('href', '/fulano/sacola');
  });
});

describe('o tema da loja aberta pela barra', () => {
  it('em /fulano/adm, o index.html e o app usam o tema do ADM (o nome da loja na frente não conta)', () => {
    localStorage.setItem(chaveDoTema('adm'), 'escuro');
    abrirEm('/fulano/adm/pedidos');
    const codigo = /<script>([\s\S]*?)<\/script>/.exec(readFileSync('index.html', 'utf8'))![1];
    new Function(codigo)();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    aplicarTema('claro');
    aplicarTemaGuardado(window.location.pathname);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    abrirEm('/fulano');
    aplicarTemaGuardado(window.location.pathname);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });
});
