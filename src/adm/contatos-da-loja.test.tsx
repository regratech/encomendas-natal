/**
 * Rodapé dos buffets (05/11/2026): em Configurações › Informações do buffet, os buffets que não são o Regra 3 só têm
 * Telefone, E-mail, Endereço e Instagram na parte "Rodapé da loja" (o WhatsApp fica em Pagamento); o Regra 3 tem todas.
 */
import { screen, within } from '@testing-library/react';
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
  return within(await screen.findByRole('region', { name: 'Rodapé da loja' }));
}

describe('ADM: contatos do rodapé por buffet', () => {
  beforeEach(() => vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('rede'))));
  afterEach(() => vi.unstubAllGlobals());

  it('outro buffet: só Telefone, E-mail, Endereço e Instagram (o WhatsApp fica em Pagamento)', async () => {
    const parte = await abrir({ produtosFestasalva: true });
    for (const rotulo of ['Telefone público', 'E-mail público', 'Endereço público', 'Instagram']) expect(parte.getByLabelText(rotulo)).toBeInTheDocument();
    for (const rotulo of ['Facebook', 'TikTok', 'Site']) expect(parte.queryByLabelText(rotulo)).toBeNull();
    expect(screen.getByLabelText('WhatsApp para contato')).toBeInTheDocument();
  });

  it('Regra 3: todas as opções, com Facebook, TikTok e Site', async () => {
    const parte = await abrir({});
    for (const rotulo of ['Telefone público', 'E-mail público', 'Endereço público', 'Instagram', 'Facebook', 'TikTok', 'Site']) {
      expect(parte.getByLabelText(rotulo)).toBeInTheDocument();
    }
  });
});
