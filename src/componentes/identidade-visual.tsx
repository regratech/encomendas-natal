import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useRepositorios } from '@/dados/contexto';
import { conjuntoDeCores, conjuntoExiste, cssDoConjunto, type IdentidadeVisual } from '@/dominio/identidade-visual';

/** O `<style>` que troca as cores de destaque do app inteiro. */
export const ID_DO_ESTILO_DA_IDENTIDADE = 'identidade-visual';
/**
 * A última identidade vista neste navegador, para o app já abrir com as cores e o logo certos, sem piscar com os do
 * padrão. Fica fora do prefixo `encomendas:` de propósito: não é dado do sistema e não entra na migração para o servidor.
 */
export const CHAVE_DA_IDENTIDADE_NO_NAVEGADOR = 'identidade-visual:ultima';
export const CHAVE_DA_CONSULTA_DA_IDENTIDADE = ['identidade-visual'] as const;

/** Põe (ou troca) as cores de um conjunto no app inteiro. Um id desconhecido aplica o padrão. */
export function aplicarConjunto(id: unknown) {
  const conjunto = conjuntoDeCores(id);
  let estilo = document.getElementById(ID_DO_ESTILO_DA_IDENTIDADE);
  if (!estilo) {
    estilo = document.createElement('style');
    estilo.id = ID_DO_ESTILO_DA_IDENTIDADE;
    document.head.appendChild(estilo);
  }
  if (estilo.dataset.conjunto === conjunto.id) return;
  estilo.dataset.conjunto = conjunto.id;
  estilo.textContent = cssDoConjunto(conjunto);
}

function identidadeGuardadaNoNavegador(): IdentidadeVisual | undefined {
  try {
    const guardada = JSON.parse(localStorage.getItem(CHAVE_DA_IDENTIDADE_NO_NAVEGADOR) ?? 'null') as Partial<IdentidadeVisual> | null;
    if (!guardada || !conjuntoExiste(guardada.conjunto)) return undefined;
    const logo = guardada.logo;
    const logoCerto = logo && typeof logo.tipo === 'string' && typeof logo.versao === 'string';
    return { conjunto: guardada.conjunto, ...(logoCerto && { logo: { tipo: logo.tipo, versao: logo.versao } }) };
  } catch {
    return undefined;
  }
}

/** Antes de a primeira tela aparecer (`main.tsx`): aplica as cores vistas da última vez neste navegador. */
export function aplicarIdentidadeGuardada() {
  const guardada = identidadeGuardadaNoNavegador();
  if (guardada) aplicarConjunto(guardada.conjunto);
}

const ContextoDoLogo = createContext<IdentidadeVisual['logo']>(undefined);

/** O logo próprio do buffet, se houver (sem o provedor em volta, não há: vale o logo do sistema). */
export const useLogoDoBuffet = () => useContext(ContextoDoLogo);

/** A identidade guardada no sistema; relida quando o servidor avisa que algo mudou (como as outras consultas). */
export function useIdentidadeVisual() {
  const { identidade } = useRepositorios();
  return useQuery({ queryKey: CHAVE_DA_CONSULTA_DA_IDENTIDADE, queryFn: () => identidade.obter() });
}

/**
 * Aplica no app inteiro (loja e administração) a identidade guardada: as cores do conjunto e o logo do buffet. Enquanto
 * o sistema não responde, vale a última vista neste navegador. Quando a dona salva outra (nesta tela ou em outro
 * aparelho), a consulta muda e as cores e o logo trocam sozinhos.
 */
export function ProvedorDaIdentidade({ children }: { children: ReactNode }) {
  const consulta = useIdentidadeVisual();
  const atual = consulta.data ?? identidadeGuardadaNoNavegador();

  useEffect(() => {
    if (!consulta.data) return;
    aplicarConjunto(consulta.data.conjunto);
    try {
      localStorage.setItem(CHAVE_DA_IDENTIDADE_NO_NAVEGADOR, JSON.stringify(consulta.data));
    } catch {
      // sem armazenamento, só não lembra na próxima abertura
    }
  }, [consulta.data]);

  return <ContextoDoLogo.Provider value={atual?.logo}>{children}</ContextoDoLogo.Provider>;
}
