import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { criarApp } from './app';
import { criarArmazenamento } from './armazenamento';

type App = ReturnType<typeof criarApp>;
const postar = (app: App, caminho: string, corpo: unknown) =>
  app.request(caminho, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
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
});
