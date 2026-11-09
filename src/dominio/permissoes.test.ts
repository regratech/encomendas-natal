import { describe, expect, it } from 'vitest';
import { MENU_DO_ADM } from '@/adm/menu-lateral';
import { areaDoCaminho, AREAS, AREAS_DO_PERFIL, ehPerfil, PERFIS, podeAbrirCaminho, podeAcessar, type Area } from './permissoes';

describe('permissões por perfil', () => {
  it('os perfis são o administrador, o entregador e a cozinha; o administrador acessa todo o ADM', () => {
    expect(PERFIS).toEqual(['adm', 'entregador', 'cozinha']);
    const doAdm = (Object.keys(AREAS) as Area[]).filter((a) => AREAS[a].startsWith('/adm/'));
    for (const area of doAdm) expect(podeAcessar('adm', area), area).toBe(true);
    expect(AREAS_DO_PERFIL.adm).toEqual(doAdm);
    // as telas próprias do entregador e da cozinha são das contas da equipe
    expect(podeAcessar('adm', 'entregas-do-entregador')).toBe(false);
    expect(podeAcessar('adm', 'comandas-da-cozinha')).toBe(false);
  });
  it('o entregador só abre a tela própria dele (fora do ADM); nada do ADM', () => {
    expect(AREAS['entregas-do-entregador']).toBe('/entregador');
    expect(AREAS_DO_PERFIL.entregador).toEqual(['entregas-do-entregador']);
    expect(podeAbrirCaminho('entregador', '/entregador')).toBe(true);
    for (const area of Object.keys(AREAS) as Area[]) if (area !== 'entregas-do-entregador') expect(podeAcessar('entregador', area), area).toBe(false);
    expect(podeAbrirCaminho('entregador', '/adm/entregas')).toBe(false);
  });
  it('a cozinha só abre a tela própria dela (/cozinha, fora do ADM); nada do ADM, nem a aba Cozinha da Produção', () => {
    expect(ehPerfil('cozinha')).toBe(true);
    expect(AREAS['comandas-da-cozinha']).toBe('/cozinha');
    expect(AREAS.cozinha).toBe('/adm/cozinha');
    expect(AREAS_DO_PERFIL.cozinha).toEqual(['comandas-da-cozinha']);
    expect(podeAbrirCaminho('cozinha', '/cozinha')).toBe(true);
    expect(podeAbrirCaminho('cozinha', '/adm/cozinha')).toBe(false);
    for (const area of Object.keys(AREAS) as Area[]) if (area !== 'comandas-da-cozinha') expect(podeAcessar('cozinha', area), area).toBe(false);
    expect(podeAbrirCaminho('cozinha', '/adm/configuracoes/acessos')).toBe(false);
  });
  it('Acessos da equipe é uma área só do administrador, dentro de Configurações (/adm/configuracoes/acessos)', () => {
    expect(AREAS.usuarios).toBe('/adm/configuracoes/acessos');
    expect(podeAcessar('adm', 'usuarios')).toBe(true);
    expect(podeAcessar('entregador', 'usuarios')).toBe(false);
    expect(podeAcessar('cozinha', 'usuarios')).toBe(false);
    // o caminho mais comprido é reconhecido antes de Configurações; os endereços antigos não são área nenhuma (só redirecionam)
    expect(areaDoCaminho('/adm/configuracoes/acessos')).toBe('usuarios');
    expect(areaDoCaminho('/adm/configuracoes')).toBe('configuracoes');
    expect(areaDoCaminho('/adm/usuarios')).toBeNull();
    expect(areaDoCaminho('/adm/equipe')).toBeNull();
  });
  it('o menu lateral segue a ordem combinada', () => {
    expect(MENU_DO_ADM.map((g) => g.nome)).toEqual(['Pedidos', 'Produção', 'Estoque', 'Cardápio', 'Nossos modelos', 'Relatório', 'Configurações']);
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
