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
  /** O nome (ou o e-mail) do administrador que entrou, como o servidor o conhece: é o responsável dos lançamentos. */
  nomeDoAdm?: string;
  equipe: ContaDaEquipe | null;
  cliente: Conta | null;
  /** A conta Google de cada sessão já está conectada (para o "Conectar Conta Google"). */
  google?: Partial<Record<TipoDeSessao, boolean>>;
}

/** Depois de entrar pela página única (rodada 5): o papel de quem entrou e para onde ir (o servidor decide). */
export interface ResultadoDeEntrar {
  papel: PapelDaConta;
  destino: string;
}

/** A conta nova pelo Google esperando a confirmação: o que o Google mandou, para preencher. */
export interface CadastroPendenteDoGoogle {
  email: string;
  nome: string;
}

export type TipoDeSessao = 'adm' | 'equipe' | 'cliente';

/** Os papéis das contas de acesso (o mesmo `app_metadata.papel` do servidor). */
export type PapelDaConta = 'adm' | 'entregador' | 'cozinha' | 'cliente';

/** O tipo do link do e-mail: `recovery` (Esqueci Minha Senha e a troca) ou `invite` (convite). */
export type TipoDoLink = 'recovery' | 'invite';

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
  /**
   * A página única de entrar: qualquer papel. O servidor descobre o papel pela conta e devolve para onde ir (`voltar`,
   * se for da área do papel). Recusa com `ErroDeAcesso`.
   */
  entrar(email: string, senha: string, voltar?: string): Promise<ResultadoDeEntrar>;
  /** Entrar com Google: o provedor está ligado? */
  googleDisponivel(): Promise<boolean>;
  /** Começa a entrar pelo Google: o endereço do Google (a tela leva o navegador até lá). */
  entrarComGoogle(voltar?: string): Promise<string>;
  /** "Conectar Conta Google" de quem já entrou com a senha (`tipo`: a sessão da tela). */
  conectarGoogle(tipo: TipoDeSessao, voltar: string): Promise<string>;
  /** A conta nova pelo Google esperando a confirmação. */
  googlePendente(): Promise<CadastroPendenteDoGoogle>;
  /** Confirma o nome e o telefone: vira conta de cliente e já entra. */
  concluirGoogle(dados: { nome: string; sobrenome: string; whatsapp: string }): Promise<ResultadoDeEntrar>;
  /** Desiste da conta nova pelo Google. */
  cancelarGoogle(): Promise<void>;
  /** O administrador; `false` quando o e-mail ou a senha não conferem. */
  entrarAdm(email: string, senha: string): Promise<boolean>;
  /** Uma conta da equipe (entregador ou cozinha). Recusa com `ErroDeAcesso` e a mensagem da regra. */
  entrarEquipe(login: string, senha: string): Promise<ContaDaEquipe>;
  entrarCliente(email: string, senha: string): Promise<Conta>;
  /** Cria a conta do cliente e já entra. */
  criarConta(dados: NovaContaDoCliente): Promise<Conta>;
  /** Esqueci Minha Senha: pede o e-mail com o link para criar a senha (a resposta não diz se o e-mail tem conta). */
  esqueciASenha(email: string): Promise<void>;
  /**
   * A página Criar Senha: o link do e-mail (`tokenHash`) e a senha nova. Devolve o papel de quem entrou (para levar à
   * área certa) e, quando a senha foi criada mas a pessoa não pode entrar agora, o aviso.
   */
  criarSenha(dados: { tokenHash: string; tipo: TipoDoLink; senha: string }): Promise<{ papel: PapelDaConta | null; aviso?: string }>;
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
