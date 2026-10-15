/**
 * Rodada de 16/10/2026 (estoque, preparos e eventos) pela API em memória: o responsável dos lançamentos vem da sessão do
 * administrador e os métodos novos (`preparos.produzir`, `planosDeEvento.*`) são só do administrador.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { navegador, resultado } from '../testes/navegador';
import { criarAppDeTeste as criarApp } from '../testes/autenticacao-falsa';
import { MENSAGEM_SEM_PERMISSAO } from './app';
import { criarArmazenamento } from './armazenamento';
import { comResponsavelDaSessao, nomeDasDeclaracoes } from './responsavel-da-sessao';
import type { Movimentacao } from '@/dominio/estoque';
import type { Insumo } from '@/dominio/insumos';

describe('o responsável é quem entrou', () => {
  it('o nome vem do token (app_metadata ou e-mail), nunca do user_metadata que a pessoa muda', () => {
    expect(nomeDasDeclaracoes({ email: 'dona@buffet.com', app_metadata: { nome: 'Dona Regina' } })).toBe('Dona Regina');
    expect(nomeDasDeclaracoes({ email: 'dona@buffet.com', app_metadata: {} })).toBe('dona@buffet.com');
    expect(nomeDasDeclaracoes({ email: 'dona@buffet.com', user_metadata: { nome: 'Outra Pessoa' } } as never)).toBe('dona@buffet.com');
    expect(nomeDasDeclaracoes(undefined)).toBe('');
  });
  it('só os métodos que levam responsável recebem o nome; sem nome, nada muda', () => {
    expect(comResponsavelDaSessao('estoque', 'lancar', [{ responsavel: 'Digitado', quantidade: 1 }], 'Dona')).toEqual([{ responsavel: 'Dona', quantidade: 1 }]);
    expect(comResponsavelDaSessao('compras', 'registrarEntrada', ['acucar'], 'Dona')).toEqual(['acucar', { responsavel: 'Dona' }]);
    expect(comResponsavelDaSessao('preparos', 'produzir', [{ preparoId: 'p' }], 'Dona')).toEqual([{ preparoId: 'p', responsavel: 'Dona' }]);
    expect(comResponsavelDaSessao('pedidos', 'salvar', [{ responsavel: 'X' }], 'Dona')).toEqual([{ responsavel: 'X' }]);
    expect(comResponsavelDaSessao('estoque', 'lancar', [{ responsavel: 'Digitado' }], '')).toEqual([{ responsavel: 'Digitado' }]);
  });
  it('pela API: GET /api/sessao diz o nome do administrador e o lançamento leva ele, não o digitado', async () => {
    const app = criarApp(criarArmazenamento());
    const adm = navegador(app);
    await adm.entrarComoAdm();
    const sessao = (await (await adm.buscar('/api/sessao')).json()) as { adm: boolean; nomeDoAdm?: string };
    expect(sessao).toMatchObject({ adm: true, nomeDoAdm: ACESSO_ADM.email });
    const insumo = await resultado<Insumo>(adm.chamar('insumos', 'salvar', { nome: 'Açúcar Zeta', categoria: 'Zeta', unidade: 'g', precoPorEmbalagem: 1, quantidadeNaEmbalagem: 1, alertaQuando: 'atingir' }));
    await resultado(adm.chamar('estoque', 'lancar', { alvo: 'insumo', alvoId: insumo.id, tipo: 'compra', quantidade: 100, chaveDaOperacao: 'c1' }));
    const perda = await resultado<Movimentacao>(
      adm.chamar('estoque', 'lancar', { alvo: 'insumo', alvoId: insumo.id, tipo: 'perda', quantidade: 10, motivo: 'Descarte', responsavel: 'Nome Digitado', chaveDaOperacao: 'p1' }),
    );
    expect(perda).toMatchObject({ responsavel: ACESSO_ADM.email, motivo: 'Descarte', quantidade: -10 });
  });
});

describe('os métodos novos são só do administrador', () => {
  it('cliente recebe 403; quem não entrou, 401', async () => {
    const app = criarApp(criarArmazenamento());
    const cliente = navegador(app);
    await cliente.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    const anonimo = navegador(app);
    const novos: [string, string, ...unknown[]][] = [
      ['preparos', 'produzir', { preparoId: 'x', quantidadeProduzida: 1, chaveDaOperacao: 'k' }],
      ['planosDeEvento', 'listar'],
      ['planosDeEvento', 'salvar', { nome: 'X', convidados: 1, itens: [{ produtoId: 'a' }] }],
      ['planosDeEvento', 'excluir', 'x'],
      ['planosDeEvento', 'gerarListaDeCompras', 'x', []],
    ];
    for (const [grupo, metodo, ...args] of novos) {
      const r = await cliente.chamar(grupo, metodo, ...args);
      expect({ grupo, metodo, status: r.status, corpo: await r.json() }).toEqual({ grupo, metodo, status: 403, corpo: { erro: MENSAGEM_SEM_PERMISSAO, acesso: true } });
      expect((await anonimo.chamar(grupo, metodo, ...args)).status).toBe(401);
    }
  });
});
