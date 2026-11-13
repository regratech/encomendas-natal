/**
 * O "modo biblioteca" das telas do ADM (12/11/2026, Administração geral › Modelos festa salva): dentro do
 * `ProvedorDaBiblioteca`, as telas de sempre (Produtos, Receitas, Insumos, Embalagens) leem e gravam na biblioteca dos
 * modelos, com consultas próprias (as da loja Regra 3 nunca se misturam com as da biblioteca) e as fotos saindo da rota
 * da biblioteca. Fora dele, nada muda.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { baseDaBiblioteca, dadosDaBiblioteca, type DadosDaBiblioteca } from '@/dados/biblioteca';
import { ProvedorDeRepositorios } from '@/dados/contexto';
import { CAMINHO_DOS_MODELOS } from '@/dominio/biblioteca';
import { ContextoDasMidias } from '@/lib/midia';

const ContextoNaBiblioteca = createContext<DadosDaBiblioteca | null>(null);

/** Dentro da biblioteca: os dados dela (com o "Excluir" de produto e embalagem); fora, `null`. */
export const useNaBiblioteca = () => useContext(ContextoNaBiblioteca);

/** Onde ficam as páginas das receitas: na loja, `/adm/receitas`; na biblioteca, as da Administração geral. */
export const useCaminhoDasReceitas = () => (useNaBiblioteca() ? `${CAMINHO_DOS_MODELOS}/receitas` : '/adm/receitas');

export function ProvedorDaBiblioteca({ children }: { children: ReactNode }) {
  const [dados] = useState(dadosDaBiblioteca);
  const [consultas] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, staleTime: 60_000 } } }));
  const [midias] = useState(() => (caminho: string) => `${baseDaBiblioteca()}${caminho}`);
  return (
    <QueryClientProvider client={consultas}>
      <ProvedorDeRepositorios repositorios={dados.repositorios}>
        <ContextoDasMidias.Provider value={midias}>
          <ContextoNaBiblioteca.Provider value={dados}>{children}</ContextoNaBiblioteca.Provider>
        </ContextoDasMidias.Provider>
      </ProvedorDeRepositorios>
    </QueryClientProvider>
  );
}
