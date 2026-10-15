import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAcesso, useRepositorios } from '@/dados/contexto';
import { aoPerderASessao } from '@/dados/remotos';
import type { Conta } from '@/dados/repositorios';
import type { ContaDaEquipe } from '@/dominio/usuarios';
import type { Perfil } from '@/dominio/permissoes';
import { inicioDe } from '@/dominio/destinos';
import type { EstadoDaSessao, NovaContaDoCliente, PapelDaConta, ResultadoDeEntrar, TipoDeSessao } from './acesso';

/**
 * Quem está usando o aparelho, numa resposta só (rodada 5): o papel (o administrador vale primeiro, depois a conta da
 * equipe, depois a do cliente; nunca soma acessos) e a página única de entrar.
 */
interface SessaoGeral {
  /** O papel de quem entrou; `null` sem ninguém dentro. */
  papel: PapelDaConta | null;
  /** O início da tela de quem está usando (o logo leva para lá). */
  inicio: string;
  carregando: boolean;
  /** A conta Google de cada sessão já está conectada. */
  google: Partial<Record<TipoDeSessao, boolean>>;
  /** A página única de entrar. */
  entrar(email: string, senha: string, voltar?: string): Promise<ResultadoDeEntrar>;
  /** A conta nova pelo Google, depois de confirmar o nome e o telefone. */
  concluirGoogle(dados: { nome: string; sobrenome: string; whatsapp: string }): Promise<ResultadoDeEntrar>;
}

interface SessaoDoCliente {
  conta: Conta | null;
  carregando: boolean;
  entrar(email: string, senha: string): Promise<void>;
  criarConta(d: NovaContaDoCliente): Promise<void>;
  sair(): void;
  atualizar(c: Conta): Promise<void>;
}
interface SessaoDoAdm {
  /** Alguém entrou: o administrador ou uma conta da equipe (o que ela abre sai de `permissoes.ts`). */
  logado: boolean;
  /** Ainda perguntando quem entrou neste navegador. */
  carregando: boolean;
  /** O perfil de quem entrou: o administrador ou o perfil da conta da equipe. */
  perfil: Perfil;
  /** O acesso do administrador (conferido pelo servidor). As contas da equipe entram por `useSessaoDaEquipe().entrar`. */
  entrar(email: string, senha: string): Promise<boolean>;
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

const ContextoGeral = createContext<SessaoGeral | null>(null);
const ContextoCliente = createContext<SessaoDoCliente | null>(null);
const ContextoAdm = createContext<SessaoDoAdm | null>(null);
const ContextoEquipe = createContext<SessaoDaEquipe | null>(null);

/**
 * As três sessões do navegador (administrador, equipe e cliente). Quem confere é o servidor (`useAcesso`): ao abrir, as
 * telas perguntam quem entrou; quando o servidor responde que a sessão acabou (venceu, conta desativada), perguntam de
 * novo e cada área volta para o próprio acesso.
 */
export function ProvedorDeSessao({ children }: { children: ReactNode }) {
  const acesso = useAcesso();
  const { contas } = useRepositorios();
  const [imediato] = useState(() => acesso.imediato?.());
  const [conta, setConta] = useState<Conta | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [logado, setLogado] = useState(imediato?.adm ?? false);
  const [membro, setMembro] = useState<ContaDaEquipe | null>(null);
  const [carregandoEquipe, setCarregandoEquipe] = useState(imediato ? imediato.esperarEquipe : true);
  const [carregandoAdm, setCarregandoAdm] = useState(!imediato);
  const [google, setGoogle] = useState<Partial<Record<TipoDeSessao, boolean>>>({});
  // uma pergunta mais nova vale mais que uma antiga (entrar ou sair durante a pergunta não é desfeito por ela)
  const pergunta = useRef(0);

  const aplicar = useCallback((e: EstadoDaSessao) => {
    setLogado(e.adm);
    setMembro(e.equipe);
    setConta(e.cliente);
    setGoogle(e.google ?? {});
  }, []);

  const relerSessoes = useCallback(() => {
    const esta = ++pergunta.current;
    acesso
      .estado()
      .then((e) => {
        if (esta !== pergunta.current) return;
        aplicar(e);
      })
      .catch(() => undefined) // sem conexão agora: as telas mostram o acesso e tentam de novo depois
      .finally(() => {
        if (esta !== pergunta.current) return;
        setCarregando(false);
        setCarregandoEquipe(false);
        setCarregandoAdm(false);
      });
  }, [acesso, aplicar]);

  useEffect(() => {
    relerSessoes();
    return () => {
      pergunta.current++;
    };
  }, [relerSessoes]);
  // a sessão acabou no servidor: pergunta de novo quem ainda está dentro (cada área volta para o próprio acesso)
  useEffect(() => aoPerderASessao(relerSessoes), [relerSessoes]);

  /** Entrar ou sair muda a sessão na hora: a pergunta que estava a caminho não vale mais. */
  const mudou = useCallback(() => {
    pergunta.current++;
    setCarregando(false);
    setCarregandoEquipe(false);
    setCarregandoAdm(false);
  }, []);

  const sairDaEquipe = useCallback(() => {
    mudou();
    setMembro(null);
    void acesso.sair('equipe').catch(() => undefined);
  }, [acesso, mudou]);

  const daEquipe = useMemo<SessaoDaEquipe>(
    () => ({
      membro,
      carregando: carregandoEquipe,
      entrar: async (login, senha) => {
        const m = await acesso.entrarEquipe(login, senha);
        mudou();
        setMembro(m);
        return m;
      },
      sair: sairDaEquipe,
    }),
    [membro, carregandoEquipe, acesso, sairDaEquipe, mudou],
  );

  const iniciar = useCallback(
    (c: Conta) => {
      mudou();
      setConta(c);
    },
    [mudou],
  );

  const cliente = useMemo<SessaoDoCliente>(
    () => ({
      conta,
      carregando,
      entrar: async (email, senha) => iniciar(await acesso.entrarCliente(email, senha)),
      criarConta: async (d) => iniciar(await acesso.criarConta(d)),
      sair: () => {
        mudou();
        setConta(null);
        void acesso.sair('cliente').catch(() => undefined);
      },
      atualizar: async (c) => {
        await contas.salvar(c);
        setConta(c);
      },
    }),
    [conta, carregando, contas, acesso, iniciar, mudou],
  );

  const adm = useMemo<SessaoDoAdm>(
    () => ({
      // o administrador vale primeiro; sem ele, quem entrou foi a conta da equipe
      logado: logado || !!membro,
      carregando: !logado && (carregandoAdm || carregandoEquipe),
      perfil: logado ? 'adm' : (membro?.perfil ?? 'adm'),
      entrar: async (email, senha) => {
        const ok = await acesso.entrarAdm(email, senha);
        if (ok) {
          mudou();
          setLogado(true);
        }
        return ok;
      },
      sair: () => {
        mudou();
        setLogado(false);
        void acesso.sair('adm').catch(() => undefined);
        sairDaEquipe();
      },
    }),
    [logado, membro, carregandoAdm, carregandoEquipe, acesso, sairDaEquipe, mudou],
  );

  /** Depois de entrar (a página única ou o Google): o servidor deixou uma sessão só; as telas leem de novo quem é. */
  const depoisDeEntrar = useCallback(
    async (resultado: ResultadoDeEntrar) => {
      mudou();
      const esta = ++pergunta.current;
      const e = await acesso.estado().catch(() => undefined);
      if (e && esta === pergunta.current) aplicar(e);
      return resultado;
    },
    [acesso, aplicar, mudou],
  );

  const papel: PapelDaConta | null = logado ? 'adm' : membro ? membro.perfil : conta ? 'cliente' : null;
  const geral = useMemo<SessaoGeral>(
    () => ({
      papel,
      inicio: inicioDe(papel),
      carregando: carregando || carregandoEquipe || carregandoAdm,
      google,
      entrar: async (email, senha, voltar) => depoisDeEntrar(await acesso.entrar(email, senha, voltar)),
      concluirGoogle: async (dados) => depoisDeEntrar(await acesso.concluirGoogle(dados)),
    }),
    [papel, carregando, carregandoEquipe, carregandoAdm, google, acesso, depoisDeEntrar],
  );

  return (
    <ContextoGeral.Provider value={geral}>
      <ContextoCliente.Provider value={cliente}>
        <ContextoAdm.Provider value={adm}>
          <ContextoEquipe.Provider value={daEquipe}>{children}</ContextoEquipe.Provider>
        </ContextoAdm.Provider>
      </ContextoCliente.Provider>
    </ContextoGeral.Provider>
  );
}

/** O início da tela de quem está usando (para o logo); fora do provedor de sessão, a loja. */
export function useInicio(): string {
  return useContext(ContextoGeral)?.inicio ?? inicioDe(null);
}

/** Quem está usando o aparelho (o papel, o início da tela dele) e a página única de entrar. */
export function useSessao(): SessaoGeral {
  const s = useContext(ContextoGeral);
  if (!s) throw new Error('useSessao precisa estar dentro de ProvedorDeSessao.');
  return s;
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
