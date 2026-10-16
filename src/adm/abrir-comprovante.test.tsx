import { afterEach, describe, expect, it, vi } from 'vitest';
import { abrirComprovante } from './pedido-adm';

afterEach(() => vi.restoreAllMocks());

describe('abrir o comprovante na tela do pedido', () => {
  it('pelo endereço do servidor (o arquivo não vem na resposta): abre o endereço numa aba nova', () => {
    const aberta = { opener: {} } as unknown as Window;
    const abrir = vi.spyOn(window, 'open').mockReturnValue(aberta);
    expect(abrirComprovante('/api/midia/comprovante/p1', 'image/png')).toBe('');
    expect(abrir).toHaveBeenCalledWith('/api/midia/comprovante/p1', '_blank');
    expect(aberta.opener).toBeNull();
  });

  it('com a janela bloqueada, pede para permitir pop-ups', () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    expect(abrirComprovante('/api/midia/comprovante/p1', 'image/png')).toBe('Permita Pop-ups para Ver o Comprovante.');
  });
});
