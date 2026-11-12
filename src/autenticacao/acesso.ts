/**
 * Como as telas entram e saem (rodada de segurança de 14/10/2026). No app de verdade, quem confere é o servidor
 * (`criarAcessoRemoto`, em `dados/remotos.ts`): o navegador recebe um cookie que as telas nem leem, e o servidor sabe
 * quem é cada um. Nos testes de tela, com os repositórios locais, vale o acesso guardado no navegador
 * (`acesso-local.ts`), registrado pela preparação dos testes: assim o acesso de teste do administrador nunca vai junto
 * com as telas publicadas.
 */
import type { Conta, Repositorios } from '@/dados/repositorios';
import type { ContaDaEquipe } from '@/dominio/usuarios';

/**
 * As sessões desta aba (16/10/2026: cada aba tem as suas, ver `aba.ts`): o administrador, a conta da equipe da área da
 * tela (entregador ou cozinha) e a cliente.
 */
export interface EstadoDaSessao {
  adm: boolean;
  /** O nome (ou o e-mail) do administrador que entrou, como o servidor o conhece: é o responsável dos lançamentos. */
  nomeDoAdm?: string;
  equipe: ContaDaEquipe | null;
  cliente: Conta | null;
  /**
   * A aba ainda sem conta da área da tela, com várias contas dessa área abertas em outras abas do navegador: a tela
   * pergunta qual usar (`usarConta`) ou se entra com outra.
   */
  contas?: ContaDeOutraAba[];
  /** Vários buffets, F4: a aba "Outros buffets" aparece no menu (só a administradora da plataforma, no Regra 3). */
  outrosBuffets?: boolean;
  /**
   * O pedido de teste (12/11/2026): a administradora da plataforma no Regra 3 (vem junto de `outrosBuffets`); a vitrine
   * do Regra 3 fecha a compra sem conta de cliente, com o "cliente de teste" preenchido com estes dados dela.
   */
  clienteDeTeste?: ClienteDeTeste;
  /** Vários buffets, F4: esta aba entrou em outro buffet pela aba "Outros buffets" (o aviso no topo). */
  dentroDoBuffet?: BuffetDaPlataforma;
  /**
   * Entrar geral (04/11/2026): o endereço é a raiz do endereço principal (nenhum buffet no caminho): as telas mostram a
   * página de entrar geral e, com o administrador dentro, o ADM do buffet dele.
   */
  raiz?: boolean;
  /** "Sua vitrine" (04/11/2026): o endereço da loja do buffet, só para o administrador (o servidor diz). */
  enderecoDaVitrine?: string;
  /** "Produtos Festa salva" (05/11/2026): o botão em Produtos e Receitas (só o administrador de outro buffet, o servidor diz). */
  produtosFestasalva?: boolean;
  /** O nome e o link (06/11/2026): esta aba abriu o link antigo do buffet; o novo é este (`/<nome>`), e a tela vai para lá. */
  enderecoNovo?: string;
}

/** O nome e o e-mail da administradora da plataforma, para o cliente de teste. */
export interface ClienteDeTeste {
  nome: string;
  email: string;
}

/** Um buffet onde a administradora da plataforma entrou. */
export interface BuffetDaPlataforma {
  id: string;
  nome: string;
}

/** Uma conta aberta em outra aba deste navegador (só o nome e o e-mail; o servidor nunca manda os tokens). */
export interface ContaDeOutraAba {
  /** A vaga da aba onde a conta está aberta. */
  aba: string;
  nome: string;
  email: string;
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

export type TipoDeSessao = 'adm' | 'entregador' | 'cozinha' | 'cliente';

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
  imediato?(): { adm: boolean; esperarEquipe: boolean; raiz?: boolean };
  /**
   * As sessões desta aba, para a tela do `caminho` (padrão: o endereço da aba agora). A aba sem conta da área passa a
   * usar a única conta dessa área aberta no navegador; com várias, `contas` lista as opções.
   */
  estado(caminho?: string): Promise<EstadoDaSessao>;
  /** Esta aba passa a usar a conta aberta na aba `de` (uma das `contas` do estado), na área do `caminho`. */
  usarConta(de: string, caminho?: string): Promise<void>;
  /**
   * A página única de entrar: qualquer papel. O servidor descobre o papel pela conta e devolve para onde ir (`voltar`,
   * se for da área do papel). Recusa com `ErroDeAcesso`. `lembrar: false` ("Lembrar de Mim" desmarcado): o cookie da
   * sessão acaba ao fechar o navegador.
   */
  entrar(email: string, senha: string, voltar?: string, lembrar?: boolean): Promise<ResultadoDeEntrar>;
  /**
   * Entrar com Google: o provedor está ligado? `'oculto'`: não existe neste endereço (desde 11/11/2026 o Google vale em todas as
   * lojas; só a raiz do endereço principal, o entrar geral dos administradores, responde assim) e o botão nem aparece.
   */
  googleDisponivel(): Promise<boolean | 'oculto'>;
  /** Começa a entrar pelo Google: o endereço do Google (a tela leva o navegador até lá). */
  entrarComGoogle(voltar?: string): Promise<string>;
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
   * área certa) e, quando a senha foi criada mas a pessoa não pode entrar agora, o aviso. Na raiz (04/11/2026), o
   * servidor diz também para onde ir (`destino`, o ADM do buffet de quem criou a senha).
   */
  criarSenha(dados: { tokenHash: string; tipo: TipoDoLink; senha: string }): Promise<{ papel: PapelDaConta | null; aviso?: string; destino?: string }>;
  /** Sai só desta aba (as outras abas, mesmo da mesma área, continuam). */
  sair(tipo: TipoDeSessao): Promise<void>;
  /**
   * O nome e o link (06/11/2026), só com o servidor: o link que o nome do buffet daria (`muda` com o endereço novo, para
   * a confirmação, ou o `erro` de quando ele não serve). Sem isto (os testes de tela locais), o nome só vai para
   * Configurações.
   */
  linkDoNome?(nome: string): Promise<LinkDoNome>;
  /** Salva o nome do buffet (e o link, quando muda). `ir`: o link novo (`/<nome>`), para onde a tela vai, ainda dentro. */
  salvarNomeDoBuffet?(nome: string): Promise<{ ir?: string }>;
}

/** O link que um nome de buffet daria. */
export interface LinkDoNome {
  muda: boolean;
  /** O endereço novo inteiro (`https://menu.festasalva.com.br/<nome>`), quando muda. */
  endereco?: string;
  erro?: string;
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
