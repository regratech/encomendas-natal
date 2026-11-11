/**
 * Modo Claro e Modo Escuro (pedido da dona de 16/10/2026): o padrão é o claro para todo mundo (mesmo com o aparelho no
 * escuro); o botão do sol/lua no topo de cada tela troca, e a escolha fica guardada neste aparelho. O tema é a classe
 * `dark` no `<html>`, posta antes da primeira pintura pelo `index.html`.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { aplicarConjunto, ID_DO_ESTILO_DA_IDENTIDADE } from '@/componentes/identidade-visual';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { NOMES_DO_SISTEMA } from '@/dominio/endereco-da-loja';
import { aplicarTemaGuardado, chaveDoTema, CHAVE_ANTIGA_DO_TEMA, escolherTema, MARCA_DO_TEMA_POR_LOJA, temaGuardado } from '@/lib/tema';
import { entrarComoCliente } from '../../testes/cliente';
import { renderizarApp } from '../../testes/renderizar';

// a loja só abre com a conta do cliente (26/10/2026)
beforeEach(() => entrarComoCliente());

const raiz = () => document.documentElement;
const escuro = () => raiz().classList.contains('dark');
const PARA_ESCURO = 'Mudar para o modo escuro';
const PARA_CLARO = 'Mudar para o modo claro';

/** O script curto do `index.html` que põe o tema antes de pintar a tela. */
function rodarScriptDoIndex() {
  const html = readFileSync('index.html', 'utf8'); // os testes rodam na raiz do projeto
  const codigo = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1];
  expect(codigo, 'o index.html tem o script do tema').toBeTruthy();
  new Function(codigo!)();
}

/** O aparelho no modo escuro: o app NÃO segue (a dona decidiu que o padrão é o claro). */
const aparelhoNoEscuro = () =>
  vi.stubGlobal(
    'matchMedia',
    vi.fn((consulta: string) => ({ matches: consulta.includes('dark'), media: consulta, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })),
  );

async function entrarComo(u: ReturnType<typeof userEvent.setup>, login: string, senha: string) {
  await u.type(await screen.findByLabelText('E-mail'), login);
  await u.type(screen.getByLabelText('Senha'), senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('Modo Claro e Modo Escuro', () => {
  it('primeira visita: claro, mesmo com o aparelho no modo escuro (no index.html e ao abrir o app)', () => {
    aparelhoNoEscuro();
    rodarScriptDoIndex();
    expect(escuro()).toBe(false);
    aplicarTemaGuardado();
    expect(escuro()).toBe(false);
    expect(temaGuardado()).toBe('claro');
    renderizarApp('/');
    expect(within(screen.getByRole('banner')).getByRole('button', { name: PARA_ESCURO })).toBeInTheDocument();
  });

  it('o index.html põe o escuro antes de pintar quando foi o escolhido neste aparelho; sem armazenamento, fica o claro', () => {
    localStorage.setItem(chaveDoTema('cliente'), 'escuro');
    rodarScriptDoIndex();
    expect(escuro()).toBe(true);
    expect(raiz().style.colorScheme).toBe('dark');

    raiz().classList.remove('dark');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('armazenamento bloqueado');
    });
    expect(() => rodarScriptDoIndex()).not.toThrow();
    expect(escuro()).toBe(false);
    expect(temaGuardado()).toBe('claro');
    vi.restoreAllMocks();
  });

  it('o botão troca a classe do <html>, o rótulo e o ícone, e guarda a escolha neste aparelho', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    const botao = within(screen.getByRole('banner')).getByRole('button', { name: PARA_ESCURO });
    expect(botao.querySelector('.lucide-moon')).not.toBeNull();

    await u.click(botao);
    expect(escuro()).toBe(true);
    expect(raiz().style.colorScheme).toBe('dark');
    expect(localStorage.getItem(chaveDoTema('cliente'))).toBe('escuro');
    expect(botao).toHaveAccessibleName(PARA_CLARO);
    expect(botao).toHaveAttribute('title', PARA_CLARO);
    expect(botao.querySelector('.lucide-sun')).not.toBeNull();

    // abrir de novo neste aparelho: volta no escuro
    raiz().classList.remove('dark');
    rodarScriptDoIndex();
    expect(escuro()).toBe(true);
    aplicarTemaGuardado();
    expect(escuro()).toBe(true);

    await u.click(botao);
    expect(escuro()).toBe(false);
    expect(localStorage.getItem(chaveDoTema('cliente'))).toBe('claro');
    expect(botao).toHaveAccessibleName(PARA_ESCURO);
  });

  it('o botão é um botão de verdade, com rótulo, foco visível e alvo de 40 px; funciona pelo teclado', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    const botao = within(screen.getByRole('banner')).getByRole('button', { name: PARA_ESCURO });
    expect(botao.tagName).toBe('BUTTON');
    expect(botao).toHaveAttribute('type', 'button');
    expect(botao).toHaveClass('h-10', 'w-10', 'focus-visible:ring-2');
    botao.focus();
    await u.keyboard('{Enter}');
    expect(escuro()).toBe(true);
  });

  it('o topo de cada tela tem o botão: loja, administração, cozinha, entregador, Entrar e Criar conta', async () => {
    const u = userEvent.setup();
    const repos: Repositorios = criarRepositoriosLocais(localStorage);
    await repos.usuarios.salvar({ nome: 'Cozinha Central', contato: '(11) 91234-5678', login: 'cozinha@equipe.com', perfil: 'cozinha', senha: 'cozinha1' });
    await repos.usuarios.salvar({ nome: 'João Entregador', contato: '(11) 91234-5678', login: 'joao@equipe.com', perfil: 'entregador', senha: 'entrega1' });
    const temNoTopo = () => expect(within(screen.getAllByRole('banner')[0]).getByRole('button', { name: PARA_ESCURO })).toBeInTheDocument();

    const loja = renderizarApp('/', { repositorios: repos });
    temNoTopo();
    loja.unmount();

    for (const caminho of ['/entrar', '/criar-conta', '/recuperar-senha']) {
      const acesso = renderizarApp(caminho, { repositorios: repos });
      expect(within(document.querySelector<HTMLElement>('[data-tela-de-acesso]')!).getByRole('button', { name: PARA_ESCURO })).toBeInTheDocument();
      acesso.unmount();
    }

    const adm = renderizarApp('/adm/pedidos', { repositorios: repos });
    await entrarComo(u, ACESSO_ADM.email, ACESSO_ADM.senha);
    await screen.findByRole('button', { name: 'Menu' });
    temNoTopo();
    adm.unmount();

    const cozinha = renderizarApp('/cozinha', { repositorios: repos });
    await entrarComo(u, 'cozinha@equipe.com', 'cozinha1');
    await screen.findByRole('heading', { name: 'Comandas', level: 1 });
    temNoTopo();
    cozinha.unmount();

    renderizarApp('/entregador', { repositorios: repos });
    await entrarComo(u, 'joao@equipe.com', 'entrega1');
    await screen.findByRole('heading', { name: 'Minhas entregas', level: 1 });
    temNoTopo();
  });

  it('as cores do conjunto em uso seguem a classe: as do escuro só valem com o Modo Escuro ligado', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    aplicarConjunto({ conjunto: 'vinho' });
    const folha = (document.getElementById(ID_DO_ESTILO_DA_IDENTIDADE) as HTMLStyleElement).sheet!;
    const regras = [...folha.cssRules].flatMap((r) => ('cssRules' in r ? [...(r as CSSMediaRule).cssRules] : [r])) as CSSStyleRule[];
    const doEscuro = regras.find((r) => r.selectorText.includes('.dark'))!;
    const doClaro = regras.find((r) => !r.selectorText.includes('.dark'))!;
    expect(raiz().matches(doClaro.selectorText)).toBe(true);
    expect(raiz().matches(doEscuro.selectorText)).toBe(false);

    await u.click(screen.getByRole('button', { name: PARA_ESCURO }));
    expect(raiz().matches(doEscuro.selectorText)).toBe(true);
    expect(doEscuro.style.getPropertyValue('--destaque')).toBe('352 62% 70%');
  });
});

describe('o logo de cada modo', () => {
  const PNG = `data:image/png;base64,${'A'.repeat(40)}`;
  const logoDoTopo = () => screen.getByRole('banner').querySelector('img')!;

  it('com os dois logos: o de fundo claro no Modo Claro e o de fundo escuro no Modo Escuro, sem etiqueta', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const salva = await repos.identidade.salvar({ conjunto: 'ocre', logo: PNG, logoEscuro: PNG });
    renderizarApp('/', { repositorios: repos });
    await waitFor(() => expect(logoDoTopo()).toHaveAttribute('src', `/api/logo-do-buffet?v=${salva.logo!.versao}`));
    expect(logoDoTopo()).not.toHaveAttribute('data-etiqueta-clara');

    await u.click(screen.getByRole('button', { name: PARA_ESCURO }));
    expect(logoDoTopo()).toHaveAttribute('src', `/api/logo-escuro-do-buffet?v=${salva.logoEscuro!.versao}`);
    expect(logoDoTopo()).not.toHaveAttribute('data-etiqueta-clara');
    expect(logoDoTopo()).toHaveClass('print:hidden');
    // na impressão (papel branco) vai o logo do fundo claro, escondido da tela e dos leitores de tela
    const naImpressao = screen.getByRole('banner').querySelectorAll('img')[1];
    expect(naImpressao).toHaveAttribute('src', `/api/logo-do-buffet?v=${salva.logo!.versao}`);
    expect(naImpressao).toHaveClass('hidden', 'print:block');
    expect(naImpressao).toHaveAttribute('alt', '');
  });

  it('sem o logo de fundo escuro, o Modo Escuro usa o de fundo claro sobre a etiqueta clara', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const salva = await repos.identidade.salvar({ conjunto: 'ocre', logo: PNG });
    renderizarApp('/', { repositorios: repos });
    await waitFor(() => expect(logoDoTopo()).toHaveAttribute('data-logo-do-buffet'));
    await u.click(screen.getByRole('button', { name: PARA_ESCURO }));
    expect(logoDoTopo()).toHaveAttribute('src', `/api/logo-do-buffet?v=${salva.logo!.versao}`);
    expect(logoDoTopo()).toHaveAttribute('data-etiqueta-clara');
    expect(logoDoTopo()).toHaveClass('bg-white', 'rounded-sm');
  });

  it('sem logo próprio, o logo do sistema: letras escuras no claro e a versão clara no escuro', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    expect(logoDoTopo()).toHaveAttribute('src', '/logo-regra3-escuro.png');
    await u.click(screen.getByRole('button', { name: PARA_ESCURO }));
    expect(logoDoTopo()).toHaveAttribute('src', '/logo-regra3-claro.png');
  });

  it('o logo de fundo escuro que não carrega dá lugar ao de fundo claro na etiqueta', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const salva = await repos.identidade.salvar({ conjunto: 'ocre', logo: PNG, logoEscuro: PNG });
    renderizarApp('/', { repositorios: repos });
    await waitFor(() => expect(logoDoTopo()).toHaveAttribute('data-logo-do-buffet'));
    await u.click(screen.getByRole('button', { name: PARA_ESCURO }));
    expect(logoDoTopo()).toHaveAttribute('src', `/api/logo-escuro-do-buffet?v=${salva.logoEscuro!.versao}`);
    fireEvent.error(logoDoTopo());
    expect(logoDoTopo()).toHaveAttribute('src', `/api/logo-do-buffet?v=${salva.logo!.versao}`);
    expect(logoDoTopo()).toHaveAttribute('data-etiqueta-clara');
  });
});

describe('o tema de cada interface (16/10/2026)', () => {
  /** O script do `index.html` como se a aba abrisse este endereço. */
  function scriptNoEndereco(caminho: string) {
    window.history.pushState({}, '', caminho);
    raiz().classList.remove('dark');
    try {
      rodarScriptDoIndex();
      return escuro();
    } finally {
      window.history.pushState({}, '', '/');
    }
  }

  async function prepararEquipe() {
    const repos = criarRepositoriosLocais(localStorage);
    const rita = await repos.usuarios.salvar({ nome: 'Rita Cozinha', contato: '(11) 92222-3333', login: 'rita@equipe.com', perfil: 'cozinha', senha: 'cozinha1' });
    const ze = await repos.usuarios.salvar({ nome: 'Zé Entregador', contato: '(11) 91111-1111', login: 'ze@equipe.com', perfil: 'entregador', senha: 'entrega1' });
    return { repos, rita, ze };
  }

  it('o index.html escolhe a chave pela área do endereço, antes de pintar, e concorda com o app', () => {
    localStorage.setItem(chaveDoTema('entregador'), 'escuro');
    localStorage.setItem(chaveDoTema('adm'), 'claro');
    const casos: [string, boolean][] = [
      ['/entregador', true],
      ['/entregador/', true],
      ['/adm/pedidos', false],
      ['/cozinha', false],
      ['/', false],
      ['/entrar', false],
      ['/meus-pedidos', false],
      ['/administrador', false],
    ];
    for (const [caminho, noEscuro] of casos) {
      expect(scriptNoEndereco(caminho), caminho).toBe(noEscuro);
      aplicarTemaGuardado(caminho);
      expect(escuro(), caminho).toBe(noEscuro);
    }
  });

  it('a escolha antiga (uma chave só) vira a escolha inicial de todas as áreas, uma vez, sem apagar a de quem já escolheu', () => {
    localStorage.setItem(CHAVE_ANTIGA_DO_TEMA, 'escuro');
    // antes de o app abrir, o script já usa a escolha antiga em qualquer área
    expect(scriptNoEndereco('/adm/pedidos')).toBe(true);
    expect(scriptNoEndereco('/cozinha')).toBe(true);
    localStorage.setItem(chaveDoTema('cozinha'), 'claro');

    expect(temaGuardado('adm')).toBe('escuro');
    expect(localStorage.getItem(CHAVE_ANTIGA_DO_TEMA)).toBeNull();
    expect(localStorage.getItem(chaveDoTema('adm'))).toBe('escuro');
    expect(localStorage.getItem(chaveDoTema('entregador'))).toBe('escuro');
    expect(localStorage.getItem(chaveDoTema('cliente'))).toBe('escuro');
    expect(localStorage.getItem(chaveDoTema('cozinha'))).toBe('claro');

    // uma vez só: a troca de uma área depois não é desfeita
    localStorage.setItem(chaveDoTema('adm'), 'claro');
    expect(temaGuardado('adm')).toBe('claro');
    expect(scriptNoEndereco('/adm/pedidos')).toBe(false);
    expect(scriptNoEndereco('/entregador')).toBe(true);
  });

  it('o ADM no claro e o entregador no escuro, e o contrário: a troca de uma interface não muda a outra', async () => {
    const u = userEvent.setup();
    const { repos, ze } = await prepararEquipe();
    localStorage.setItem('encomendas:sessao-adm', '1');
    localStorage.setItem('encomendas:sessao-equipe', ze.id);

    const entregador = renderizarApp('/entregador', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Minhas entregas', level: 1 });
    await u.click(within(screen.getByRole('banner')).getByRole('button', { name: PARA_ESCURO }));
    expect(escuro()).toBe(true);
    expect(localStorage.getItem(chaveDoTema('entregador'))).toBe('escuro');
    expect(localStorage.getItem(chaveDoTema('adm'))).toBeNull();
    entregador.unmount();

    const adm = renderizarApp('/adm/receitas', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Receitas', level: 1 });
    expect(escuro()).toBe(false);
    expect(within(screen.getByRole('banner')).getByRole('button', { name: PARA_ESCURO })).toBeInTheDocument();
    adm.unmount();

    // e o contrário: o ADM no escuro e o entregador no claro
    localStorage.setItem(chaveDoTema('entregador'), 'claro');
    localStorage.setItem(chaveDoTema('adm'), 'escuro');
    const deNovo = renderizarApp('/adm/receitas', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Receitas', level: 1 });
    expect(escuro()).toBe(true);
    deNovo.unmount();
    renderizarApp('/entregador', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Minhas entregas', level: 1 });
    expect(escuro()).toBe(false);
  });

  it('ao ir de uma interface para outra na mesma aba, vale o tema da nova (entrar como ADM leva ao tema do ADM)', async () => {
    const u = userEvent.setup();
    localStorage.setItem(chaveDoTema('cliente'), 'claro');
    localStorage.setItem(chaveDoTema('adm'), 'escuro');
    renderizarApp('/entrar');
    await screen.findByRole('heading', { name: 'Entrar', level: 1 });
    expect(escuro()).toBe(false);
    await entrarComo(u, ACESSO_ADM.email, ACESSO_ADM.senha);
    await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
    expect(escuro()).toBe(true);
  });

  it('a troca feita em outra aba só vale aqui quando é da mesma interface', async () => {
    renderizarApp('/');
    await screen.findByRole('banner');
    const outraAba = (chave: string, valor: string) => {
      localStorage.setItem(chave, valor);
      window.dispatchEvent(new StorageEvent('storage', { key: chave, newValue: valor }));
    };
    outraAba(chaveDoTema('entregador'), 'escuro');
    outraAba(chaveDoTema('adm'), 'escuro');
    expect(escuro()).toBe(false);
    outraAba(chaveDoTema('cliente'), 'escuro');
    await waitFor(() => expect(escuro()).toBe(true));
    expect(within(screen.getByRole('banner')).getByRole('button', { name: PARA_CLARO })).toBeInTheDocument();
  });
});

describe('o tema de cada loja (11/11/2026)', () => {
  function scriptEm(caminho: string) {
    window.history.pushState({}, '', caminho);
    raiz().classList.remove('dark');
    try {
      rodarScriptDoIndex();
      return escuro();
    } finally {
      window.history.pushState({}, '', '/');
    }
  }

  it('o escuro escolhido na vitrine de uma loja não liga o de outra loja (no index.html e no app)', () => {
    localStorage.setItem(MARCA_DO_TEMA_POR_LOJA, '1');
    window.history.pushState({}, '', '/fulano');
    escolherTema('escuro');
    expect(localStorage.getItem('tema:cliente@fulano')).toBe('escuro');
    expect(localStorage.getItem('tema:cliente')).toBeNull();
    window.history.pushState({}, '', '/');
    expect(scriptEm('/fulano')).toBe(true);
    expect(scriptEm('/fulano/sacola')).toBe(true);
    expect(scriptEm('/ciclano')).toBe(false);
    expect(scriptEm('/')).toBe(false);
    expect(scriptEm('/ciclano/adm/pedidos')).toBe(false);
    aplicarTemaGuardado('/ciclano');
    expect(escuro()).toBe(false);
    aplicarTemaGuardado('/fulano');
    expect(escuro()).toBe(true);
  });

  it('o ADM de cada loja também tem o próprio tema', () => {
    localStorage.setItem(MARCA_DO_TEMA_POR_LOJA, '1');
    localStorage.setItem(chaveDoTema('adm', '/fulano/adm'), 'escuro');
    expect(chaveDoTema('adm', '/fulano/adm')).toBe('tema:adm@fulano');
    expect(scriptEm('/fulano/adm/pedidos')).toBe(true);
    expect(scriptEm('/ciclano/adm/pedidos')).toBe(false);
    expect(temaGuardado('adm')).toBe('claro');
  });

  it('a escolha de antes, sem a loja, vale uma vez só: para a primeira loja aberta; as outras começam no claro', () => {
    localStorage.setItem('tema:cliente', 'escuro');
    expect(scriptEm('/fulano')).toBe(true);
    window.history.pushState({}, '', '/fulano');
    expect(temaGuardado('cliente')).toBe('escuro');
    expect(localStorage.getItem('tema:cliente@fulano')).toBe('escuro');
    expect(localStorage.getItem(MARCA_DO_TEMA_POR_LOJA)).toBe('1');
    window.history.pushState({}, '', '/ciclano');
    expect(temaGuardado('cliente')).toBe('claro');
    window.history.pushState({}, '', '/');
    expect(scriptEm('/ciclano')).toBe(false);
    expect(scriptEm('/fulano')).toBe(true);
    // fora de uma loja, a chave de sempre continua valendo
    expect(scriptEm('/')).toBe(true);
  });

  it('as páginas do sistema não são lojas no index.html', () => {
    localStorage.setItem(MARCA_DO_TEMA_POR_LOJA, '1');
    localStorage.setItem('tema:cliente', 'escuro');
    for (const nome of NOMES_DO_SISTEMA.filter((n) => !n.includes('.'))) {
      if (['adm', 'cozinha', 'entregador', 'api', 'assets'].includes(nome)) continue;
      expect(scriptEm(`/${nome}`), nome).toBe(true);
    }
  });
});
