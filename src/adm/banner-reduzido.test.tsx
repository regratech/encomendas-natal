import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { TAMANHO_MAXIMO_DA_FOTO_DO_BANNER } from '@/dominio/banner-da-vitrine';
import { renderizarApp } from '../../testes/renderizar';

/**
 * As fotos do banner são reduzidas antes de enviar (pedido da dona de 10/11/2026), como as dos produtos: uma foto grande
 * do celular passa; o limite de 1 MB vale para a foto já reduzida. O vídeo não passa pela redução.
 */
const reduzida = `data:image/webp;base64,${'A'.repeat(40)}`;
const prepararFotoDoBanner = vi.hoisted(() => vi.fn());
vi.mock('@/lib/comprimir-imagem', async (original) => ({ ...(await original<typeof import('@/lib/comprimir-imagem')>()), prepararFotoDoBanner }));

async function abrir() {
  const u = userEvent.setup();
  const repos = criarRepositoriosLocais(localStorage);
  renderizarApp('/adm/configuracoes?aba=identidade-visual', { repositorios: repos });
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  const secao = await screen.findByRole('region', { name: 'Identidade visual' });
  await within(secao).findByRole('radio', { name: 'Ocre' });
  return { u, repos, secao, banner: within(within(secao).getByRole('group', { name: 'Banner' })) };
}

describe('Configurações › Identidade visual: a foto do banner reduzida', () => {
  it('uma foto de 3 MB é reduzida e aceita; vai para o banner a reduzida', async () => {
    prepararFotoDoBanner.mockResolvedValue({ tipo: 'image/webp', conteudo: reduzida, tamanho: 300 * 1024 });
    const { u, repos, secao, banner } = await abrir();
    const grande = new File([new Uint8Array(3 * 1024 * 1024)], 'celular.png', { type: 'image/png' });
    await u.upload(banner.getByLabelText('Adicionar mídia'), grande);
    await waitFor(() => expect(within(secao).getByRole('group', { name: 'Banner' }).querySelector('[data-miniatura-do-banner] img')).toHaveAttribute('src', reduzida));
    expect(prepararFotoDoBanner).toHaveBeenCalledWith(grande);
    expect(banner.queryByRole('alert')).toBeNull();
    await u.click(within(secao).getByRole('button', { name: 'Salvar identidade visual' }));
    await waitFor(async () => expect((await repos.identidade.obter()).banner?.midias).toEqual([{ id: expect.any(String) as string, tipo: 'image/webp' }]));
  });

  it('a foto que mesmo reduzida passa de 1 MB é recusada com a mensagem; o vídeo não passa pela redução', async () => {
    prepararFotoDoBanner.mockReset();
    prepararFotoDoBanner.mockResolvedValue({ tipo: 'image/webp', conteudo: reduzida, tamanho: TAMANHO_MAXIMO_DA_FOTO_DO_BANNER + 1 });
    const { u, banner } = await abrir();
    await u.upload(banner.getByLabelText('Adicionar mídia'), new File([new Uint8Array(200)], 'foto.png', { type: 'image/png' }));
    expect(await banner.findByRole('alert')).toHaveTextContent('1 MB');
    prepararFotoDoBanner.mockClear();
    await u.upload(banner.getByLabelText('Adicionar mídia'), new File([new Uint8Array(200)], 'video.mp4', { type: 'video/mp4' }));
    await waitFor(() => expect(banner.queryByRole('alert')).toBeNull());
    expect(prepararFotoDoBanner).not.toHaveBeenCalled();
  });
});
