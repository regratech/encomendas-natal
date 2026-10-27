/**
 * O redesign das telas de acesso (16/10/2026, o desenho que a dona escolheu): Entrar e Criar Conta com o painel da
 * esquerda no computador e o cartão só no celular, os campos com ícone, o olho da senha, "Lembrar de Mim" (que vai para
 * o servidor), "Esqueceu Sua Senha?", "Continuar com Google" e, sobretudo, todas as cores vindas do tema.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { acessoLocal } from '@/autenticacao/acesso';
import { aplicarConjunto, ID_DO_ESTILO_DA_IDENTIDADE } from '@/componentes/identidade-visual';
import { criarAcessoRemoto } from '@/dados/remotos';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { renderizarApp } from '../../testes/renderizar';

const moldura = () => document.querySelector('[data-tela-de-acesso]') as HTMLElement;
const painel = () => document.querySelector('[data-painel-de-acesso]') as HTMLElement;

describe('Entrar (redesign)', () => {
  it('tem o título, o subtítulo, o painel da esquerda, os campos com rótulo, o olho da senha e os links', async () => {
    const u = userEvent.setup();
    renderizarApp('/entrar');
    expect(screen.getByRole('heading', { name: 'Entrar', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Acesse sua conta e continue suas encomendas.')).toBeInTheDocument();
    expect(within(painel()).getByText('Que bom ter você de volta')).toBeInTheDocument();
    expect(within(painel()).getByText(/Entre para fazer suas encomendas, acompanhar/)).toBeInTheDocument();

    const senha = screen.getByLabelText('Senha');
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('type', 'email');
    expect(senha).toHaveAttribute('type', 'password');
    await u.click(screen.getByRole('button', { name: 'Mostrar senha' }));
    expect(senha).toHaveAttribute('type', 'text');
    await u.click(screen.getByRole('button', { name: 'Esconder senha' }));
    expect(senha).toHaveAttribute('type', 'password');

    expect(screen.getByRole('checkbox', { name: 'Lembrar de mim' })).toBeChecked();
    expect(screen.getByRole('link', { name: 'Esqueceu sua senha?' })).toHaveAttribute('href', '/recuperar-senha');
    expect(screen.getByRole('link', { name: 'Criar conta' })).toHaveAttribute('href', '/criar-conta');
    expect(screen.getByRole('button', { name: 'Continuar com Google' })).toBeDisabled();
    // a frase do escudo ("Sua Conta É Segura…") saiu da tela de entrar, com o ícone (pedido da dona de 16/10)
    expect(document.body.textContent).not.toMatch(/Sua Conta É Segura|Seus dados Estão Protegidos/i);
    expect(moldura().querySelector('.lucide-shield-check')).toBeNull();
    // sem Termos de Uso nem Política de Privacidade: o sistema ainda não tem essas páginas
    expect(document.body.textContent).not.toMatch(/Termos|Privacidade/);
  });

  it('no celular é um cartão só: o painel some (só aparece do lg para cima), o logo e "Voltar ao início" ficam no alto, sem rolar para o lado', () => {
    renderizarApp('/entrar');
    expect(painel()).toHaveClass('hidden', 'lg:flex');
    const voltar = screen.getByRole('link', { name: 'Voltar ao início' });
    expect(voltar).toHaveAttribute('href', '/');
    expect(voltar.parentElement).toHaveClass('lg:hidden');
    expect(within(voltar.parentElement!).getByRole('link', { name: 'Início' })).toBeInTheDocument();
    // a moldura não deixa nada passar da largura da tela (360 px): largura cheia, sem mínimo, e o que sobra é cortado
    expect(moldura()).toHaveClass('w-full', 'min-w-0', 'overflow-hidden', 'px-4');
    // nenhuma largura fixa maior que a tela pequena (só máximos)
    for (const el of moldura().querySelectorAll('[class]')) {
      for (const [, px] of (el.getAttribute('class') ?? '').matchAll(/(?:^|\s)(?:w|min-w)-\[(\d+)px\]/g)) expect(Number(px)).toBeLessThanOrEqual(360);
    }
  });

  it('"Lembrar de mim" vai junto ao entrar: marcado, true; desmarcado, false', async () => {
    const repos = criarRepositoriosLocais(localStorage);
    await repos.contas.criar({ nome: 'Ana', sobrenome: 'Souza', email: 'ana@ex.com', senha: 'segredo1' });
    const acesso = acessoLocal(repos);
    const entrar = vi.spyOn(acesso, 'entrar');
    for (const marcado of [true, false]) {
      localStorage.removeItem('encomendas:sessao-cliente');
      entrar.mockClear();
      const u = userEvent.setup();
      const tela = renderizarApp('/entrar', { repositorios: repos, acesso });
      if (!marcado) await u.click(screen.getByRole('checkbox', { name: 'Lembrar de mim' }));
      await u.type(screen.getByLabelText('E-mail'), 'ana@ex.com');
      await u.type(screen.getByLabelText('Senha'), 'segredo1');
      await u.click(screen.getByRole('button', { name: 'Entrar' }));
      await screen.findByRole('heading', { name: 'Produtos', level: 1 });
      expect(entrar).toHaveBeenCalledWith('ana@ex.com', 'segredo1', undefined, marcado);
      tela.unmount();
    }
  });

  it('o acesso pelo servidor manda o `lembrar` no pedido de entrar', async () => {
    const corpos: unknown[] = [];
    const buscar = vi.fn(async (_endereco: string, opcoes?: RequestInit) => {
      corpos.push(JSON.parse(String(opcoes?.body)));
      return new Response(JSON.stringify({ papel: 'cliente', destino: '/' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    const acesso = criarAcessoRemoto('/api', buscar);
    await acesso.entrar('ana@ex.com', 'segredo1', undefined, false).catch(() => undefined);
    await acesso.entrar('ana@ex.com', 'segredo1', '/finalizar', true).catch(() => undefined);
    expect(buscar.mock.calls.map(([endereco]) => endereco)).toEqual(['/api/sessao/entrar', '/api/sessao/entrar']);
    expect(corpos).toEqual([
      { email: 'ana@ex.com', senha: 'segredo1', lembrar: false },
      { email: 'ana@ex.com', senha: 'segredo1', voltar: '/finalizar', lembrar: true },
    ]);
  });
});

describe('Criar conta (redesign)', () => {
  it('tem os campos de sempre, a dica da senha, o olho, a nota do escudo, "Criar minha conta" e o caminho de volta para Entrar', async () => {
    const u = userEvent.setup();
    renderizarApp('/criar-conta');
    expect(screen.getByRole('heading', { name: 'Criar conta', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Preencha os dados abaixo para começar.')).toBeInTheDocument();
    expect(within(painel()).getByText('Vamos começar sua encomenda?')).toBeInTheDocument();
    expect(within(painel()).getByText('Crie sua conta para encomendar e acompanhar tudo em um só lugar.')).toBeInTheDocument();
    for (const rotulo of ['Nome', 'Sobrenome', 'E-mail']) expect(screen.getByLabelText(rotulo)).toBeInTheDocument();
    const senha = screen.getByLabelText('Senha');
    expect(senha).toHaveAccessibleDescription('Pelo menos 6 caracteres');
    await u.click(screen.getByRole('button', { name: 'Mostrar senha' }));
    expect(senha).toHaveAttribute('type', 'text');
    expect(screen.queryByText(/Sua conta com segurança/)).toBeNull(); // a frase saiu a pedido da dona (16/10/2026)
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/entrar');
    expect(screen.getByRole('button', { name: 'Continuar com Google' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar ao início' })).toHaveAttribute('href', '/');
    // a validação de sempre
    await u.click(screen.getByRole('button', { name: 'Criar minha conta' }));
    expect(await screen.findByText('Informe o nome.')).toBeInTheDocument();
    expect(screen.getByText('Use pelo menos 6 caracteres.')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Termos|Privacidade/);
  });
});

describe('as cores das telas de acesso vêm do tema', () => {
  const ARQUIVOS = ['area-de-acesso.tsx', 'entrar.tsx', 'criar-conta.tsx'].map((nome) => join(__dirname, nome));

  it('nenhuma cor escrita à mão (hex, rgb, hsl com números) nos arquivos das telas', () => {
    for (const arquivo of ARQUIVOS) {
      const codigo = readFileSync(arquivo, 'utf8');
      expect(codigo).not.toMatch(/#[0-9a-f]{3,8}\b/i);
      expect(codigo).not.toMatch(/rgba?\(|hsla?\(\s*\d/i);
    }
  });

  it('o painel, o botão, o traço, os arcos e os links usam as classes do tema; trocar o conjunto troca as variáveis', () => {
    renderizarApp('/entrar');
    expect(painel()).toHaveClass('bg-accent');
    expect(screen.getByRole('button', { name: 'Entrar' })).toHaveClass('bg-primary', 'text-primary-foreground');
    expect(painel().querySelector('span.bg-primary')).not.toBeNull();
    const arcos = moldura().querySelectorAll('svg path[stroke="currentColor"]');
    expect(arcos.length).toBeGreaterThan(0);
    for (const arco of arcos) expect(arco.closest('svg')!.getAttribute('class')).toMatch(/text-primary\//);
    expect(screen.getByRole('link', { name: 'Esqueceu sua senha?' })).toHaveClass('text-primary-forte', 'focus-visible:ring-ring');
    expect(moldura()).toHaveClass('bg-background');
    expect(moldura().className).toContain('hsl(var(--destaque-suave))');

    const variaveis = () => document.getElementById(ID_DO_ESTILO_DA_IDENTIDADE)!.textContent!;
    aplicarConjunto({ conjunto: 'ocre' });
    const ocre = variaveis();
    aplicarConjunto({ conjunto: 'azul-petroleo' });
    const azul = variaveis();
    expect(azul).not.toBe(ocre);
    for (const nome of ['--destaque:', '--destaque-forte:', '--destaque-suave:']) expect(azul).toContain(nome);
  });
});
