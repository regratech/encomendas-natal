import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { criarRepositoriosLocais, type Repositorios } from './repositorios';

const ContextoDeDados = createContext<Repositorios | null>(null);

export function ProvedorDeDados({ repositorios, children }: { repositorios?: Repositorios; children: ReactNode }) {
  const valor = useMemo(() => repositorios ?? criarRepositoriosLocais(localStorage), [repositorios]);
  return <ContextoDeDados.Provider value={valor}>{children}</ContextoDeDados.Provider>;
}

export function useRepositorios(): Repositorios {
  const r = useContext(ContextoDeDados);
  if (!r) throw new Error('useRepositorios precisa estar dentro de ProvedorDeDados.');
  return r;
}
