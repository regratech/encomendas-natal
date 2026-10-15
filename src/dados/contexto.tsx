import { useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { acessoLocal, type Acesso } from '@/autenticacao/acesso';
import { AVISO_DA_MIGRACAO, CHAVE_DA_MIGRACAO, dadosAntigosDoNavegador } from './migracao';
import { criarAcessoRemoto, criarRepositoriosRemotos, enviarDadosAntigos, versaoDoServidor } from './remotos';
import type { Repositorios } from './repositorios';

const ContextoDeDados = createContext<Repositorios | null>(null);
/** Como entrar e sair: pelo servidor no app de verdade; guardado no navegador nos testes (repositórios locais). */
const ContextoDoAcesso = createContext<Acesso | null>(null);

/** De quanto em quanto tempo a tela pergunta ao servidor se algo mudou (esgotado, pedido novo…). */
export const INTERVALO_DA_VERSAO = 4_000;

/**
 * Dados do app. Sem `repositorios` (o app de verdade), tudo fica no servidor local: todos os navegadores e o celular
 * veem os mesmos dados. Os testes passam repositórios locais.
 */
export function ProvedorDeDados({ repositorios, acesso, children }: { repositorios?: Repositorios; acesso?: Acesso; children: ReactNode }) {
  if (repositorios) return <DadosLocais repositorios={repositorios} acesso={acesso}>{children}</DadosLocais>;
  return <DadosDoServidor>{children}</DadosDoServidor>;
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
  const [antigos] = useState(() => semFalhar(() => dadosAntigosDoNavegador(localStorage), {}));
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

/** Pergunta a versão dos dados a cada 4 s e ao voltar para a janela; quando muda, as telas releem tudo. */
function AtualizacaoAoVivo() {
  const consultas = useQueryClient();
  useEffect(() => {
    let ultima: number | undefined;
    let ativo = true;
    const conferir = () => {
      versaoDoServidor()
        .then((versao) => {
          if (!ativo) return;
          if (ultima !== undefined && versao !== ultima) void consultas.invalidateQueries();
          ultima = versao;
        })
        .catch(() => undefined); // sem conexão agora: tenta de novo no próximo intervalo
    };
    conferir();
    const relogio = setInterval(conferir, INTERVALO_DA_VERSAO);
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') conferir();
    };
    window.addEventListener('focus', conferir);
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      ativo = false;
      clearInterval(relogio);
      window.removeEventListener('focus', conferir);
      document.removeEventListener('visibilitychange', aoVoltar);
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
      <button type="button" onClick={fechar} aria-label="Fechar Aviso" className="rounded p-1 text-muted-foreground hover:text-foreground">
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
