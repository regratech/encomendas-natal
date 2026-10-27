/**
 * A loja só abre com a conta do cliente (26/10/2026): os testes que abrem a loja entram antes com uma cliente de teste,
 * guardada no navegador do teste (o acesso local). Devolve a conta.
 */
import { criarRepositoriosLocais, type Repositorios } from '@/dados/repositorios';

export const CLIENTE_DE_TESTE = { nome: 'Clara', sobrenome: 'Teste', email: 'clara@teste.invalid', senha: 'cliente-de-teste' } as const;

export async function entrarComoCliente(repositorios: Repositorios = criarRepositoriosLocais(localStorage)) {
  const conta = await repositorios.contas.criar({ ...CLIENTE_DE_TESTE });
  localStorage.setItem('encomendas:sessao-cliente', conta.id);
  return conta;
}
