import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { acessoLocal, type Acesso } from '@/autenticacao/acesso';
import { ProvedorDeSessao } from '@/autenticacao/sessao';
import { ProvedorDeDados } from '@/dados/contexto';
import { criarRepositoriosLocais } from '@/dados/repositorios';
import { CartaoDaVitrine, CartaoDaVitrineComEndereco } from './cartao-da-vitrine';

/** "Sua vitrine" (pedido da dona de 04/11/2026): o endereço da loja do buffet, para abrir e copiar. */
const ENDERECO = 'https://menu.festasalva.com.br/buffet-a';

describe('o cartão Sua vitrine', () => {
  it('mostra o endereço sem o protocolo, como link para o endereço completo', () => {
    render(<CartaoDaVitrineComEndereco endereco={ENDERECO} />);
    expect(screen.getByRole('heading', { name: 'Sua vitrine' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'menu.festasalva.com.br/buffet-a' })).toHaveAttribute('href', ENDERECO);
    const abrir = screen.getByRole('link', { name: 'Abrir a vitrine em outra aba' });
    expect(abrir).toHaveAttribute('href', ENDERECO);
    expect(abrir).toHaveAttribute('target', '_blank');
    expect(abrir).toHaveAttribute('rel', 'noreferrer');
  });

  it('Copiar põe o endereço completo na área de transferência e vira Copiado', async () => {
    const u = userEvent.setup();
    const escrever = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: escrever }, configurable: true });
    render(<CartaoDaVitrineComEndereco endereco={ENDERECO} />);
    await u.click(screen.getByRole('button', { name: 'Copiar' }));
    expect(escrever).toHaveBeenCalledWith(ENDERECO);
    expect(await screen.findByRole('button', { name: 'Copiado' })).toBeInTheDocument();
  });

  it('sem endereço na sessão, não mostra nada', async () => {
    const repositorios = criarRepositoriosLocais(localStorage);
    const acesso: Acesso = acessoLocal(repositorios);
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <ProvedorDeDados repositorios={repositorios} acesso={acesso}>
          <ProvedorDeSessao>
            <CartaoDaVitrine />
          </ProvedorDeSessao>
        </ProvedorDeDados>
      </QueryClientProvider>,
    );
    await Promise.resolve();
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText('Sua vitrine')).toBeNull();
  });
});
