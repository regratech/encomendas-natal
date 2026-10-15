import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CalendarDays } from 'lucide-react';
import * as React from 'react';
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
    expect(seletor).toHaveClass('seletor', 'appearance-none', 'h-11', 'bg-card', '[&_option]:bg-card', '[&_option]:text-foreground');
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

  it('o texto escolhido fica entre o recuo da esquerda e a seta, com reticências, e acompanha a troca (também a de fora)', async () => {
    const u = userEvent.setup();
    const LONGO = 'Uma opção com um texto bem comprido que não cabe no seletor';
    function Controlado() {
      const [v, setV] = React.useState('a');
      return (
        <>
          <Seletor aria-label="Longo" value={v} onChange={(e) => setV(e.target.value)} className="h-10 pl-3 pr-8">
            <option value="a">Curto</option>
            <option value="b">{LONGO}</option>
          </Seletor>
          <button type="button" onClick={() => setV('a')}>
            Voltar
          </button>
        </>
      );
    }
    render(<Controlado />);
    const seletor = screen.getByRole('combobox', { name: 'Longo' });
    const contorno = seletor.closest('[data-seletor]')!;
    expect(contorno).toHaveAttribute('data-rotulo', 'Curto');
    // o recuo da seta é sempre reservado, mesmo quando a tela passa outro recuo; o texto do <select> fica transparente
    expect(seletor).toHaveClass('pr-12', 'pl-3.5', 'text-transparent', 'h-10');
    expect(seletor).not.toHaveClass('pr-8');
    // quem mostra o texto é o contorno: cortado com reticências, terminando antes da seta
    expect(contorno).toHaveClass('after:content-[attr(data-rotulo)]', 'after:text-ellipsis', 'after:overflow-hidden', 'after:whitespace-nowrap', 'after:right-12', 'after:left-3.5', 'after:top-1/2');
    // a seta fica acima do texto
    expect(contorno.querySelector('svg')!.parentElement).toHaveClass('z-[2]', 'right-3');
    await u.selectOptions(seletor, 'b');
    expect(contorno).toHaveAttribute('data-rotulo', LONGO);
    await u.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(contorno).toHaveAttribute('data-rotulo', 'Curto');
  });

  it('compacto e com ícone: recuos próprios, também no texto mostrado', () => {
    render(
      <Seletor compacto icone={<CalendarDays />} aria-label="Data" defaultValue="x">
        <option value="x">Sem data</option>
      </Seletor>,
    );
    const seletor = screen.getByRole('combobox', { name: 'Data' });
    expect(seletor).toHaveClass('h-9', 'pr-9', 'pl-8');
    expect(seletor.closest('[data-seletor]')).toHaveClass('after:right-9', 'after:left-8', 'after:text-[13px]');
    expect(seletor.closest('[data-seletor]')).toHaveAttribute('data-rotulo', 'Sem data');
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
