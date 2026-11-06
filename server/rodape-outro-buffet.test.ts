/**
 * O rodapé dos buffets (05/11/2026): a leitura pública da configuração diz se a loja é de outro buffet (`outroBuffet`),
 * para a vitrine escolher o rodapé novo. O Regra 3 não recebe o campo (o rodapé de sempre).
 */
import { describe, expect, it } from 'vitest';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarMembrosNaMemoria } from './membros';

const FULANO = '00000000-0000-4000-8000-0000000000f1';
const BUFFETS = [
  { id: REGRA_3, subdominio: 'regra3' },
  { id: FULANO, subdominio: 'fulano' },
];

function montar() {
  const bancos = criarBancosNaMemoria();
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined });
  const configuracao = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
  const app = criarApp(fonte, { autenticacao: criarAutenticacaoFalsa().servico, membros: criarMembrosNaMemoria(), buffets: { catalogo: criarCatalogoNaMemoria(BUFFETS), configuracao } });
  return async (endereco: string) => {
    const r = await app.request(endereco, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ grupo: 'configuracao', metodo: 'obter', args: [] }) });
    return { status: r.status, corpo: (await r.json()) as { resultado?: Record<string, unknown> } };
  };
}

describe('configuração pública e o rodapé dos buffets', () => {
  it('a loja de outro buffet recebe outroBuffet: true', async () => {
    const obter = montar();
    const r = await obter('http://fulano.exemplo.test/api/repositorio');
    expect(r.status).toBe(200);
    expect(r.corpo.resultado).toMatchObject({ outroBuffet: true });
  });

  it('a loja do Regra 3 não recebe o campo', async () => {
    const obter = montar();
    const r = await obter('http://regra3.exemplo.test/api/repositorio');
    expect(r.status).toBe(200);
    expect(r.corpo.resultado).not.toHaveProperty('outroBuffet');
  });
});
