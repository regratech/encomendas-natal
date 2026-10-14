import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MENU_DO_ADM, menuDoPerfil } from '@/adm/menu-lateral';
import { emTitulo } from '@/lib/titulo';
import * as permissoes from '@/dominio/permissoes';
import { abrirNoAdm } from '../../testes/estoque';
import { renderizarApp } from '../../testes/renderizar';

const menu = () => within(screen.getAllByRole('navigation', { name: 'Áreas da Administração' })[0]);

afterEach(() => vi.restoreAllMocks());

describe('ADM: grupo Estoque no menu lateral', () => {
  it('Estoque tem Insumos e Preparos Prontos, cada um abrindo a sua página (Movimentações saiu do menu)', async () => {
    const { u } = await abrirNoAdm('/adm/pedidos');
    await screen.findByRole('heading', { name: 'Todos os Pedidos', level: 1 });
    expect(menu().getByRole('button', { name: 'Estoque' })).toHaveAttribute('aria-expanded', 'false');
    await u.click(menu().getByRole('button', { name: 'Estoque' }));
    for (const [nome, rota] of [
      ['Insumos', '/adm/insumos'],
      ['Preparos Prontos', '/adm/preparos'],
    ]) {
      expect(menu().getByRole('link', { name: nome })).toHaveAttribute('href', rota);
      await u.click(menu().getByRole('link', { name: nome }));
      expect(await screen.findByRole('heading', { name: nome, level: 1 })).toBeInTheDocument();
      expect(menu().getByRole('link', { name: nome })).toHaveAttribute('aria-current', 'page');
    }
    expect(menu().queryByRole('link', { name: 'Movimentações' })).toBeNull();
  });

  it('aberta direto, a página de Estoque já vem com o grupo aberto', async () => {
    await abrirNoAdm('/adm/preparos');
    await screen.findByRole('heading', { name: 'Preparos Prontos', level: 1 });
    expect(menu().getByRole('button', { name: 'Estoque' })).toHaveAttribute('aria-expanded', 'true');
    expect(menu().getByRole('link', { name: 'Preparos Prontos' })).toHaveAttribute('aria-current', 'page');
  });

  it('todo nome do menu segue o padrão dos textos: cada palavra com maiúscula, as de ligação em minúscula', () => {
    const nomes = MENU_DO_ADM.flatMap((g) => [g.nome, ...(g.itens ?? []).map((i) => i.nome)]);
    expect(nomes).toContain('Todos os Pedidos');
    expect(nomes).toContain('Lista de Compras');
    expect(nomes).toContain('Ordem de Produção');
    for (const nome of nomes) expect(emTitulo(nome), nome).toBe(nome);
  });
});

describe('ADM: o que cada perfil vê sai de permissoes.ts (menu e rotas)', () => {
  it('o administrador vê o menu inteiro; a cozinha só vê a Cozinha; o entregador e um perfil desconhecido não veem nada', async () => {
    expect(menuDoPerfil('adm')).toEqual(MENU_DO_ADM);
    expect(menuDoPerfil('cozinha').map((g) => g.nome)).toEqual(['Cozinha']);
    expect(menuDoPerfil('entregador')).toEqual([]);
    expect(menuDoPerfil('funcionario')).toEqual([]);
  });

  it('área que o perfil não acessa some do menu (o grupo vazio também) e a rota leva à primeira área permitida', async () => {
    // um perfil que só não acessa Pedidos nem o Estoque (os perfis de verdade chegam na etapa 2)
    const semAcesso: permissoes.Area[] = ['pedidos', 'insumos', 'preparos'];
    vi.spyOn(permissoes, 'podeAcessar').mockImplementation((_perfil, area) => !semAcesso.includes(area));

    expect(menuDoPerfil('adm').map((g) => g.nome)).toEqual(['Pedidos', 'Produção', 'Cozinha', 'Cardápio', 'Relatório', 'Configurações']);
    expect(menuDoPerfil('adm')[0].itens?.map((i) => i.nome)).toEqual(['Entregas']);

    const { unmount } = await abrirNoAdm('/adm/insumos');
    expect(await screen.findByRole('heading', { name: 'Entregas', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Insumos' })).toBeNull();
    expect(menu().queryByRole('button', { name: 'Estoque' })).toBeNull();
    expect(menu().queryByRole('link', { name: 'Todos os Pedidos' })).toBeNull();
    expect(menu().getByRole('link', { name: 'Entregas' })).toHaveAttribute('aria-current', 'page');
    unmount();

    // a importação é da área Insumos: também fica fechada (a sessão continua aberta)
    renderizarApp('/adm/insumos/importar');
    expect(await screen.findByRole('heading', { name: 'Entregas', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Importar Planilha' })).toBeNull();
  });

  it('perfil sem área nenhuma vê o aviso, e nenhuma página', async () => {
    vi.spyOn(permissoes, 'podeAcessar').mockReturnValue(false);
    await abrirNoAdm('/adm/insumos');
    expect(await screen.findByRole('alert')).toHaveTextContent('Você Não Tem Acesso a Esta Área.');
    expect(screen.queryByRole('heading', { name: 'Insumos' })).toBeNull();
    expect(menu().queryAllByRole('link')).toEqual([]);
  });
});
