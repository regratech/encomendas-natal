import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { custoDoProdutoNovo } from '@/dominio/cadastro-de-produto';
import { custoDoProduto, origemDoCusto, type OrigemDoCusto } from '@/dominio/custos';
import type { Produto } from '@/dominio/produtos';
import { useRepositorios } from './contexto';
import { CHAVE_DOS_PRODUTOS } from './repositorios';

export type ProdutoComCusto = Produto & { origemDoCusto: OrigemDoCusto };

/**
 * Produtos com o custo em uso: o da planilha até um ingrediente usado pela receita ter preço editado; daí, o da receita.
 * O produto cadastrado à mão tira o custo da receita ligada (`custoDoProdutoNovo`), com os insumos e os preparos: só o
 * ADM recebe esses produtos (a loja recebe o preço pronto), então só ele lê o estoque aqui. O ADM invalida a chave ao salvar.
 */
export function useProdutos(opcoes: { refetchInterval?: number; refetchOnWindowFocus?: 'always'; enabled?: boolean } = {}) {
  const r = useRepositorios();
  return useQuery({
    ...opcoes,
    queryKey: ['produtos'],
    queryFn: async (): Promise<ProdutoComCusto[]> => {
      const [produtos, receitas, precos] = await Promise.all([r.produtos.listar(), r.receitas.listar(), r.precos.obter()]);
      const comReceitaNova = produtos.some((p) => p.criadoNoAdm);
      const [insumos, preparos] = comReceitaNova ? await Promise.all([r.insumos.listar(), r.preparos.listar()]) : [[], []];
      return produtos.map((p) => {
        if (p.criadoNoAdm) return { ...p, custo: custoDoProdutoNovo(p, { insumos, preparos, receitas }), origemDoCusto: 'receita' as const };
        const receita = receitas.find((x) => x.id === p.receitaId);
        return { ...p, custo: custoDoProduto(p, receita, precos), origemDoCusto: origemDoCusto(p, receita, precos) };
      });
    },
  });
}

/** De quanto em quanto tempo a loja e o Finalizar abertos releem os produtos (um esgotado some sem recarregar). */
export const INTERVALO_DOS_PRODUTOS = 15_000;

/**
 * Produtos para telas abertas por muito tempo (loja e Finalizar): um esgotado some e um que voltou à venda reaparece.
 * Com o servidor local, quem traz a mudança de outro navegador (ou do celular) é a versão do servidor, perguntada a
 * cada poucos segundos (`AtualizacaoAoVivo`, em contexto.tsx): quando ela muda, todas as consultas são relidas. Aqui
 * fica só a reserva: reler a cada 15 s e ao voltar para a janela. O evento `storage` não traz mais nada de outro
 * navegador (os dados não ficam no navegador); a escuta continua porque é inofensiva e ainda serve aos repositórios
 * locais (testes), em que outra aba grava no mesmo navegador.
 */
export function useProdutosAoVivo() {
  const consultas = useQueryClient();
  useEffect(() => {
    const aoMudar = (e: StorageEvent) => {
      if (e.key === null || e.key === CHAVE_DOS_PRODUTOS) void consultas.invalidateQueries({ queryKey: ['produtos'] });
    };
    window.addEventListener('storage', aoMudar);
    return () => window.removeEventListener('storage', aoMudar);
  }, [consultas]);
  return useProdutos({ refetchInterval: INTERVALO_DOS_PRODUTOS, refetchOnWindowFocus: 'always' });
}

/** Preços de ingredientes editados (nome normalizado → preço/kg). */
export function usePrecos() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['precos'], queryFn: () => r.precos.obter() });
}

export function useEmbalagens(opcoes: { enabled?: boolean } = {}) {
  const r = useRepositorios();
  return useQuery({ ...opcoes, queryKey: ['embalagens'], queryFn: () => r.embalagens.listar() });
}

export function useFornecedores() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['fornecedores'], queryFn: () => r.fornecedores.listar() });
}

/** Chave PIX, WhatsApp e endereço de retirada da loja; o ADM invalida esta chave ao salvar. */
export function useConfiguracao() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['configuracao'], queryFn: () => r.configuracao.obter() });
}

/** As receitas (da planilha, com as edições guardadas). */
export function useReceitas() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['receitas'], queryFn: () => r.receitas.listar() });
}

/** Depois de mudar um preço de ingrediente ou uma receita: refaz receitas, preços e o custo dos produtos (a loja do cliente também). */
export function invalidarCustos(consultas: QueryClient) {
  for (const chave of ['precos', 'receitas', 'produtos']) void consultas.invalidateQueries({ queryKey: [chave] });
}

/** A chave das categorias da vitrine do buffet (04/11/2026). */
export const CHAVE_DAS_CATEGORIAS = 'categorias';

/** As categorias da vitrine do buffet, na ordem da lista (sem nada guardado, as de fábrica). */
export function useCategorias() {
  const r = useRepositorios();
  return useQuery({ queryKey: [CHAVE_DAS_CATEGORIAS], queryFn: () => r.categorias.listar() });
}

/** O ícone de cada categoria da vitrine (11/11/2026); `invalidarCategorias` refaz junto (a chave começa pela das categorias). */
export function useIconesDasCategorias() {
  const r = useRepositorios();
  return useQuery({ queryKey: [CHAVE_DAS_CATEGORIAS, 'icones'], queryFn: () => r.categorias.icones() });
}

/** Depois de criar, renomear, excluir ou mover uma categoria: refaz a lista e os produtos e receitas (renomear e excluir trocam o nome neles). */
export function invalidarCategorias(consultas: QueryClient) {
  return Promise.all([CHAVE_DAS_CATEGORIAS, 'produtos', 'receitas'].map((chave) => consultas.invalidateQueries({ queryKey: [chave] })));
}

/** Os veículos com motorista (cadastro em Entregas → Veículos), que invalida a chave ao salvar ou remover. */
export function useVeiculos() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['veiculos'], queryFn: () => r.veiculos.listar() });
}

/** A lista de compras e as faltas marcadas em cada produção; Produção e Lista de compras invalidam as duas juntas. */
export function useListaDeCompras() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['lista-de-compras'], queryFn: () => r.compras.listar() });
}
export function useFaltasDaProducao() {
  const r = useRepositorios();
  return useQuery({ queryKey: ['producao-faltas'], queryFn: () => r.compras.faltas() });
}
export function invalidarCompras(consultas: QueryClient) {
  return Promise.all(['lista-de-compras', 'producao-faltas'].map((chave) => consultas.invalidateQueries({ queryKey: [chave] })));
}
