import { afterEach, describe, expect, it, vi } from 'vitest';

describe('o título da aba com o aviso de pedido novo', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('o aviso fica por cima; ao sair, volta o título do buffet de agora (também o que mudou durante o aviso)', async () => {
    vi.stubGlobal('document', { title: 'Regra 3' });
    vi.resetModules();
    const { avisarNoTitulo, definirTituloDaAba, tirarAvisoDoTitulo } = await import('./titulo-da-aba');
    definirTituloDaAba('Gastrôh');
    expect(document.title).toBe('Gastrôh');
    avisarNoTitulo('(1) Novo pedido!');
    definirTituloDaAba('Gastrôh Buffet');
    expect(document.title).toBe('(1) Novo pedido!');
    tirarAvisoDoTitulo();
    expect(document.title).toBe('Gastrôh Buffet');
    tirarAvisoDoTitulo();
    expect(document.title).toBe('Gastrôh Buffet');
  });
});
