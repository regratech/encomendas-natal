import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';
import type { Repositorios } from '@/dados/repositorios';
import type { DadosDoInsumo, Insumo } from '@/dominio/insumos';
import type { NovaMovimentacao } from '@/dominio/estoque';
import { renderizarApp } from './renderizar';

export type Usuario = ReturnType<typeof userEvent.setup>;

/** Abre uma página do ADM já com a sessão iniciada. */
export async function abrirNoAdm(rota: string, repositorios?: Repositorios) {
  const u = userEvent.setup();
  const app = renderizarApp(rota, { repositorios });
  await u.type(await screen.findByLabelText('E-mail'), ACESSO_ADM.email);
  await u.type(screen.getByLabelText('Senha'), ACESSO_ADM.senha);
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
  return { u, ...app };
}

/** Um insumo de teste (categoria "Zeta", 1000 g a R$ 20,00), com o que o teste trocar. */
export function criarInsumo(repos: Repositorios, dados: Partial<DadosDoInsumo> & { nome: string }): Promise<Insumo> {
  return repos.insumos.salvar({ categoria: 'Zeta', unidade: 'g', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1000, alertaQuando: 'atingir', ...dados });
}

let operacao = 0;
/** Lança uma movimentação direto no repositório (cada chamada com a sua chave). */
export function lancar(repos: Repositorios, nova: Omit<NovaMovimentacao, 'chaveDaOperacao'>) {
  return repos.estoque.lancar({ ...nova, chaveDaOperacao: `teste-${++operacao}` });
}

/** O cartão (linha da lista) que mostra este nome. */
export const cartaoDe = (nome: string) => screen.getByText(nome).closest('li') as HTMLElement;
