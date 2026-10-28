import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE } from '@/autenticacao/acesso-local';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador } from '../testes/navegador';
import { criarApp } from './app';
import { criarArmazenamento } from './armazenamento';
import { criarBancoNaMemoria } from './banco-de-chaves';
import { criarFonteSemEstado } from './fonte-de-dados';
import { cabecalhoDoTempo } from './medicao';

async function montar() {
  const falsa = criarAutenticacaoFalsa();
  await falsa.servico.admin.criar({ email: ACESSO_ADM_DE_TESTE.email, senha: ACESSO_ADM_DE_TESTE.senha, appMetadata: { papel: 'adm' } });
  const banco = criarBancoNaMemoria(criarArmazenamento());
  const app = criarApp(criarFonteSemEstado(banco, { esperar: async () => undefined, avisar: () => undefined }), { autenticacao: falsa.servico });
  const n = navegador(app);
  await n.entrarComoAdm();
  return { n, banco };
}

describe('medição dos pedidos e a versão das gravações (análise de desempenho)', () => {
  it('toda resposta da API leva o Server-Timing, só com números e o nome do método', async () => {
    const { n } = await montar();
    const r = await n.chamar('receitas', 'listar');
    const tempo = r.headers.get('Server-Timing') ?? '';
    expect(tempo).toMatch(/^total;dur=[\d.]+, banco;desc="\d+ idas";dur=[\d.]+, metodo;desc="receitas\.listar"$/);
    expect((await n.buscar('/api/versao')).headers.get('Server-Timing')).toMatch(/^total;dur=/);
  });

  it('o nome do método só entra quando é só letras, números e ponto', () => {
    expect(cabecalhoDoTempo({ idas: 2, ms: 3, rotulo: 'a.b' }, 5)).toBe('total;dur=5.0, banco;desc="2 idas";dur=3.0, metodo;desc="a.b"');
    expect(cabecalhoDoTempo({ idas: 0, ms: 0, rotulo: 'a"; x' }, 1)).toBe('total;dur=1.0, banco;desc="0 idas";dur=0.0');
  });

  it('a gravação devolve a versão geral logo depois dela; a leitura, não', async () => {
    const { n, banco } = await montar();
    const leitura = (await (await n.chamar('receitas', 'listar')).json()) as Record<string, unknown>;
    expect(leitura).not.toHaveProperty('versao');
    const gravacao = (await (await n.chamar('precos', 'definir', 'Farinha de trigo', 5)).json()) as Record<string, unknown>;
    expect(gravacao.versao).toBe(await banco.versaoGeral());
    const versaoDaTela = (await (await n.buscar('/api/versao')).json()) as { versao: number };
    expect(versaoDaTela.versao).toBe(gravacao.versao);
  });
});
