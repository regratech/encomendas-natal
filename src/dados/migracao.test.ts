import { describe, expect, it } from 'vitest';
import { deveMigrarDadosAntigos } from './migracao';

/**
 * Entrar geral na raiz (04/11/2026): os dados antigos do navegador são do Regra 3, que agora abre em `/regra3`. Só lá
 * eles são oferecidos ao servidor (nunca na raiz, que não é buffet nenhum, nem na loja de outro buffet).
 */
describe('os dados antigos do navegador só vão no Regra 3', () => {
  it('na raiz e em outros buffets, não', () => {
    expect(deveMigrarDadosAntigos('/')).toBe(false);
    expect(deveMigrarDadosAntigos('/adm/pedidos')).toBe(false);
    expect(deveMigrarDadosAntigos('/fulano/adm')).toBe(false);
  });

  it('em /regra3, sim', () => {
    expect(deveMigrarDadosAntigos('/regra3')).toBe(true);
    expect(deveMigrarDadosAntigos('/regra3/adm')).toBe(true);
  });
});
