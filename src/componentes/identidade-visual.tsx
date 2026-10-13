import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useRepositorios } from '@/dados/contexto';
import { conjuntosPropriosValidos, cssDoConjunto, resolverConjunto, type IdentidadeVisual } from '@/dominio/identidade-visual';

/** O `<style>` que troca as cores de destaque do app inteiro. */
export const ID_DO_ESTILO_DA_IDENTIDADE = 'identidade-visual';
/**
 * A última identidade vista neste navegador, para o app já abrir com as cores e o logo certos, sem piscar com os do
 * padrão. Fica fora do prefixo `encomendas:` de propósito: não é dado do sistema e não entra na migração para o servidor.
 */
export const CHAVE_DA_IDENTIDADE_NO_NAVEGADOR = 'identidade-visual:ultima';
export const CHAVE_DA_CONSULTA_DA_IDENTIDADE = ['identidade-visual'] as const;

/** Põe (ou troca) no app inteiro as cores do conjunto em uso (pronto ou próprio). Um id desconhecido aplica o padrão. */
export function aplicarConjunto(identidade: Pick<IdentidadeVisual, 'conjunto' | 'proprios'>) {
  const conjunto = resolverConjunto(identidade.conjunto, identidade.proprios);
  let estilo = document.getElementById(ID_DO_ESTILO_DA_IDENTIDADE);
  if (!estilo) {
    estilo = document.createElement('style');
    estilo.id = ID_DO_ESTILO_DA_IDENTIDADE;
    document.head.appendChild(estilo);
  }
  const css = cssDoConjunto(conjunto);
  // um conjunto próprio editado continua com o mesmo id, mas com outras cores
  if (estilo.dataset.conjunto === conjunto.id && estilo.textContent === css) return;
  estilo.dataset.conjunto = conjunto.id;
  estilo.textContent = css;
}

function identidadeGuardadaNoNavegador(): IdentidadeVisual | undefined {
  try {
    const guardada = JSON.parse(localStorage.getItem(CHAVE_DA_IDENTIDADE_NO_NAVEGADOR) ?? 'null') as Partial<IdentidadeVisual> | null;
    if (!guardada || typeof guardada.conjunto !== 'string') return undefined;
    const proprios = conjuntosPropriosValidos(guardada.proprios);
    const logo = guardada.logo;
    const logoCerto = logo && typeof logo.tipo === 'string' && typeof logo.versao === 'string';
    return { conjunto: resolverConjunto(guardada.conjunto, proprios).id, ...(proprios.length > 0 && { proprios }), ...(logoCerto && { logo: { tipo: logo.tipo, versao: logo.versao } }) };
  } catch {
    return undefined;
  }
}

/** Antes de a primeira tela aparecer (`main.tsx`): aplica as cores vistas da última vez neste navegador. */
export function aplicarIdentidadeGuardada() {
  const guardada = identidadeGuardadaNoNavegador();
  if (guardada) aplicarConjunto(guardada);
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
    aplicarConjunto(consulta.data);
    try {
      localStorage.setItem(CHAVE_DA_IDENTIDADE_NO_NAVEGADOR, JSON.stringify(consulta.data));
    } catch {
      // sem armazenamento, só não lembra na próxima abertura
    }
  }, [consulta.data]);

  return <ContextoDoLogo.Provider value={atual?.logo}>{children}</ContextoDoLogo.Provider>;
}
