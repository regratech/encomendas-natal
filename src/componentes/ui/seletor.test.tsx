import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CalendarDays } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { Seletor } from './seletor';

describe('Seletor', () => {
  it('é um select nativo ligado ao <label>, que troca o valor', async () => {
    const u = userEvent.setup();
    const aoMudar = vi.fn();
    render(
      <>
        <label htmlFor="cor">Cor</label>
        <Seletor id="cor" defaultValue="a" onChange={(e) => aoMudar(e.target.value)}>
          <option value="a">Azul</option>
          <option value="b">Branco</option>
        </Seletor>
      </>,
    );
    const seletor = screen.getByRole('combobox', { name: 'Cor' });
    expect(seletor.tagName).toBe('SELECT');
    await u.selectOptions(seletor, 'Branco');
    expect(aoMudar).toHaveBeenCalledWith('b');
    expect(seletor).toHaveValue('b');
  });

  it('também funciona dentro do <label>, com ícone à esquerda escondido dos leitores de tela', () => {
    const { container } = render(
      <label>
        Data
        <Seletor icone={<CalendarDays />} defaultValue="x">
          <option value="x">Sem data</option>
        </Seletor>
      </label>,
    );
    expect(screen.getByRole('combobox', { name: 'Data' })).toHaveValue('x');
    // ícone à esquerda e seta à direita: os dois só decorativos
    expect(container.querySelectorAll('svg')).toHaveLength(2);
    container.querySelectorAll('svg').forEach((svg) => expect(svg.closest('[aria-hidden="true"], svg[aria-hidden="true"]')).not.toBeNull());
  });

  it('tem o visual próprio: a seta nativa some, a do sistema fica ocre no hover e gira no foco; a lista aberta usa as cores do sistema', () => {
    const { container } = render(
      <Seletor aria-label="Mostrar">
        <option>Ativos</option>
      </Seletor>,
    );
    const seletor = screen.getByRole('combobox', { name: 'Mostrar' });
    expect(seletor).toHaveClass('appearance-none', 'h-11', '[&_option]:bg-card');
    const seta = container.querySelector('svg')!;
    expect(seta).toHaveClass('group-hover/seletor:text-primary-forte', 'group-focus-within/seletor:rotate-180');
    expect(container.firstElementChild).toHaveClass('group/seletor');
  });

  it('desativado e com erro (aria-invalid) passam para o select', () => {
    render(
      <Seletor aria-label="Estado" disabled aria-invalid>
        <option>UF</option>
      </Seletor>,
    );
    const seletor = screen.getByRole('combobox', { name: 'Estado' });
    expect(seletor).toBeDisabled();
    expect(seletor).toHaveAttribute('aria-invalid', 'true');
  });
});
