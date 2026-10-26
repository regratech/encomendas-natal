import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { abastecer, INSUMOS_DA_BASE, LIMAO, pedidoDeLimao } from '../../testes/cozinha';
import { renderizarApp } from '../../testes/renderizar';
import { CHAVE_DA_LARGURA_DA_COMANDA, ComandaImpressa, larguraGuardada } from './imprimir-comanda';

const SENHA = 'cozinha1';
const numero = (n: number) => `#${String(n).padStart(4, '0')}`;

async function abrirACozinha() {
  const u = userEvent.setup();
  const repos = criarRepositoriosLocais(localStorage);
  await abastecer(repos, Object.fromEntries(INSUMOS_DA_BASE.map((n) => [n, 5000])));
  await repos.usuarios.salvar({ nome: 'Cozinha Central', contato: '(11) 91234-5678', login: 'cozinha@equipe.com', perfil: 'cozinha', senha: SENHA });
  const pedido = await pedidoDeLimao(repos, 2, {
    entrega: { tipo: 'entrega' },
    endereco: { cep: '01234-567', logradouro: 'Rua Secreta', numero: '99', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    horarioParaReceber: { periodo: 'personalizado', de: '13:00', ate: '15:00' },
    responsavelPeloRecebimento: { nome: 'Carlos Porteiro', contato: '(11) 97777-6666' },
    observacoes: 'Sem castanhas, por favor',
  });
  renderizarApp('/cozinha', { repositorios: repos });
  await u.type(await screen.findByLabelText('E-mail'), 'cozinha@equipe.com');
  await u.type(screen.getByLabelText('Senha'), SENHA);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  return { u, repos, pedido };
}

/** Nada de preço, pagamento ou dado de contato do cliente no texto. */
function semDadosProibidos(texto: string) {
  for (const proibido of ['R$', '100', '200', 'PIX', 'Pagamento', 'Confirmado', 'ana@ex.com', '98765-4321', '97777-6666', 'Ana', 'Souza', 'Sigilosa', 'Carlos', 'Rua Secreta', 'CEP'])
    expect(texto, proibido).not.toContain(proibido);
}

afterEach(() => vi.restoreAllMocks());

describe('imprimir a comanda na cozinha', () => {
  it('o botão "Imprimir comanda" está no cartão e na comanda aberta; a prévia não tem preço nem contato e imprime só a comanda', async () => {
    const imprimir = vi.spyOn(window, 'print').mockImplementation(() => {});
    const { u, pedido } = await abrirACozinha();
    const n = numero(pedido.numero);
    // no cartão
    const lista = within(await screen.findByRole('list', { name: 'Comandas para fazer' }));
    expect(lista.getByRole('button', { name: `Imprimir comanda ${n}` })).toHaveTextContent('Imprimir comanda');

    // na comanda aberta
    await u.click(lista.getByRole('button', { name: `Abrir a comanda do pedido ${n}` }));
    await u.click(await screen.findByRole('button', { name: `Imprimir comanda ${n}` }));
    const janela = within(await screen.findByRole('dialog', { name: `Imprimir comanda ${n}` }));
    const previa = janela.getByRole('article', { name: `Comanda impressa do pedido ${n}` });
    const texto = previa.textContent ?? '';
    expect(texto).toContain(`Comanda ${n}`);
    expect(texto).toContain('Entrega');
    expect(texto).toContain('Preferência de horário: Das 13:00 às 15:00');
    expect(texto).toContain(`2 × ${LIMAO.nome}`);
    // o passo a passo de cada produto, com quanto fazer
    expect(previa.querySelectorAll('ol li').length).toBeGreaterThan(1);
    expect(texto).toMatch(/\d g/);
    expect(texto).toContain('Observações do cliente');
    expect(texto).toContain('Sem castanhas, por favor');
    semDadosProibidos(texto.replace(/\d+(,\d+)? g/g, ''));
    // preto no branco, mesmo no Modo Escuro
    expect(previa).toHaveStyle({ color: 'rgb(0, 0, 0)', background: 'rgb(255, 255, 255)' });

    // enquanto a janela está aberta, a impressão leva só a comanda (o resto da página some)
    const impressao = document.querySelector('[data-impressao-da-comanda]')!;
    expect(impressao.parentElement).toBe(document.body);
    expect(impressao.querySelector('style')!.textContent).toContain('body > *:not([data-impressao-da-comanda]) { display: none !important; }');
    semDadosProibidos((impressao.querySelector('[data-comanda-impressa]')!.textContent ?? '').replace(/\d+(,\d+)? g/g, ''));
    await u.click(janela.getByRole('button', { name: 'Imprimir' }));
    expect(imprimir).toHaveBeenCalledTimes(1);

    // fechou: a página volta a imprimir normalmente
    await u.click(janela.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(document.querySelector('[data-impressao-da-comanda]')).toBeNull());
  });

  it('a largura (80 mm, 58 mm ou A4) muda só a largura da impressão e fica guardada neste aparelho', async () => {
    vi.spyOn(window, 'print').mockImplementation(() => {});
    const { u, pedido } = await abrirACozinha();
    const n = numero(pedido.numero);
    expect(larguraGuardada()).toBe('80');
    await u.click(await screen.findByRole('button', { name: `Imprimir comanda ${n}` }));
    let janela = within(await screen.findByRole('dialog'));
    expect(janela.getByRole('article')).toHaveAttribute('data-comanda-impressa', '80');
    expect(janela.getByRole('article')).toHaveStyle({ width: '72mm' });
    await u.selectOptions(janela.getByLabelText('Largura'), '58 mm');
    expect(janela.getByRole('article')).toHaveStyle({ width: '48mm' });
    expect(document.querySelector('[data-impressao-da-comanda] [data-comanda-impressa]')).toHaveAttribute('data-comanda-impressa', '58');
    expect(document.querySelector('[data-impressao-da-comanda] style')!.textContent).toContain('@page { margin: 1mm; }');
    expect(localStorage.getItem(CHAVE_DA_LARGURA_DA_COMANDA)).toBe('58');
    await u.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // de novo: vem com a largura guardada
    await u.click(screen.getByRole('button', { name: `Imprimir comanda ${n}` }));
    janela = within(await screen.findByRole('dialog'));
    expect(janela.getByLabelText('Largura')).toHaveValue('58');
    await u.selectOptions(janela.getByLabelText('Largura'), 'A4');
    expect(document.querySelector('[data-impressao-da-comanda] style')!.textContent).toContain('@page { margin: 15mm; }');
  });

  it('sem acesso ao armazenamento do navegador, vale 80 mm e nada quebra', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(larguraGuardada()).toBe('80');
  });

  it('a comanda impressa: nome longo quebra a linha, sem preço nem cliente; pedido antigo por pessoa sem etapas', () => {
    const nomeLongo = 'Torta de Limão com Merengue Tostado e Calda de Frutas Vermelhas Especial da Casa Tamanho Família';
    render(
      <ComandaImpressa
        largura="58"
        comanda={{
          pedidoId: 'p',
          numero: 7,
          cliente: 'Ana',
          situacao: 'em-producao',
          situacaoDaEntrega: 'Em preparação',
          tipo: 'retirada',
          horarioDaRetirada: 'Quinta-feira, 24/12 às 10:30',
          itens: [
            { produtoId: 'a', nome: nomeLongo, unidades: 1, pessoas: 0, situacao: 'A Fazer', etapas: [] },
            { produtoId: 'b', nome: 'Beef Wellington', unidades: 0, pessoas: 8, situacao: 'A Fazer', etapas: [] },
          ],
          pronta: false,
        }}
      />,
    );
    const comanda = screen.getByRole('article', { name: 'Comanda impressa do pedido #0007' });
    expect(comanda).toHaveStyle({ width: '48mm', overflowWrap: 'anywhere' });
    expect(comanda).toHaveTextContent('Retirada');
    expect(comanda).toHaveTextContent('Horário da retirada: Quinta-feira, 24/12 às 10:30');
    expect(comanda).toHaveTextContent(`1 × ${nomeLongo}`);
    expect(comanda).toHaveTextContent('8 pessoas · Beef Wellington');
    // o nome do cliente não vai para a comanda impressa
    expect(comanda.textContent).not.toContain('Ana');
  });
});
