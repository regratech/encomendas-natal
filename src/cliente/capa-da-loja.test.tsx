import { QueryClient } from '@tanstack/react-query';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { MENSAGEM_TIPO_DA_CAPA, MENSAGEM_TIPO_DO_LOGO, erroDaCapa, errosDaIdentidade } from '@/dominio/identidade-visual';
import { entrarComoCliente } from '../../testes/cliente';
import { renderizarApp } from '../../testes/renderizar';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

async function loja(identidade: { capa?: string; logo?: string; fraseDaVitrine?: string }, retirada = '', nomeOficial = 'Regra 3') {
  const repos: Repositorios = criarRepositoriosLocais(localStorage);
  await repos.identidade.salvar({ conjunto: 'ocre', ...identidade });
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11999990000', nomeOficial, enderecoRetirada: retirada });
  return renderizarApp('/', { repositorios: repos });
}

describe('capa da vitrine', () => {
  it('logo largo: o cartão vira um retângulo da mesma altura, até 160 px no celular e 200 no computador; quadrado e alto ficam no quadrado', async () => {
    await loja({ capa: PNG, logo: PNG });
    const capa = await screen.findByRole('region', { name: 'Capa do buffet' });
    const cartao = capa.querySelector<HTMLElement>('[data-cartao-do-logo]')!;
    const img = cartao.querySelector('img')!;
    const carregar = (largura: number, altura: number) => {
      Object.defineProperty(img, 'naturalWidth', { configurable: true, value: largura });
      Object.defineProperty(img, 'naturalHeight', { configurable: true, value: altura });
      fireEvent.load(img);
    };
    // antes de carregar, o quadrado de sempre
    expect(cartao).toHaveClass('w-16', 'sm:w-20', 'h-16', 'sm:h-20');
    carregar(600, 100);
    await waitFor(() => expect(cartao).toHaveAttribute('data-cartao-largo'));
    expect(cartao).not.toHaveClass('w-16');
    expect(cartao).toHaveClass('h-16', 'sm:h-20', 'relative', 'z-10');
    expect(cartao.style.getPropertyValue('--largura-no-celular')).toBe('160px');
    expect(cartao.style.getPropertyValue('--largura-no-computador')).toBe('200px');
    // o nome ao lado continua cabendo (quebra a palavra, sem passar da tela)
    expect(within(capa).getByRole('heading')).toHaveClass('break-words');
    carregar(500, 500);
    await waitFor(() => expect(cartao).not.toHaveAttribute('data-cartao-largo'));
    expect(cartao).toHaveClass('w-16', 'sm:w-20');
    carregar(300, 600);
    expect(cartao).not.toHaveAttribute('data-cartao-largo');
  });

  it('o cartão do logo fica por cima do banner (10/11/2026): posicionado, acima da camada do banner, e o logo ocupa a largura de dentro do cartão', async () => {
    await loja({ capa: PNG, logo: PNG });
    const capa = await screen.findByRole('region', { name: 'Capa do buffet' });
    const banner = capa.querySelector('[data-banner]')!;
    const cartao = capa.querySelector('[data-cartao-do-logo]')!;
    // o banner é posicionado (as mídias ficam umas sobre as outras): o cartão precisa estar numa camada acima dele
    expect(banner).toHaveClass('relative');
    expect(banner.className).not.toMatch(/z-/);
    expect(cartao).toHaveClass('relative', 'z-10');
    expect(banner.compareDocumentPosition(cartao) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(cartao.querySelector('img')).toHaveClass('max-w-full', 'max-h-full', 'object-contain');
  });

  it('com foto e frase: mostra a foto da capa, o nome, a frase e as formas de receber (Entrega e Retirada)', async () => {
    await loja({ capa: PNG, logo: PNG, fraseDaVitrine: 'Encomendas de Natal' }, 'Rua A, 1');
    const capa = await screen.findByRole('region', { name: 'Capa do buffet' });
    expect(capa.querySelector('img[src*="/api/capa-do-buffet?v="]')).not.toBeNull();
    expect(capa.querySelector('[data-capa-sem-foto]')).toBeNull();
    expect(within(capa).getByRole('heading', { name: 'Regra 3' })).toBeInTheDocument();
    expect(within(capa).getByText('Encomendas de Natal')).toBeInTheDocument();
    expect(capa.querySelector('img[src*="/api/logo-do-buffet?v="]')).not.toBeNull();
    expect(within(capa).getByText('Entrega')).toBeInTheDocument();
    expect(within(capa).getByText('Retirada')).toBeInTheDocument();
  });

  it('sem retirada configurada, só a Entrega', async () => {
    await loja({ capa: PNG, fraseDaVitrine: 'Encomendas de Natal' });
    const capa = await screen.findByRole('region', { name: 'Capa do buffet' });
    expect(within(capa).getByText('Entrega')).toBeInTheDocument();
    expect(within(capa).queryByText('Retirada')).toBeNull();
  });

  it('sem foto e sem frase: uma faixa de cor do tema, nenhuma imagem de capa e nenhum parágrafo vazio', async () => {
    await loja({});
    const capa = await screen.findByRole('region', { name: 'Capa do buffet' });
    expect(capa.querySelector('[data-capa-sem-foto]')).toHaveClass('bg-primary', 'h-28', 'sm:h-36');
    expect(capa.querySelector('img[src*="capa-do-buffet"]')).toBeNull();
    expect(capa.querySelectorAll('p')).toHaveLength(0);
    expect(within(capa).getByRole('heading', { name: 'Regra 3' })).toBeInTheDocument();
  });

  it('sem logo enviado, o cartão mostra o logo do sistema (como o topo)', async () => {
    await loja({});
    const capa = await screen.findByRole('region', { name: 'Capa do buffet' });
    const logo = capa.querySelector('img[data-logo-do-sistema]');
    expect(logo).not.toBeNull();
    // o logo largo do sistema cabe no quadrado do cartão (a largura máxima do cartão vence a do topo)
    expect(logo).toHaveClass('max-w-full');
    expect(logo).not.toHaveClass('max-w-none');
    expect(capa.querySelector('img[data-logo-do-buffet]')).toBeNull();
  });

  it('sem o nome do buffet em Configurações: no Regra 3, o nome do sistema; na loja com barra, o nome do endereço', async () => {
    const primeira = await loja({}, '', '');
    expect(within(await screen.findByRole('region', { name: 'Capa do buffet' })).getByRole('heading', { name: 'Regra 3' })).toBeInTheDocument();
    primeira.unmount();
    window.history.replaceState(null, '', '/fulano');
    try {
      await loja({}, '', '');
      expect(within(await screen.findByRole('region', { name: 'Capa do buffet' })).getByRole('heading', { name: 'Fulano' })).toBeInTheDocument();
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it('o nome do Pagamento (o do PIX) nunca chega à capa: ela mostra o nome oficial (09/11/2026)', async () => {
    const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const repos = criarRepositoriosLocais(localStorage);
    // o nome oficial vem do servidor na leitura (aqui, guardado como ele mandaria)
    await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11999990000', nomeDoBuffet: 'Buffet Antigo', nomeOficial: 'Buffet Oficial' });
    const u = userEvent.setup();
    const adm = renderizarApp('/adm/configuracoes', { repositorios: repos, consultas });
    await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
    await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    const campo = await screen.findByLabelText('Titular do PIX');
    await waitFor(() => expect(campo).toHaveValue('Buffet Antigo'));
    await u.clear(campo);
    await u.type(campo, 'Buffet Novo');
    await u.click(screen.getByRole('button', { name: 'Salvar pagamento' }));
    await waitFor(async () => expect((await repos.configuracao.obter()).nomeDoBuffet).toBe('Buffet Novo'));
    adm.unmount();
    renderizarApp('/', { repositorios: repos, consultas });
    const capa = await screen.findByRole('region', { name: 'Capa do buffet' });
    expect(await within(capa).findByRole('heading', { name: 'Buffet Oficial' })).toBeInTheDocument();
    expect(screen.queryByText('Buffet Novo')).toBeNull();
  });

  it('a vitrine não tem o botão de calcular a taxa de entrega', async () => {
    await loja({ capa: PNG });
    await screen.findByRole('region', { name: 'Capa do buffet' });
    expect(screen.queryByText(/calcular taxa de entrega/i)).toBeNull();
  });
});

describe('topo da vitrine', () => {
  it('sem login: o link Entrar leva à página de entrar', async () => {
    renderizarApp('/');
    const entrar = await screen.findByRole('link', { name: 'Entrar' });
    expect(entrar).toHaveAttribute('href', '/entrar');
    expect(screen.queryByRole('link', { name: 'Meus pedidos' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sair' })).toBeNull();
  });

  it('com login: o primeiro nome do cliente leva ao perfil', async () => {
    await entrarComoCliente();
    renderizarApp('/');
    const perfil = await screen.findByRole('link', { name: /Clara/ });
    expect(perfil).toHaveAttribute('href', '/perfil');
    expect(screen.queryByRole('link', { name: 'Entrar' })).toBeNull();
  });

  it('a bolinha da sacola mostra a quantidade de itens e o botão leva a /sacola', async () => {
    localStorage.setItem('encomendas:sacola', JSON.stringify([{ produtoId: 'torta-mousse-de-alho-poro', modo: 'unidades', quantidade: 2 }]));
    renderizarApp('/');
    const sacola = await screen.findByRole('link', { name: /Sacola/ });
    expect(sacola).toHaveAttribute('href', '/sacola');
    expect(within(sacola).getByText('2')).toBeInTheDocument();
  });

  it('sacola vazia: sem bolinha', async () => {
    renderizarApp('/');
    const sacola = await screen.findByRole('link', { name: /Sacola/ });
    expect(sacola.querySelector('[data-bolinha-da-sacola]')).toBeNull();
  });

  it('digitar na busca do topo filtra a vitrine', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    await screen.findByText('Beef Wellington');
    await u.type(within(screen.getByRole('banner')).getByRole('searchbox', { name: 'Buscar produto' }), 'wellington');
    await waitFor(() => expect(screen.queryByText('Torta Mousse de Alho Poró')).toBeNull());
    expect(screen.getByText('Beef Wellington')).toBeInTheDocument();
  });

  it('no celular, o ícone da lupa abre o campo de busca', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    await u.click(await screen.findByRole('button', { name: 'Abrir busca' }));
    expect(screen.getByRole('button', { name: 'Fechar busca' })).toBeInTheDocument();
  });

  it('fechar a busca no celular limpa o texto, para não ficar um filtro invisível', async () => {
    const u = userEvent.setup();
    renderizarApp('/');
    await screen.findByText('Beef Wellington');
    await u.click(screen.getByRole('button', { name: 'Abrir busca' }));
    await u.type(screen.getByRole('searchbox', { name: 'Buscar produto' }), 'wellington');
    await waitFor(() => expect(screen.queryByText('Torta Mousse de Alho Poró')).toBeNull());
    await u.click(screen.getByRole('button', { name: 'Fechar busca' }));
    expect(screen.getByRole('searchbox', { name: 'Buscar produto' })).toHaveValue('');
    expect(screen.getByText('Torta Mousse de Alho Poró')).toBeInTheDocument();
  });
});

describe('mensagem de arquivo errado da capa', () => {
  it('não fala em logo', () => {
    expect(MENSAGEM_TIPO_DA_CAPA).toBe('Envie a foto de capa em JPG, PNG ou WEBP.');
    expect(erroDaCapa('image/svg+xml', 10)).toBe(MENSAGEM_TIPO_DA_CAPA);
    expect(errosDaIdentidade({ conjunto: 'ocre', capa: 12 })).toEqual([MENSAGEM_TIPO_DA_CAPA]);
    expect(errosDaIdentidade({ conjunto: 'ocre', logo: 12 })).toEqual([MENSAGEM_TIPO_DO_LOGO]);
  });
});

beforeEach(() => localStorage.clear());
