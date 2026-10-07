import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM } from '@/dados/semente/acesso-adm';
import { criarRepositoriosLocais, ErroDeAcesso } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

async function entrarNoAdm(u: ReturnType<typeof userEvent.setup>) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('ADM: embalagens', () => {
  it('a lista começa com "Embalagem da planilha"', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/embalagens');
    await entrarNoAdm(u);
    expect(await screen.findByText('Embalagem da planilha')).toBeInTheDocument();
  });

  it('a "Unidade" guardada em embalagens antigas não aparece na lista nem no formulário', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await repos.embalagens.salvar({ id: 'caixa', nome: 'Caixa', custo: 3, unidade: 'pacote' });
    renderizarApp('/adm/embalagens', { repositorios: repos });
    await entrarNoAdm(u);
    expect(await screen.findByText('Caixa')).toBeInTheDocument();
    expect(screen.queryByText('pacote')).toBeNull();
    expect(screen.queryByText('unidade')).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Editar Caixa' }));
    expect(within(await screen.findByRole('dialog')).queryByLabelText('Unidade')).toBeNull();
  });

  it('cadastrar "Caixa kraft" a R$ 12 aparece na lista', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/embalagens', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: '+ Cadastrar nova embalagem' }));
    const janela = await screen.findByRole('dialog');
    await u.type(within(janela).getByLabelText('Nome'), 'Caixa kraft');
    await u.type(within(janela).getByLabelText('Custo (R$)'), '12,50');
    await u.type(within(janela).getByLabelText('Descrição (opcional)'), 'Com alça');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Caixa kraft')).toBeInTheDocument();
    expect(screen.getByText('R$ 12,50')).toBeInTheDocument();
    expect(screen.getByText('Com alça')).toBeInTheDocument();
    expect((await repos.embalagens.listar()).find((e) => e.nome === 'Caixa kraft')?.custo).toBe(12.5);
  });

  it('exige nome e custo válido e não grava', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/embalagens', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: '+ Cadastrar nova embalagem' }));
    const janela = await screen.findByRole('dialog');
    expect(within(janela).queryByLabelText('Unidade')).toBeNull();
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByText('Informe o nome')).toBeInTheDocument();
    expect(within(janela).getByText(/Informe o custo/)).toBeInTheDocument();
    expect(await repos.embalagens.listar()).toHaveLength(1);
  });

  it('cadastrar "Caixa kraft" a R$ 12 marcando a torta de alho poró passa a torta para a caixa (+ R$ 2,00)', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/embalagens', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: '+ Cadastrar nova embalagem' }));
    const janela = await screen.findByRole('dialog');
    const usar = await within(janela).findByRole('group', { name: 'Usar nos produtos' });
    // nova embalagem: todos os produtos aparecem, nenhum marcado
    expect(within(usar).getAllByRole('checkbox')).toHaveLength(14);
    expect(within(usar).queryAllByRole('checkbox', { checked: true })).toHaveLength(0);
    await u.type(within(janela).getByLabelText('Nome'), 'Caixa kraft');
    await u.type(within(janela).getByLabelText('Custo (R$)'), '12');
    await u.click(within(usar).getByRole('checkbox', { name: 'Torta Mousse de Alho Poró' }));
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const caixa = (await repos.embalagens.listar()).find((e) => e.nome === 'Caixa kraft')!;
    const produtos = await repos.produtos.listar();
    expect(produtos.find((p) => p.id === 'torta-mousse-de-alho-poro')?.embalagemId).toBe(caixa.id);
    expect(produtos.find((p) => p.id === 'torta-mousse-de-alho-poro')?.custo).toBe(30.88); // o custo guardado não muda
    expect(produtos.filter((p) => p.embalagemId === caixa.id)).toHaveLength(1);
    await u.click(screen.getByRole('link', { name: 'Produtos' }));
    const linha = await screen.findByRole('button', { name: /Torta Mousse de Alho Poró/ });
    expect(linha.textContent!.replace(/ /g, ' ')).toContain('Venda R$ 166,40'); // 164,40 com a da planilha (R$ 10) → + 2
  });

  it('editar uma embalagem mostra marcados os produtos que a usam; desmarcar deixa o produto sem embalagem', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/embalagens', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Editar Embalagem da planilha' }));
    const janela = await screen.findByRole('dialog');
    const usar = await within(janela).findByRole('group', { name: 'Usar nos produtos' });
    expect(within(usar).getAllByRole('checkbox', { checked: true })).toHaveLength(14);
    expect(within(usar).getByRole('group', { name: 'Tortas' })).toBeInTheDocument();
    await u.click(within(usar).getByRole('checkbox', { name: 'Torta Mousse de Alho Poró' }));
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === 'torta-mousse-de-alho-poro')?.embalagemId).toBe(''));
    expect((await repos.produtos.listar()).filter((p) => p.embalagemId === 'embalagem-da-planilha')).toHaveLength(13);
  });

  it('editar o custo da embalagem da planilha para 11 muda o produto de alho poró para R$ 165,40', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/embalagens', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Editar Embalagem da planilha' }));
    const janela = await screen.findByRole('dialog');
    const custo = within(janela).getByLabelText('Custo (R$)');
    await u.clear(custo);
    await u.type(custo, '11');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await u.click(screen.getByRole('link', { name: 'Produtos' }));
    const linha = await screen.findByRole('button', { name: /Torta Mousse de Alho Poró/ });
    expect(linha.textContent!.replace(/ /g, ' ')).toContain('Venda R$ 165,40');
  });

  it('cadastrar com tamanho e imagem grava (imagem em chave própria) e mostra a miniatura na lista', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/embalagens', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: '+ Cadastrar nova embalagem' }));
    const janela = await screen.findByRole('dialog');
    await u.type(within(janela).getByLabelText('Nome'), 'Caixa kraft');
    await u.type(within(janela).getByLabelText('Custo (R$)'), '12,50');
    await u.type(within(janela).getByLabelText('Tamanho (opcional)'), '20 x 20 x 8 cm');
    await u.upload(within(janela).getByLabelText('Enviar imagem'), new File(['x'], 'caixa.png', { type: 'image/png' }));
    expect(await within(janela).findByRole('img', { name: 'Prévia da imagem' })).toBeInTheDocument();
    expect(within(janela).getByLabelText('Trocar imagem')).toBeInTheDocument();
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByRole('img', { name: 'Caixa kraft' })).toHaveAttribute('src', expect.stringMatching(/^data:image\/png/));
    expect(screen.getByText('20 x 20 x 8 cm')).toBeInTheDocument();
    const gravada = (await repos.embalagens.listar()).find((e) => e.nome === 'Caixa kraft')!;
    expect(gravada.imagem).toMatch(/^data:image\/png/);
    expect(localStorage.getItem(`encomendas:embalagem-imagem:${gravada.id}`)).not.toBeNull();
    expect(localStorage.getItem('encomendas:embalagens')).not.toContain('data:image');
  });

  it('sem imagem a lista mostra o ícone de caixa e não há miniatura', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/embalagens');
    await entrarNoAdm(u);
    await screen.findByText('Embalagem da planilha');
    expect(screen.queryByRole('img', { name: 'Embalagem da planilha' })).not.toBeInTheDocument();
    expect(screen.getByTestId('icone-caixa')).toBeInTheDocument();
  });

  it('recusa imagem maior que 1 MB e arquivo que não é imagem', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/embalagens');
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: '+ Cadastrar nova embalagem' }));
    const janela = await screen.findByRole('dialog');
    const campo = within(janela).getByLabelText('Enviar imagem');
    fireEvent.change(campo, { target: { files: [new File([new Uint8Array(1024 * 1024 + 1)], 'grande.png', { type: 'image/png' })] } });
    expect(await within(janela).findByRole('alert')).toHaveTextContent('Imagem maior que 1 MB');
    expect(within(janela).queryByRole('img', { name: 'Prévia da imagem' })).not.toBeInTheDocument();
    fireEvent.change(campo, { target: { files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] } });
    expect(await within(janela).findByRole('alert')).toHaveTextContent('Envie uma imagem JPG, PNG ou WEBP');
  });

  it('ao reabrir a janela não sobra o aviso de erro da vez anterior', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    const cheia = { ...repos, embalagens: { ...repos.embalagens, salvar: async () => Promise.reject(new ErroDeAcesso('Sem espaço no navegador para guardar o arquivo. Tente uma imagem menor.')) } };
    renderizarApp('/adm/embalagens', { repositorios: cheia });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: '+ Cadastrar nova embalagem' }));
    let janela = await screen.findByRole('dialog');
    await u.type(within(janela).getByLabelText('Nome'), 'Caixa');
    await u.type(within(janela).getByLabelText('Custo (R$)'), '3');
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(await within(janela).findByRole('alert')).toHaveTextContent('Sem espaço no navegador');
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await u.click(screen.getByRole('button', { name: '+ Cadastrar nova embalagem' }));
    janela = await screen.findByRole('dialog');
    expect(within(janela).queryByRole('alert')).not.toBeInTheDocument();
  });

  describe('enquanto a imagem está sendo lida', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('o botão Salvar fica desligado até terminar', async () => {
      const u = userEvent.setup();
      let terminar!: () => void;
      class LeitorLento {
        result: string | null = null;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        readAsDataURL() {
          terminar = () => {
            this.result = 'data:image/png;base64,AAAA';
            this.onload?.();
          };
        }
      }
      vi.stubGlobal('FileReader', LeitorLento);
      renderizarApp('/adm/embalagens');
      await entrarNoAdm(u);
      await u.click(await screen.findByRole('button', { name: '+ Cadastrar nova embalagem' }));
      const janela = await screen.findByRole('dialog');
      fireEvent.change(within(janela).getByLabelText('Enviar imagem'), { target: { files: [new File(['x'], 'caixa.png', { type: 'image/png' })] } });
      await waitFor(() => expect(within(janela).getByRole('button', { name: 'Salvar' })).toBeDisabled());
      terminar();
      expect(await within(janela).findByRole('img', { name: 'Prévia da imagem' })).toBeInTheDocument();
      expect(within(janela).getByRole('button', { name: 'Salvar' })).toBeEnabled();
    });
  });

  it('"Remover" tira a imagem e apaga a chave própria', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await repos.embalagens.salvar({ id: 'caixa', nome: 'Caixa', custo: 3, unidade: 'unidade', imagem: 'data:image/png;base64,AAAA' });
    renderizarApp('/adm/embalagens', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Editar Caixa' }));
    const janela = await screen.findByRole('dialog');
    await u.click(within(janela).getByRole('button', { name: 'Remover' }));
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(localStorage.getItem('encomendas:embalagem-imagem:caixa')).toBeNull();
    expect(screen.queryByRole('img', { name: 'Caixa' })).not.toBeInTheDocument();
  });

  it('a janela tem uma rolagem só: título e botões fixos, lista de produtos sem rolagem própria', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/embalagens');
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: '+ Cadastrar nova embalagem' }));
    const janela = await screen.findByRole('dialog');
    expect(janela.className).toMatch(/overflow-y-auto/);
    expect(janela.className).toMatch(/max-h-/);
    expect(within(janela).getByText('Nova embalagem').closest('.sticky')).not.toBeNull();
    expect(within(janela).getByRole('button', { name: 'Salvar' }).closest('.sticky')).not.toBeNull();
    const usar = within(janela).getByRole('group', { name: 'Usar nos produtos' });
    expect(usar.querySelector('.overflow-y-auto, .overflow-auto, [class*="max-h-"]')).toBeNull();
  });
});
