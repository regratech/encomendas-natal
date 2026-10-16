/**
 * A retirada no pedido (16/10/2026), pela API como um navegador de verdade: o servidor confere o dia e o horário da
 * retirada pelo Horário de Funcionamento para Retirada de agora; sem horário configurado, a retirada fica "a combinar"
 * (o pedido não guarda horário); quem retira fica guardado.
 */
import { describe, expect, it } from 'vitest';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import type { Conta } from '@/dados/repositorios';
import type { Endereco } from '@/dominio/contas';
import type { Pedido } from '@/dominio/pedidos';
import { diasParaRetirada, MENSAGEM_HORARIO_INDISPONIVEL, type HorarioDeFuncionamento } from '@/dominio/retirada';
import { COMPROVANTE_DE_TESTE } from '../testes/comprovante';
import { criarAppDeTeste } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarArmazenamento } from './armazenamento';

const RETIRADA: Endereco = { cep: '01310-100', logradouro: 'Avenida Paulista', numero: '1000', complemento: '', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' };
/** Todos os dias abertos, das 08:00 às 20:00, de hora em hora; o domingo fechado. */
const HORARIO: HorarioDeFuncionamento = {
  intervaloMinutos: 60,
  dias: [{ aberto: false, inicio: '', fim: '' }, ...Array.from({ length: 6 }, () => ({ aberto: true, inicio: '08:00', fim: '20:00' }))],
};

const pedido = (extra: Record<string, unknown>) => ({
  contaId: 'qualquer',
  itens: [{ produtoId: 'beef-wellington', nome: 'Beef Wellington', modo: 'unidades', quantidade: 1, precoAplicado: 0.01, valor: 0.01 }],
  subtotal: 0.01,
  total: 0.01,
  formaDePagamento: 'pix',
  comprovante: COMPROVANTE_DE_TESTE,
  situacaoDoPagamento: 'Comprovante enviado',
  situacaoDaEntrega: 'A preparar',
  dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  entrega: { tipo: 'retirada' },
  responsavelPelaRetirada: { nome: 'Ana Souza', contato: '(11) 98765-4321' },
  ...extra,
});

async function cenario(horario?: HorarioDeFuncionamento) {
  const app = criarAppDeTeste(criarArmazenamento());
  const adm = navegador(app);
  await adm.entrarComoAdm();
  const repos = criarRepositoriosRemotos('/api', adm.buscar);
  await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), retirada: RETIRADA, ...(horario && { horarioDeRetirada: horario }) });
  const ana = navegador(app);
  ((await (await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' })).json()) as { cliente: Conta }).cliente;
  return { ana, repos };
}

describe('a retirada no pedido', () => {
  it('com o horário configurado: o horário oferecido entra no pedido; fora dele, o pedido é recusado', async () => {
    const { ana } = await cenario(HORARIO);
    const amanha = diasParaRetirada(HORARIO, new Date()).find((d) => d.horarios.includes('10:00'))!;
    const feito = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido({ horarioDaRetirada: { data: amanha.data, hora: '10:00' } })));
    expect(feito.horarioDaRetirada).toEqual({ data: amanha.data, hora: '10:00' });
    expect(feito.responsavelPelaRetirada).toEqual({ nome: 'Ana Souza', contato: '(11) 98765-4321' });
    for (const errado of [{ data: amanha.data, hora: '20:00' }, { data: amanha.data, hora: '10:30' }, { data: '2020-01-02', hora: '10:00' }, undefined]) {
      const r = await ana.chamar('pedidos', 'criar', pedido({ horarioDaRetirada: errado }));
      expect(r.status).toBe(400);
      expect(((await r.json()) as { erro: string }).erro).toBe(MENSAGEM_HORARIO_INDISPONIVEL);
    }
  });

  it('sem horário configurado: a retirada fica a combinar (o horário mandado não é guardado)', async () => {
    const { ana } = await cenario();
    const feito = await resultado<Pedido>(ana.chamar('pedidos', 'criar', pedido({ horarioDaRetirada: { data: '2030-01-02', hora: '10:00' } })));
    expect(feito.horarioDaRetirada).toBeUndefined();
    expect(feito.responsavelPelaRetirada?.nome).toBe('Ana Souza');
  });

  it('quem retira precisa de nome e telefone com DDD; o horário configurado é conferido ao salvar', async () => {
    const { ana, repos } = await cenario();
    expect((await ana.chamar('pedidos', 'criar', pedido({ responsavelPelaRetirada: { nome: '', contato: '11' } }))).status).toBe(400);
    await expect(repos.configuracao.salvar({ ...(await repos.configuracao.obter()), horarioDeRetirada: { ...HORARIO, intervaloMinutos: 7 } })).rejects.toThrow('Escolha o intervalo entre os horários.');
  });
});
