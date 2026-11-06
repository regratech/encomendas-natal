import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { acessoLocal, type Acesso, type EstadoDaSessao } from '@/autenticacao/acesso';
import { ProvedorDeSessao } from '@/autenticacao/sessao';
import { ProvedorDaIdentidade } from '@/componentes/identidade-visual';
import { ProvedorDeDados } from '@/dados/contexto';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { ErroDeAcesso } from '@/dominio/erros';
import { MENSAGEM_ENTRADA_GERAL_INCORRETA } from '../../server/app';
import { renderizarApp } from '../../testes/renderizar';
import { EntrarGeral } from './entrar-geral';

/**
 * Entrar geral na raiz (pedido da dona de 04/11/2026): na raiz do endereço principal, a página de entrar dos
 * administradores dos buffets (só e-mail e senha; sem Google e sem Criar conta). O servidor diz para onde ir.
 */

/** Um acesso falso na raiz: ninguém entrou (ou o ADM, com `adm`), e o `entrar` do servidor. */
function acessoDaRaiz(entrar: Acesso['entrar'], adm = false): Acesso {
  const repositorios = criarRepositoriosLocais(localStorage);
  const estado: EstadoDaSessao = { adm, equipe: null, cliente: null, raiz: true };
  return { ...acessoLocal(repositorios), imediato: () => ({ adm, esperarEquipe: false, raiz: true }), estado: async () => estado, entrar };
}

function montar(acesso: Acesso, ir = vi.fn()) {
  const repositorios = criarRepositoriosLocais(localStorage);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ProvedorDeDados repositorios={repositorios} acesso={acesso}>
        <ProvedorDaIdentidade>
          <ProvedorDeSessao>
            <MemoryRouter initialEntries={['/']}>
              <Routes>
                <Route path="/adm/pedidos" element={<p>Página dos pedidos</p>} />
                <Route path="*" element={<EntrarGeral ir={ir} />} />
              </Routes>
            </MemoryRouter>
          </ProvedorDeSessao>
        </ProvedorDaIdentidade>
      </ProvedorDeDados>
    </QueryClientProvider>,
  );
  return ir;
}

async function preencherEEntrar() {
  const u = userEvent.setup();
  await u.type(screen.getByLabelText('E-mail'), 'ana@a.com');
  await u.type(screen.getByLabelText('Senha'), 'senha-ana1');
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('a página de entrar geral', () => {
  it('entra e vai para o destino do servidor', async () => {
    const entrar = vi.fn(async () => ({ papel: 'adm' as const, destino: '/adm/pedidos' }));
    const ir = montar(acessoDaRaiz(entrar));
    await preencherEEntrar();
    await waitFor(() => expect(ir).toHaveBeenCalledWith('/adm/pedidos'));
    expect(entrar).toHaveBeenCalledWith('ana@a.com', 'senha-ana1', undefined, true);
  });

  it('mostra a recusa do servidor', async () => {
    const entrar = vi.fn(async () => {
      throw new ErroDeAcesso(MENSAGEM_ENTRADA_GERAL_INCORRETA);
    });
    const ir = montar(acessoDaRaiz(entrar));
    await preencherEEntrar();
    expect(await screen.findByText(MENSAGEM_ENTRADA_GERAL_INCORRETA)).toBeInTheDocument();
    expect(ir).not.toHaveBeenCalled();
  });

  it('não tem Google nem Criar conta', async () => {
    montar(acessoDaRaiz(vi.fn()));
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.getByText('Acesso dos administradores dos buffets.')).toBeInTheDocument();
    expect(screen.queryByText('Criar conta')).toBeNull();
    expect(screen.queryByRole('button', { name: /Google/ })).toBeNull();
  });

  it('tem o painel da esquerda igual ao do cliente', async () => {
    montar(acessoDaRaiz(vi.fn()));
    expect(await screen.findByText('Que bom ter você de volta')).toBeInTheDocument();
    expect(screen.queryByText('Voltar ao início')).toBeNull();
    expect(screen.getByText('Entre para cuidar das encomendas, dos produtos e das entregas do seu buffet.')).toBeInTheDocument();
  });

  it('no lugar do logo, a palavra ADMINISTRADOR: no painel da esquerda (computador) e no alto do cartão (celular)', async () => {
    montar(acessoDaRaiz(vi.fn()));
    await screen.findByText('Que bom ter você de volta');
    const palavras = screen.getAllByText('ADMINISTRADOR');
    expect(palavras).toHaveLength(2);
    const painel = document.querySelector('[data-painel-de-acesso]');
    expect(painel).toContainElement(palavras[0]);
    expect(painel).not.toContainElement(palavras[1]);
    expect(screen.queryAllByTitle('Início')).toHaveLength(0);
  });

  it('com o ADM já aberto, vai para /adm/pedidos', async () => {
    montar(acessoDaRaiz(vi.fn(), true));
    expect(await screen.findByText('Página dos pedidos')).toBeInTheDocument();
  });

  it('na raiz, / é a página de entrar geral e não a loja', async () => {
    renderizarApp('/', { acesso: acessoDaRaiz(vi.fn()) });
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.getByText('Acesso dos administradores dos buffets.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Buscar produto')).toBeNull();
    expect(screen.queryByLabelText('Abrir busca')).toBeNull();
  });
});
