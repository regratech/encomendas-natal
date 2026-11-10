import { render, screen } from '@testing-library/react';
import { Palette, Store } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { CartaoDaVitrineComEndereco } from './cartao-da-vitrine';
import { AbasDasSecoes, GrupoDaSecao, SecaoDeConfiguracao } from './secao-de-configuracao';

/** Os títulos das Configurações (pedido da dona de 10/11/2026: alguns estavam "bugados"), iguais em todas as partes. */
describe('os títulos das partes das Configurações', () => {
  it('o título fica no meio da altura do ícone, quebra a linha sem passar por cima, no mesmo tamanho em todas', () => {
    render(<SecaoDeConfiguracao titulo="Contato do responsável pelo buffet" icone={Store}>{() => <p>miolo</p>}</SecaoDeConfiguracao>);
    const cabecalho = document.querySelector('[data-cabecalho-da-secao]')!;
    expect(cabecalho).toHaveClass('items-center');
    expect(cabecalho).not.toHaveClass('items-start');
    const titulo = screen.getByRole('heading', { level: 2, name: 'Contato do responsável pelo buffet' });
    expect(titulo).toHaveClass('font-titulo', 'text-lg', 'font-semibold', 'break-words');
    expect(cabecalho.querySelector('span')).not.toHaveClass('mt-0.5');
  });

  it('"Sua vitrine" usa o mesmo cartão e o mesmo cabeçalho das outras partes, sem margem a mais embaixo', () => {
    render(<CartaoDaVitrineComEndereco endereco="https://menu.festasalva.com.br/buffet-a" />);
    const secao = screen.getByRole('region', { name: 'Sua vitrine' });
    expect(secao).toHaveClass('cartao');
    expect(secao).not.toHaveClass('mb-6');
    expect(secao.querySelector('[data-cabecalho-da-secao]')).toContainElement(screen.getByRole('heading', { level: 2, name: 'Sua vitrine' }));
  });

  it('a lista das páginas fica abaixo da barra do topo ao rolar, e só vira coluna em tela bem larga', () => {
    render(<AbasDasSecoes partes={[{ id: 'a', titulo: 'Uma', icone: Store }, { id: 'b', titulo: 'Outra', icone: Palette }]} ativa="a" aoEscolher={() => undefined} />);
    const lista = screen.getByRole('tablist');
    expect(lista).toHaveClass('xl:sticky', 'xl:top-[calc(4rem+1.5rem+var(--altura-do-aviso,0px))]', 'xl:grid-cols-1');
    expect(lista.className).not.toMatch(/\blg:/);
  });

  it('um grupo dentro de uma parte: o título pequeno e a frase de uma linha embaixo', () => {
    render(
      <GrupoDaSecao titulo="Logos" descricao="Uma frase.">
        <p>miolo</p>
      </GrupoDaSecao>,
    );
    const titulo = screen.getByRole('heading', { level: 3, name: 'Logos' });
    expect(titulo.closest('[data-grupo-da-secao]')).toHaveTextContent('Uma frase.');
  });
});
