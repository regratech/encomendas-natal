/**
 * Um pedaço do código carregado só quando a tela dele aparece (análise de desempenho de 28/10/2026), como o
 * `React.lazy`, com duas diferenças:
 *
 * - depois de carregado, a tela aparece na hora (o `React.lazy` ainda espera uma volta a cada componente novo);
 * - se o pedaço não baixar (sem conexão, ou o sistema foi atualizado e o arquivo antigo saiu), a tela mostra o aviso
 *   com "Tentar novamente" (que recarrega a página), em vez de ficar em branco.
 *
 * Enquanto baixa, quem mostra a espera é o `<Suspense>` de fora.
 */
import { useReducer, type ComponentType } from 'react';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';

export const MENSAGEM_DO_PEDACO = 'Não foi possível abrir esta tela. Confira a conexão e tente novamente.';

export interface PedacoDoCodigo<M> {
  /** Começa a baixar (ou devolve o que já baixou). */
  carregar(): Promise<M>;
  /** Um componente do pedaço, pronto para a rota. */
  componente<P extends object>(pegar: (m: M) => ComponentType<P>): ComponentType<P>;
}

export function pedacoDoCodigo<M>(importar: () => Promise<M>): PedacoDoCodigo<M> {
  let modulo: M | undefined;
  let espera: Promise<M> | undefined;
  let falhou = false;
  const carregar = () => {
    if (modulo) return Promise.resolve(modulo);
    espera ??= importar().then(
      (m) => {
        modulo = m;
        falhou = false;
        return m;
      },
      (erro: unknown) => {
        espera = undefined;
        falhou = true;
        throw erro;
      },
    );
    return espera;
  };
  return {
    carregar,
    componente<P extends object>(pegar: (m: M) => ComponentType<P>) {
      function DoPedaco(props: P) {
        const [, tentarDeNovo] = useReducer((n: number) => n + 1, 0);
        if (modulo) {
          const Componente = pegar(modulo);
          return <Componente {...props} />;
        }
        if (falhou)
          return (
            <Alerta className="mt-8">
              <span className="flex flex-wrap items-center gap-3">
                {MENSAGEM_DO_PEDACO}
                <Button size="sm" variant="outline" onClick={() => (globalThis.location ? globalThis.location.reload() : tentarDeNovo())}>
                  Tentar novamente
                </Button>
              </span>
            </Alerta>
          );
        // o `<Suspense>` de fora mostra a espera até o pedaço chegar (e redesenha depois, com ou sem erro)
        throw carregar().catch(() => undefined);
      }
      return DoPedaco;
    },
  };
}
