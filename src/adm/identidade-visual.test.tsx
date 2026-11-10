import { QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { aplicarIdentidadeGuardada, CHAVE_DA_IDENTIDADE_NO_NAVEGADOR, ID_DO_ESTILO_DA_IDENTIDADE } from '@/componentes/identidade-visual';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { CONJUNTOS_DE_CORES, conjuntoDeCores, CORES_FIXAS, hslParaHex, MENSAGEM_TAMANHO_DO_LOGO, MENSAGEM_TIPO_DO_LOGO, TAMANHO_MAXIMO_DO_LOGO } from '@/dominio/identidade-visual';
import { MENSAGEM_TAMANHO_DA_FOTO_DO_BANNER, MENSAGEM_TAMANHO_DO_VIDEO_DO_BANNER, MENSAGEM_TIPO_DA_MIDIA_DO_BANNER, TAMANHO_MAXIMO_DA_FOTO_DO_BANNER, TAMANHO_MAXIMO_DO_VIDEO_DO_BANNER } from '@/dominio/banner-da-vitrine';
import { ORIENTACAO_DA_FOTO_DO_BANNER, ORIENTACAO_DO_LOGO, ORIENTACAO_DO_VIDEO_DO_BANNER } from '@/dominio/orientacao-do-envio';
import { entrarComoCliente } from '../../testes/cliente';
import { renderizarApp } from '../../testes/renderizar';

type Usuario = ReturnType<typeof userEvent.setup>;

/** O `<style>` que pinta o app inteiro: diz qual conjunto está aplicado de verdade. */
const estiloDoApp = () => document.getElementById(ID_DO_ESTILO_DA_IDENTIDADE);
const conjuntoAplicado = () => estiloDoApp()?.dataset.conjunto;

afterEach(() => estiloDoApp()?.remove());

async function abrir(repos: Repositorios = criarRepositoriosLocais(localStorage), u: Usuario = userEvent.setup(), parte = 'Identidade visual') {
  renderizarApp('/adm/configuracoes?aba=identidade-visual', { repositorios: repos });
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  const secao = await screen.findByRole('region', { name: parte });
  await within(secao).findByRole('radio', { name: 'Ocre' });
  const previa = within(secao).getByRole('group', { name: 'Prévia' });
  return { u, repos, secao, previa };
}

const png = (nome = 'logo.png', bytes = 200) => new File([new Uint8Array(bytes)], nome, { type: 'image/png' });
/** Os dois campos de logo (16/10/2026): o logo para fundo claro (o de sempre) e o logo para fundo escuro. */
const claro = (secao: HTMLElement) => within(within(secao).getByRole('group', { name: 'Logo para fundo claro' }));
const escuro = (secao: HTMLElement) => within(within(secao).getByRole('group', { name: 'Logo para fundo escuro' }));
const logoDoTopo = () => screen.getByRole('banner').querySelector('img')!;

describe('Configurações › Identidade visual: conjuntos de cores', () => {
  it('mostra os conjuntos da lista, com o Ocre marcado, e a prévia com topo, logo, botões, selo, link e cartão', async () => {
    const { secao, previa } = await abrir();
    expect(within(secao).getByRole('heading', { name: 'Identidade visual' })).toBeInTheDocument();
    const opcoes = within(within(secao).getByRole('group', { name: 'Conjunto de cores' })).getAllByRole('radio');
    expect(opcoes.map((o) => o.closest('label')!.textContent)).toEqual(CONJUNTOS_DE_CORES.map((c) => c.nome));
    expect(within(secao).getByRole('radio', { name: 'Ocre' })).toBeChecked();

    expect(within(previa).getByRole('img', { name: 'Regra 3' })).toBeInTheDocument();
    expect(within(previa).getByRole('button', { name: 'Botão principal' })).toHaveClass('bg-primary', 'text-primary-foreground', 'hover:bg-primary-forte');
    expect(within(previa).getByRole('button', { name: 'Botão secundário' })).toHaveClass('border', 'bg-card');
    expect(within(previa).getByRole('button', { name: 'Desativado' })).toBeDisabled();
    expect(within(previa).getByText('Selo de exemplo')).toHaveClass('bg-accent', 'text-accent-foreground');
    expect(within(previa).getByRole('link', { name: 'Link de exemplo' })).toHaveClass('text-primary-forte');
    expect(within(previa).getByText('Exemplo de cartão').closest('.cartao')).not.toBeNull();
    // nada mudou ainda: não há o que salvar
    expect(within(secao).getByRole('button', { name: 'Salvar identidade visual' })).toBeDisabled();
    expect(within(secao).getByText('As telas já usam este conjunto e este logo.')).toBeInTheDocument();
  });

  it('escolher um conjunto muda só a prévia; o app e o que está guardado continuam como estavam', async () => {
    const { u, repos, secao, previa } = await abrir();
    await waitFor(() => expect(conjuntoAplicado()).toBe('ocre'));
    await u.click(within(secao).getByRole('radio', { name: 'Vinho' }));

    const vinho = conjuntoDeCores('vinho');
    expect(previa).toHaveAttribute('data-previa-da-identidade', 'vinho');
    // as cores do Vinho valem só dentro da caixa da prévia
    const css = previa.querySelector('style')!.textContent!;
    expect(css).toContain(`[data-previa-da-identidade]{--destaque:${vinho.claro.destaque};`);
    expect(css).toContain(`--sobre-destaque:${vinho.escuro.sobreDestaque}`);
    expect(css).not.toContain(':root');
    expect(within(secao).getByText('A prévia mostra a escolha. As telas só mudam ao salvar.')).toBeInTheDocument();

    expect(conjuntoAplicado()).toBe('ocre');
    expect(estiloDoApp()!.textContent).toContain(`--destaque:${conjuntoDeCores('ocre').claro.destaque}`);
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'ocre' });
  });

  it('salvar aplica o conjunto no app inteiro, guarda no sistema e continua valendo ao abrir de novo', async () => {
    const { u, repos, secao } = await abrir();
    await u.click(within(secao).getByRole('radio', { name: 'Azul petróleo' }));
    await u.click(within(secao).getByRole('button', { name: 'Salvar identidade visual' }));

    expect(await within(secao).findByText('Salvo')).toBeInTheDocument();
    const azul = conjuntoDeCores('azul-petroleo');
    await waitFor(() => expect(conjuntoAplicado()).toBe('azul-petroleo'));
    expect(estiloDoApp()!.textContent).toContain(`:root:root{--destaque:${azul.claro.destaque};--destaque-forte:${azul.claro.destaqueForte};--destaque-suave:${azul.claro.destaqueSuave};--sobre-destaque:${azul.claro.sobreDestaque}}`);
    expect(estiloDoApp()!.textContent).toContain(`:root:root.dark{--destaque:${azul.escuro.destaque};`);
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'azul-petroleo' });
    expect(within(secao).getByRole('button', { name: 'Salvar identidade visual' })).toBeDisabled();

    // abrir de novo (outra aba, outro dia): antes de qualquer tela, as cores vistas por último já entram
    cleanup();
    estiloDoApp()!.remove();
    expect(JSON.parse(localStorage.getItem(CHAVE_DA_IDENTIDADE_NO_NAVEGADOR)!)).toEqual({ conjunto: 'azul-petroleo' });
    aplicarIdentidadeGuardada();
    expect(conjuntoAplicado()).toBe('azul-petroleo');

    // e a loja do cliente usa o mesmo conjunto, lido do sistema (uma identidade só, 10/11/2026)
    estiloDoApp()!.remove();
    localStorage.removeItem(CHAVE_DA_IDENTIDADE_NO_NAVEGADOR);
    renderizarApp('/', { repositorios: repos });
    await waitFor(() => expect(conjuntoAplicado()).toBe('azul-petroleo'));
  });

  it('quando outro aparelho salva outro conjunto, as cores trocam sozinhas na próxima leitura', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderizarApp('/', { repositorios: repos, consultas });
    await waitFor(() => expect(conjuntoAplicado()).toBe('ocre'));
    await repos.identidade.salvar({ conjunto: 'preto-e-cinza' });
    expect(conjuntoAplicado()).toBe('ocre');
    // é o que a pergunta de versão ao servidor faz quando algo muda (AtualizacaoAoVivo): relê todas as consultas
    await consultas.invalidateQueries();
    await waitFor(() => expect(conjuntoAplicado()).toBe('preto-e-cinza'));
  });
});

describe('Configurações › uma identidade visual só (10/11/2026)', () => {
  it('a parte em grupos com título e uma frase (Logos, Cores, Prévia, Banner, Vitrine) e um Salvar só, no rodapé', async () => {
    const { secao } = await abrir();
    const grupos = within(secao).getAllByRole('heading', { level: 3 });
    expect(grupos.map((h) => h.textContent)).toEqual(['Logos', 'Cores', 'Prévia', 'Banner', 'Vitrine']);
    for (const h of grupos) expect(h.closest('[data-grupo-da-secao]')!.querySelector('p')!.textContent).not.toBe('');
    expect(within(secao).getAllByRole('button', { name: /^salvar/i }).map((b) => b.textContent)).toEqual(['Salvar identidade visual']);
    // as escolhas do banner com o nome à vista
    const banner = within(within(secao).getByRole('group', { name: 'Banner' }));
    expect(banner.getByText('Tipo do banner')).toBeInTheDocument();
  });

  it('uma parte só, sem a identidade do sistema; o conjunto salvo vale no ADM e na loja', async () => {
    const { u, repos, secao } = await abrir();
    expect(screen.queryByRole('region', { name: /identidade visual do sistema/i })).toBeNull();
    expect(screen.queryByRole('region', { name: /identidade visual da vitrine/i })).toBeNull();
    await waitFor(() => expect(conjuntoAplicado()).toBe('ocre'));
    await u.click(within(secao).getByRole('radio', { name: 'Vinho' }));
    await u.click(within(secao).getByRole('button', { name: 'Salvar identidade visual' }));
    expect(await within(secao).findByText('Salvo')).toBeInTheDocument();
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'vinho' });
    // o ADM troca junto
    await waitFor(() => expect(conjuntoAplicado()).toBe('vinho'));
    cleanup();
    estiloDoApp()?.remove();
    renderizarApp('/', { repositorios: repos });
    await waitFor(() => expect(conjuntoAplicado()).toBe('vinho'));
  });
});

describe('Configurações › Identidade visual: logo do buffet', () => {
  it('sem logo próprio, o topo e a prévia mostram o logo do sistema', async () => {
    const { secao, previa } = await abrir();
    expect(logoDoTopo()).toHaveAttribute('src', '/logo-regra3-escuro.png');
    expect(within(previa).getByRole('img', { name: 'Regra 3' })).toBeInTheDocument();
    expect(claro(secao).getByText('Aparece no modo claro. Sem logo próprio, aparece o logo do sistema.')).toBeInTheDocument();
    expect(claro(secao).queryByRole('button', { name: 'Remover logo' })).toBeNull();
  });

  it('enviar um logo mostra na prévia sem trocar o topo; salvar troca no topo da administração, da loja e nas telas de acesso', async () => {
    const { u, repos, secao, previa } = await abrir();
    await u.upload(claro(secao).getByLabelText('Enviar logo'), png());

    const naPrevia = await within(previa).findByRole('img', { name: 'Logo do buffet' });
    expect(naPrevia.getAttribute('src')).toMatch(/^data:image\/png;base64,/);
    expect(logoDoTopo()).toHaveAttribute('src', '/logo-regra3-escuro.png');
    expect((await repos.identidade.obter()).logo).toBeUndefined();

    await u.click(within(secao).getByRole('button', { name: 'Salvar identidade visual' }));
    expect(await within(secao).findByText('Salvo')).toBeInTheDocument();
    const guardada = await repos.identidade.obter();
    expect(guardada).toEqual({ conjunto: 'ocre', logo: { tipo: 'image/png', versao: expect.any(String) as string } });
    const endereco = `/api/logo-do-buffet?v=${guardada.logo!.versao}`;
    await waitFor(() => expect(logoDoTopo()).toHaveAttribute('src', endereco));
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Logo do buffet' })).toHaveAttribute('href', '/adm/pedidos');
    expect(claro(secao).getByLabelText('Trocar logo')).toBeInTheDocument();

    // loja do cliente
    cleanup();
    renderizarApp('/', { repositorios: repos });
    await waitFor(() => expect(logoDoTopo()).toHaveAttribute('src', endereco));
    // tela de acesso do cliente: no topo e acima do cartão
    cleanup();
    renderizarApp('/entrar', { repositorios: repos });
    await waitFor(() => expect(document.querySelectorAll(`img[data-logo-do-buffet][src="${endereco}"]`)).toHaveLength(2));
    // tela de acesso da administração (sem sessão)
    cleanup();
    localStorage.removeItem('encomendas:sessao-adm');
    renderizarApp('/adm', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Entrar', level: 1 });
    await waitFor(() => expect(document.querySelectorAll(`img[data-logo-do-buffet][src="${endereco}"]`)).toHaveLength(2));
  });

  it('remover o logo e salvar volta ao logo do sistema', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.identidade.salvar({ conjunto: 'ocre', logo: `data:image/png;base64,${'A'.repeat(40)}` });
    const { u, secao, previa } = await abrir(repos);
    await waitFor(() => expect(logoDoTopo()).toHaveAttribute('data-logo-do-buffet'));

    await u.click(claro(secao).getByRole('button', { name: 'Remover logo' }));
    expect(within(previa).getByRole('img', { name: 'Regra 3' })).toBeInTheDocument();
    expect(logoDoTopo()).toHaveAttribute('data-logo-do-buffet'); // o topo só muda ao salvar
    await u.click(within(secao).getByRole('button', { name: 'Salvar identidade visual' }));

    await waitFor(() => expect(logoDoTopo()).toHaveAttribute('src', '/logo-regra3-escuro.png'));
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'ocre' });
    expect(localStorage.getItem('encomendas:logo-do-buffet')).toBeNull();
    expect(claro(secao).getByLabelText('Enviar logo')).toBeInTheDocument();
  });

  it('desistir de um logo recém-escolhido (sem logo guardado) não deixa nada para salvar', async () => {
    const { u, secao, previa } = await abrir();
    await u.upload(claro(secao).getByLabelText('Enviar logo'), png());
    await within(previa).findByRole('img', { name: 'Logo do buffet' });
    await u.click(claro(secao).getByRole('button', { name: 'Remover logo' }));
    expect(within(previa).getByRole('img', { name: 'Regra 3' })).toBeInTheDocument();
    expect(within(secao).getByRole('button', { name: 'Salvar identidade visual' })).toBeDisabled();
  });

  it('recusa arquivo que não é JPG, PNG ou WEBP (SVG, PDF) e arquivo acima de 500 KB, com a mensagem; nada muda', async () => {
    // sem o filtro do próprio campo, para provar que a tela também confere
    const u = userEvent.setup({ applyAccept: false });
    const { repos, secao, previa } = await abrir(undefined, u);
    const campo = claro(secao).getByLabelText('Enviar logo');
    expect(campo).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');

    await u.upload(campo, new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'logo.svg', { type: 'image/svg+xml' }));
    expect(await within(secao).findByRole('alert')).toHaveTextContent(MENSAGEM_TIPO_DO_LOGO);
    await u.upload(campo, new File(['%PDF'], 'logo.pdf', { type: 'application/pdf' }));
    expect(within(secao).getByRole('alert')).toHaveTextContent('Envie o logo em JPG, PNG ou WEBP.');
    await u.upload(campo, png('grande.png', TAMANHO_MAXIMO_DO_LOGO + 1));
    await waitFor(() => expect(within(secao).getByRole('alert')).toHaveTextContent(MENSAGEM_TAMANHO_DO_LOGO));
    expect(within(secao).getByRole('alert')).toHaveTextContent('O logo pode ter no máximo 500 KB.');

    expect(within(previa).getByRole('img', { name: 'Regra 3' })).toBeInTheDocument();
    expect(within(secao).getByRole('button', { name: 'Salvar identidade visual' })).toBeDisabled();
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'ocre' });

    // um arquivo no limite passa, e a mensagem some
    await u.upload(campo, png('no-limite.png', TAMANHO_MAXIMO_DO_LOGO));
    await within(previa).findByRole('img', { name: 'Logo do buffet' });
    expect(within(secao).queryByRole('alert')).toBeNull();
  });

  it('se o arquivo do logo não carregar, aparece o logo do sistema', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.identidade.salvar({ conjunto: 'ocre', logo: `data:image/png;base64,${'A'.repeat(40)}` });
    await entrarComoCliente(repos); // a loja só abre com a conta do cliente (26/10/2026)
    renderizarApp('/', { repositorios: repos });
    await waitFor(() => expect(logoDoTopo()).toHaveAttribute('data-logo-do-buffet'));
    fireEvent.error(logoDoTopo());
    expect(logoDoTopo()).toHaveAttribute('src', '/logo-regra3-escuro.png');
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Regra 3' })).toBeInTheDocument();
  });
});

describe('Configurações › Identidade visual: os dois logos (fundo claro e fundo escuro)', () => {
  it('mostra os dois campos, cada um com a dica de quando aparece e a prévia sobre a cor do seu fundo', async () => {
    const { secao } = await abrir();
    const grupoClaro = within(secao).getByRole('group', { name: 'Logo para fundo claro' });
    const grupoEscuro = within(secao).getByRole('group', { name: 'Logo para fundo escuro' });
    expect(within(grupoClaro).getByText('Logo para fundo claro')).toBeInTheDocument();
    expect(within(grupoEscuro).getByText('Logo para fundo escuro')).toBeInTheDocument();
    expect(within(grupoEscuro).getByText('Opcional. Aparece no modo escuro. Sem ele, aparece o logo do sistema.')).toBeInTheDocument();
    // as prévias ficam sobre a folha de cada tema, qualquer que seja o tema da tela
    expect(grupoClaro.querySelector('[data-previa-do-logo="claro"]')).toHaveStyle({ backgroundColor: hslParaHex(CORES_FIXAS.claro.folha) });
    expect(grupoEscuro.querySelector('[data-previa-do-logo="escuro"]')).toHaveStyle({ backgroundColor: hslParaHex(CORES_FIXAS.escuro.folha) });
    // sem logo próprio: o logo do sistema na versão de cada fundo
    expect(within(grupoClaro).getByRole('img', { name: 'Regra 3' })).toHaveAttribute('src', '/logo-regra3-escuro.png');
    expect(within(grupoEscuro).getByRole('img', { name: 'Regra 3' })).toHaveAttribute('src', '/logo-regra3-claro.png');
    expect(escuro(secao).getByLabelText('Enviar logo')).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');
  });

  it('só com o logo de fundo claro, a prévia do fundo escuro mostra ele na etiqueta clara (o que o Modo Escuro vai usar)', async () => {
    const { u, secao } = await abrir();
    await u.upload(claro(secao).getByLabelText('Enviar logo'), png());
    const noEscuro = await escuro(secao).findByRole('img', { name: 'Logo do buffet' });
    expect(noEscuro).toHaveAttribute('data-etiqueta-clara');
    expect(escuro(secao).getByText('Opcional. Aparece no modo escuro. Sem ele, o modo escuro usa o logo para fundo claro sobre uma etiqueta clara.')).toBeInTheDocument();
    expect(escuro(secao).queryByRole('button', { name: 'Remover logo' })).toBeNull();
  });

  it('enviar o logo de fundo escuro e salvar: o de fundo claro fica como estava; no Modo Escuro, o topo usa o novo', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const antes = await repos.identidade.salvar({ conjunto: 'ocre', logo: `data:image/png;base64,${'A'.repeat(40)}` });
    const { u, secao } = await abrir(repos);
    await u.upload(escuro(secao).getByLabelText('Enviar logo'), png('escuro.png'));
    const naPrevia = await escuro(secao).findByRole('img', { name: 'Logo do buffet' });
    expect(naPrevia.getAttribute('src')).toMatch(/^data:image\/png;base64,/);
    expect(naPrevia).not.toHaveAttribute('data-etiqueta-clara');
    expect(escuro(secao).getByText('Aparece no modo escuro.')).toBeInTheDocument();

    await u.click(within(secao).getByRole('button', { name: 'Salvar identidade visual' }));
    expect(await within(secao).findByText('Salvo')).toBeInTheDocument();
    const guardada = await repos.identidade.obter();
    expect(guardada).toEqual({ conjunto: 'ocre', logo: antes.logo, logoEscuro: { tipo: 'image/png', versao: expect.any(String) as string } });
    expect(escuro(secao).getByLabelText('Trocar logo')).toBeInTheDocument();

    await waitFor(() => expect(logoDoTopo()).toHaveAttribute('src', `/api/logo-do-buffet?v=${antes.logo!.versao}`));
    await u.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Mudar para o modo escuro' }));
    expect(logoDoTopo()).toHaveAttribute('src', `/api/logo-escuro-do-buffet?v=${guardada.logoEscuro!.versao}`);
  });

  it('remover o logo de fundo escuro e salvar apaga só ele', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const antes = await repos.identidade.salvar({ conjunto: 'ocre', logo: `data:image/png;base64,${'A'.repeat(40)}`, logoEscuro: `data:image/png;base64,${'B'.repeat(40)}` });
    const { u, secao } = await abrir(repos);
    await u.click(escuro(secao).getByRole('button', { name: 'Remover logo' }));
    expect(escuro(secao).getByRole('img', { name: 'Logo do buffet' })).toHaveAttribute('data-etiqueta-clara');
    await u.click(within(secao).getByRole('button', { name: 'Salvar identidade visual' }));
    await within(secao).findByText('Salvo');
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'ocre', logo: antes.logo });
    expect(localStorage.getItem('encomendas:logo-escuro-do-buffet')).toBeNull();
    expect(localStorage.getItem('encomendas:logo-do-buffet')).not.toBeNull();
  });

  it('o logo de fundo escuro tem as mesmas regras do arquivo, com a mensagem no próprio campo', async () => {
    const u = userEvent.setup({ applyAccept: false });
    const { secao } = await abrir(undefined, u);
    await u.upload(escuro(secao).getByLabelText('Enviar logo'), new File(['%PDF'], 'logo.pdf', { type: 'application/pdf' }));
    expect(await escuro(secao).findByRole('alert')).toHaveTextContent(MENSAGEM_TIPO_DO_LOGO);
    expect(claro(secao).queryByRole('alert')).toBeNull();
    await u.upload(escuro(secao).getByLabelText('Enviar logo'), png('grande.png', TAMANHO_MAXIMO_DO_LOGO + 1));
    await waitFor(() => expect(escuro(secao).getByRole('alert')).toHaveTextContent(MENSAGEM_TAMANHO_DO_LOGO));
    expect(within(secao).getByRole('button', { name: 'Salvar identidade visual' })).toBeDisabled();
  });
});

describe('Configurações › Identidade visual: banner e frase da vitrine (10/11/2026)', () => {
  const campoDoBanner = (secao: HTMLElement) => within(within(secao).getByRole('group', { name: 'Banner' }));
  const miniaturas = (secao: HTMLElement) => within(secao).getByRole('group', { name: 'Banner' }).querySelectorAll('[data-miniatura-do-banner]');
  const mp4 = (bytes = 200) => new File([new Uint8Array(bytes)], 'video.mp4', { type: 'video/mp4' });

  it('estático: enviar uma foto e escrever a frase só valem ao salvar; salvar grava os dois; tirar a mídia e salvar deixa sem banner', async () => {
    const { u, repos, secao } = await abrir();
    expect(campoDoBanner(secao).getByRole('radio', { name: 'Estático' })).toBeChecked();
    expect(campoDoBanner(secao).queryByRole('radio', { name: 'Automática' })).toBeNull();
    await u.upload(campoDoBanner(secao).getByLabelText('Adicionar mídia'), png('capa.png'));
    await waitFor(() => expect(miniaturas(secao)).toHaveLength(1));
    // no estático cabe uma: o botão some
    expect(campoDoBanner(secao).queryByText('Adicionar mídia')).toBeNull();
    await u.type(within(secao).getByLabelText('Frase da vitrine'), 'Encomendas de Natal');
    expect(await repos.identidade.obter()).toEqual({ conjunto: 'ocre' });

    await u.click(within(secao).getByRole('button', { name: 'Salvar identidade visual' }));
    await waitFor(async () => expect((await repos.identidade.obter()).fraseDaVitrine).toBe('Encomendas de Natal'));
    expect((await repos.identidade.obter()).banner).toEqual({ modo: 'estatico', passagem: 'automatica', midias: [{ id: expect.any(String) as string, tipo: 'image/png' }] });

    await u.click(campoDoBanner(secao).getByRole('button', { name: 'Remover mídia' }));
    await u.click(within(secao).getByRole('button', { name: 'Salvar identidade visual' }));
    await waitFor(async () => expect((await repos.identidade.obter()).banner?.midias).toEqual([]));
    expect((await repos.identidade.obter()).fraseDaVitrine).toBe('Encomendas de Natal');
  });

  it('o buffet de antes, com a foto de capa: ela aparece como banner estático e continua guardada ao salvar outra coisa', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.identidade.salvar({ conjunto: 'ocre', capa: `data:image/png;base64,${'A'.repeat(40)}` });
    const { u, secao } = await abrir(repos);
    expect(miniaturas(secao)).toHaveLength(1);
    expect(miniaturas(secao)[0].querySelector('img')!.getAttribute('src')).toMatch(/\/api\/capa-do-buffet\?v=/);
    await u.type(within(secao).getByLabelText('Frase da vitrine'), 'Natal');
    await u.click(within(secao).getByRole('button', { name: 'Salvar identidade visual' }));
    await waitFor(async () => expect((await repos.identidade.obter()).fraseDaVitrine).toBe('Natal'));
    expect((await repos.identidade.obter()).capa).toBeDefined();
    expect((await repos.identidade.obter()).banner).toBeUndefined();
  });

  it('carrossel: até 3 mídias, fotos ou vídeos, com a passagem automática ou manual; voltar ao estático fica com a primeira', async () => {
    const { u, repos, secao } = await abrir();
    await u.click(campoDoBanner(secao).getByRole('radio', { name: 'Carrossel' }));
    expect(campoDoBanner(secao).getByRole('radio', { name: 'Automática' })).toBeChecked();
    expect(campoDoBanner(secao).getByText('Até 3 mídias. Foto ou vídeo.')).toBeInTheDocument();
    await u.click(campoDoBanner(secao).getByRole('radio', { name: 'Manual' }));
    await u.upload(campoDoBanner(secao).getByLabelText('Adicionar mídia'), png('a.png'));
    await u.upload(campoDoBanner(secao).getByLabelText('Adicionar mídia'), mp4());
    await u.upload(campoDoBanner(secao).getByLabelText('Adicionar mídia'), png('c.png'));
    await waitFor(() => expect(miniaturas(secao)).toHaveLength(3));
    expect(miniaturas(secao)[1].querySelector('video')).not.toBeNull();
    expect(campoDoBanner(secao).queryByText('Adicionar mídia')).toBeNull();

    await u.click(within(secao).getByRole('button', { name: 'Salvar identidade visual' }));
    await waitFor(async () => expect((await repos.identidade.obter()).banner?.midias.map((m) => m.tipo)).toEqual(['image/png', 'video/mp4', 'image/png']));
    expect((await repos.identidade.obter()).banner).toMatchObject({ modo: 'carrossel', passagem: 'manual' });

    await u.click(campoDoBanner(secao).getByRole('radio', { name: 'Estático' }));
    expect(miniaturas(secao)).toHaveLength(1);
  });

  it('antes de escolher o arquivo, cada lugar de envio diz o tamanho recomendado e os formatos (10/11/2026)', async () => {
    const { secao } = await abrir();
    for (const nome of ['Logo para fundo claro', 'Logo para fundo escuro']) {
      const grupo = within(secao).getByRole('group', { name: nome });
      expect(within(grupo).getByText(ORIENTACAO_DO_LOGO)).toHaveAttribute('data-orientacao-do-envio');
    }
    expect(campoDoBanner(secao).getByText(ORIENTACAO_DA_FOTO_DO_BANNER)).toHaveAttribute('data-orientacao-do-envio');
    expect(campoDoBanner(secao).getByText(ORIENTACAO_DO_VIDEO_DO_BANNER)).toHaveAttribute('data-orientacao-do-envio');
  });

  it('foto até 1 MB, vídeo até 15 MB, só foto ou vídeo, com a mensagem; a frase para em 140 caracteres', async () => {
    const u = userEvent.setup({ applyAccept: false });
    const { secao } = await abrir(undefined, u);
    const campo = campoDoBanner(secao).getByLabelText('Adicionar mídia');
    expect(campo).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp,video/mp4,video/webm');
    await u.upload(campo, new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'capa.svg', { type: 'image/svg+xml' }));
    expect(await within(secao).findByRole('alert')).toHaveTextContent(MENSAGEM_TIPO_DA_MIDIA_DO_BANNER);
    await u.upload(campo, png('grande.png', TAMANHO_MAXIMO_DA_FOTO_DO_BANNER + 1));
    await waitFor(() => expect(within(secao).getByRole('alert')).toHaveTextContent(MENSAGEM_TAMANHO_DA_FOTO_DO_BANNER));
    await u.upload(campo, mp4(TAMANHO_MAXIMO_DO_VIDEO_DO_BANNER + 1));
    await waitFor(() => expect(within(secao).getByRole('alert')).toHaveTextContent(MENSAGEM_TAMANHO_DO_VIDEO_DO_BANNER));
    // 600 KB passa (o logo, não)
    await u.upload(campo, png('media.png', 600 * 1024));
    await waitFor(() => expect(miniaturas(secao)).toHaveLength(1));
    expect(within(secao).queryByRole('alert')).toBeNull();

    expect(within(secao).getByLabelText('Frase da vitrine')).toHaveAttribute('maxlength', '140');
  });
});
