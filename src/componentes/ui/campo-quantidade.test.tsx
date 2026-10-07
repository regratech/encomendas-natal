import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { CampoQuantidade, type CampoQuantidadeProps } from './campo-quantidade';

/** Com estado de verdade, como numa tela. */
function ComEstado(props: Partial<CampoQuantidadeProps> & { inicial: number; aoMudar?(n: number): void }) {
  const { inicial, aoMudar, ...resto } = props;
  const [valor, setValor] = useState(inicial);
  return (
    <CampoQuantidade
      {...resto}
      valor={valor}
      aoMudar={(n) => {
        setValor(n);
        aoMudar?.(n);
      }}
    />
  );
}

describe('CampoQuantidade', () => {
  it('− e + mudam pelo passo e o número aparece no meio', async () => {
    const u = userEvent.setup();
    render(<ComEstado inicial={2} passo={2} />);
    await u.click(screen.getByRole('button', { name: 'Aumentar' }));
    expect(screen.getByLabelText('Quantidade')).toHaveValue('4');
    await u.click(screen.getByRole('button', { name: 'Diminuir' }));
    await u.click(screen.getByRole('button', { name: 'Diminuir' }));
    expect(screen.getByLabelText('Quantidade')).toHaveValue('0');
  });

  it('cada botão fica desativado no seu limite', async () => {
    const u = userEvent.setup();
    const aoMudar = vi.fn();
    render(<ComEstado inicial={1} min={1} max={2} aoMudar={aoMudar} />);
    expect(screen.getByRole('button', { name: 'Diminuir' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Aumentar' })).toBeEnabled();
    await u.click(screen.getByRole('button', { name: 'Aumentar' }));
    expect(aoMudar).toHaveBeenLastCalledWith(2);
    expect(screen.getByRole('button', { name: 'Aumentar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Diminuir' })).toBeEnabled();
  });

  it('digitar acima do máximo fica no máximo; abaixo do mínimo volta ao mínimo ao sair', async () => {
    const u = userEvent.setup();
    const aoMudar = vi.fn();
    render(<ComEstado inicial={5} min={3} max={999} aoMudar={aoMudar} />);
    const numero = screen.getByLabelText('Quantidade');
    await u.clear(numero);
    await u.type(numero, '5000');
    expect(aoMudar).toHaveBeenLastCalledWith(999);
    expect(numero).toHaveValue('999');
    await u.clear(numero);
    await u.type(numero, '2');
    await u.tab();
    expect(aoMudar).toHaveBeenLastCalledWith(3);
    expect(numero).toHaveValue('3');
  });

  it('digitar 0 não zera (o zero só vem do botão Diminuir) e só aceita dígitos', async () => {
    const u = userEvent.setup();
    const aoMudar = vi.fn();
    render(<ComEstado inicial={4} aoMudar={aoMudar} />);
    const numero = screen.getByLabelText('Quantidade');
    await u.clear(numero);
    await u.type(numero, '0');
    await u.tab();
    expect(aoMudar).not.toHaveBeenCalled();
    expect(numero).toHaveValue('4');
    await u.clear(numero);
    await u.type(numero, '1a2');
    expect(numero).toHaveValue('12');
    expect(aoMudar).toHaveBeenLastCalledWith(12);
  });

  it('↑ e ↓ no número somam e subtraem, respeitando os limites', async () => {
    const u = userEvent.setup();
    render(<ComEstado inicial={9} max={10} />);
    const numero = screen.getByLabelText('Quantidade');
    await u.click(numero);
    await u.keyboard('{ArrowUp}{ArrowUp}');
    expect(numero).toHaveValue('10');
    expect(numero).toHaveAttribute('aria-valuenow', '10');
    await u.keyboard('{ArrowDown}');
    expect(numero).toHaveValue('9');
  });

  it('com id, o <label htmlFor> de fora dá o nome; desativado trava tudo', () => {
    render(
      <>
        <label htmlFor="pessoas">Pessoas</label>
        <CampoQuantidade id="pessoas" valor={3} aoMudar={() => {}} desativado />
      </>,
    );
    const numero = screen.getByRole('spinbutton', { name: 'Pessoas' });
    expect(numero).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Diminuir' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Aumentar' })).toBeDisabled();
  });
});
