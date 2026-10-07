import { within } from '@testing-library/react';

/** Texto da célula da `linha` na coluna cujo nome completo (title do cabeçalho) é `coluna`. */
export function celula(linha: HTMLElement, coluna: string) {
  const tabela = linha.closest('table')!;
  const indice = within(tabela).getAllByRole('columnheader').findIndex((c) => c.getAttribute('title') === coluna);
  return linha.children[indice].textContent!.replace(/ /g, ' ');
}
