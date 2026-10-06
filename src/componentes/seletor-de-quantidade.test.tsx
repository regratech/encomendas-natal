import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SeletorDeQuantidade } from './seletor-de-quantidade';

describe('seletor de quantidade', () => {
  it('não passa de 999, digitando ou no botão', async () => {
    const u = userEvent.setup();
    const aoMudar = vi.fn();
    const { rerender } = render(<SeletorDeQuantidade valor={5} aoMudar={aoMudar} />);
    await u.clear(screen.getByLabelText('Quantidade'));
    await u.type(screen.getByLabelText('Quantidade'), '5000');
    expect(aoMudar).toHaveBeenLastCalledWith(999);
    rerender(<SeletorDeQuantidade valor={999} aoMudar={aoMudar} />);
    await u.click(screen.getByLabelText('Aumentar'));
    expect(aoMudar).toHaveBeenLastCalledWith(999);
  });
});
