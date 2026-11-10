/**
 * Sem logo próprio (05/11/2026): fora do Regra 3, o logo do Regra 3 nunca aparece. No ADM, o quadro "Importar logo" leva
 * à Identidade visual; para os clientes, a comanda e o entregador, o nome do buffet escrito. O endereço da aba diz em que
 * buffet a tela está (`/fulano/...`, `/buffet-da-bia/...`).
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { acessoLocal, type Acesso, type EstadoDaSessao } from '@/autenticacao/acesso';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { entrarComoCliente } from '../../testes/cliente';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

/** A aba abre no endereço da loja com barra (o app lê o caminho da aba). */
function naAba(caminho: string) {
  window.history.replaceState(null, '', caminho);
}
afterEach(() => window.history.replaceState(null, '', '/'));

/**
 * O ADM já entrado (a sessão guardada, como nos outros testes do ADM): desde 06/11/2026, o ADM aberto sem ter entrado
 * dentro da barra da loja vai para a página de entrar geral, na raiz, sem formulário ali.
 */
const comAdmEntrado = () => localStorage.setItem('encomendas:sessao-adm', '1');

async function comNome(nome = 'Casa da Bia'): Promise<Repositorios> {
  const repos = criarRepositoriosLocais(localStorage);
  await repos.configuracao.salvar({ chavePix: 'pix@buffet.com', whatsapp: '11999990000', nomeOficial: nome });
  return repos;
}

const semLogoDoRegra3 = () => expect(screen.queryAllByRole('img', { name: 'Regra 3' })).toHaveLength(0);
const semLinkDentroDeLink = () => expect(document.querySelectorAll('a a')).toHaveLength(0);

describe('sem logo próprio, fora do Regra 3', () => {
  it('ADM de outro buffet sem logo: o quadro Importar logo no topo, fora do link do início', async () => {
    comAdmEntrado();
    naAba('/fulano/adm/pedidos');
    renderizarApp('/adm/pedidos', { repositorios: await comNome() });
    await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
    const banner = screen.getAllByRole('banner')[0];
    expect(within(banner).getByRole('link', { name: 'Importar logo' })).toHaveAttribute('href', '/adm/configuracoes?aba=identidade-visual');
    semLogoDoRegra3();
    semLinkDentroDeLink();
  });

  it('a prévia e as dicas da Identidade visual', async () => {
    comAdmEntrado();
    naAba('/fulano/adm/configuracoes');
    renderizarApp('/adm/configuracoes?aba=identidade-visual', { repositorios: await comNome() });
    const secao = await screen.findByRole('region', { name: 'Identidade visual da vitrine' });
    await within(secao).findByRole('radio', { name: 'Ocre' });
    const previa = within(secao).getByRole('group', { name: 'Prévia' });
    expect(within(previa).getByRole('link', { name: 'Importar logo' })).toBeInTheDocument();
    expect(
      within(within(secao).getByRole('group', { name: 'Logo para fundo claro' })).getByText(
        'Aparece no modo claro. Sem logo próprio, aparece o nome do buffet. JPG, PNG ou WEBP, até 500 KB.',
      ),
    ).toBeInTheDocument();
    expect(
      within(within(secao).getByRole('group', { name: 'Logo para fundo escuro' })).getByText(
        'Opcional. Aparece no modo escuro. Sem logo próprio, aparece o nome do buffet. JPG, PNG ou WEBP, até 500 KB.',
      ),
    ).toBeInTheDocument();
    semLogoDoRegra3();
    semLinkDentroDeLink();
  });

  it('clientes de outro buffet sem logo: o nome escrito no topo, na capa e no rodapé', async () => {
    naAba('/buffet-da-bia/');
    const repos = await comNome();
    await entrarComoCliente(repos);
    renderizarApp('/', { repositorios: repos });
    const capa = await screen.findByRole('region', { name: 'Capa do buffet' });
    await waitFor(() => expect(within(screen.getAllByRole('banner')[0]).getByText('Casa da Bia')).toBeInTheDocument());
    expect(within(capa).getAllByText('Casa da Bia').length).toBeGreaterThanOrEqual(1);
    const rodape = await screen.findByRole('contentinfo', { name: 'Contatos do buffet' });
    expect(within(rodape).getAllByText('Casa da Bia').length).toBeGreaterThanOrEqual(1);
    semLogoDoRegra3();
    semLinkDentroDeLink();
  });

  it('o administrador deste buffet na vitrine, sem logo: o Importar logo no topo, na capa e no rodapé (09/11/2026)', async () => {
    comAdmEntrado();
    naAba('/buffet-da-bia/');
    renderizarApp('/', { repositorios: await comNome() });
    const capa = await screen.findByRole('region', { name: 'Capa do buffet' });
    const naIdentidade = (onde: HTMLElement) =>
      expect(within(onde).getByRole('link', { name: 'Importar logo' })).toHaveAttribute('href', '/adm/configuracoes?aba=identidade-visual');
    await waitFor(() => naIdentidade(screen.getAllByRole('banner')[0]));
    naIdentidade(capa);
    naIdentidade(await screen.findByRole('contentinfo', { name: 'Contatos do buffet' }));
    // o nome continua escrito na capa
    expect(within(capa).getByRole('heading', { name: 'Casa da Bia', level: 2 })).toBeInTheDocument();
    // a capa sem foto: o "Enviar foto" no banner, que leva à Identidade visual
    expect(within(capa).getByRole('link', { name: 'Enviar foto' })).toHaveAttribute('href', '/adm/configuracoes?aba=identidade-visual');
    semLogoDoRegra3();
    semLinkDentroDeLink();
  });

  it('os clientes na vitrine nunca veem o Importar logo; no Regra 3, nem o administrador', async () => {
    naAba('/buffet-da-bia/');
    const repos = await comNome();
    await entrarComoCliente(repos);
    const loja = renderizarApp('/', { repositorios: repos });
    await screen.findByRole('region', { name: 'Capa do buffet' });
    await screen.findByRole('contentinfo', { name: 'Contatos do buffet' });
    await waitFor(() => expect(within(screen.getAllByRole('banner')[0]).getByText('Casa da Bia')).toBeInTheDocument());
    expect(screen.queryAllByRole('link', { name: 'Importar logo' })).toHaveLength(0);
    expect(screen.queryAllByRole('link', { name: 'Enviar foto' })).toHaveLength(0);
    loja.unmount();

    comAdmEntrado();
    naAba('/regra3/');
    renderizarApp('/', { repositorios: await comNome('Regra 3') });
    await screen.findByRole('region', { name: 'Capa do buffet' });
    await screen.findByRole('contentinfo', { name: 'Contatos do buffet' });
    expect(screen.queryAllByRole('link', { name: 'Importar logo' })).toHaveLength(0);
  });

  it('comanda e entregador de outro buffet: o nome escrito', async () => {
    const u = userEvent.setup();
    comAdmEntrado();
    const repos = await comNome();
    const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    const p = await repos.pedidos.criar({
      contaId: conta.id,
      itens: [{ produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 100, valor: 100 }],
      subtotal: 100,
      total: 100,
      formaDePagamento: 'pix',
      comprovante: COMPROVANTE_DE_TESTE,
      situacaoDoPagamento: 'Confirmado',
      situacaoDaEntrega: 'Em transporte',
      dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
      endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: 'apto 2', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
      entrega: { tipo: 'entrega', data: '2026-12-24', horario: '10:00–12:00' },
    });

    // a comanda (a mesma montagem do teste da comanda do Regra 3)
    naAba(`/fulano/adm/pedidos/${p.id}`);
    const adm = renderizarApp(`/adm/pedidos/${p.id}`, { repositorios: repos });
    await u.click(await screen.findByRole('link', { name: 'Imprimir comanda' }));
    const comanda = await screen.findByRole('article', { name: 'Comanda' });
    expect(within(comanda).getByText('Casa da Bia')).toBeInTheDocument();
    expect(within(comanda).queryAllByRole('img', { name: 'Regra 3' })).toHaveLength(0);
    adm.unmount();

    // o entregador, com o painel sem o buffet
    const joao = await repos.usuarios.salvar({ nome: 'João Entregador', contato: '(11) 91234-5678', login: 'joao@equipe.com', perfil: 'entregador', senha: 'entrega1' });
    await repos.pedidos.atribuirEntrega(p.id, { modalidade: 'entregador', entregadorId: joao.id });
    const semBuffet: Repositorios = { ...repos, entregador: { ...repos.entregador, painel: async (id) => ({ ...(await repos.entregador.painel(id)), buffet: undefined as never }) } };
    naAba('/fulano/entregador');
    renderizarApp('/entregador', { repositorios: semBuffet });
    await u.type(await screen.findByLabelText('E-mail'), 'joao@equipe.com');
    await u.type(screen.getByLabelText('Senha'), 'entrega1');
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    await screen.findByRole('heading', { name: 'Minhas entregas', level: 1 });
    await waitFor(() => expect(within(screen.getAllByRole('banner')[0]).getByText('Casa da Bia')).toBeInTheDocument());
    semLogoDoRegra3();
    semLinkDentroDeLink();
  });

  /** Os links que levam ao início (o logo do topo e do menu): nenhum tem o "Importar logo" dentro. */
  const semImportarNoLinkDoInicio = () => {
    for (const a of document.querySelectorAll('a[title="Início"]')) expect(a.textContent).not.toContain('Importar logo');
    semLinkDentroDeLink();
  };
  const LOGO = `data:image/png;base64,${'A'.repeat(40)}`;

  it('ADM de outro buffet com logo que não carrega: dentro do link do início, nunca o Importar logo', async () => {
    comAdmEntrado();
    const repos = await comNome();
    await repos.identidade.salvar({ conjunto: 'ocre', logo: LOGO });
    naAba('/fulano/adm/pedidos');
    renderizarApp('/adm/pedidos', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
    const imagens = await waitFor(() => {
      const achadas = document.querySelectorAll('a[title="Início"] img[data-logo-do-buffet]');
      expect(achadas.length).toBeGreaterThan(0);
      return achadas;
    });
    for (const img of imagens) fireEvent.error(img);
    await waitFor(() => expect(document.querySelectorAll('a[title="Início"] img[data-logo-do-buffet]')).toHaveLength(0));
    semImportarNoLinkDoInicio();
    semLogoDoRegra3();
  });

  it('ADM de outro buffet no Modo Escuro, só com o logo para fundo escuro: a cópia da impressão nunca é um link', async () => {
    const u = userEvent.setup();
    comAdmEntrado();
    const repos = await comNome();
    await repos.identidade.salvar({ conjunto: 'ocre', logoEscuro: LOGO });
    naAba('/fulano/adm/pedidos');
    const topo = renderizarApp('/adm/pedidos', { repositorios: repos });
    await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
    await u.click(screen.getAllByRole('button', { name: 'Mudar para o modo escuro' })[0]);
    await waitFor(() => expect(document.querySelectorAll('a[title="Início"] img[data-logo-do-buffet]').length).toBeGreaterThan(0));
    semImportarNoLinkDoInicio();
    expect(screen.queryAllByRole('link', { name: 'Importar logo' })).toHaveLength(0);
    semLogoDoRegra3();
    topo.unmount();

    // a prévia da Identidade visual (sem o link do início em volta): a cópia da impressão também não é o link
    naAba('/fulano/adm/configuracoes');
    renderizarApp('/adm/configuracoes?aba=identidade-visual', { repositorios: repos });
    const secao = await screen.findByRole('region', { name: 'Identidade visual da vitrine' });
    const previa = await within(secao).findByRole('group', { name: 'Prévia' });
    await waitFor(() => expect(previa.querySelector('img[data-logo-do-buffet]')).not.toBeNull());
    expect(within(previa).queryAllByRole('link', { name: 'Importar logo' })).toHaveLength(0);
  });

  /** A raiz do endereço principal (entrar geral, 04/11/2026): ninguém dentro (ou o ADM de um buffet, com `adm`). */
  function naRaiz(repositorios: Repositorios, adm: boolean): Acesso {
    const estado: EstadoDaSessao = { adm, equipe: null, cliente: null, raiz: true };
    return { ...acessoLocal(repositorios), imediato: () => ({ adm, esperarEquipe: false, raiz: true }), estado: async () => estado };
  }

  it('na raiz, sem ninguém dentro de um buffet: o entrar geral mostra a palavra ADMINISTRADOR, nada de buffet nenhum', async () => {
    const repos = await comNome();
    renderizarApp('/', { repositorios: repos, acesso: naRaiz(repos, false) });
    expect(await screen.findByText('Acesso dos administradores dos buffets.')).toBeInTheDocument();
    // 06/11/2026: a palavra no lugar do logo, no painel e no alto do cartão
    expect(screen.getAllByText('ADMINISTRADOR').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('img[data-logo-do-buffet], [data-nome-do-buffet]')).toHaveLength(0);
    expect(screen.queryByText('Casa da Bia')).toBeNull();
    expect(screen.queryAllByRole('link', { name: 'Importar logo' })).toHaveLength(0);
  });

  it('na raiz, com o ADM de outro buffet dentro: nunca o logo do Regra 3, e o Importar logo no topo', async () => {
    const repos = await comNome();
    naAba('/adm/pedidos');
    renderizarApp('/adm/pedidos', { repositorios: repos, acesso: naRaiz(repos, true) });
    await screen.findByRole('heading', { name: 'Todos os pedidos', level: 1 });
    expect(within(screen.getAllByRole('banner')[0]).getByRole('link', { name: 'Importar logo' })).toHaveAttribute('href', '/adm/configuracoes?aba=identidade-visual');
    expect(document.querySelectorAll('img[data-logo-do-sistema]')).toHaveLength(0);
    semLinkDentroDeLink();
  });
});

describe('sem logo próprio, fora do Regra 3: o nome escrito também onde o link já tem nome', () => {
  it.each(['/entrar', '/criar-conta', '/recuperar-senha'])('na página %s, o link Início mostra o nome do buffet', async (rota) => {
    naAba(`/fulano${rota}`);
    renderizarApp(rota, { repositorios: await comNome() });
    const links = await screen.findAllByRole('link', { name: 'Início' });
    // o nome fica escrito (escondido só dos leitores de tela, que já ouvem "Início")
    await waitFor(() => { for (const a of links) expect(a).toHaveTextContent('Casa da Bia'); });
    for (const a of links) expect(a.querySelector('[data-nome-do-buffet]')).toHaveAttribute('aria-hidden', 'true');
    semLogoDoRegra3();
  });

  it('a capa da vitrine sem logo: sem o cartão vazio do logo, e o nome uma vez só', async () => {
    naAba('/fulano/');
    renderizarApp('/', { repositorios: await comNome() });
    const capa = await screen.findByRole('region', { name: 'Capa do buffet' });
    expect(within(capa).getByRole('heading', { name: 'Casa da Bia', level: 2 })).toBeInTheDocument();
    // nenhum cartão do logo (o quadro com borda e sombra) sem nada dentro
    expect(capa.querySelector('[data-cartao-do-logo], .shadow-elevado')).toBeNull();
    expect(within(capa).getAllByText('Casa da Bia')).toHaveLength(1);
    const rodape = await screen.findByRole('contentinfo', { name: 'Contatos do buffet' });
    expect(within(rodape).getAllByText('Casa da Bia')).toHaveLength(1);
    semLogoDoRegra3();
  });

  it('a capa da vitrine com logo próprio: o cartão do logo continua', async () => {
    const repos = await comNome();
    await repos.identidade.salvar({ conjunto: 'ocre', logo: `data:image/png;base64,${'A'.repeat(40)}` });
    naAba('/fulano/');
    renderizarApp('/', { repositorios: repos });
    const capa = await screen.findByRole('region', { name: 'Capa do buffet' });
    await waitFor(() => expect(capa.querySelector('[data-cartao-do-logo] img[data-logo-do-buffet]')).not.toBeNull());
  });
});
