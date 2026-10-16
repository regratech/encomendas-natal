/**
 * Preparação dos testes de tela: comparações do jest-dom (toBeInTheDocument…), o que falta no jsdom
 * (ResizeObserver, usado pelos componentes Radix; rolagem da janela), o `Request` que o roteador de dados
 * consegue criar e tela limpa entre um teste e outro.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { registrarAcessoLocal } from '@/autenticacao/acesso';
import { criarAcessoLocal } from '@/autenticacao/acesso-local';
import { aplicarTema } from '@/lib/tema';

class ResizeObserverDeTeste {
  observe() {}
  unobserve() {}
  disconnect() {}
}

/**
 * O roteador de dados cria `new Request(url, { signal })` com o AbortSignal do jsdom, que o `Request` do Node
 * recusa. O app não tem loaders (não há o que cancelar), então o sinal recebido é descartado.
 */
class RequestSemSinal extends Request {
  constructor(entrada: RequestInfo | URL, opcoes: RequestInit = {}) {
    const { signal: _sinal, ...resto } = opcoes;
    super(entrada, resto);
  }
}

globalThis.ResizeObserver ??= ResizeObserverDeTeste;
globalThis.Request = RequestSemSinal;
window.scrollTo = () => undefined;

// Nenhum teste sai para a rede: a busca do CEP (ViaCEP) falha, a não ser que o teste troque o fetch.
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('sem rede nos testes')));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  // cada teste começa no Modo Claro, o padrão (como a primeira visita)
  aplicarTema('claro');
});

// As telas dos testes usam os repositórios locais: o acesso (quem entrou) fica guardado no navegador do teste.
registrarAcessoLocal(criarAcessoLocal);
