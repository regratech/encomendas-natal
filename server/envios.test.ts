/**
 * Arquivos fora dos pedidos à API (limite de 4,5 MB da Vercel, 16/10/2026): a tela manda o arquivo direto (envio com
 * endereço curto) e a chamada leva só a referência; as respostas trazem o endereço do arquivo, nunca o conteúdo; o
 * comprovante só sai para o administrador e para o cliente do pedido. Roda também pela API sem estado (`sem-estado`).
 */
import { describe, expect, it } from 'vitest';
import type { Buscar } from '@/dados/remotos';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import type { Conta } from '@/dados/repositorios';
import type { Pedido } from '@/dominio/pedidos';
import { criarAppDeTeste as criarApp } from '../testes/autenticacao-falsa';
import { COMPROVANTE_DE_TESTE } from '../testes/comprovante';
import { navegador } from '../testes/navegador';
import { criarArmazenamento } from './armazenamento';
import { arquivoDoEnvio, MENSAGEM_ENVIO_INVALIDO, MENSAGEM_ENVIO_SUMIU, PREFIXO_DOS_ENVIOS, recusaDoEnvio, tipoPelosBytes } from './envios';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const JPEG_DIZENDO_PNG = 'data:image/png;base64,/9j/4AAQSkZJRgABAQ==';

/** Um `fetch` que anota o corpo de cada chamada à API (para conferir que nenhum arquivo vai dentro). */
function anotando(buscar: Buscar) {
  const corpos: string[] = [];
  const b: Buscar = (endereco, opcoes) => {
    if (typeof opcoes?.body === 'string') corpos.push(opcoes.body);
    return buscar(endereco, opcoes);
  };
  return { buscar: b, corpos };
}

async function cenario() {
  const armazenamento = criarArmazenamento();
  const app = criarApp(armazenamento);
  const adm = navegador(app);
  expect((await adm.entrarComoAdm()).status).toBe(200);
  const doAdm = anotando(adm.buscar);
  const repos = criarRepositoriosRemotos('/api', doAdm.buscar);
  const ana = navegador(app);
  const bruno = navegador(app);
  const contaDaAna = ((await (await ana.criarConta({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' })).json()) as { cliente: Conta }).cliente;
  await bruno.criarConta({ nome: 'Bruno', sobrenome: 'Lima', email: 'bruno@ex.com', senha: 'segredo2' });
  const item = { produtoId: 'beef-wellington', nome: 'Beef Wellington', modo: 'unidades' as const, quantidade: 1, precoAplicado: 10, valor: 10 };
  const pedido = await repos.pedidos.criar({ contaId: contaDaAna.id, itens: [item], subtotal: 10, total: 10, formaDePagamento: 'pix', comprovante: COMPROVANTE_DE_TESTE } as never);
  return { app, armazenamento, adm, doAdm, repos, ana, bruno, pedido, contaDaAna, item };
}

describe('arquivos fora dos pedidos à API', () => {
  it('o comprovante vai pelo envio; a resposta traz só o endereço; o arquivo sai para o administrador e para o dono', async () => {
    const { app, armazenamento, adm, doAdm, ana, bruno, pedido } = await cenario();
    expect(doAdm.corpos.some((c) => c.includes('data:'))).toBe(false);
    expect(JSON.parse(armazenamento.getItem(`encomendas:comprovante:${pedido.id}`)!)).toBe(COMPROVANTE_DE_TESTE.conteudo);
    // nenhum envio fica para trás
    const sobrou: string[] = [];
    for (let i = 0; i < armazenamento.length; i++) if (armazenamento.key(i)?.startsWith(PREFIXO_DOS_ENVIOS)) sobrou.push(armazenamento.key(i)!);
    expect(sobrou).toEqual([]);

    const lista = await criarRepositoriosRemotos('/api', adm.buscar).pedidos.listar();
    const endereco = `/api/midia/comprovante/${pedido.id}`;
    expect(lista.find((p) => p.id === pedido.id)?.comprovante?.conteudo).toBe(endereco);
    expect(JSON.stringify(lista)).not.toContain('base64');

    const doAdm2 = await adm.buscar(endereco);
    expect(doAdm2.status).toBe(200);
    expect(doAdm2.headers.get('Content-Type')).toBe('image/png');
    expect((await ana.buscar(endereco)).status).toBe(200);
    expect((await bruno.buscar(endereco)).status).toBe(404); // de outro cliente: como se não existisse
    expect((await app.request(endereco)).status).toBe(401); // sem entrar
  });

  it('o cliente manda o comprovante do próprio pedido pelo envio (e o arquivo é conferido de novo no servidor)', async () => {
    const { repos, ana, armazenamento, contaDaAna, item } = await cenario();
    const aguardando = await repos.pedidos.criar({ contaId: contaDaAna.id, itens: [item], subtotal: 10, total: 10, formaDePagamento: 'dinheiro', situacaoDoPagamento: 'Aguardando pagamento' } as never);
    const daAna = anotando(ana.buscar);
    const reposDaAna = criarRepositoriosRemotos('/api', daAna.buscar);
    const atual = (await reposDaAna.pedidos.obter(aguardando.id)) as Pedido;
    await reposDaAna.pedidos.salvar({ ...atual, comprovante: { nomeDoArquivo: 'pix.png', tipo: 'image/png', conteudo: PNG, enviadoEm: '' } });
    expect(daAna.corpos.some((c) => c.includes('data:'))).toBe(false);
    expect(JSON.parse(armazenamento.getItem(`encomendas:comprovante:${aguardando.id}`)!)).toBe(PNG);
    expect((await reposDaAna.pedidos.obter(aguardando.id))?.situacaoDoPagamento).toBe('Comprovante enviado');
    // um JPEG que diz ser PNG não passa
    await expect(reposDaAna.pedidos.salvar({ ...atual, comprovante: { nomeDoArquivo: 'x.png', tipo: 'image/png', conteudo: JPEG_DIZENDO_PNG, enviadoEm: '' } })).rejects.toThrow(MENSAGEM_ENVIO_INVALIDO);
  });

  it('quem pode enviar, o tipo e o tamanho: conferidos ao pedir o endereço e de novo ao usar', async () => {
    const { app, adm, ana } = await cenario();
    const pedir = (n: { postar: (e: string, c: unknown) => Promise<Response> }, corpo: unknown) => n.postar('/api/envios', corpo);
    expect((await pedir(adm, { tipo: 'video/mp4', tamanho: 5_000_000 })).status).toBe(200);
    expect((await pedir(ana, { tipo: 'video/mp4', tamanho: 5_000 })).status).toBe(400); // cliente: só foto ou PDF
    expect((await pedir(ana, { tipo: 'application/pdf', tamanho: 3 * 1024 * 1024 })).status).toBe(400); // mais de 2 MB
    expect((await pedir(adm, { tipo: 'text/html', tamanho: 10 })).status).toBe(400);
    expect((await app.request('/api/envios', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"tipo":"image/png","tamanho":10}' })).status).toBe(401);
    // uma referência que não foi enviada
    const r = await adm.chamar('embalagens', 'salvar', { id: 'e1', nome: 'Caixa', custo: 1, imagem: 'envio:00000000-0000-4000-8000-000000000000' });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { erro: string }).erro).toBe(MENSAGEM_ENVIO_SUMIU);
  });

  it('a imagem da embalagem: guardada pelo envio, listada pelo endereço e mantida ao salvar de novo com o endereço', async () => {
    const { adm, armazenamento } = await cenario();
    const repos = criarRepositoriosRemotos('/api', adm.buscar);
    await repos.embalagens.salvar({ id: 'caixa', nome: 'Caixa', custo: 2, imagem: PNG } as never);
    const [caixa] = (await repos.embalagens.listar()).filter((e) => e.id === 'caixa');
    expect(caixa.imagem).toBe('/api/midia/embalagem/caixa');
    await repos.embalagens.salvar({ ...caixa, nome: 'Caixa Grande' });
    expect(JSON.parse(armazenamento.getItem('encomendas:embalagem-imagem:caixa')!)).toBe(PNG);
    expect((await adm.buscar('/api/midia/embalagem/caixa')).status).toBe(200);
  });
});

describe('conferência dos arquivos enviados', () => {
  it('reconhece o tipo pelos primeiros bytes e recusa o arquivo que diz ser outro', () => {
    expect(tipoPelosBytes(Buffer.from(PNG.split(',')[1], 'base64'))).toBe('image/png');
    expect(tipoPelosBytes(Buffer.from('%PDF-1.7'))).toBe('application/pdf');
    expect(arquivoDoEnvio(JSON.stringify(PNG), 'adm')).toEqual({ dataUrl: PNG });
    expect(arquivoDoEnvio(JSON.stringify(JPEG_DIZENDO_PNG), 'adm')).toEqual({ recusa: MENSAGEM_ENVIO_INVALIDO });
    expect(arquivoDoEnvio(null, 'adm')).toEqual({ recusa: MENSAGEM_ENVIO_SUMIU });
    expect(recusaDoEnvio('image/png', 0, 'adm')).toBe(MENSAGEM_ENVIO_INVALIDO);
    expect(recusaDoEnvio('image/png', 1000, 'cliente')).toBe('');
  });
});
