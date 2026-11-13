import { screen, waitFor, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { expect } from 'vitest';

/**
 * A escolha da embalagem do produto (13/11/2026): abre a lista pelo botão ("Escolher embalagem" ou "Trocar") e clica na
 * embalagem com este nome (o começo do texto) ou em "Sem embalagem".
 */
export async function escolherEmbalagem(u: ReturnType<typeof userEvent.setup>, janela: HTMLElement, nome: string) {
  await u.click(within(janela).getByRole('button', { name: /^(Escolher embalagem|Trocar)$/ }));
  const lista = await screen.findByRole('dialog', { name: 'Escolher embalagem' });
  await u.click(within(lista).getByRole('button', { name: new RegExp(`^${nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Escolher embalagem' })).toBeNull());
}
