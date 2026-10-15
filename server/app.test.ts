import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { criarAppDeTeste as criarApp } from '../testes/autenticacao-falsa';
import { criarArmazenamento } from './armazenamento';
import type { Buscar } from '@/dados/remotos';
import { buscarComoAdm } from '../testes/navegador';

type App = ReturnType<typeof criarApp>;
/** Como o administrador (entra uma vez por app); quem pode o quê fica em `acessos.test.ts`. */
const comoAdm = new WeakMap<App, Buscar>();
const postar = (app: App, caminho: string, corpo: unknown) => {
  if (!comoAdm.has(app)) comoAdm.set(app, buscarComoAdm(app));
  return comoAdm.get(app)!(caminho, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
};
const versao = async (app: App) => ((await (await app.request('/api/versao')).json()) as { versao: number }).versao;

const pastas: string[] = [];
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true });
});

describe('API do servidor local', () => {
  it('chama qualquer método dos repositórios e devolve o resultado', async () => {
    const app = criarApp(criarArmazenamento());
    const resposta = await postar(app, '/api/repositorio', { grupo: 'produtos', metodo: 'listar', args: [] });
    expect(resposta.status).toBe(200);
    const { resultado } = (await resposta.json()) as { resultado: { id: string }[] };
    expect(resultado.some((p) => p.id === 'beef-wellington')).toBe(true); // semente da planilha
  });

  it('recusa grupo ou método que não existe', async () => {
    const app = criarApp(criarArmazenamento());
    expect((await postar(app, '/api/repositorio', { grupo: 'produtos', metodo: 'constructor', args: [] })).status).toBe(400);
    expect((await postar(app, '/api/repositorio', { grupo: 'nada', metodo: 'listar' })).status).toBe(400);
    expect((await app.request('/api/qualquer')).status).toBe(404);
  });

  it('erro de acesso volta com a mensagem em português', async () => {
    const app = criarApp(criarArmazenamento());
    const resposta = await postar(app, '/api/repositorio', { grupo: 'contas', metodo: 'entrar', args: ['ana@ex.com', 'errada'] });
    expect(resposta.status).toBe(400);
    expect(await resposta.json()).toEqual({ erro: 'E-mail ou senha incorretos.', acesso: true });
  });

  it('o servidor recusa excluir insumo com histórico (mesmo pedido direto), e desativar funciona', async () => {
    const app = criarApp(criarArmazenamento());
    const chamar = async (metodo: string, args: unknown[], grupo = 'insumos') => postar(app, '/api/repositorio', { grupo, metodo, args });
    const salvo = (await (await chamar('salvar', [{ nome: 'Glucose Zeta', categoria: 'SECOS', unidade: 'g', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1000, alertaQuando: 'atingir' }])).json()) as {
      resultado: { id: string };
    };
    const id = salvo.resultado.id;
    await chamar('lancar', [{ alvo: 'insumo', alvoId: id, tipo: 'compra', quantidade: 100, chaveDaOperacao: 'servidor-1' }], 'estoque');
    const recusa = await chamar('excluir', [id]);
    expect(recusa.status).toBe(400);
    expect(await recusa.json()).toEqual({ erro: 'Este insumo não pode ser excluído: ele tem histórico ou ligações. Você pode desativá-lo.', acesso: true });
    expect((await chamar('definirAtivo', [id, false])).status).toBe(200);
    const lista = (await (await chamar('listar', [])).json()) as { resultado: { id: string; ativo?: boolean; saldo: number }[] };
    expect(lista.resultado.find((i) => i.id === id)).toMatchObject({ ativo: false, saldo: 100 });
  });

  it('produto fora de venda volta como erro próprio (409), não como erro de acesso', async () => {
    const app = criarApp(criarArmazenamento());
    const item = { produtoId: 'saiu-do-catalogo', nome: 'X', modo: 'unidades', quantidade: 1, precoAplicado: 1, valor: 1 };
    const resposta = await postar(app, '/api/repositorio', { grupo: 'pedidos', metodo: 'criar', args: [{ contaId: 'c1', itens: [item], subtotal: 1, total: 1 }] });
    expect(resposta.status).toBe(409);
    expect(await resposta.json()).toEqual({ erro: 'Este produto não está mais à venda.', foraDeVenda: true });
  });

  it('a versão muda a cada gravação e não muda ao ler', async () => {
    const app = criarApp(criarArmazenamento());
    const v1 = await versao(app);
    await postar(app, '/api/repositorio', { grupo: 'produtos', metodo: 'listar', args: [] });
    expect(await versao(app)).toBe(v1);
    await postar(app, '/api/repositorio', { grupo: 'precos', metodo: 'definir', args: ['Farinha', 5] });
    const v2 = await versao(app);
    expect(v2).toBeGreaterThan(v1);
    await postar(app, '/api/repositorio', { grupo: 'veiculos', metodo: 'remover', args: ['v1'] });
    expect(await versao(app)).toBeGreaterThan(v2);
  });

  it('migração: entram só as chaves que o servidor não tem; nada é sobrescrito; sessão e sacola ficam de fora', async () => {
    const armazenamento = criarArmazenamento();
    armazenamento.setItem('encomendas:configuracao', JSON.stringify({ chavePix: 'do-servidor', whatsapp: '' }));
    const app = criarApp(armazenamento);
    const resposta = await postar(app, '/api/migrar', {
      dados: {
        'encomendas:configuracao': JSON.stringify({ chavePix: 'do-navegador', whatsapp: '' }),
        'encomendas:precos-ingredientes': JSON.stringify({ farinha: 7 }),
        'encomendas:sacola': '[]',
        'encomendas:sessao-adm': '1',
        'outra-coisa': '1',
        'encomendas:estragado': '{',
      },
    });
    expect(await resposta.json()).toEqual({ importadas: ['encomendas:precos-ingredientes'] });
    expect(JSON.parse(armazenamento.getItem('encomendas:configuracao')!).chavePix).toBe('do-servidor');
    expect(armazenamento.getItem('encomendas:sacola')).toBeNull();
    expect(armazenamento.getItem('encomendas:sessao-adm')).toBeNull();

    // a mesma migração de novo não muda nada
    const deNovo = await postar(app, '/api/migrar', { dados: { 'encomendas:precos-ingredientes': '{"farinha":1}' } });
    expect(await deNovo.json()).toEqual({ importadas: [] });
    expect(JSON.parse(armazenamento.getItem('encomendas:precos-ingredientes')!)).toEqual({ farinha: 7 });
  });

  it('guarda em arquivos: os dados continuam depois de religar o servidor', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'encomendas-dados-'));
    pastas.push(pasta);
    const app = criarApp(criarArmazenamento(pasta));
    await postar(app, '/api/repositorio', { grupo: 'configuracao', metodo: 'salvar', args: [{ chavePix: 'pix@buffet.com', whatsapp: '11912345678' }] });
    expect(readdirSync(pasta).filter((a) => a.endsWith('.tmp'))).toEqual([]);

    const religado = criarApp(criarArmazenamento(pasta));
    const resposta = await postar(religado, '/api/repositorio', { grupo: 'configuracao', metodo: 'obter' });
    const { resultado } = (await resposta.json()) as { resultado: { chavePix: string } };
    expect(resultado.chavePix).toBe('pix@buffet.com');
  });

  describe('fotos e vídeos dos produtos', () => {
    const NOVO = { nome: 'Rabanada', categoria: 'Sobremesas', disponibilidade: 'a-venda', embalagemId: '', modoDePreco: 'informado', precoInformado: 20 };
    const BYTES = Buffer.from('0123456789');
    const video = { id: 'novo', tipo: 'video/mp4', conteudo: `data:video/mp4;base64,${BYTES.toString('base64')}` };
    async function criar(app: App, extra: object) {
      const resposta = await postar(app, '/api/repositorio', { grupo: 'produtos', metodo: 'criar', args: [{ ...NOVO, ...extra }] });
      return { resposta, produto: ((await resposta.clone().json()) as { resultado?: { id: string; videos?: { id: string }[]; fotos?: { id: string }[] } }).resultado };
    }

    it('serve o arquivo com o tipo certo, inteiro ou em trechos (Range), e 404 para o que não existe', async () => {
      const app = criarApp(criarArmazenamento());
      const { produto } = await criar(app, { videos: [video] });
      const endereco = `/api/midia/${produto!.videos![0].id}`;

      const inteiro = await app.request(endereco);
      expect(inteiro.status).toBe(200);
      expect(inteiro.headers.get('Content-Type')).toBe('video/mp4');
      expect(inteiro.headers.get('Accept-Ranges')).toBe('bytes');
      expect(Buffer.from(await inteiro.arrayBuffer()).toString()).toBe('0123456789');

      const trecho = await app.request(endereco, { headers: { Range: 'bytes=2-5' } });
      expect(trecho.status).toBe(206);
      expect(trecho.headers.get('Content-Range')).toBe('bytes 2-5/10');
      expect(await trecho.text()).toBe('2345');
      expect(await (await app.request(endereco, { headers: { Range: 'bytes=7-' } })).text()).toBe('789');
      expect(await (await app.request(endereco, { headers: { Range: 'bytes=-3' } })).text()).toBe('789');
      expect((await app.request(endereco, { headers: { Range: 'bytes=50-60' } })).status).toBe(416);

      expect((await app.request('/api/midia/nao-existe')).status).toBe(404);
    });

    it('o servidor recusa arquivo fora do limite com a mensagem das regras', async () => {
      const app = criarApp(criarArmazenamento());
      const { resposta } = await criar(app, { videos: [{ ...video, conteudo: 'data:video/quicktime;base64,AAAA' }] });
      expect(resposta.status).toBe(400);
      expect(await resposta.json()).toEqual({ erro: 'Envie o vídeo em MP4 ou WEBM.', acesso: true });
    });

    it('em arquivos: cada mídia num arquivo próprio, fora da lista de produtos; continua depois de religar; trocar apaga o antigo', async () => {
      const pasta = mkdtempSync(join(tmpdir(), 'encomendas-dados-'));
      pastas.push(pasta);
      const app = criarApp(criarArmazenamento(pasta));
      const { produto } = await criar(app, { videos: [video] });
      const arquivosDeMidia = () => readdirSync(pasta).filter((a) => a.includes('produto-midia'));
      expect(arquivosDeMidia()).toHaveLength(1);
      expect(readFileSync(join(pasta, 'encomendas%3Aprodutos.json'), 'utf8')).not.toContain('base64');

      const religado = criarApp(criarArmazenamento(pasta));
      expect(await (await religado.request(`/api/midia/${produto!.videos![0].id}`)).text()).toBe('0123456789');

      const lista = (await (await postar(religado, '/api/repositorio', { grupo: 'produtos', metodo: 'listar' })).json()) as { resultado: { id: string }[] };
      const guardado = lista.resultado.find((x) => x.id === produto!.id)!;
      await postar(religado, '/api/repositorio', { grupo: 'produtos', metodo: 'salvar', args: [{ ...guardado, videos: [] }] });
      expect(arquivosDeMidia()).toHaveLength(0);
      expect((await religado.request(`/api/midia/${produto!.videos![0].id}`)).status).toBe(404);
    });
  });
});
