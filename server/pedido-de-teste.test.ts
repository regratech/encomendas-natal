/**
 * O pedido de teste (pedido da dona de 12/11/2026): a administradora da plataforma, entrada no ADM do Regra 3, fecha um
 * pedido na vitrine do Regra 3 sem conta de cliente. O pedido nasce marcado como teste, na conta de teste dela e com o
 * e-mail da sessão dela (os avisos ao "cliente" vão para ela). Só ela: nem o cliente, nem o administrador de outro
 * buffet, nem a marca mandada pela tela fazem um pedido de teste.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import type { Endereco } from '@/dominio/contas';
import { CABECALHO_DA_AREA } from '@/dominio/destinos';
import type { Pedido } from '@/dominio/pedidos';
import { COMPROVANTE_DE_TESTE } from '../testes/comprovante';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria } from './membros';
import { criarRegistroDaPlataformaNaMemoria } from './plataforma';

const RETIRADA: Endereco = { cep: '01310-100', logradouro: 'Avenida Paulista', numero: '1000', complemento: '', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' };
const PRODUTO = PRODUTOS_DA_PLANILHA[0];

const novoPedido = (extra: Record<string, unknown> = {}) => ({
  contaId: 'qualquer',
  itens: [{ produtoId: PRODUTO.id, nome: PRODUTO.nome, modo: 'unidades', quantidade: 1, precoAplicado: 0.01, valor: 0.01 }],
  subtotal: 0.01,
  total: 0.01,
  formaDePagamento: 'a-combinar',
  situacaoDoPagamento: 'Aguardando pagamento',
  situacaoDaEntrega: 'A preparar',
  dados: { nomeCompleto: 'Cliente de teste', email: 'alguem@outro.com', whatsapp: '(11) 98765-4321' },
  entrega: { tipo: 'retirada' },
  responsavelPelaRetirada: { nome: 'Cliente de teste', contato: '(11) 98765-4321' },
  ...extra,
});

type Nav = ReturnType<typeof navegador>;
/** A chamada como a vitrine faz (a área do cliente: a sessão do administrador não vale ali, só a conferência da plataforma). */
const naLoja = (n: Nav, grupo: string, metodo: string, ...args: unknown[]) =>
  n.buscar('/api/repositorio', { method: 'POST', headers: { 'Content-Type': 'application/json', [CABECALHO_DA_AREA]: 'cliente' }, body: JSON.stringify({ grupo, metodo, args }) });

async function montar() {
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const membros = criarMembrosNaMemoria();
  const administradores = criarAdministradoresNaMemoria();
  const bancos = criarBancosNaMemoria();
  for (const id of [REGRA_3]) {
    bancos.armazenamentoDe(id).setItem('encomendas:produtos', JSON.stringify(PRODUTOS_DA_PLANILHA));
    bancos.armazenamentoDe(id).setItem('encomendas:descricoes-semeadas', 'true');
  }
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: false });
  const app = criarApp(fonte, {
    autenticacao: falsa.servico,
    membros,
    administradoresDaPlataforma: administradores,
    buffets: { catalogo: criarCatalogoNaMemoria(), configuracao: configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' }) },
    registroDaPlataforma: criarRegistroDaPlataformaNaMemoria(),
  });
  const em = (host: string) => navegador({ request: (e: string, o?: RequestInit) => app.request(`http://${host}${e}`, o) });
  administradores.incluir(falsa.usuarioPorEmail(ACESSO_ADM.email)!.id);
  const dona = em('regra3.exemplo.test');
  expect((await dona.entrarComoAdm()).status).toBe(200);
  const repos = criarRepositoriosRemotos('/api', dona.buscar);
  await repos.configuracao.salvar({ ...(await repos.configuracao.obter()), retirada: RETIRADA });
  return { em, dona, repos, bancos };
}

describe('o pedido de teste (12/11/2026)', () => {
  it('a administradora da plataforma, na vitrine do Regra 3 e sem conta: o pedido nasce de teste, com o e-mail dela', async () => {
    const { dona, repos } = await montar();
    const feito = await resultado<Pedido>(naLoja(dona, 'pedidos', 'criarDeTeste', novoPedido()));
    expect(feito.teste).toBe(true);
    expect(feito.contaId).toMatch(/^teste:/);
    expect(feito.dados).toEqual({ nomeCompleto: 'Cliente de teste', email: ACESSO_ADM.email, whatsapp: '(11) 98765-4321' });
    expect((await repos.pedidos.obter(feito.id))?.teste).toBe(true);
    // a página "Encomenda recebida" dela vê o pedido inteiro
    expect((await resultado<Pedido>(naLoja(dona, 'pedidos', 'obter', feito.id))).itens).toHaveLength(1);
    // o sinal para a vitrine: os dados dela para o cliente de teste
    const sessao = (await (await dona.buscar('/api/sessao', { headers: { [CABECALHO_DA_AREA]: 'cliente' } })).json()) as { clienteDeTeste?: { email: string } };
    expect(sessao.clienteDeTeste?.email).toBe(ACESSO_ADM.email);
    // salvar o pedido (o ADM) não tira a marca
    await repos.pedidos.salvar({ ...(await repos.pedidos.obter(feito.id))!, teste: undefined });
    expect((await repos.pedidos.obter(feito.id))?.teste).toBe(true);
  });

  it('o cliente não faz pedido de teste, nem mandando a marca no pedido de sempre', async () => {
    const { em } = await montar();
    const ana = em('regra3.exemplo.test');
    expect((await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' })).status).toBe(200);
    expect((await naLoja(ana, 'pedidos', 'criarDeTeste', novoPedido())).status).toBe(403);
    const deVerdade = await resultado<Pedido>(naLoja(ana, 'pedidos', 'criar', novoPedido({ teste: true })));
    expect(deVerdade.teste).toBeUndefined();
    const visitante = em('regra3.exemplo.test');
    expect((await naLoja(visitante, 'pedidos', 'criarDeTeste', novoPedido())).status).toBe(401);
  });

  it('o administrador de outro buffet não faz pedido de teste (nem no ADM, nem na vitrine dele)', async () => {
    const { em, dona } = await montar();
    const criado = await dona.postar('/api/plataforma/buffets', { nome: 'Buffet B', subdominio: 'buffet-b', administrador: { nome: 'Dono B', email: 'dono@b.com', senha: 'senha-do-b1' } });
    expect(criado.status).toBe(200);
    const donoB = em('buffet-b.exemplo.test');
    expect((await donoB.postar('/api/sessao/entrar', { email: 'dono@b.com', senha: 'senha-do-b1' })).status).toBe(200);
    expect((await donoB.chamar('pedidos', 'criarDeTeste', novoPedido())).status).toBe(403);
    expect([401, 403]).toContain((await naLoja(donoB, 'pedidos', 'criarDeTeste', novoPedido())).status);
  });

  it('no PIX, ela pode enviar o comprovante pela vitrine (o envio do arquivo, como cliente); o visitante não', async () => {
    const { dona, em } = await montar();
    const pedir = (n: Nav) =>
      n.buscar('/api/envios', { method: 'POST', headers: { 'Content-Type': 'application/json', [CABECALHO_DA_AREA]: 'cliente' }, body: JSON.stringify({ tipo: 'image/png', tamanho: 1000 }) });
    expect((await pedir(dona)).status).toBe(200);
    expect((await pedir(em('regra3.exemplo.test'))).status).toBe(401);
  });

  it('pelo ADM do Regra 3 também vale: é ela, no Regra 3', async () => {
    const { dona } = await montar();
    const peloAdm = await dona.chamar('pedidos', 'criarDeTeste', novoPedido());
    expect(peloAdm.status).toBe(200);
  });
});
