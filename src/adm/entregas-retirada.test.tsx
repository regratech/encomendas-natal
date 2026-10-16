/**
 * A retirada nas Entregas (correção da dona de 16/10/2026): o pedido que o cliente busca no buffet não tem "Atribuir
 * entrega" nem veículo; todo cartão do quadro tem a etiqueta "Retirada" ou "Entrega"; e a etapa guardada como "Em
 * transporte" aparece como "Pronto para retirada", para o administrador e para o cliente (o valor guardado não muda).
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';
import { contraste, CONTRASTE_MINIMO } from '@/dominio/identidade-visual';
import type { NovoPedido, Pedido } from '@/dominio/pedidos';
import { emFrase } from '@/lib/titulo';
import { renderizarApp } from '../../testes/renderizar';
import { COMPROVANTE_DE_TESTE } from '../../testes/comprovante';

const PRONTO_PARA_RETIRADA = 'Pronto para retirada';

function novo(contaId: string, nome: string, extra: Partial<NovoPedido>): NovoPedido {
  return {
    contaId,
    itens: [{ produtoId: 'torta-mousse-de-alho-poro', nome: 'Torta Mousse de Alho Poró', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
    subtotal: 164.4,
    total: 164.4,
    formaDePagamento: 'pix',
    comprovante: COMPROVANTE_DE_TESTE,
    situacaoDoPagamento: 'Confirmado',
    situacaoDaEntrega: 'Pronto',
    dados: { nomeCompleto: nome, email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
    ...extra,
  };
}

/** Uma retirada (#5400) e uma entrega (#5401), as duas prontas e pagas, da mesma cliente. */
async function preparar(): Promise<{ repos: Repositorios; retirada: Pedido; entrega: Pedido; contaId: string }> {
  const repos = criarRepositoriosLocais(localStorage);
  const conta = await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
  const retirada = await repos.pedidos.criar(novo(conta.id, 'Ana Souza', { entrega: { tipo: 'retirada' } }));
  const entrega = await repos.pedidos.criar(
    novo(conta.id, 'Bruno Lima', {
      entrega: { tipo: 'entrega' },
      endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' },
    }),
  );
  return { repos, retirada, entrega, contaId: conta.id };
}

const coluna = (nome: string) => screen.getByRole('region', { name: emFrase(nome) });
const cartao = async (numero: string) => (await screen.findByRole('link', { name: numero })).closest('li')!;

describe('Entregas: retirada e entrega no quadro', () => {
  it('cada cartão tem a etiqueta da modalidade; a retirada não tem "Atribuir entrega" nem veículo, a entrega continua com os dois', async () => {
    const { repos } = await preparar();
    localStorage.setItem('encomendas:sessao-adm', '1');
    renderizarApp('/adm/entregas', { repositorios: repos });
    const cartaoDaRetirada = await cartao('#5400');
    const cartaoDaEntrega = await cartao('#5401');
    const daRetirada = within(cartaoDaRetirada);
    const daEntrega = within(cartaoDaEntrega);

    // uma etiqueta só por cartão, com o nome escrito (nunca só a cor) e cores distintas
    const etiquetas = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('[data-modalidade]')];
    expect(etiquetas(cartaoDaRetirada).map((e) => [e.dataset.modalidade, e.textContent])).toEqual([['retirada', 'Retirada']]);
    expect(etiquetas(cartaoDaEntrega).map((e) => [e.dataset.modalidade, e.textContent])).toEqual([['entrega', 'Entrega']]);
    expect(etiquetas(cartaoDaRetirada)[0].className).not.toBe(etiquetas(cartaoDaEntrega)[0].className);

    expect(daRetirada.queryByRole('button', { name: 'Quem leva o pedido #5400' })).toBeNull();
    expect(daRetirada.queryByText('Atribuir entrega')).toBeNull();
    expect(daRetirada.queryByRole('combobox', { name: 'Veículo do pedido #5400' })).toBeNull();
    expect(daEntrega.getByRole('button', { name: 'Quem leva o pedido #5401' })).toHaveTextContent('Atribuir entrega');
    expect(daEntrega.getByRole('combobox', { name: 'Veículo do pedido #5401' })).toBeInTheDocument();
  });

  it('a retirada avança para "Pronto para retirada" sem perguntar o veículo (guarda "Em transporte") e depois para Entregue', async () => {
    const u = userEvent.setup();
    const { repos, retirada, entrega } = await preparar();
    localStorage.setItem('encomendas:sessao-adm', '1');
    renderizarApp('/adm/entregas', { repositorios: repos });
    const daEntrega = within(await cartao('#5401'));
    // a entrega continua como sempre: a seta diz "Em Transporte"
    expect(daEntrega.getByRole('button', { name: 'Avançar para em transporte' })).toBeInTheDocument();

    await u.click(within(await cartao('#5400')).getByRole('button', { name: `Avançar para ${PRONTO_PARA_RETIRADA.toLocaleLowerCase('pt-BR')}` }));
    const naColuna = within((await within(coluna('Em transporte')).findByRole('link', { name: '#5400' })).closest('li')!);
    expect(screen.queryByRole('dialog', { name: 'Qual veículo leva?' })).toBeNull();
    expect(naColuna.getByText(PRONTO_PARA_RETIRADA)).toBeInTheDocument();
    expect(naColuna.getByRole('button', { name: 'Voltar para pronto' })).toBeInTheDocument();
    const gravado = await repos.pedidos.obter(retirada.id);
    expect(gravado?.situacaoDaEntrega).toBe('Em transporte');
    expect(gravado).not.toHaveProperty('veiculoId');
    expect(gravado).not.toHaveProperty('atribuicao');

    await u.click(naColuna.getByRole('button', { name: 'Avançar para entregue' }));
    await within(coluna('Entregue')).findByRole('link', { name: '#5400' });
    expect((await repos.pedidos.obter(retirada.id))?.situacaoDaEntrega).toBe('Entregue');

    // a entrega continua perguntando o veículo ao ir para Em transporte
    await u.click(within(await cartao('#5401')).getByRole('button', { name: 'Avançar para em transporte' }));
    expect(await screen.findByRole('dialog', { name: 'Qual veículo leva?' })).toBeInTheDocument();
    expect((await repos.pedidos.obter(entrega.id))?.situacaoDaEntrega).toBe('Pronto');
  });

  it('as cores das etiquetas têm contraste de texto nos dois temas, com qualquer conjunto de cores (são cores fixas do tema)', () => {
    const css = readFileSync('src/index.css', 'utf8');
    const [claro, escuro] = css.split(':root.dark {');
    const cor = (bloco: string, nome: string) => new RegExp(`--${nome}:\\s*([^;]+);`).exec(bloco)![1].trim();
    for (const bloco of [claro, escuro]) {
      expect(contraste(cor(bloco, 'fundo'), cor(bloco, 'atencao'))).toBeGreaterThanOrEqual(CONTRASTE_MINIMO); // Retirada
      expect(contraste(cor(bloco, 'fundo'), cor(bloco, 'tinta'))).toBeGreaterThanOrEqual(CONTRASTE_MINIMO); // Entrega
      // e as duas se distinguem bem uma da outra
      expect(contraste(cor(bloco, 'atencao'), cor(bloco, 'tinta'))).toBeGreaterThan(1.5);
    }
  });
});

describe('"Pronto para retirada" para o administrador', () => {
  it('no detalhe: a etapa aparece com o nome da retirada, sem "Quem leva" nem veículo; escolher a etapa não pergunta o veículo', async () => {
    const u = userEvent.setup();
    const { repos, retirada, entrega } = await preparar();
    localStorage.setItem('encomendas:sessao-adm', '1');
    const tela = renderizarApp(`/adm/pedidos/${retirada.id}`, { repositorios: repos });
    const seletor = await screen.findByLabelText('Situação da entrega');
    expect(within(seletor).getByRole('option', { name: PRONTO_PARA_RETIRADA })).toHaveValue('Em transporte');
    expect(within(seletor).queryByRole('option', { name: 'Em transporte' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Atribuir entrega' })).toBeNull();
    expect(screen.queryByText('Quem leva')).toBeNull();

    await u.selectOptions(seletor, PRONTO_PARA_RETIRADA);
    await waitFor(async () => expect((await repos.pedidos.obter(retirada.id))?.situacaoDaEntrega).toBe('Em transporte'));
    expect(screen.queryByRole('dialog', { name: 'Qual veículo leva?' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Trocar veículo' })).toBeNull();
    tela.unmount();

    // a entrega continua com "Em Transporte", "Quem Leva" e "Atribuir Entrega"
    renderizarApp(`/adm/pedidos/${entrega.id}`, { repositorios: repos });
    const daEntrega = await screen.findByLabelText('Situação da entrega');
    expect(within(daEntrega).getByRole('option', { name: 'Em transporte' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Atribuir entrega' })).toBeInTheDocument();
  });

  it('em Todos os pedidos: o selo da retirada diz "Pronto para retirada"; o filtro junta os dois nomes', async () => {
    const { repos, retirada, entrega } = await preparar();
    await repos.pedidos.mudarEmLote({ ids: [retirada.id, entrega.id], campo: 'situacaoDaEntrega', valor: 'Em transporte' });
    localStorage.setItem('encomendas:sessao-adm', '1');
    renderizarApp('/adm/pedidos', { repositorios: repos });
    expect(await screen.findByText(PRONTO_PARA_RETIRADA)).toBeInTheDocument();
    expect(screen.getByText('Em transporte')).toBeInTheDocument();
    const filtro = screen.getByLabelText('Entrega');
    expect(within(filtro).getByRole('option', { name: 'Em transporte ou pronto para retirada (2)' })).toHaveValue('Em transporte');
  });
});

describe('"Pronto para retirada" para o cliente', () => {
  it('no acompanhamento e em Meus pedidos, a retirada mostra "Pronto para retirada"; a entrega continua "Em transporte"', async () => {
    const { repos, retirada, entrega, contaId } = await preparar();
    await repos.pedidos.mudarEmLote({ ids: [retirada.id, entrega.id], campo: 'situacaoDaEntrega', valor: 'Em transporte' });

    let tela = renderizarApp(`/acompanhar/${retirada.id}`, { repositorios: repos });
    const andamento = await screen.findByRole('list', { name: 'Andamento da entrega' });
    expect(within(andamento).getByRole('listitem', { name: `${PRONTO_PARA_RETIRADA}: Etapa atual` })).toBeInTheDocument();
    expect(within(andamento).queryByText('Em transporte')).toBeNull();
    expect(within(andamento).getByText('Entregue')).toBeInTheDocument();
    expect(document.querySelector('[data-status="em-andamento"]')).toHaveTextContent(PRONTO_PARA_RETIRADA);
    tela.unmount();

    tela = renderizarApp(`/acompanhar/${entrega.id}`, { repositorios: repos });
    const daEntrega = await screen.findByRole('list', { name: 'Andamento da entrega' });
    expect(within(daEntrega).getByRole('listitem', { name: 'Em transporte: Etapa atual' })).toBeInTheDocument();
    tela.unmount();

    localStorage.setItem('encomendas:sessao-cliente', contaId);
    renderizarApp('/meus-pedidos', { repositorios: repos });
    const daRetirada = await screen.findByRole('link', { name: /#5400/ });
    expect(within(daRetirada).getByText(PRONTO_PARA_RETIRADA)).toBeInTheDocument();
    expect(within(screen.getByRole('link', { name: /#5401/ })).getByText('Em transporte')).toBeInTheDocument();
  });
});
