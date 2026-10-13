import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRepositorios } from '@/dados/contexto';
import type { Conta } from '@/dados/repositorios';
import { ACESSO_ADM } from '@/dados/semente';
import type { ContaDaEquipe } from '@/dominio/usuarios';
import type { Perfil } from '@/dominio/permissoes';

const CHAVE_CLIENTE = 'encomendas:sessao-cliente';
const CHAVE_ADM = 'encomendas:sessao-adm';
/** A conta da equipe (entregador ou cozinha) que entrou neste navegador. */
const CHAVE_EQUIPE = 'encomendas:sessao-equipe';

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
  /** Alguém entrou: o administrador ou uma conta da equipe (o que ela abre sai de `permissoes.ts`). */
  logado: boolean;
  /** Recuperando a conta da equipe guardada neste navegador (só quando há uma). */
  carregando: boolean;
  /** O perfil de quem entrou: o administrador ou o perfil da conta da equipe. */
  perfil: Perfil;
  /** O acesso do administrador. As contas da equipe entram por `useSessaoDaEquipe().entrar`. */
  entrar(email: string, senha: string): boolean;
  /** Sai do administrador e da conta da equipe. */
  sair(): void;
}
/** A conta da equipe que entrou (entregador ou cozinha). Conta desativada não entra nem continua depois de recarregar. */
interface SessaoDaEquipe {
  membro: ContaDaEquipe | null;
  carregando: boolean;
  entrar(login: string, senha: string): Promise<ContaDaEquipe>;
  sair(): void;
}

const ContextoCliente = createContext<SessaoDoCliente | null>(null);
const ContextoAdm = createContext<SessaoDoAdm | null>(null);
const ContextoEquipe = createContext<SessaoDaEquipe | null>(null);

function lerChave(chave: string): string | null {
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}

export function ProvedorDeSessao({ children }: { children: ReactNode }) {
  const { contas, usuarios } = useRepositorios();
  const [conta, setConta] = useState<Conta | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [logado, setLogado] = useState(() => localStorage.getItem(CHAVE_ADM) === '1');
  const [membro, setMembro] = useState<ContaDaEquipe | null>(null);
  const [carregandoEquipe, setCarregandoEquipe] = useState(() => lerChave(CHAVE_EQUIPE) !== null);

  // Recupera a conta da equipe guardada no navegador; se foi desativada ou não existe mais, a sessão acaba.
  useEffect(() => {
    const id = lerChave(CHAVE_EQUIPE);
    if (!id) return;
    let ativo = true;
    usuarios
      .obter(id)
      .then((m) => {
        if (!ativo) return;
        if (m?.ativo) setMembro(m);
        else localStorage.removeItem(CHAVE_EQUIPE);
      })
      .catch(() => undefined)
      .finally(() => {
        if (ativo) setCarregandoEquipe(false);
      });
    return () => {
      ativo = false;
    };
  }, [usuarios]);

  const sairDaEquipe = useCallback(() => {
    localStorage.removeItem(CHAVE_EQUIPE);
    setMembro(null);
  }, []);

  const daEquipe = useMemo<SessaoDaEquipe>(
    () => ({
      membro,
      carregando: carregandoEquipe,
      entrar: async (login, senha) => {
        const m = await usuarios.entrar(login, senha);
        localStorage.setItem(CHAVE_EQUIPE, m.id);
        setMembro(m);
        return m;
      },
      sair: sairDaEquipe,
    }),
    [membro, carregandoEquipe, usuarios, sairDaEquipe],
  );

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
      // o administrador vale primeiro; sem ele, quem entrou foi a conta da equipe
      logado: logado || !!membro,
      carregando: !logado && carregandoEquipe,
      perfil: logado ? 'adm' : (membro?.perfil ?? 'adm'),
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
        sairDaEquipe();
      },
    }),
    [logado, membro, carregandoEquipe, sairDaEquipe],
  );

  return (
    <ContextoCliente.Provider value={cliente}>
      <ContextoAdm.Provider value={adm}>
        <ContextoEquipe.Provider value={daEquipe}>{children}</ContextoEquipe.Provider>
      </ContextoAdm.Provider>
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

export function useSessaoDaEquipe(): SessaoDaEquipe {
  const s = useContext(ContextoEquipe);
  if (!s) throw new Error('useSessaoDaEquipe precisa estar dentro de ProvedorDeSessao.');
  return s;
}
