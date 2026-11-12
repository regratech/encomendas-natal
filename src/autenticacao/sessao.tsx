import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAcesso, useRepositorios } from '@/dados/contexto';
import { irParaOLinkNovo } from '@/dados/link-novo';
import { aoPerderASessao } from '@/dados/remotos';
import type { Conta } from '@/dados/repositorios';
import type { ContaDaEquipe } from '@/dominio/usuarios';
import type { Perfil } from '@/dominio/permissoes';
import { areaDoCaminho, inicioDe, type AreaDaTela } from '@/dominio/destinos';
import { ehORegra3NaTela, MENSAGEM_ENDERECO_NAO_ENCONTRADO, prefixoDaLoja } from '@/dominio/endereco-da-loja';
import { Alerta } from '@/componentes/pagina';
import { marcarDentroDeOutroBuffet } from './aba';
import type { BuffetDaPlataforma, ClienteDeTeste, ContaDeOutraAba, EstadoDaSessao, NovaContaDoCliente, PapelDaConta, ResultadoDeEntrar, TipoDeSessao } from './acesso';

/** A área da tela que a aba mostra agora (o provedor fica fora das rotas: lê o endereço da aba). */
const areaAgora = (): AreaDaTela => areaDoCaminho(globalThis.location?.pathname ?? '/');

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
  /** A página única de entrar (`lembrar: false`: a sessão acaba ao fechar o navegador). */
  entrar(email: string, senha: string, voltar?: string, lembrar?: boolean): Promise<ResultadoDeEntrar>;
  /** A conta nova pelo Google, depois de confirmar o nome e o telefone. */
  concluirGoogle(dados: { nome: string; sobrenome: string; whatsapp: string }): Promise<ResultadoDeEntrar>;
  /**
   * Sessões por aba (16/10/2026): esta aba ainda não tem conta da área `area` e o navegador tem várias abertas em
   * outras abas; a tela pergunta qual usar (`usarConta`) ou leva a entrar com outra.
   */
  contas: { area: AreaDaTela; lista: ContaDeOutraAba[] } | null;
  /** Esta aba passa a usar a conta de outra aba (uma de `contas`), na tela do `caminho`. */
  usarConta(de: string, caminho: string): Promise<void>;
  /**
   * A vitrine do Regra 3 só dos administradores (06/11/2026): esta aba (a loja, área do cliente) passa a usar a conta de
   * administrador aberta em outra aba deste navegador, como uma aba nova do ADM (a única; com várias, a primeira).
   */
  usarAdmDeOutraAba(): Promise<void>;
  /**
   * Entrar geral (04/11/2026): o endereço é a raiz do endereço principal (as rotas da raiz: a página de entrar geral e o
   * ADM). `undefined`: o servidor ainda não respondeu.
   */
  raiz: boolean | undefined;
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
  /**
   * Sai só de quem está usando o ADM: o administrador (ou, sem ele, a conta da equipe). As outras áreas continuam.
   * Termina quando o servidor já fechou a sessão (o ADM troca de página inteira depois, sem cortar o pedido).
   */
  sair(): Promise<void>;
  /** F4: a aba "Outros buffets" aparece no menu (o servidor diz: só a administradora da plataforma, no Regra 3). */
  outrosBuffets: boolean;
  /** F4: esta aba entrou em outro buffet (o aviso no topo e "Voltar ao Regra 3"). */
  dentroDoBuffet: BuffetDaPlataforma | null;
  /** "Sua vitrine" (04/11/2026): o endereço da loja do buffet (o servidor diz; sem ele, `undefined`). */
  enderecoDaVitrine: string | undefined;
  /** "Produtos Festa salva" (05/11/2026): o botão em Produtos e Receitas (o servidor diz: o administrador de outro buffet). */
  produtosFestasalva: boolean;
  /**
   * O pedido de teste (12/11/2026): a administradora da plataforma no Regra 3 (o servidor diz); a vitrine do Regra 3
   * fecha a compra sem conta de cliente, com estes dados dela. `null` para os outros.
   */
  clienteDeTeste: ClienteDeTeste | null;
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
 * As sessões desta aba (administrador, equipe e cliente; cada aba tem as suas, ver `aba.ts`). Quem confere é o servidor (`useAcesso`): ao abrir, as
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
  const [contasDeOutrasAbas, setContasDeOutrasAbas] = useState<SessaoGeral['contas']>(null);
  const [outrosBuffets, setOutrosBuffets] = useState(false);
  const [produtosFestasalva, setProdutosFestasalva] = useState(false);
  const [clienteDeTeste, setClienteDeTeste] = useState<ClienteDeTeste | null>(null);
  const [dentroDoBuffet, setDentroDoBuffet] = useState<BuffetDaPlataforma | null>(null);
  const [raiz, setRaiz] = useState<boolean | undefined>(imediato?.raiz);
  const [enderecoDaVitrine, setEnderecoDaVitrine] = useState<string | undefined>(undefined);
  // uma pergunta mais nova vale mais que uma antiga (entrar ou sair durante a pergunta não é desfeito por ela)
  const pergunta = useRef(0);
  // a loja aberta pelo endereço não existe: nenhuma tela dela aparece (nem a de entrar), só o aviso
  const [naoEncontrado, setNaoEncontrado] = useState(false);

  /** O estado desta aba, para a tela da `area`. */
  const aplicar = useCallback((e: EstadoDaSessao, area: AreaDaTela) => {
    // o link antigo do buffet (06/11/2026): a mesma página no link novo (o servidor já levou as sessões)
    if (e.enderecoNovo) irParaOLinkNovo(e.enderecoNovo);
    setLogado(e.adm);
    setMembro(e.equipe);
    setConta(e.cliente);
    setContasDeOutrasAbas(e.contas && e.contas.length > 1 ? { area, lista: e.contas } : null);
    setOutrosBuffets(e.outrosBuffets === true);
    setProdutosFestasalva(e.produtosFestasalva === true);
    setClienteDeTeste(e.outrosBuffets && e.clienteDeTeste ? e.clienteDeTeste : null);
    setDentroDoBuffet(e.dentroDoBuffet ?? null);
    marcarDentroDeOutroBuffet(!!e.dentroDoBuffet);
    setRaiz(e.raiz === true);
    setEnderecoDaVitrine(e.enderecoDaVitrine);
  }, []);

  const relerSessoes = useCallback(() => {
    const esta = ++pergunta.current;
    const area = areaAgora();
    acesso
      .estado()
      .then((e) => {
        if (esta !== pergunta.current) return;
        aplicar(e, area);
      })
      .catch((erro: unknown) => {
        // a loja do endereço não existe (o servidor responde 404 "Endereço não encontrado" à pergunta de sempre, 03/11/2026)
        if (esta === pergunta.current && erro instanceof Error && erro.message === MENSAGEM_ENDERECO_NAO_ENCONTRADO) setNaoEncontrado(true);
        // sem conexão agora: as telas mostram o acesso e tentam de novo depois
      })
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

  // sai só da conta desta aba (a do entregador ou a da cozinha; as outras abas continuam)
  const sairDaEquipe = useCallback(() => {
    mudou();
    setMembro(null);
    const tipo: TipoDeSessao | undefined = membro?.perfil === 'entregador' || membro?.perfil === 'cozinha' ? membro.perfil : undefined;
    if (tipo) void acesso.sair(tipo).catch(() => undefined);
  }, [acesso, mudou, membro]);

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
      sair: async () => {
        if (!logado) return sairDaEquipe();
        mudou();
        setLogado(false);
        setOutrosBuffets(false);
        setProdutosFestasalva(false);
        setClienteDeTeste(null);
        setDentroDoBuffet(null);
        setEnderecoDaVitrine(undefined);
        marcarDentroDeOutroBuffet(false);
        await acesso.sair('adm').catch(() => undefined);
      },
      outrosBuffets: logado && outrosBuffets,
      produtosFestasalva: logado && produtosFestasalva,
      clienteDeTeste: logado && outrosBuffets ? clienteDeTeste : null,
      dentroDoBuffet: logado ? dentroDoBuffet : null,
      enderecoDaVitrine: logado ? enderecoDaVitrine : undefined,
    }),
    [logado, membro, carregandoAdm, carregandoEquipe, acesso, sairDaEquipe, mudou, outrosBuffets, produtosFestasalva, clienteDeTeste, dentroDoBuffet, enderecoDaVitrine],
  );

  /**
   * Depois de entrar (a página única ou o Google) ou de escolher a conta de outra aba: a sessão desta aba mudou; as
   * telas leem de novo quem é, já para a tela para onde a aba vai (`caminho`: a conta da equipe é a da área dela).
   */
  const lerDeNovo = useCallback(
    async (caminho: string) => {
      mudou();
      const esta = ++pergunta.current;
      const e = await acesso.estado(caminho).catch(() => undefined);
      if (e && esta === pergunta.current) aplicar(e, areaDoCaminho(caminho));
    },
    [acesso, aplicar, mudou],
  );
  const depoisDeEntrar = useCallback(
    async (resultado: ResultadoDeEntrar) => {
      await lerDeNovo(resultado.destino);
      return resultado;
    },
    [lerDeNovo],
  );

  const papel: PapelDaConta | null = logado ? 'adm' : membro ? membro.perfil : conta ? 'cliente' : null;
  const geral = useMemo<SessaoGeral>(
    () => ({
      papel,
      inicio: inicioDe(papel),
      carregando: carregando || carregandoEquipe || carregandoAdm,
      entrar: async (email, senha, voltar, lembrar) => depoisDeEntrar(await acesso.entrar(email, senha, voltar, lembrar)),
      concluirGoogle: async (dados) => depoisDeEntrar(await acesso.concluirGoogle(dados)),
      contas: contasDeOutrasAbas,
      usarConta: async (de, caminho) => {
        await acesso.usarConta(de, caminho);
        await lerDeNovo(caminho);
      },
      usarAdmDeOutraAba: async () => {
        // a pergunta da área do ADM: a única conta aberta já passa a ser desta aba; com várias, vêm em `contas`
        const e = await acesso.estado('/adm').catch(() => undefined);
        const de = e && !e.adm ? e.contas?.[0]?.aba : undefined;
        if (de) await acesso.usarConta(de, '/adm').catch(() => undefined);
        await lerDeNovo(globalThis.location?.pathname ?? '/');
      },
      raiz,
    }),
    [papel, carregando, carregandoEquipe, carregandoAdm, acesso, depoisDeEntrar, contasDeOutrasAbas, lerDeNovo, raiz],
  );

  if (naoEncontrado)
    return (
      <main className="mx-auto max-w-md px-4 py-16">
        <Alerta>{MENSAGEM_ENDERECO_NAO_ENCONTRADO}</Alerta>
      </main>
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

/**
 * Os dados do buffet podem ser pedidos agora? Na raiz do endereço principal (entrar geral, 04/11/2026) só com o
 * administrador dentro; enquanto o servidor não diz se é a raiz (endereço sem barra), ainda não. Fora do provedor de
 * sessão, sim (como antes).
 */
export function usePodeLerOBuffet(): boolean {
  const geral = useContext(ContextoGeral);
  const adm = useContext(ContextoAdm);
  if (!geral || !adm) return true;
  if (geral.raiz === undefined) return prefixoDaLoja(globalThis.location?.pathname ?? '/') !== '';
  return !geral.raiz || adm.logado;
}

/**
 * A tela é do Regra 3 (05/11/2026: só nele aparece o logo do Regra 3)? Pelo caminho da aba, a raiz que o servidor diz e
 * a administradora da plataforma dentro de outro buffet (`ehORegra3NaTela`); fora do provedor de sessão, só o caminho.
 */
export function useEhORegra3(): boolean {
  const geral = useContext(ContextoGeral);
  const adm = useContext(ContextoAdm);
  return ehORegra3NaTela({ caminho: globalThis.location?.pathname ?? '/', raiz: geral ? geral.raiz : false, dentroDoBuffet: !!adm?.dentroDoBuffet });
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
