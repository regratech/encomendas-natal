/**
 * A loja (26/10/2026) pelo servidor, como um navegador de verdade: a configuração sai para quem não é o administrador só
 * com os campos públicos (os contatos do rodapé e o modo da loja entram; nada interno vaza), e os produtos saem só com
 * as mídias que a vitrine mostra (4 fotos e 1 vídeo).
 */
import { describe, expect, it } from 'vitest';
import { criarRepositoriosRemotos } from '@/dados/remotos';
import type { Produto } from '@/dominio/produtos';
import { criarAppDeTeste as criarApp } from '../testes/autenticacao-falsa';
import { navegador, resultado } from '../testes/navegador';
import { criarArmazenamento } from './armazenamento';

async function cenario() {
  const armazenamento = criarArmazenamento();
  const app = criarApp(armazenamento);
  const adm = navegador(app);
  expect((await adm.entrarComoAdm()).status).toBe(200);
  // a loja só abre com a conta do cliente (26/10/2026): os produtos saem para a cliente que entrou
  const cliente = navegador(app);
  expect((await cliente.criarConta({ nome: 'Clara', sobrenome: 'Teste', email: 'clara@teste.invalid', senha: 'cliente-de-teste' })).status).toBe(200);
  return { armazenamento, app, adm, repos: criarRepositoriosRemotos('/api', adm.buscar), anonimo: navegador(app), cliente };
}

describe('servidor: a configuração pública da loja', () => {
  it('o administrador grava os contatos do rodapé (já limpos) e o modo; quem não é administrador recebe só o público', async () => {
    const { armazenamento, repos, anonimo } = await cenario();
    await repos.configuracao.salvar({
      ...(await repos.configuracao.obter()),
      nomeDoBuffet: 'Buffet da Dona',
      contatoPublico: { instagram: 'https://instagram.com/regra3', links: [{ nome: 'Nosso site', endereco: 'regra3.com.br' }] },
      modoDaVitrine: { computador: 'cartoes', celular: 'lista' },
    });
    // um campo interno qualquer, guardado na mesma configuração
    const guardada = JSON.parse(armazenamento.getItem('encomendas:configuracao')!) as Record<string, unknown>;
    expect(guardada.contatoPublico).toEqual({ instagram: 'regra3', links: [{ nome: 'Nosso site', endereco: 'https://regra3.com.br' }] });
    armazenamento.setItem('encomendas:configuracao', JSON.stringify({ ...guardada, chaveInterna: 'segredo-do-buffet' }));

    const publica = await resultado<Record<string, unknown>>(anonimo.chamar('configuracao', 'obter'));
    expect(publica).toMatchObject({
      nomeDoBuffet: 'Buffet da Dona',
      contatoPublico: { instagram: 'regra3', links: [{ nome: 'Nosso site', endereco: 'https://regra3.com.br' }] },
      modoDaVitrine: { computador: 'cartoes', celular: 'lista' },
    });
    expect(publica).not.toHaveProperty('chaveInterna');
    expect(JSON.stringify(publica)).not.toContain('segredo-do-buffet');
    // o administrador continua vendo tudo
    expect(await repos.configuracao.obter()).toHaveProperty('chaveInterna', 'segredo-do-buffet');
  });

  it('o servidor recusa contato inválido e modo desconhecido', async () => {
    const { repos } = await cenario();
    const atual = await repos.configuracao.obter();
    await expect(repos.configuracao.salvar({ ...atual, contatoPublico: { email: 'sem-arroba' } })).rejects.toThrow('E-mail inválido.');
    await expect(repos.configuracao.salvar({ ...atual, modoDaVitrine: { computador: 'mosaico', celular: 'lista' } as never })).rejects.toThrow(/lista ou cartões/);
    // os links próprios (06/11/2026): até 3, nome até 40 letras, endereço só http ou https
    const link = { nome: 'Blog', endereco: 'blog.com.br' };
    await expect(repos.configuracao.salvar({ ...atual, contatoPublico: { links: [link, link, link, link] } })).rejects.toThrow('Contatos da loja inválidos.');
    await expect(repos.configuracao.salvar({ ...atual, contatoPublico: { links: [{ nome: 'x'.repeat(41), endereco: 'blog.com.br' }] } })).rejects.toThrow('Contatos da loja inválidos.');
    await expect(repos.configuracao.salvar({ ...atual, contatoPublico: { links: [{ nome: 'Blog', endereco: 'ftp://blog.com.br' }] } })).rejects.toThrow('Use o endereço do site');
  });
});

describe('servidor: as mídias que a loja recebe', () => {
  it('produto antigo com 6 fotos e 2 vídeos: a loja recebe as 4 primeiras fotos e o primeiro vídeo; o administrador, tudo', async () => {
    const { armazenamento, repos, cliente } = await cenario();
    const fotos = Array.from({ length: 6 }, (_, i) => ({ id: `f${i}`, tipo: 'image/jpeg' }));
    const videos = [{ id: 'v0', tipo: 'video/mp4' }, { id: 'v1', tipo: 'video/mp4' }];
    const todos = await repos.produtos.listar();
    armazenamento.setItem('encomendas:produtos', JSON.stringify(todos.map((p) => (p.id === 'beef-wellington' ? { ...p, fotos, videos } : p))));
    const daLoja = (await resultado<Produto[]>(cliente.chamar('produtos', 'listar'))).find((p) => p.id === 'beef-wellington')!;
    expect(daLoja.fotos).toEqual(fotos.slice(0, 4));
    expect(daLoja.videos).toEqual([videos[0]]);
    const doAdm = (await repos.produtos.listar()).find((p) => p.id === 'beef-wellington')!;
    expect(doAdm.fotos).toHaveLength(6);
    expect(doAdm.videos).toHaveLength(2);
  });
});
