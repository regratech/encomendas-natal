/**
 * Os anexos dos avisos nas telas (pedido da dona de 11/11/2026): no "Novo aviso" a administradora da plataforma junta um
 * link e um PDF (o arquivo sobe pelo envio de sempre antes do aviso); a loja vê, no aviso aberto, a foto (abre maior), o
 * vídeo, o botão do link e o PDF para baixar.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM, criarAcessoLocal } from '@/autenticacao/acesso-local';
import type { EstadoDaSessao } from '@/autenticacao/acesso';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { MENSAGEM_LINK_INVALIDO } from '@/dominio/anexos-do-aviso';
import type { AvisoDaPlataforma } from '@/dominio/caixa-de-entrada';
import { renderizarApp } from '../../testes/renderizar';

type Usuario = ReturnType<typeof userEvent.setup>;

function montar(rota: string, sessao: Partial<EstadoDaSessao> = {}) {
  const repositorios = criarRepositoriosLocais(localStorage);
  const local = criarAcessoLocal(repositorios);
  return renderizarApp(rota, { repositorios, acesso: { ...local, estado: async (caminho?: string) => ({ ...(await local.estado(caminho)), ...sessao }) } });
}
async function entrar(u: Usuario) {
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

const COM_ANEXOS: AvisoDaPlataforma = {
  id: 'a1',
  tipo: 'aviso',
  titulo: 'Fotos do Natal',
  texto: 'Veja os anexos.',
  em: '2026-11-11T12:00:00.000Z',
  anexos: [
    { id: 'f1', tipo: 'foto', mime: 'image/webp', tamanho: 10, nome: 'Mesa posta' },
    { id: 'v1', tipo: 'video', mime: 'video/mp4', tamanho: 10 },
    { id: 'l1', tipo: 'link', url: 'https://festasalva.com.br/natal', nome: 'Ver no site' },
    { id: 'p1', tipo: 'arquivo', mime: 'application/pdf', tamanho: 10, nome: 'Catálogo.pdf' },
  ],
};

function servidor(avisos: AvisoDaPlataforma[] = []) {
  const pedidos: { endereco: string; metodo?: string; corpo?: unknown }[] = [];
  const fetch = vi.fn(async (endereco: string, opcoes: RequestInit = {}) => {
    const corpo = typeof opcoes.body === 'string' ? JSON.parse(opcoes.body) : opcoes.body;
    pedidos.push({ endereco, metodo: opcoes.method, corpo });
    const json = (dados: unknown) => new Response(JSON.stringify(dados), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (endereco === '/api/caixa-de-entrada') return json({ festaSalva: avisos.map((a) => ({ ...a, lida: false })), meuBuffet: [], naoLidas: avisos.length });
    if (endereco === '/api/envios') return json({ referencia: 'envio:0b8a4f7e-1d2c-4b5a-9e8f-7a6b5c4d3e2f', metodo: 'PUT', url: '/api/envios/0b8a4f7e-1d2c-4b5a-9e8f-7a6b5c4d3e2f' });
    if (endereco.startsWith('/api/envios/')) return new Response(null, { status: 204 });
    if (endereco === '/api/plataforma/avisos') return json(opcoes.method === 'POST' ? { aviso: { id: 'novo' } } : { avisos: [] });
    return json({});
  });
  return { fetch, pedidos };
}

describe('anexos dos avisos nas telas', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('a loja vê os anexos no aviso aberto: a foto (abre maior), o vídeo, o link e o PDF para baixar', async () => {
    vi.stubGlobal('fetch', servidor([COM_ANEXOS]).fetch);
    const u = userEvent.setup();
    montar('/adm/caixa-de-entrada');
    await entrar(u);
    const botao = await screen.findByRole('button', { name: /Fotos do Natal/ });
    expect(within(botao).getByText('4 anexos')).toBeInTheDocument();
    await u.click(botao);
    const anexos = within(screen.getByRole('group', { name: 'Anexos' }));
    expect(anexos.getByRole('img', { name: 'Mesa posta' })).toHaveAttribute('src', '/api/caixa-de-entrada/anexos/a1/f1');
    expect(anexos.getByLabelText('Vídeo').querySelector('source')).toHaveAttribute('src', '/api/caixa-de-entrada/anexos/a1/v1');
    const link = anexos.getByRole('link', { name: 'Ver no site' });
    expect(link).toHaveAttribute('href', 'https://festasalva.com.br/natal');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(anexos.getByRole('link', { name: 'Baixar Catálogo.pdf' })).toHaveAttribute('href', '/api/caixa-de-entrada/anexos/a1/p1');
    await u.click(anexos.getByRole('button', { name: 'Ver Mesa posta maior' }));
    expect(within(await screen.findByRole('dialog')).getByRole('img', { name: 'Mesa posta' })).toBeInTheDocument();
  });

  it('no "Novo aviso": o link precisa de http(s); o PDF sobe pelo envio antes; o aviso vai com os anexos', async () => {
    const s = servidor();
    vi.stubGlobal('fetch', s.fetch);
    const u = userEvent.setup();
    montar('/adm/geral/avisos', { outrosBuffets: true });
    await entrar(u);
    const form = within((await screen.findByRole('heading', { name: 'Novo aviso' })).closest('form')!);
    await u.type(form.getByLabelText('Título'), 'Catálogo novo');
    await u.type(form.getByLabelText('Texto'), 'Segue o catálogo.');
    expect(form.getByText('Até 5 anexos: fotos de até 1 MB (as grandes são reduzidas), vídeos de até 20 MB, PDF de até 2 MB e links.')).toBeInTheDocument();

    // um botão só, "Anexar", com o menu das três opções (pedido da dona de 11/11/2026)
    expect(form.queryByRole('button', { name: 'Foto ou vídeo' })).toBeNull();
    const anexar = form.getByRole('button', { name: 'Anexar' });
    expect(anexar).toHaveAttribute('aria-expanded', 'false');
    await u.click(anexar);
    const menu = within(form.getByRole('menu', { name: 'Anexar' }));
    expect(menu.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Foto ou vídeo', 'Arquivo PDF', 'Link']);
    await u.keyboard('{Escape}');
    expect(form.queryByRole('menu')).toBeNull();
    await u.click(anexar);
    await u.click(within(form.getByRole('menu', { name: 'Anexar' })).getByRole('menuitem', { name: 'Link' }));
    expect(form.queryByRole('menu')).toBeNull();
    await u.type(form.getByLabelText('Endereço do link'), 'festasalva.com.br');
    await u.click(form.getByRole('button', { name: 'Adicionar link' }));
    expect(form.getByText(MENSAGEM_LINK_INVALIDO)).toBeInTheDocument();
    await u.clear(form.getByLabelText('Endereço do link'));
    await u.type(form.getByLabelText('Endereço do link'), 'https://festasalva.com.br');
    await u.type(form.getByLabelText('Texto do botão (opcional)'), 'Ver no site');
    await u.click(form.getByRole('button', { name: 'Adicionar link' }));
    const escolhidos = within(form.getByRole('list', { name: 'Anexos escolhidos' }));
    expect(escolhidos.getByText('Ver no site')).toBeInTheDocument();

    const pdf = new File(['%PDF-1.4 catálogo'], 'Catálogo.pdf', { type: 'application/pdf' });
    await u.upload(form.getByLabelText('Escolher arquivo PDF'), pdf);
    expect(await escolhidos.findByText('Catálogo.pdf')).toBeInTheDocument();

    await u.click(form.getByRole('button', { name: 'Enviar para todas as lojas' }));
    await waitFor(() => expect(s.pedidos.some((p) => p.endereco === '/api/plataforma/avisos' && p.metodo === 'POST')).toBe(true));
    const envio = s.pedidos.findIndex((p) => p.endereco === '/api/envios');
    const aviso = s.pedidos.findIndex((p) => p.endereco === '/api/plataforma/avisos' && p.metodo === 'POST');
    expect(envio).toBeGreaterThanOrEqual(0);
    expect(envio).toBeLessThan(aviso);
    expect(s.pedidos[aviso].corpo).toEqual({
      titulo: 'Catálogo novo',
      texto: 'Segue o catálogo.',
      anexos: [
        { tipo: 'link', url: 'https://festasalva.com.br/', nome: 'Ver no site' },
        { tipo: 'arquivo', arquivo: 'envio:0b8a4f7e-1d2c-4b5a-9e8f-7a6b5c4d3e2f', nome: 'Catálogo.pdf' },
      ],
    });
    // enviado: o formulário volta vazio
    await waitFor(() => expect(form.queryByRole('list', { name: 'Anexos escolhidos' })).toBeNull());
  });
});
