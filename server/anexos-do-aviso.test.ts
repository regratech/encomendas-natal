/**
 * Os anexos dos avisos da plataforma (pedido da dona de 11/11/2026), de ponta a ponta na memória: a administradora da
 * plataforma junta fotos, vídeos, PDF e links no "Novo aviso" e no "Compartilhar" (os arquivos pelo envio de sempre); a
 * loja do aviso vê e baixa; a loja que não recebeu o aviso não baixa nada. Os limites de sempre.
 */
import { describe, expect, it } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { PRODUTOS_DA_PLANILHA } from '@/dados/semente';
import {
  MENSAGEM_ANEXO_INVALIDO,
  MENSAGEM_LINK_INVALIDO,
  MENSAGEM_MAXIMO_DE_ANEXOS,
  MENSAGEM_TIPO_DO_ANEXO,
  PREFIXO_DOS_ANEXOS,
  type AnexoDoAviso,
} from '@/dominio/anexos-do-aviso';
import { CHAVE_DOS_AVISOS_DA_PLATAFORMA } from '@/dominio/caixa-de-entrada';
import { criarAutenticacaoFalsa } from '../testes/autenticacao-falsa';
import { navegador } from '../testes/navegador';
import { criarApp } from './app';
import { criarBancosNaMemoria } from './banco-de-chaves';
import { configuracaoDosEnderecos, criarCatalogoNaMemoria, REGRA_3 } from './buffets';
import { PREFIXO_DOS_ENVIOS } from './envios';
import { criarFonteSemEstado } from './fonte-de-dados';
import { criarAdministradoresNaMemoria, criarMembrosNaMemoria } from './membros';
import { criarRegistroDaPlataformaNaMemoria } from './plataforma';

const PRODUCAO = configuracaoDosEnderecos({ DOMINIO_PRINCIPAL: 'exemplo.test', NODE_ENV: 'production' });
const HOST_R3 = 'regra3.exemplo.test';
const DONO = (letra: string) => ({ nome: `Dono ${letra}`, email: `dono@buffet${letra}.com`, senha: `senha-do-${letra}1` });

type Nav = ReturnType<typeof navegador>;
const corpo = async <T = Record<string, unknown>>(r: Response | Promise<Response>) => (await (await r).json()) as T;

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const PDF = new TextEncoder().encode('%PDF-1.4 conteúdo do arquivo');
const MP4 = new Uint8Array([0, 0, 0, 0x18, ...new TextEncoder().encode('ftypmp42'), ...Array.from({ length: 40 }, (_, i) => i)]);

async function montar() {
  const falsa = criarAutenticacaoFalsa();
  void falsa.servico.admin.criar({ email: ACESSO_ADM.email, senha: ACESSO_ADM.senha, appMetadata: { papel: 'adm' } });
  const administradores = criarAdministradoresNaMemoria();
  const bancos = criarBancosNaMemoria();
  const r3 = bancos.armazenamentoDe(REGRA_3);
  r3.setItem('encomendas:produtos', JSON.stringify(PRODUTOS_DA_PLANILHA));
  r3.setItem('encomendas:descricoes-semeadas', 'true');
  const fonte = criarFonteSemEstado(bancos, { esperar: async () => undefined, avisar: () => undefined, estrito: true });
  const app = criarApp(fonte, {
    autenticacao: falsa.servico,
    membros: criarMembrosNaMemoria(),
    administradoresDaPlataforma: administradores,
    buffets: { catalogo: criarCatalogoNaMemoria(), configuracao: PRODUCAO },
    registroDaPlataforma: criarRegistroDaPlataformaNaMemoria(),
  });
  const em = (host: string) => navegador({ request: (e: string, o?: RequestInit) => app.request(`http://${host}${e}`, o) });
  administradores.incluir(falsa.usuarioPorEmail(ACESSO_ADM.email)!.id);
  const dona = em(HOST_R3);
  expect((await dona.entrarComoAdm()).status).toBe(200);
  const loja = async (letra: string) => {
    const r = await dona.postar('/api/plataforma/buffets', { nome: `Buffet ${letra}`, subdominio: `buffet-${letra}`, administrador: DONO(letra) });
    expect(r.status).toBe(200);
    const { buffet } = await corpo<{ buffet: { id: string } }>(r);
    const adm = em(`buffet-${letra}.exemplo.test`);
    expect((await adm.postar('/api/sessao/entrar', { email: DONO(letra).email, senha: DONO(letra).senha })).status).toBe(200);
    return { id: buffet.id, adm };
  };
  return { r3, dona, loja };
}

/** O envio de sempre: pede o endereço e manda os bytes; devolve a referência `envio:<id>`. */
async function enviar(n: Nav, tipo: string, bytes: Uint8Array): Promise<string> {
  const r = await corpo<{ referencia: string; url: string }>(n.postar('/api/envios', { tipo, tamanho: bytes.length }));
  const put = await n.buscar(r.url, { method: 'PUT', headers: { 'Content-Type': tipo, 'Content-Length': String(bytes.length) }, body: bytes });
  expect(put.status).toBe(204);
  return r.referencia;
}

const caixa = (n: Nav) => corpo<{ festaSalva: { id: string; titulo: string; anexos?: AnexoDoAviso[] }[] }>(n.buscar('/api/caixa-de-entrada'));
const doAnexo = (aviso: string, anexo: string) => `/api/caixa-de-entrada/anexos/${aviso}/${anexo}`;

describe('anexos dos avisos', () => {
  it('"Novo aviso" com foto, PDF, vídeo e link: só a loja do aviso vê e baixa; os envios saem; os arquivos ficam no Regra 3', async () => {
    const { r3, dona, loja } = await montar();
    const b = await loja('b');
    const c = await loja('c');
    const foto = await enviar(dona, 'image/png', PNG);
    const pdf = await enviar(dona, 'application/pdf', PDF);
    const video = await enviar(dona, 'video/mp4', MP4);
    const r = await dona.postar('/api/plataforma/avisos', {
      titulo: 'Novidades de Natal',
      texto: 'Veja as fotos e o catálogo.',
      para: [b.id],
      anexos: [
        { tipo: 'foto', arquivo: foto, nome: 'Mesa posta' },
        { tipo: 'arquivo', arquivo: pdf, nome: 'Catálogo.pdf' },
        { tipo: 'video', arquivo: video },
        { tipo: 'link', url: ' https://festasalva.com.br/natal ', nome: 'Ver no site' },
      ],
    });
    expect(r.status).toBe(200);
    const { aviso } = await corpo<{ aviso: { id: string; anexos: AnexoDoAviso[] } }>(r);
    expect(aviso.anexos.map((a) => [a.tipo, a.nome, a.mime, a.tamanho, a.url])).toEqual([
      ['foto', 'Mesa posta', 'image/png', PNG.length, undefined],
      ['arquivo', 'Catálogo.pdf', 'application/pdf', PDF.length, undefined],
      ['video', undefined, 'video/mp4', MP4.length, undefined],
      ['link', 'Ver no site', undefined, undefined, 'https://festasalva.com.br/natal'],
    ]);
    // os envios saíram; os arquivos estão nas chaves dos anexos, nos dados do Regra 3
    for (const ref of [foto, pdf, video]) expect(r3.getItem(PREFIXO_DOS_ENVIOS + ref.slice('envio:'.length))).toBeNull();
    for (const a of aviso.anexos.slice(0, 3)) expect(r3.getItem(PREFIXO_DOS_ANEXOS + a.id)).not.toBeNull();

    // a loja B vê os anexos na caixa e baixa cada arquivo
    const [naCaixa] = (await caixa(b.adm)).festaSalva;
    expect(naCaixa.anexos?.map((a) => a.id)).toEqual(aviso.anexos.map((a) => a.id));
    const baixada = await b.adm.buscar(doAnexo(aviso.id, aviso.anexos[0].id));
    expect(baixada.status).toBe(200);
    expect(baixada.headers.get('Content-Type')).toBe('image/png');
    expect(new Uint8Array(await baixada.arrayBuffer())).toEqual(PNG);
    const doPdf = await b.adm.buscar(doAnexo(aviso.id, aviso.anexos[1].id));
    expect(doPdf.headers.get('Content-Type')).toBe('application/pdf');
    expect(doPdf.headers.get('Content-Disposition')).toBe(`attachment; filename*=UTF-8''${encodeURIComponent('Catálogo.pdf')}`);
    // o vídeo toca aos pedaços
    const trecho = await b.adm.buscar(doAnexo(aviso.id, aviso.anexos[2].id), { headers: { Range: 'bytes=0-9' } });
    expect(trecho.status).toBe(206);
    expect(new Uint8Array(await trecho.arrayBuffer())).toEqual(MP4.subarray(0, 10));
    // o link não é arquivo
    expect((await b.adm.buscar(doAnexo(aviso.id, aviso.anexos[3].id))).status).toBe(404);

    // a loja C não recebeu o aviso: não vê nem baixa
    expect((await caixa(c.adm)).festaSalva).toEqual([]);
    expect((await c.adm.buscar(doAnexo(aviso.id, aviso.anexos[0].id))).status).toBe(404);
    // a administradora da plataforma baixa (os avisos enviados)
    expect((await dona.buscar(doAnexo(aviso.id, aviso.anexos[0].id))).status).toBe(200);
    // um anexo que não existe
    expect((await (await loja('d')).adm.buscar(doAnexo(aviso.id, 'outro'))).status).toBe(404);
  });

  it('os limites: até 5 anexos; o link só com http(s); o arquivo precisa ser do tipo do anexo; o envio que sumiu recusa; nada é gravado', async () => {
    const { r3, dona, loja } = await montar();
    await loja('b');
    const novo = (anexos: unknown[]) => dona.postar('/api/plataforma/avisos', { titulo: 'Aviso', texto: 'Texto', anexos });
    const erro = async (r: Promise<Response>) => {
      const resposta = await r;
      expect(resposta.status).toBe(400);
      return (await corpo(resposta)).erro;
    };
    const link = { tipo: 'link', url: 'https://exemplo.com/' };
    expect(await erro(novo([link, link, link, link, link, link]))).toBe(MENSAGEM_MAXIMO_DE_ANEXOS);
    expect(await erro(novo([{ tipo: 'link', url: 'javascript:alert(1)' }]))).toBe(MENSAGEM_LINK_INVALIDO);
    const pdf = await enviar(dona, 'application/pdf', PDF);
    expect(await erro(novo([{ tipo: 'foto', arquivo: pdf }]))).toBe(MENSAGEM_TIPO_DO_ANEXO);
    // a recusa não gasta o envio: o mesmo arquivo pode ir certo
    expect(r3.getItem(PREFIXO_DOS_ENVIOS + pdf.slice('envio:'.length))).not.toBeNull();
    expect(await erro(novo([{ tipo: 'arquivo', arquivo: 'envio:0b8a4f7e-1d2c-4b5a-9e8f-7a6b5c4d3e2f' }]))).toBe(MENSAGEM_ANEXO_INVALIDO);
    expect(await erro(novo([{ tipo: 'arquivo', arquivo: 'data:application/pdf;base64,JVBERi0=' }]))).toBe(MENSAGEM_ANEXO_INVALIDO);
    expect(r3.getItem(CHAVE_DOS_AVISOS_DA_PLATAFORMA)).toBeNull();
    // o aviso sem anexos continua como antes
    const semAnexos = await corpo<{ aviso: Record<string, unknown> }>(dona.postar('/api/plataforma/avisos', { titulo: 'Aviso', texto: 'Texto' }));
    expect(semAnexos.aviso).not.toHaveProperty('anexos');
  });

  it('"Compartilhar" (a central de avisos) também leva os anexos', async () => {
    const { dona, loja } = await montar();
    const b = await loja('b');
    const foto = await enviar(dona, 'image/png', PNG);
    const r = await dona.postar('/api/plataforma/compartilhar', {
      origem: { tipo: 'sistema', id: (await corpo<{ sistema: { id: string }[] }>(dona.buscar('/api/plataforma/novidades'))).sistema[0].id },
      para: [b.id],
      titulo: 'Novidade',
      texto: 'Com foto.',
      anexos: [{ tipo: 'foto', arquivo: foto }],
    });
    expect(r.status).toBe(200);
    const [aviso] = (await caixa(b.adm)).festaSalva;
    expect(aviso.anexos).toHaveLength(1);
    expect((await b.adm.buscar(doAnexo(aviso.id, aviso.anexos![0].id))).status).toBe(200);
  });

  it('do aviso que sai da lista (os mais antigos), os arquivos saem também', async () => {
    const { r3, dona, loja } = await montar();
    await loja('b');
    const foto = await enviar(dona, 'image/png', PNG);
    const { aviso } = await corpo<{ aviso: { id: string; anexos: AnexoDoAviso[] } }>(dona.postar('/api/plataforma/avisos', { titulo: 'Antigo', texto: 'Texto', anexos: [{ tipo: 'foto', arquivo: foto }] }));
    const chave = PREFIXO_DOS_ANEXOS + aviso.anexos[0].id;
    expect(r3.getItem(chave)).not.toBeNull();
    // 200 avisos depois, o antigo sai da lista (o limite de sempre)
    const avisos = JSON.parse(r3.getItem(CHAVE_DOS_AVISOS_DA_PLATAFORMA)!) as unknown[];
    r3.setItem(CHAVE_DOS_AVISOS_DA_PLATAFORMA, JSON.stringify([...Array.from({ length: 199 }, (_, i) => ({ id: `a${i}`, tipo: 'aviso', titulo: 't', texto: 't', em: '2026-11-01T00:00:00.000Z' })), ...avisos]));
    expect((await dona.postar('/api/plataforma/avisos', { titulo: 'Novo', texto: 'Texto' })).status).toBe(200);
    expect(r3.getItem(chave)).toBeNull();
  });
});
