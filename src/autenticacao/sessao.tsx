import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRepositorios } from '@/dados/contexto';
import type { Conta } from '@/dados/repositorios';
import { ACESSO_ADM } from '@/dados/semente';
import type { Perfil } from '@/dominio/permissoes';

const CHAVE_CLIENTE = 'encomendas:sessao-cliente';
const CHAVE_ADM = 'encomendas:sessao-adm';

interface NovaConta {
  nome: string;
  sobrenome: string;
  email: string;
  senha: string;
}
interface SessaoDoCliente {
  conta: Conta | null;
  carregando: boolean;
  entrar(email: string, senha: string): Promise<void>;
  criarConta(d: NovaConta): Promise<void>;
  sair(): void;
  atualizar(c: Conta): Promise<void>;
}
interface SessaoDoAdm {
  logado: boolean;
  /** O perfil de quem entrou: hoje só existe o administrador (os outros perfis chegam na etapa 2). */
  perfil: Perfil;
  entrar(email: string, senha: string): boolean;
  sair(): void;
}

const ContextoCliente = createContext<SessaoDoCliente | null>(null);
const ContextoAdm = createContext<SessaoDoAdm | null>(null);

export function ProvedorDeSessao({ children }: { children: ReactNode }) {
  const { contas } = useRepositorios();
  const [conta, setConta] = useState<Conta | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [logado, setLogado] = useState(() => localStorage.getItem(CHAVE_ADM) === '1');

  // Recupera a conta guardada no navegador; `carregando` fica ligado até terminar.
  useEffect(() => {
    let ativo = true;
    const id = localStorage.getItem(CHAVE_CLIENTE);
    (id ? contas.obter(id) : Promise.resolve(undefined))
      .then((c) => {
        if (ativo) setConta(c ?? null);
      })
      .catch(() => undefined)
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [contas]);

  const iniciar = useCallback((c: Conta) => {
    localStorage.setItem(CHAVE_CLIENTE, c.id);
    setConta(c);
  }, []);

  const cliente = useMemo<SessaoDoCliente>(
    () => ({
      conta,
      carregando,
      entrar: async (email, senha) => iniciar(await contas.entrar(email, senha)),
      criarConta: async (d) => iniciar(await contas.criar(d)),
      sair: () => {
        localStorage.removeItem(CHAVE_CLIENTE);
        setConta(null);
      },
      atualizar: async (c) => {
        await contas.salvar(c);
        setConta(c);
      },
    }),
    [conta, carregando, contas, iniciar],
  );

  const adm = useMemo<SessaoDoAdm>(
    () => ({
      logado,
      perfil: 'adm',
      entrar: (email, senha) => {
        const ok = email.trim().toLowerCase() === ACESSO_ADM.email.toLowerCase() && senha === ACESSO_ADM.senha;
        if (ok) {
          localStorage.setItem(CHAVE_ADM, '1');
          setLogado(true);
        }
        return ok;
      },
      sair: () => {
        localStorage.removeItem(CHAVE_ADM);
        setLogado(false);
      },
    }),
    [logado],
  );

  return (
    <ContextoCliente.Provider value={cliente}>
      <ContextoAdm.Provider value={adm}>{children}</ContextoAdm.Provider>
    </ContextoCliente.Provider>
  );
}

export function useSessaoCliente(): SessaoDoCliente {
  const s = useContext(ContextoCliente);
  if (!s) throw new Error('useSessaoCliente precisa estar dentro de ProvedorDeSessao.');
  return s;
}

export function useSessaoAdm(): SessaoDoAdm {
  const s = useContext(ContextoAdm);
  if (!s) throw new Error('useSessaoAdm precisa estar dentro de ProvedorDeSessao.');
  return s;
}
