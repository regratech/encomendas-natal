import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { CaixaDeSelecao } from './caixa-de-selecao';

describe('CaixaDeSelecao', () => {
  it('é uma caixa nativa por baixo, com o rótulo clicável: clicar no texto marca e desmarca', async () => {
    const u = userEvent.setup();
    const aoMudar = vi.fn();
    render(<CaixaDeSelecao rotulo="Outra Pessoa Vai Receber" onChange={(e) => aoMudar(e.target.checked)} />);
    const caixa = screen.getByRole('checkbox', { name: 'Outra Pessoa Vai Receber' });
    expect(caixa.tagName).toBe('INPUT');
    expect(caixa).toHaveAttribute('type', 'checkbox');
    expect(caixa).not.toBeChecked();
    await u.click(screen.getByText('Outra Pessoa Vai Receber'));
    expect(caixa).toBeChecked();
    expect(aoMudar).toHaveBeenLastCalledWith(true);
    await u.click(caixa);
    expect(caixa).not.toBeChecked();
    expect(aoMudar).toHaveBeenLastCalledWith(false);
  });

  it('sem rótulo visível, usa o aria-label; o espaço do teclado marca', async () => {
    const u = userEvent.setup();
    render(<CaixaDeSelecao aria-label="Selecionar Pedido #10" />);
    const caixa = screen.getByRole('checkbox', { name: 'Selecionar Pedido #10' });
    caixa.focus();
    await u.keyboard(' ');
    expect(caixa).toBeChecked();
  });

  it('o visual é próprio (a caixa nativa fica invisível por baixo) e o sinal de marcado e o de "alguns" são só decorativos', () => {
    const { container } = render(<CaixaDeSelecao rotulo="Todos" defaultChecked />);
    const caixa = screen.getByRole('checkbox', { name: 'Todos' });
    expect(caixa).toHaveClass('appearance-none');
    const sinais = container.querySelectorAll('svg');
    expect(sinais).toHaveLength(2);
    sinais.forEach((s) => expect(s).toHaveAttribute('aria-hidden', 'true'));
  });

  it('o estado "alguns marcados" (indeterminado) vai para a caixa nativa e sai quando deixa de valer', () => {
    const ref = createRef<HTMLInputElement>();
    const { rerender } = render(<CaixaDeSelecao ref={ref} rotulo="Selecionar Todos" indeterminado checked={false} onChange={() => {}} />);
    const caixa = screen.getByRole('checkbox', { name: 'Selecionar Todos' }) as HTMLInputElement;
    expect(caixa.indeterminate).toBe(true);
    expect(ref.current).toBe(caixa);
    rerender(<CaixaDeSelecao ref={ref} rotulo="Selecionar Todos" checked onChange={() => {}} />);
    expect(caixa.indeterminate).toBe(false);
    expect(caixa).toBeChecked();
  });

  it('desativada não muda e o rótulo fica apagado', async () => {
    const u = userEvent.setup();
    render(<CaixaDeSelecao rotulo="Falta: Farinha" disabled />);
    const caixa = screen.getByRole('checkbox', { name: 'Falta: Farinha' });
    expect(caixa).toBeDisabled();
    await u.click(screen.getByText('Falta: Farinha'));
    expect(caixa).not.toBeChecked();
    expect(caixa.closest('label')).toHaveClass('cursor-not-allowed');
  });
});
