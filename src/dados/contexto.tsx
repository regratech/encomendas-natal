import { useQueryClient, type Query } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { acessoLocal, type Acesso } from '@/autenticacao/acesso';
import { AVISO_DA_MIGRACAO, CHAVE_DA_MIGRACAO, dadosAntigosDoNavegador, deveMigrarDadosAntigos } from './migracao';
import { aoGravarNoServidor, criarAcessoRemoto, criarRepositoriosRemotos, enviarDadosAntigos, versaoDoServidor } from './remotos';
import { criarVigiaDaVersao, lidaDepoisDe } from './vigia-da-versao';
import type { Repositorios } from './repositorios';

const ContextoDeDados = createContext<Repositorios | null>(null);
/** Como entrar e sair: pelo servidor no app de verdade; guardado no navegador nos testes (repositórios locais). */
const ContextoDoAcesso = createContext<Acesso | null>(null);

/** De quanto em quanto tempo a tela pergunta ao servidor se algo mudou (esgotado, pedido novo…): ver `vigia-da-versao.ts`. */
export { INTERVALO_DA_VERSAO } from './vigia-da-versao';

/**
 * Dados do app. Sem `repositorios` (o app de verdade), tudo fica no servidor local: todos os navegadores e o celular
 * veem os mesmos dados. Os testes passam repositórios locais.
 */
export function ProvedorDeDados({ repositorios, acesso, children }: { repositorios?: Repositorios; acesso?: Acesso; children: ReactNode }) {
  if (repositorios) return <DadosLocais repositorios={repositorios} acesso={acesso}>{children}</DadosLocais>;
  return <DadosDoServidor>{children}</DadosDoServidor>;
}

/**
 * Só os repositórios trocados, dentro de uma parte da tela (12/11/2026: a Administração geral › Modelos festa salva usa
 * os da biblioteca dos modelos); o acesso e as sessões continuam os de fora.
 */
export function ProvedorDeRepositorios({ repositorios, children }: { repositorios: Repositorios; children: ReactNode }) {
  return <ContextoDeDados.Provider value={repositorios}>{children}</ContextoDeDados.Provider>;
}

function DadosLocais({ repositorios, acesso, children }: { repositorios: Repositorios; acesso?: Acesso; children: ReactNode }) {
  const [local] = useState(() => acesso ?? acessoLocal(repositorios));
  return (
    <ContextoDeDados.Provider value={repositorios}>
      <ContextoDoAcesso.Provider value={acesso ?? local}>{children}</ContextoDoAcesso.Provider>
    </ContextoDeDados.Provider>
  );
}

const remotos = criarRepositoriosRemotos();
const acessoRemoto = criarAcessoRemoto();

function semFalhar<T>(acao: () => T, padrao: T): T {
  try {
    return acao();
  } catch {
    return padrao;
  }
}

function DadosDoServidor({ children }: { children: ReactNode }) {
  // os dados antigos do navegador são do Regra 3: só em `/regra3` (04/11/2026); nunca na raiz nem na loja de outro buffet (03/11/2026)
  const [antigos] = useState(() => (deveMigrarDadosAntigos(globalThis.location?.pathname ?? '') ? semFalhar(() => dadosAntigosDoNavegador(localStorage), {}) : {}));
  const [pronto, setPronto] = useState(() => Object.keys(antigos).length === 0);
  const [aviso, setAviso] = useState(false);
  const fecharAviso = useCallback(() => setAviso(false), []);

  // Uma vez por navegador: os dados guardados nele antes do servidor vão para o sistema (sem trocar o que já está lá).
  // As telas esperam isso terminar; se o servidor não responder, seguem e tentam de novo na próxima abertura.
  useEffect(() => {
    if (pronto) return;
    let ativo = true;
    enviarDadosAntigos(antigos)
      .then((importadas) => {
        semFalhar(() => localStorage.setItem(CHAVE_DA_MIGRACAO, new Date().toISOString()), undefined);
        if (ativo && importadas.length > 0) setAviso(true);
      })
      .catch(() => undefined)
      .finally(() => ativo && setPronto(true));
    return () => {
      ativo = false;
    };
  }, [antigos, pronto]);

  if (!pronto) return null;
  return (
    <ContextoDeDados.Provider value={remotos}>
      <ContextoDoAcesso.Provider value={acessoRemoto}>
        <AtualizacaoAoVivo />
        {aviso && <AvisoDaMigracao fechar={fecharAviso} />}
        {children}
      </ContextoDoAcesso.Provider>
    </ContextoDeDados.Provider>
  );
}

/**
 * Pergunta a versão dos dados ao servidor e, quando ela muda, as telas releem (`vigia-da-versao.ts`: a cada 4 s com
 * alguém mexendo, a cada 10 s parada ou escondida, na hora ao voltar para a janela; a mudança feita só por esta tela
 * relê só o que ela ainda não releu).
 */
function AtualizacaoAoVivo() {
  const consultas = useQueryClient();
  useEffect(() => {
    // quando cada consulta começou a última leitura e quando a última leitura boa terminou
    const leituras = new WeakMap<Query, { inicio?: number; fimComSucesso?: number }>();
    const pararDeOuvir = consultas.getQueryCache().subscribe((evento) => {
      if (evento.type !== 'updated' || (evento.action.type !== 'fetch' && evento.action.type !== 'success')) return;
      const leitura = leituras.get(evento.query) ?? {};
      if (evento.action.type === 'fetch') leitura.inicio = performance.now();
      else leitura.fimComSucesso = performance.now();
      leituras.set(evento.query, leitura);
    });
    const vigia = criarVigiaDaVersao({
      lerVersao: () => versaoDoServidor(),
      releTudo: () => void consultas.invalidateQueries(),
      releAnterioresA: (instante) =>
        void consultas.invalidateQueries({ predicate: (q) => !lidaDepoisDe(instante, leituras.get(q) ?? {}, q.state.fetchStatus === 'fetching') }),
    });
    const pararDeOuvirGravacoes = aoGravarNoServidor((versao) => vigia.gravou(versao));
    vigia.conferir();
    const voltou = () => {
      vigia.mexeu();
      vigia.conferir();
    };
    const aoMudarDeAba = () => {
      if (document.visibilityState === 'visible') voltou();
    };
    const mexeu = () => vigia.mexeu();
    window.addEventListener('focus', voltou);
    document.addEventListener('visibilitychange', aoMudarDeAba);
    window.addEventListener('pointerdown', mexeu, { passive: true });
    window.addEventListener('keydown', mexeu);
    return () => {
      vigia.parar();
      pararDeOuvir();
      pararDeOuvirGravacoes();
      window.removeEventListener('focus', voltou);
      document.removeEventListener('visibilitychange', aoMudarDeAba);
      window.removeEventListener('pointerdown', mexeu);
      window.removeEventListener('keydown', mexeu);
    };
  }, [consultas]);
  return null;
}

function AvisoDaMigracao({ fechar }: { fechar: () => void }) {
  useEffect(() => {
    const t = setTimeout(fechar, 8_000);
    return () => clearTimeout(t);
  }, [fechar]);
  return (
    <div role="status" className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-sm items-center gap-3 rounded-lg border bg-background px-4 py-3 text-sm shadow-lg">
      <span className="flex-1">{AVISO_DA_MIGRACAO}</span>
      <button type="button" onClick={fechar} aria-label="Fechar aviso" className="rounded p-1 text-muted-foreground hover:text-foreground">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}

export function useRepositorios(): Repositorios {
  const r = useContext(ContextoDeDados);
  if (!r) throw new Error('useRepositorios precisa estar dentro de ProvedorDeDados.');
  return r;
}

export function useAcesso(): Acesso {
  const a = useContext(ContextoDoAcesso);
  if (!a) throw new Error('useAcesso precisa estar dentro de ProvedorDeDados.');
  return a;
}
