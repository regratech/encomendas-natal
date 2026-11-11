/**
 * Abrir produtos e receitas ao clicar (pedido da dona de 11/11/2026) em Modelos festa salva e na caixa de entrada: o que a
 * loja já tem abre a cópia dela (a janela do produto, com a edição de sempre; a página da receita); o que ela ainda não
 * copiou abre a janela só de leitura do Festa salva, inteira, com "Copiar para a minha loja". Cada item com os próprios dados.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/dados/semente';
import { emFrase } from '@/lib/titulo';
import { renderizarApp } from '../../testes/renderizar';

type Usuario = ReturnType<typeof userEvent.setup>;
async function entrar(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

// a cópia antiga (o mesmo id do Regra 3) que a loja já tem
const COPIADO = PRODUTOS_DA_PLANILHA[0];
const RECEITA_COPIADA = RECEITAS[0];

function servidor() {
  const pedidos: { endereco: string; corpo?: Record<string, unknown> }[] = [];
  const noBuffet = new Set([COPIADO.id, RECEITA_COPIADA.id]);
  const fetch = vi.fn(async (endereco: string, opcoes: RequestInit = {}) => {
    const corpo = opcoes.body ? JSON.parse(String(opcoes.body)) : undefined;
    pedidos.push({ endereco, corpo });
    const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'Content-Type': 'application/json' } });
    if (endereco === '/api/produtos-festasalva/importar' || endereco === '/api/nossos-modelos/receitas/copiar') {
      (corpo!.ids as string[]).forEach((id) => noBuffet.add(id));
      return json({ ok: true });
    }
    if (endereco === '/api/nossos-modelos')
      return json({
        regra3: false,
        produtos: [
          { id: COPIADO.id, nome: COPIADO.nome, categoria: 'Tortas', natal: true, noBuffet: noBuffet.has(COPIADO.id) },
          { id: 'salada', nome: 'Salada de grãos', categoria: 'Saladas', natal: true, noBuffet: noBuffet.has('salada') },
          { id: 'bolo', nome: 'Bolo de cenoura', categoria: 'Bolos', natal: true, noBuffet: noBuffet.has('bolo') },
        ],
        receitas: [
          { id: RECEITA_COPIADA.id, titulo: RECEITA_COPIADA.titulo, categoria: 'Tortas', noBuffet: true },
          { id: 'r-molho', titulo: 'Molho da salada', categoria: 'Saladas', noBuffet: noBuffet.has('r-molho') },
        ],
      });
    if (endereco === '/api/nossos-modelos/produtos/salada')
      return json({
        produto: {
          id: 'salada',
          nome: 'Salada de grãos',
          categoria: 'Saladas',
          descricao: 'Grãos com legumes assados',
          unidadeDeVenda: 'bandeja',
          preco: 80,
          servePessoas: 10,
          fotos: [{ id: 'f1', tipo: 'image/png' }],
          videos: [],
          receita: {
            id: 'r-salada',
            titulo: 'Salada de grãos',
            categoria: 'Saladas',
            preparos: [{ nome: 'Montagem', meta: [{ nome: 'Validade', valor: '3 dias' }], ingredientes: [{ nome: 'Grão-de-bico', quantidade: 500, unidade: 'g' }], passos: ['Cozinhe o grão'], observacoes: [] }],
          },
        },
      });
    if (endereco === '/api/nossos-modelos/produtos/bolo')
      return json({ produto: { id: 'bolo', nome: 'Bolo de cenoura', categoria: 'Bolos', unidadeDeVenda: 'unidade', preco: null, fotos: [], videos: [] } });
    if (endereco === '/api/nossos-modelos/receitas/r-molho')
      return json({
        receita: { id: 'r-molho', titulo: 'Molho da salada', categoria: 'Saladas', rendimento: { quantidade: 1, unidade: 'kg' }, ingredientes: [{ nome: 'Azeite', quantidade: 200, unidade: 'ml' }], passos: ['Misture tudo'] },
      });
    return json({ erro: 'Endereço não encontrado' }, 404);
  });
  return { fetch, pedidos };
}

const painel = () => within(screen.getByRole('tabpanel'));

describe('Modelos festa salva: abrir ao clicar', () => {
  let s: ReturnType<typeof servidor>;
  beforeEach(() => {
    s = servidor();
    vi.stubGlobal('fetch', s.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('o produto que a loja ainda não tem abre inteiro, só para ler, e "Copiar para a minha loja" copia só ele', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    await u.click(await painel().findByRole('button', { name: 'Salada de grãos' }));
    const janela = within(await screen.findByRole('dialog'));
    expect(await janela.findByRole('heading', { name: 'Salada de grãos' })).toBeInTheDocument();
    expect(janela.getByText('Grãos com legumes assados')).toBeInTheDocument();
    expect(janela.getByText('R$ 80,00 / bandeja')).toBeInTheDocument();
    expect(janela.getByText('10 pessoas')).toBeInTheDocument();
    expect(janela.getByRole('img', { name: 'Salada de grãos: foto 1' })).toHaveAttribute('src', '/api/nossos-modelos/midia/salada/f1');
    expect(janela.getByText('Grão-de-bico')).toBeInTheDocument();
    expect(janela.getByText('500 g')).toBeInTheDocument();
    expect(janela.getByText('Cozinhe o grão')).toBeInTheDocument();
    expect(janela.getByText('3 dias')).toBeInTheDocument();
    // só para ler: nada de Salvar
    expect(janela.queryByRole('button', { name: 'Salvar' })).toBeNull();
    await u.click(janela.getByRole('button', { name: 'Copiar para a minha loja' }));
    await waitFor(() => expect(s.pedidos.find((p) => p.endereco === '/api/produtos-festasalva/importar')?.corpo).toEqual({ ids: ['salada'] }));
    expect(await janela.findByText('Já está na sua loja')).toBeInTheDocument();
  });

  it('cada item com os seus dados: fechar um e abrir outro não mistura nada', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    await u.click(await painel().findByRole('button', { name: 'Salada de grãos' }));
    await within(await screen.findByRole('dialog')).findByText('Grão-de-bico');
    await u.click(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Fechar' })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await u.click(painel().getByRole('button', { name: 'Bolo de cenoura' }));
    const janela = within(await screen.findByRole('dialog'));
    expect(await janela.findByRole('heading', { name: 'Bolo de cenoura' })).toBeInTheDocument();
    expect(janela.getByText('Sem preço de venda')).toBeInTheDocument();
    expect(janela.queryByText('Grão-de-bico')).toBeNull();
    expect(janela.queryByText('Salada de grãos')).toBeNull();
  });

  it('o produto que a loja já tem abre a cópia dela, na janela de Produtos (com o Salvar)', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos');
    await entrar(u);
    await u.click(await painel().findByRole('button', { name: emFrase(COPIADO.nome) }));
    const janela = within(await screen.findByRole('dialog'));
    expect(await janela.findByRole('heading', { name: emFrase(COPIADO.nome) })).toBeInTheDocument();
    expect(janela.getByRole('button', { name: 'Salvar' })).toBeInTheDocument();
    expect(s.pedidos.some((p) => p.endereco.startsWith('/api/nossos-modelos/produtos/'))).toBe(false);
  });

  it('Receitas: a que a loja não tem abre inteira (ingredientes, quantidades, rendimento e modo de preparo); a que tem abre a página da receita', async () => {
    const u = userEvent.setup();
    renderizarApp('/adm/nossos-modelos?aba=receitas');
    await entrar(u);
    await u.click(await painel().findByRole('button', { name: 'Molho da salada' }));
    const janela = within(await screen.findByRole('dialog'));
    expect(await janela.findByText('Azeite')).toBeInTheDocument();
    expect(janela.getByText('200 ml')).toBeInTheDocument();
    expect(janela.getByText('1 kg')).toBeInTheDocument();
    expect(janela.getByText('Misture tudo')).toBeInTheDocument();
    await u.click(janela.getAllByRole('button', { name: 'Fechar' })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await u.click(painel().getByRole('button', { name: emFrase(RECEITA_COPIADA.titulo) }));
    expect(await screen.findByRole('heading', { name: emFrase(RECEITA_COPIADA.titulo), level: 1 })).toBeInTheDocument();
  });
});
