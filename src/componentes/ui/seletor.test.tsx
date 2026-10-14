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

  it('tem o visual próprio: folha clara com borda fina, seta da cor de destaque numa pastilha suave que gira no foco; a lista aberta tem o visual do sistema (classe "seletor")', () => {
    const { container } = render(
      <Seletor aria-label="Mostrar">
        <option>Ativos</option>
      </Seletor>,
    );
    const seletor = screen.getByRole('combobox', { name: 'Mostrar' });
    // a classe `seletor` (index.css) desenha a lista aberta nos navegadores que permitem (appearance: base-select)
    expect(seletor).toHaveClass('seletor', 'appearance-none', 'h-11', 'bg-card', 'text-foreground', '[&_option]:bg-card');
    expect(seletor).not.toHaveClass('hover:bg-accent/20');
    const seta = container.querySelector('svg')!;
    expect(seta).toHaveClass('text-primary-forte', 'group-focus-within/seletor:rotate-180');
    const pastilha = seta.parentElement!;
    expect(pastilha).toHaveAttribute('aria-hidden', 'true');
    expect(pastilha).toHaveClass('bg-accent', 'rounded-full');
    expect(container.firstElementChild).toHaveClass('group/seletor');
  });

  it('a folha de estilos desenha a lista aberta: fundo de folha, borda, sombra, item escolhido e item com o mouse em cima na cor de destaque', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync('src/index.css', 'utf8');
    expect(css).toContain('appearance: base-select');
    expect(css).toMatch(/\.seletor::picker\(select\)\s*\{[^}]*background:\s*hsl\(var\(--folha\)\)/);
    expect(css).toMatch(/\.seletor option:checked\s*\{[^}]*color:\s*hsl\(var\(--destaque-forte\)\)/);
    expect(css).toMatch(/\.seletor option:hover[^{]*\{[^}]*background:\s*hsl\(var\(--destaque-suave\)\)/);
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
