/**
 * Entrar geral na raiz (pedido da dona de 04/11/2026): a raiz do endereço principal (o domínio próprio, o endereço da
 * Vercel e o computador) deixa de ser o Regra 3. Lá só respondem a página de entrar e as perguntas de sempre (versão e
 * sessão); os dados pedem para entrar. O Regra 3 abre em `/regra3`, como qualquer buffet, e `regra3` fica reservado.
 */
import { describe, expect, it } from 'vitest';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { nomeDaLojaNoCaminho } from '@/dominio/endereco-da-loja';
import { criarApp, MENSAGEM_ENTRE_DE_NOVO } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, MENSAGEM_ENDERECO_NAO_ENCONTRADO, REGRA_3, type ConfiguracaoDosEnderecos } from './buffets';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarMembrosNaMemoria } from './membros';
import { CABECALHO_DA_LOJA } from './prefixo-da-loja';
import { erroDoSubdominio, MENSAGEM_SUBDOMINIO_RESERVADO } from './plataforma';

const FULANO = '00000000-0000-4000-8000-0000000000f1';
const BUFFETS = [
  { id: REGRA_3, subdominio: 'regra3' },
  { id: FULANO, subdominio: 'fulano' },
];
const PRODUCAO = configuracaoDosEnderecos({ NODE_ENV: 'production' });

async function montar(configuracao: ConfiguracaoDosEnderecos = PRODUCAO) {
  const bancos = criarBancosNaMemoria();
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined });
  const app = criarApp(fonte, { autenticacao: criarAutenticacaoFalsa().servico, membros: criarMembrosNaMemoria(), buffets: { catalogo: criarCatalogoNaMemoria(BUFFETS), configuracao } });
  // as versões dos dois buffets ficam diferentes, para saber de quem é a resposta
  await bancos.doBuffet(FULANO).subirVersaoGeral();
  await bancos.doBuffet(FULANO).subirVersaoGeral();
  const pedir = async (endereco: string, opcoes: RequestInit = {}) => {
    const r = await app.request(endereco, opcoes);
    return { status: r.status, corpo: (await r.json()) as Record<string, unknown> };
  };
  const doRegra3 = await bancos.doBuffet(REGRA_3).versaoGeral();
  const doFulano = await bancos.doBuffet(FULANO).versaoGeral();
  return { pedir, doRegra3, doFulano };
}

describe('a raiz do endereço principal', () => {
  it('a raiz do endereço principal não é mais o Regra 3', async () => {
    const { pedir, doRegra3 } = await montar();
    expect(doRegra3).not.toBe(0);
    for (const host of ['menu.festasalva.com.br', 'encomendas-natal.vercel.app', 'localhost']) {
      expect(await pedir(`http://${host}/api/versao`), host).toEqual({ status: 200, corpo: { versao: 0 } });
    }
  });

  it('o Regra 3 abre em /regra3', async () => {
    const { pedir, doRegra3, doFulano } = await montar();
    expect(doRegra3).not.toBe(doFulano);
    expect(await pedir('http://menu.festasalva.com.br/regra3/api/versao')).toEqual({ status: 200, corpo: { versao: doRegra3 } });
    expect(await pedir('http://menu.festasalva.com.br/Regra3/api/versao')).toEqual({ status: 200, corpo: { versao: doRegra3 } });
    expect(await pedir('http://menu.festasalva.com.br/fulano/api/versao')).toEqual({ status: 200, corpo: { versao: doFulano } });
  });

  it('sem login na raiz, os dados pedem para entrar', async () => {
    const { pedir } = await montar();
    const dados = await pedir('http://menu.festasalva.com.br/api/repositorio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grupo: 'produtos', metodo: 'listar', args: [] }),
    });
    expect(dados).toEqual({ status: 401, corpo: { erro: MENSAGEM_ENTRE_DE_NOVO, sessao: true } });
    expect(dados.corpo.erro).toBe('Entre de novo para continuar.');
    expect((await pedir('http://menu.festasalva.com.br/api/midia/x')).status).toBe(401);
  });

  it('a pergunta de sempre responde na raiz', async () => {
    const { pedir } = await montar();
    expect(await pedir('http://menu.festasalva.com.br/api/sessao')).toEqual({ status: 200, corpo: { adm: false, equipe: null, cliente: null, raiz: true } });
  });

  it('o cabeçalho da loja vindo de fora não escolhe buffet na raiz', async () => {
    const { pedir } = await montar();
    expect(await pedir('http://menu.festasalva.com.br/api/versao', { headers: { [CABECALHO_DA_LOJA]: 'fulano' } })).toEqual({ status: 200, corpo: { versao: 0 } });
  });

  it('HOSTS_LEGADOS continua levando a raiz a um buffet (escolha explícita)', async () => {
    const { pedir, doRegra3 } = await montar(configuracaoDosEnderecos({ HOSTS_LEGADOS: 'menu.festasalva.com.br=regra3', NODE_ENV: 'production' }));
    expect(await pedir('http://menu.festasalva.com.br/api/versao')).toEqual({ status: 200, corpo: { versao: doRegra3 } });
    const sessao = await pedir('http://menu.festasalva.com.br/api/sessao');
    expect(sessao.status).toBe(200);
    expect(sessao.corpo).not.toHaveProperty('raiz');
  });

  it('o computador: qualquer endereço é principal', async () => {
    const { pedir, doFulano } = await montar({ ...PRODUCAO, qualquerEnderecoEhPrincipal: true });
    expect((await pedir('http://192.168.0.10/api/sessao')).corpo.raiz).toBe(true);
    expect(await pedir('http://192.168.0.10/fulano/api/versao')).toEqual({ status: 200, corpo: { versao: doFulano } });
  });

  it('endereço desconhecido em produção: 404', async () => {
    const { pedir } = await montar();
    expect(await pedir('http://outro.site/api/versao')).toEqual({ status: 404, corpo: { erro: MENSAGEM_ENDERECO_NAO_ENCONTRADO } });
    expect(MENSAGEM_ENDERECO_NAO_ENCONTRADO).toBe('Endereço não encontrado');
  });

  it('regra3, adm e api são reservados', () => {
    for (const nome of ['regra3', 'adm', 'api']) expect(erroDoSubdominio(nome), nome).toBe(MENSAGEM_SUBDOMINIO_RESERVADO);
    expect(nomeDaLojaNoCaminho('/regra3/adm')).toBe('regra3');
  });
});
