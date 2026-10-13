import { describe, expect, it } from 'vitest';
import { MENU_DO_ADM } from '@/adm/menu-lateral';
import { areaDoCaminho, AREAS, AREAS_DO_PERFIL, ehPerfil, PERFIS, podeAbrirCaminho, podeAcessar, type Area } from './permissoes';

describe('permissões por perfil', () => {
  it('os perfis são o administrador, o entregador e a cozinha; o administrador acessa todo o ADM', () => {
    expect(PERFIS).toEqual(['adm', 'entregador', 'cozinha']);
    const doAdm = (Object.keys(AREAS) as Area[]).filter((a) => AREAS[a].startsWith('/adm/'));
    for (const area of doAdm) expect(podeAcessar('adm', area), area).toBe(true);
    expect(AREAS_DO_PERFIL.adm).toEqual(doAdm);
    // a tela do entregador é só de quem tem entregas atribuídas
    expect(podeAcessar('adm', 'entregas-do-entregador')).toBe(false);
  });
  it('o entregador só abre a tela própria dele (fora do ADM); nada do ADM', () => {
    expect(AREAS['entregas-do-entregador']).toBe('/entregador');
    expect(AREAS_DO_PERFIL.entregador).toEqual(['entregas-do-entregador']);
    expect(podeAbrirCaminho('entregador', '/entregador')).toBe(true);
    for (const area of Object.keys(AREAS) as Area[]) if (area !== 'entregas-do-entregador') expect(podeAcessar('entregador', area), area).toBe(false);
    expect(podeAbrirCaminho('entregador', '/adm/entregas')).toBe(false);
  });
  it('a cozinha só abre a área da cozinha (quando ela existir); nada de pedidos, entregas, equipe ou configurações', () => {
    expect(ehPerfil('cozinha')).toBe(true);
    expect(AREAS_DO_PERFIL.cozinha.every((a) => (a as string) === 'cozinha')).toBe(true);
    for (const area of ['pedidos', 'entregas', 'equipe', 'configuracoes', 'relatorio', 'entregas-do-entregador'] as Area[]) expect(podeAcessar('cozinha', area), area).toBe(false);
  });
  it('perfil desconhecido não acessa nada', () => {
    expect(ehPerfil('funcionario')).toBe(false);
    expect(podeAcessar('funcionario', 'pedidos')).toBe(false);
    expect(podeAbrirCaminho('visitante', '/adm/entregas')).toBe(false);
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
