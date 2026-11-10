import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { chaveDaLoja } from '@/dados/base-da-api';
import { useRepositorios } from '@/dados/contexto';
import { usePodeLerOBuffet } from '@/autenticacao/sessao';
import { AbaDoNavegador } from '@/componentes/aba-do-navegador';
import { conjuntoDaArea, conjuntosPropriosValidos, cssDoConjunto, resolverConjunto, type IdentidadeVisual } from '@/dominio/identidade-visual';
import { areaDoTema, ouvirAreaDoTema } from '@/lib/tema';

/** O `<style>` que troca as cores de destaque do app inteiro. */
export const ID_DO_ESTILO_DA_IDENTIDADE = 'identidade-visual';
/**
 * A última identidade vista neste navegador, para o app já abrir com as cores e o logo certos, sem piscar com os do
 * padrão. Fica fora do prefixo `encomendas:` de propósito: não é dado do sistema e não entra na migração para o servidor.
 * Na loja aberta pela barra, a chave leva `@<nome>` no fim (`chaveDaLoja`): as cores de uma loja não aparecem em outra.
 */
export const CHAVE_DA_IDENTIDADE_NO_NAVEGADOR = 'identidade-visual:ultima';
export const CHAVE_DA_CONSULTA_DA_IDENTIDADE = ['identidade-visual'] as const;

/**
 * Põe (ou troca) no app inteiro as cores do conjunto em uso (pronto ou próprio) na área da tela (10/11/2026): nas
 * páginas dos clientes, o da vitrine; no ADM, na cozinha e no entregador, o do sistema. Um id desconhecido aplica o padrão.
 */
export function aplicarConjunto(identidade: Pick<IdentidadeVisual, 'conjunto' | 'conjuntoDoSistema' | 'proprios'>, area: string = areaDoTema()) {
  const conjunto = resolverConjunto(conjuntoDaArea(identidade, area), identidade.proprios);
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
    const guardada = JSON.parse(localStorage.getItem(chaveDaLoja(CHAVE_DA_IDENTIDADE_NO_NAVEGADOR)) ?? 'null') as Partial<IdentidadeVisual> | null;
    if (!guardada || typeof guardada.conjunto !== 'string') return undefined;
    const proprios = conjuntosPropriosValidos(guardada.proprios);
    const certo = (logo: IdentidadeVisual['logo']) => (logo && typeof logo.tipo === 'string' && typeof logo.versao === 'string' ? { tipo: logo.tipo, versao: logo.versao } : undefined);
    const logo = certo(guardada.logo);
    const logoEscuro = certo(guardada.logoEscuro);
    return {
      conjunto: resolverConjunto(guardada.conjunto, proprios).id,
      ...(typeof guardada.conjuntoDoSistema === 'string' && { conjuntoDoSistema: resolverConjunto(guardada.conjuntoDoSistema, proprios).id }),
      ...(proprios.length > 0 && { proprios }),
      ...(logo && { logo }),
      ...(logoEscuro && { logoEscuro }),
    };
  } catch {
    return undefined;
  }
}

/** Antes de a primeira tela aparecer (`main.tsx`): aplica as cores vistas da última vez neste navegador. */
export function aplicarIdentidadeGuardada() {
  const guardada = identidadeGuardadaNoNavegador();
  if (guardada) aplicarConjunto(guardada);
}

const ContextoDoLogo = createContext<Pick<IdentidadeVisual, 'logo' | 'logoEscuro'>>({});

/**
 * Os logos próprios do buffet, se houver: `logo` (para fundo claro) e `logoEscuro` (para fundo escuro). Sem o provedor
 * em volta, não há: vale o logo do sistema.
 */
export const useLogosDoBuffet = () => useContext(ContextoDoLogo);

/**
 * A identidade guardada no sistema; relida quando o servidor avisa que algo mudou (como as outras consultas). `ativa:
 * false`: não pede (a raiz do endereço principal sem administrador, 04/11/2026).
 */
export function useIdentidadeVisual(ativa = true) {
  const { identidade } = useRepositorios();
  return useQuery({ queryKey: CHAVE_DA_CONSULTA_DA_IDENTIDADE, queryFn: () => identidade.obter(), enabled: ativa });
}

/**
 * Aplica no app inteiro (loja e administração) a identidade guardada: as cores do conjunto e o logo do buffet. Enquanto
 * o sistema não responde, vale a última vista neste navegador. Quando a dona salva outra (nesta tela ou em outro
 * aparelho), a consulta muda e as cores e o logo trocam sozinhos.
 */
export function ProvedorDaIdentidade({ children }: { children: ReactNode }) {
  // na raiz sem administrador não há buffet: nada é pedido (vale a última identidade vista neste navegador)
  const consulta = useIdentidadeVisual(usePodeLerOBuffet());
  const atual = consulta.data ?? identidadeGuardadaNoNavegador();
  // a vitrine ou o sistema: a troca de página para outra área troca as cores
  const area = useSyncExternalStore(ouvirAreaDoTema, areaDoTema, areaDoTema);

  useEffect(() => {
    if (!consulta.data) return;
    aplicarConjunto(consulta.data, area);
    try {
      localStorage.setItem(chaveDaLoja(CHAVE_DA_IDENTIDADE_NO_NAVEGADOR), JSON.stringify(consulta.data));
    } catch {
      // sem armazenamento, só não lembra na próxima abertura
    }
  }, [consulta.data, area]);
  // a última vista neste navegador também acompanha a troca de área, enquanto o sistema não responde
  useEffect(() => {
    if (consulta.data) return;
    const guardada = identidadeGuardadaNoNavegador();
    if (guardada) aplicarConjunto(guardada, area);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area]);

  const logo = atual?.logo;
  const logoEscuro = atual?.logoEscuro;
  const logos = useMemo(() => ({ logo, logoEscuro }), [logo, logoEscuro]);
  return (
    <ContextoDoLogo.Provider value={logos}>
      {/* o título e o ícone da aba do navegador (10/11/2026): o nome e o logo do buffet */}
      <AbaDoNavegador identidade={atual && { ...atual, conjunto: conjuntoDaArea(atual, area) }} />
      {children}
    </ContextoDoLogo.Provider>
  );
}
