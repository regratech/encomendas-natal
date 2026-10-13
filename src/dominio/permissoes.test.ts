import { describe, expect, it } from 'vitest';
import { MENU_DO_ADM } from '@/adm/menu-lateral';
import { areaDoCaminho, AREAS, AREAS_DO_PERFIL, ehPerfil, PERFIS, podeAbrirCaminho, podeAcessar, type Area } from './permissoes';

describe('permissões por perfil', () => {
  it('hoje só existe o administrador, e ele acessa todas as áreas', () => {
    expect(PERFIS).toEqual(['adm']);
    for (const area of Object.keys(AREAS) as Area[]) expect(podeAcessar('adm', area), area).toBe(true);
    expect(AREAS_DO_PERFIL.adm).toEqual(Object.keys(AREAS));
  });
  it('perfil desconhecido não acessa nada', () => {
    expect(ehPerfil('cozinha')).toBe(false);
    expect(podeAcessar('cozinha', 'pedidos')).toBe(false);
    expect(podeAbrirCaminho('entregador', '/adm/entregas')).toBe(false);
  });
  it('descobre a área pelo caminho', () => {
    expect(areaDoCaminho('/adm/pedidos')).toBe('pedidos');
    expect(areaDoCaminho('/adm/pedidos/123/comanda')).toBe('pedidos');
    expect(areaDoCaminho('/adm/insumos/importar?passo=2')).toBe('insumos');
    expect(areaDoCaminho('/adm/compras/')).toBe('compras');
    expect(areaDoCaminho('/adm/pedidosx')).toBeNull();
    expect(areaDoCaminho('/finalizar')).toBeNull();
    expect(podeAbrirCaminho('adm', '/adm/receitas/bolo')).toBe(true);
    expect(podeAbrirCaminho('adm', '/adm/nao-existe')).toBe(false);
  });
  it('toda entrada do menu lateral de hoje é de uma área conhecida', () => {
    const caminhos = MENU_DO_ADM.flatMap((g) => (g.itens ? g.itens.map((i) => i.para) : [g.para!]));
    for (const caminho of caminhos) expect(podeAbrirCaminho('adm', caminho), caminho).toBe(true);
  });
});
