/**
 * A observação do pedido (pedido da dona de 10/11/2026), pela API como um navegador de verdade: o cliente escreve no
 * pagamento; o servidor guarda só texto simples (sem caracteres de controle, com as quebras de linha), recusa mais de
 * 500 letras e não guarda o campo quando vem vazio. O pedido sem observação continua sem o campo.
 */
import { describe, expect, it } from 'vitest';
import type { Conta } from '@/dados/repositorios';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import type { Endereco } from '@/dominio/contas';
import { MAXIMO_DAS_OBSERVACOES, MENSAGEM_OBSERVACAO_LONGA, type Pedido } from '@/dominio/pedidos';
import { COMPROVANTE_DE_TESTE } from '../testes/comprovante';
import { criarAppDeTeste } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarArmazenamento } from './armazenamento';

const RETIRADA: Endereco = { cep: '01310-100', logradouro: 'Avenida Paulista', numero: '1000', complemento: '', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' };

const pedido = (extra: Record<string, unknown> = {}) => ({
  contaId: 'qualquer',
  itens: [{ produtoId: 'beef-wellington', nome: 'Beef Wellington', modo: 'unidades', quantidade: 2, precoAplicado: 0.01, valor: 0.02 }],
  subtotal: 0.02,
  total: 0.02,
  formaDePagamento: 'pix',
  comprovante: COMPROVANTE_DE_TESTE,
  situacaoDoPagamento: 'Comprovante enviado',
  situacaoDaEntrega: 'A preparar',
  dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  entrega: { tipo: 'retirada' },
  responsavelPelaRetirada: { nome: 'Ana Souza', contato: '(11) 98765-4321' },
  ...extra,
});

async function cenario() {
  const app = criarAppDeTeste(criarArmazenamento());
  const adm = navegador(app);
  await adm.entrarComoAdm();
  const repos = criarRepositoriosRemotos('/api', adm.buscar);
  await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), retirada: RETIRADA });
  const ana = navegador(app);
  ((await (await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' })).json()) as { cliente: Conta }).cliente;
  return { ana, repos };
}

describe('observação do pedido (10/11/2026)', () => {
  it('guarda o texto simples, sem caracteres de controle e com as quebras de linha; o ADM lê no pedido', async () => {
    const { ana, repos } = await cenario();
    const feito = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido({ observacoes: '  Sem castanhas.\r\nTocar o\u0007 interfone <b>2x</b>  ' })));
    expect(feito.observacoes).toBe('Sem castanhas.\nTocar o interfone <b>2x</b>');
    expect((await repos.pedidos.obter(feito.id))?.observacoes).toBe('Sem castanhas.\nTocar o interfone <b>2x</b>');
  });

  it('até 500 letras passa; mais que isso é recusado e nada é gravado', async () => {
    const { ana, repos } = await cenario();
    const noLimite = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido({ observacoes: 'a'.repeat(MAXIMO_DAS_OBSERVACOES) })));
    expect(noLimite.observacoes).toHaveLength(500);
    const longa = await ana.chamar('pedidos', 'criar', pedido({ observacoes: 'a'.repeat(MAXIMO_DAS_OBSERVACOES + 1) }));
    expect(longa.status).toBe(400);
    expect(((await longa.json()) as { erro?: string }).erro).toBe(MENSAGEM_OBSERVACAO_LONGA);
    expect(await repos.pedidos.listar()).toHaveLength(1);
  });

  it('vazia, só espaços ou que não é texto: o pedido não guarda o campo', async () => {
    const { ana } = await cenario();
    for (const observacoes of ['', '   \n ', 42, { texto: 'x' }, undefined]) {
      const feito = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido(observacoes === undefined ? {} : { observacoes })));
      expect('observacoes' in feito).toBe(false);
    }
  });
});
