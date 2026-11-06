/**
 * As sementes (produtos da planilha, receitas, embalagem e os insumos delas) só valem no Regra 3 (pedido da dona de
 * 05/11/2026): outro buffet que ainda não tem a chave guardada vê lista vazia, e ler nunca grava.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria } from './membros';
import { criarRegistroDaPlataformaNaMemoria } from './plataforma';

const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
const HOST_R3 = 'regra3.exemplo.test';
const HOST_B = 'buffet-b.exemplo.test';
const DONO_B = { nome: 'Bia Dona', email: 'dono@buffetb.com', senha: 'senha-do-b1' };
const GRUPOS = ['produtos', 'receitas', 'embalagens', 'insumos'] as const;

/** O Regra 3 sem nenhuma chave guardada e o buffet B criado e esvaziado (sem nenhuma chave também). */
async function montar() {
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const membros = criarMembrosNaMemoria();
  const administradores = criarAdministradoresNaMemoria();
  const bancos = criarBancosNaMemoria();
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  const catalogo = criarCatalogoNaMemoria();
  const app = criarApp(fonte, { autenticacao: falsa.servico, membros, administradoresDaPlataforma: administradores, buffets: { catalogo, configuracao: PRODUCAO }, registroDaPlataforma: criarRegistroDaPlataformaNaMemoria(), bancos });
  const em = (host: string) => navegador({ request: (e: string, o?: RequestInit) => app.request(`http://${host}${e}`, o) });
  administradores.incluir(falsa.usuarioPorEmail(ACESSO_ADM.email)!.id);
  const dona = em(HOST_R3);
  expect((await dona.entrarComoAdm()).status).toBe(200);
  const criado = await (await dona.postar('/api/plataforma/buffets', { nome: 'Buffet B', subdominio: 'buffet-b', administrador: DONO_B, produtos: [] })).json();
  const B = (criado as { buffet: { id: string } }).buffet.id;
  bancos.esquecerDados(B);
  const admB = em(HOST_B);
  expect((await admB.postar('/api/sessao/entrar', { email: DONO_B.email, senha: DONO_B.senha })).status).toBe(200);
  return { bancos, B, dona, admB };
}

describe('as sementes só valem no Regra 3', () => {
  it('outro buffet sem a chave vê lista vazia', async () => {
    const { admB } = await montar();
    for (const grupo of GRUPOS) expect(await resultado<unknown[]>(admB.chamar(grupo, 'listar')), grupo).toEqual([]);
  });

  it('o Regra 3 sem a chave continua com a semente', async () => {
    const { dona, bancos } = await montar();
    const r3 = bancos.armazenamentoDe(REGRA_3);
    while (r3.length > 0) r3.removeItem(r3.key(0)!);
    expect(await resultado<unknown[]>(dona.chamar('produtos', 'listar'))).toHaveLength(PRODUTOS_DA_PLANILHA.length);
    expect((await resultado<unknown[]>(dona.chamar('receitas', 'listar'))).length).toBeGreaterThan(0);
    expect((await resultado<unknown[]>(dona.chamar('embalagens', 'listar'))).length).toBeGreaterThan(0);
    expect((await resultado<unknown[]>(dona.chamar('insumos', 'listar'))).length).toBeGreaterThan(0);
  });

  it('nada é gravado só por ler', async () => {
    const { admB, bancos, B } = await montar();
    for (const grupo of GRUPOS) await resultado<unknown[]>(admB.chamar(grupo, 'listar'));
    expect(bancos.armazenamentoDe(B).length).toBe(0);
  });
});
