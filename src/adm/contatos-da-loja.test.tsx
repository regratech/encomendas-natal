/**
 * Rodapé dos buffets (05/11/2026; 06/11/2026): em Configurações › Informações do buffet, todos os buffets têm Telefone,
 * E-mail, Endereço e Instagram na parte "Rodapé da loja" (o WhatsApp fica em Pagamento) e até 3 links próprios.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM, criarAcessoLocal } from '@/autenticacao/acesso-local';
import type { EstadoDaSessao } from '@/autenticacao/acesso';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

async function abrir(sessao: Partial<EstadoDaSessao>) {
  const u = userEvent.setup();
  const repositorios = criarRepositoriosLocais(localStorage);
  const local = criarAcessoLocal(repositorios);
  const acesso = { ...local, estado: async (caminho?: string) => ({ ...(await local.estado(caminho)), ...sessao }) };
  renderizarApp('/adm/configuracoes', { repositorios, acesso });
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  await screen.findByLabelText('Chave PIX');
  return Object.assign(within(await screen.findByRole('region', { name: 'Rodapé da loja' })), { u, repositorios });
}

describe('ADM: contatos do rodapé por buffet', () => {
  beforeEach(() => vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('rede'))));
  afterEach(() => vi.unstubAllGlobals());

  it('outro buffet e Regra 3: só Telefone, E-mail, Endereço e Instagram (Facebook, TikTok e Site saíram em 06/11/2026), e o botão dos links', async () => {
    for (const sessao of [{ produtosFestasalva: true }, {}]) {
      const parte = await abrir(sessao);
      for (const rotulo of ['Telefone público', 'E-mail público', 'Endereço público', 'Instagram']) expect(parte.getByLabelText(rotulo)).toBeInTheDocument();
      for (const rotulo of ['Facebook', 'TikTok', 'Site']) expect(parte.queryByLabelText(rotulo)).toBeNull();
      expect(parte.getByRole('button', { name: 'Adicionar link' })).toBeInTheDocument();
      expect(parte.getByText('Até 3 links.')).toBeInTheDocument();
      expect(screen.getByLabelText('WhatsApp para contato')).toBeInTheDocument();
      cleanup();
      localStorage.clear();
    }
  });

  it('o Instagram com ou sem @ (ou o link do perfil) fica guardado só com o nome', async () => {
    const parte = await abrir({});
    await parte.u.type(parte.getByLabelText('Instagram'), 'instagram.com/meu.buffet');
    await parte.u.click(parte.getByRole('button', { name: 'Salvar rodapé' }));
    await waitFor(async () => expect((await parte.repositorios.configuracao.obter()).contatoPublico?.instagram).toBe('meu.buffet'));
    expect(parte.getByLabelText('Instagram')).toHaveValue('@meu.buffet');
  });

  it('os links próprios: até 3, com o nome e o endereço (o https:// entra sozinho), editar e remover; o erro de cada linha', async () => {
    const parte = await abrir({ produtosFestasalva: true });
    const { u, repositorios } = parte;
    await u.click(parte.getByRole('button', { name: 'Adicionar link' }));
    const linha1 = within(parte.getByRole('listitem', { name: 'Link 1' }));
    // só o nome: falta o endereço
    await u.type(linha1.getByLabelText('Nome do link'), 'Cardápio de Natal');
    await u.click(parte.getByRole('button', { name: 'Salvar rodapé' }));
    expect(await linha1.findByText('Use o endereço do site (ex.: meubuffet.com.br).')).toBeInTheDocument();
    await u.type(linha1.getByLabelText('Endereço do link'), 'meubuffet.com.br/natal');
    await u.click(parte.getByRole('button', { name: 'Adicionar link' }));
    const linha2 = within(parte.getByRole('listitem', { name: 'Link 2' }));
    await u.type(linha2.getByLabelText('Endereço do link'), 'blog.com.br');
    await u.click(parte.getByRole('button', { name: 'Salvar rodapé' }));
    expect(await linha2.findByText('Escreva o nome do link.')).toBeInTheDocument();
    await u.type(linha2.getByLabelText('Nome do link'), 'Blog');
    await u.click(parte.getByRole('button', { name: 'Adicionar link' }));
    // no terceiro, o botão some
    expect(parte.queryByRole('button', { name: 'Adicionar link' })).toBeNull();
    const linha3 = within(parte.getByRole('listitem', { name: 'Link 3' }));
    await u.type(linha3.getByLabelText('Nome do link'), 'Outro');
    await u.type(linha3.getByLabelText('Endereço do link'), 'outro.com.br');
    await u.click(parte.getByRole('button', { name: 'Remover o link 3' }));
    expect(parte.getByRole('button', { name: 'Adicionar link' })).toBeInTheDocument();
    await u.click(parte.getByRole('button', { name: 'Salvar rodapé' }));
    await waitFor(async () =>
      expect((await repositorios.configuracao.obter()).contatoPublico?.links).toEqual([
        { nome: 'Cardápio de Natal', endereco: 'https://meubuffet.com.br/natal' },
        { nome: 'Blog', endereco: 'https://blog.com.br' },
      ]),
    );
    expect(linha1.getByLabelText('Endereço do link')).toHaveValue('https://meubuffet.com.br/natal');
    // editar: o nome novo vale
    await u.clear(linha2.getByLabelText('Nome do link'));
    await u.type(linha2.getByLabelText('Nome do link'), 'Nosso blog');
    await u.click(parte.getByRole('button', { name: 'Salvar rodapé' }));
    await waitFor(async () => expect((await repositorios.configuracao.obter()).contatoPublico?.links?.[1].nome).toBe('Nosso blog'));
    expect(linha2.getByLabelText('Nome do link')).toHaveAttribute('maxLength', '40');
  });

  it('o servidor recusa mais de 3 links e endereço que não é de site', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    const atual = await repos.configuracao.obter();
    const link = { nome: 'A', endereco: 'a.com.br' };
    await expect(repos.configuracao.salvar({ ...atual, contatoPublico: { links: [link, link, link, link] } })).rejects.toThrow('Contatos da loja inválidos.');
    await expect(repos.configuracao.salvar({ ...atual, contatoPublico: { links: [{ nome: 'A', endereco: 'javascript:alert(1)' }] } })).rejects.toThrow(
      'Use o endereço do site (ex.: meubuffet.com.br).',
    );
    // o que estava guardado de Facebook, TikTok e Site não trava a gravação e some
    await repos.configuracao.salvar({ ...atual, contatoPublico: { instagram: '@a', facebook: 'x', site: 'https://a.com.br' } as never });
    expect((await repos.configuracao.obter()).contatoPublico).toEqual({ instagram: 'a' });
  });
});
