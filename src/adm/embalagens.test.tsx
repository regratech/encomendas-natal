import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais, ErroDeAcesso, MENSAGEM_EMBALAGEM_EM_USO_NA_LOJA } from '@/dados/repositorios';
import { ORIENTACAO_DA_IMAGEM_DA_EMBALAGEM } from '@/dominio/orientacao-do-envio';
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
    expect(await within(janela).findByText('Informe o nome.')).toBeInTheDocument();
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
    expect(linha.textContent!.replace(/ /g, ' ')).toContain('R$ 166,40'); // 164,40 com a da planilha (R$ 10) → + 2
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
    expect(linha.textContent!.replace(/ /g, ' ')).toContain('R$ 165,40');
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
    // antes de escolher, o tamanho recomendado e os formatos (10/11/2026)
    expect(within(janela).getByText(ORIENTACAO_DA_IMAGEM_DA_EMBALAGEM)).toHaveAttribute('data-orientacao-do-envio');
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

  it('sem imagem, a janela mostra "Enviar foto", que abre a mesma escolha de arquivo; com imagem, some', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/embalagens');
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: '+ Cadastrar nova embalagem' }));
    const janela = await screen.findByRole('dialog');
    expect(within(janela).getByText('Enviar foto').closest('[data-enviar-foto]')).not.toBeNull();
    expect(within(janela).getByLabelText('Enviar foto')).toBe(within(janela).getByLabelText('Enviar imagem'));
    await u.upload(within(janela).getByLabelText('Enviar foto'), new File(['x'], 'caixa.png', { type: 'image/png' }));
    expect(await within(janela).findByRole('img', { name: 'Prévia da imagem' })).toBeInTheDocument();
    expect(within(janela).queryByText('Enviar foto')).toBeNull();
  });

  it('recusa imagem maior que 1 MB e arquivo que não é imagem', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/embalagens');
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: '+ Cadastrar nova embalagem' }));
    const janela = await screen.findByRole('dialog');
    const campo = within(janela).getByLabelText('Enviar imagem');
    fireEvent.change(campo, { target: { files: [new File([new Uint8Array(1024 * 1024 + 1)], 'grande.png', { type: 'image/png' })] } });
    expect(await within(janela).findByRole('alert')).toHaveTextContent('Imagem maior que 1 MB.');
    expect(within(janela).queryByRole('img', { name: 'Prévia da imagem' })).not.toBeInTheDocument();
    fireEvent.change(campo, { target: { files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] } });
    expect(await within(janela).findByRole('alert')).toHaveTextContent('Envie uma imagem JPG, PNG ou WEBP.');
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

  describe('fornecedor', () => {
    const CAMPO = 'Fornecedor (opcional)';
    async function cadastrar(u: ReturnType<typeof userEvent.setup>, nome: string, fornecedor: string) {
      await u.click(await screen.findByRole('button', { name: '+ Cadastrar nova embalagem' }));
      const janela = await screen.findByRole('dialog');
      await u.type(within(janela).getByLabelText('Nome'), nome);
      await u.type(within(janela).getByLabelText('Custo (R$)'), '5');
      if (fornecedor) await u.type(within(janela).getByLabelText(CAMPO), fornecedor);
      await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    }
    const sugestoes = (janela: HTMLElement) => [...janela.querySelectorAll('datalist option')].map((o) => o.getAttribute('value'));

    it('digitar um nome novo cadastra o fornecedor, liga a embalagem a ele e mostra o nome na lista', async () => {
      const u = userEvent.setup();
      const repos = criarRepositoriosLocais(localStorage);
      renderizarApp('/adm/embalagens', { repositorios: repos });
      await entrarNoAdm(u);
      await cadastrar(u, 'Caixa kraft', 'Casa das Caixas');
      expect(await screen.findByText('Fornecedor: Casa das Caixas')).toBeInTheDocument();
      const [fornecedor] = await repos.fornecedores.listar();
      expect(fornecedor.nome).toBe('Casa das Caixas');
      expect((await repos.embalagens.listar()).find((e) => e.nome === 'Caixa kraft')?.fornecedorId).toBe(fornecedor.id);
    });

    it('o campo sugere os fornecedores já cadastrados e o mesmo nome escrito de outro jeito não duplica', async () => {
      const u = userEvent.setup();
      const repos = criarRepositoriosLocais(localStorage);
      renderizarApp('/adm/embalagens', { repositorios: repos });
      await entrarNoAdm(u);
      await cadastrar(u, 'Caixa kraft', 'Casa das Caixas');
      await u.click(screen.getByRole('button', { name: '+ Cadastrar nova embalagem' }));
      const janela = await screen.findByRole('dialog');
      await waitFor(() => expect(sugestoes(janela)).toEqual(['Casa das Caixas']));
      expect(within(janela).getByLabelText(CAMPO)).toHaveAttribute('list', janela.querySelector('datalist')!.id);
      await u.type(within(janela).getByLabelText('Nome'), 'Pote');
      await u.type(within(janela).getByLabelText('Custo (R$)'), '2');
      await u.type(within(janela).getByLabelText(CAMPO), '  casa  das caixas ');
      await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await waitFor(() => expect(screen.getAllByText('Fornecedor: Casa das Caixas')).toHaveLength(2));
      expect(await repos.fornecedores.listar()).toHaveLength(1);
      const ids = (await repos.embalagens.listar()).filter((e) => e.nome !== 'Embalagem da planilha').map((e) => e.fornecedorId);
      expect(new Set(ids).size).toBe(1);
    });

    it('ao editar, o fornecedor volta no campo; dá para trocar por outro e para tirar', async () => {
      const u = userEvent.setup();
      const repos = criarRepositoriosLocais(localStorage);
      const casa = await repos.fornecedores.garantir('Casa das Caixas');
      const papelaria = await repos.fornecedores.garantir('Papelaria Central');
      await repos.embalagens.salvar({ id: 'caixa', nome: 'Caixa', custo: 3, fornecedorId: casa.id });
      renderizarApp('/adm/embalagens', { repositorios: repos });
      await entrarNoAdm(u);
      await u.click(await screen.findByRole('button', { name: 'Editar Caixa' }));
      let janela = await screen.findByRole('dialog');
      await waitFor(() => expect(within(janela).getByLabelText(CAMPO)).toHaveValue('Casa das Caixas'));
      expect(sugestoes(janela)).toEqual(['Casa das Caixas', 'Papelaria Central']);
      // salvar sem mexer no fornecedor mantém a ligação
      await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect((await repos.embalagens.listar()).find((e) => e.id === 'caixa')?.fornecedorId).toBe(casa.id);

      await u.click(screen.getByRole('button', { name: 'Editar Caixa' }));
      janela = await screen.findByRole('dialog');
      await u.clear(within(janela).getByLabelText(CAMPO));
      await u.type(within(janela).getByLabelText(CAMPO), 'Papelaria Central');
      await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(await screen.findByText('Fornecedor: Papelaria Central')).toBeInTheDocument();
      expect((await repos.embalagens.listar()).find((e) => e.id === 'caixa')?.fornecedorId).toBe(papelaria.id);

      await u.click(screen.getByRole('button', { name: 'Editar Caixa' }));
      janela = await screen.findByRole('dialog');
      await u.clear(within(janela).getByLabelText(CAMPO));
      await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await waitFor(() => expect(screen.queryByText(/^Fornecedor:/)).toBeNull());
      expect((await repos.embalagens.listar()).find((e) => e.id === 'caixa')).not.toHaveProperty('fornecedorId');
      expect(await repos.fornecedores.listar()).toHaveLength(2); // os fornecedores continuam cadastrados
    });

    it('embalagem antiga, sem fornecedor, continua funcionando: nada aparece na lista e salvar não cria fornecedor', async () => {
      const u = userEvent.setup();
      const repos = criarRepositoriosLocais(localStorage);
      renderizarApp('/adm/embalagens', { repositorios: repos });
      await entrarNoAdm(u);
      await screen.findByText('Embalagem da planilha');
      expect(screen.queryByText(/^Fornecedor:/)).toBeNull();
      await u.click(screen.getByRole('button', { name: 'Editar Embalagem da planilha' }));
      const janela = await screen.findByRole('dialog');
      expect(within(janela).getByLabelText(CAMPO)).toHaveValue('');
      await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(await repos.fornecedores.listar()).toEqual([]);
      expect((await repos.embalagens.listar())[0]).not.toHaveProperty('fornecedorId');
    });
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

  it('a janela é larga no computador (13/11/2026) e, na loja, tem "Excluir" (16/11/2026); na lista, não', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/embalagens');
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Editar Embalagem da planilha' }));
    const janela = await screen.findByRole('dialog', { name: 'Editar embalagem' });
    expect(janela.className).toMatch(/max-w-3xl/);
    expect(within(janela).getByRole('button', { name: 'Excluir' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Excluir Embalagem da planilha' })).toBeNull();
    // cadastrar uma nova não tem "Excluir"
    await u.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    await u.click(screen.getByRole('button', { name: '+ Cadastrar nova embalagem' }));
    expect(within(await screen.findByRole('dialog', { name: 'Nova embalagem' })).queryByRole('button', { name: 'Excluir' })).toBeNull();
  });

  it('na loja, "Excluir" da janela pergunta antes e apaga a embalagem e a imagem; a janela fecha', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await repos.embalagens.salvar({ id: 'caixa', nome: 'Caixa kraft', custo: 3, imagem: 'data:image/png;base64,AAAA' });
    renderizarApp('/adm/embalagens', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Editar Caixa kraft' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Editar embalagem' }));
    await u.click(janela.getByRole('button', { name: 'Excluir' }));
    const aviso = within(janela.getByRole('alertdialog', { name: 'Excluir embalagem' }));
    expect(aviso.getByText(/Esta ação não pode ser desfeita./)).toBeInTheDocument();
    expect((await repos.embalagens.listar()).some((e) => e.id === 'caixa')).toBe(true);
    await u.click(aviso.getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await repos.embalagens.listar()).some((e) => e.id === 'caixa')).toBe(false);
    expect(localStorage.getItem('encomendas:embalagem-imagem:caixa')).toBeNull();
    expect(screen.queryByText('Caixa kraft')).toBeNull();
  });

  it('na loja, a embalagem que um produto usa recusa o "Excluir" com a mensagem, e a janela fica', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    renderizarApp('/adm/embalagens', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Editar Embalagem da planilha' }));
    const janela = within(await screen.findByRole('dialog', { name: 'Editar embalagem' }));
    await u.click(janela.getByRole('button', { name: 'Excluir' }));
    await u.click(within(janela.getByRole('alertdialog', { name: 'Excluir embalagem' })).getByRole('button', { name: 'Excluir' }));
    expect(await janela.findByText(MENSAGEM_EMBALAGEM_EM_USO_NA_LOJA)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Editar embalagem' })).toBeInTheDocument();
    expect((await repos.embalagens.listar()).some((e) => e.id === 'embalagem-da-planilha')).toBe(true);
  });

  it('"Usar nos produtos": a busca pelo nome e "Hoje usa" ao lado do produto de outra embalagem; marcar o passa para esta', async () => {
    const u = userEvent.setup();
    const repos = criarRepositoriosLocais(localStorage);
    await repos.embalagens.salvar({ id: 'pote', nome: 'Pote redondo', custo: 2 });
    renderizarApp('/adm/embalagens', { repositorios: repos });
    await entrarNoAdm(u);
    await u.click(await screen.findByRole('button', { name: 'Editar Pote redondo' }));
    const janela = await screen.findByRole('dialog', { name: 'Editar embalagem' });
    const usar = within(janela).getByRole('group', { name: 'Usar nos produtos' });
    expect(within(usar).getAllByText('Hoje usa: Embalagem da planilha')).toHaveLength(14);
    await u.type(within(usar).getByRole('searchbox', { name: 'Buscar produto' }), 'alho poro');
    expect(within(usar).getAllByRole('checkbox')).toHaveLength(1);
    await u.click(within(usar).getByRole('checkbox', { name: 'Torta Mousse de Alho Poró' }));
    await u.clear(within(usar).getByRole('searchbox', { name: 'Buscar produto' }));
    await u.type(within(usar).getByRole('searchbox', { name: 'Buscar produto' }), 'nada assim');
    expect(within(usar).getByText('Nenhum produto encontrado')).toBeInTheDocument();
    await u.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await repos.produtos.listar()).find((p) => p.id === 'torta-mousse-de-alho-poro')?.embalagemId).toBe('pote'));
    expect((await repos.produtos.listar()).filter((p) => p.embalagemId === 'embalagem-da-planilha')).toHaveLength(13);
  });
});
