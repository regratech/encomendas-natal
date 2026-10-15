/**
 * Como as telas entram e saem (rodada de segurança de 14/10/2026). No app de verdade, quem confere é o servidor
 * (`criarAcessoRemoto`, em `dados/remotos.ts`): o navegador recebe um cookie que as telas nem leem, e o servidor sabe
 * quem é cada um. Nos testes de tela, com os repositórios locais, vale o acesso guardado no navegador
 * (`acesso-local.ts`), registrado pela preparação dos testes: assim o acesso de teste do administrador nunca vai junto
 * com as telas publicadas.
 */
import type { Conta, Repositorios } from '@/dados/repositorios';
import type { ContaDaEquipe } from '@/dominio/usuarios';

/** As três sessões que um navegador pode ter abertas ao mesmo tempo. */
export interface EstadoDaSessao {
  adm: boolean;
  equipe: ContaDaEquipe | null;
  cliente: Conta | null;
}

export type TipoDeSessao = 'adm' | 'equipe' | 'cliente';

export interface NovaContaDoCliente {
  nome: string;
  sobrenome: string;
  email: string;
  senha: string;
}

export interface Acesso {
  /** O que já se sabe sem esperar (só o acesso local sabe); sem isso, as telas esperam `estado`. */
  imediato?(): { adm: boolean; esperarEquipe: boolean };
  /** As sessões abertas neste navegador. */
  estado(): Promise<EstadoDaSessao>;
  /** O administrador; `false` quando o e-mail ou a senha não conferem. */
  entrarAdm(email: string, senha: string): Promise<boolean>;
  /** Uma conta da equipe (entregador ou cozinha). Recusa com `ErroDeAcesso` e a mensagem da regra. */
  entrarEquipe(login: string, senha: string): Promise<ContaDaEquipe>;
  entrarCliente(email: string, senha: string): Promise<Conta>;
  /** Cria a conta do cliente e já entra. */
  criarConta(dados: NovaContaDoCliente): Promise<Conta>;
  sair(tipo: TipoDeSessao): Promise<void>;
}

type FabricaDoAcessoLocal = (repositorios: Repositorios) => Acesso;
let fabricaLocal: FabricaDoAcessoLocal | undefined;

/** A preparação dos testes registra o acesso local (as telas publicadas nunca o carregam). */
export function registrarAcessoLocal(fabrica: FabricaDoAcessoLocal) {
  fabricaLocal = fabrica;
}

export function acessoLocal(repositorios: Repositorios): Acesso {
  if (!fabricaLocal) throw new Error('Acesso local não registrado: só os testes usam repositórios locais nas telas.');
  return fabricaLocal(repositorios);
}
