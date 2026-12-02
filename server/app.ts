/**
 * API do servidor local. As regras continuam no repositório de sempre (`criarRepositoriosLocais`), agora rodando aqui
 * sobre os arquivos de `dados/`: a tela pede `{ grupo, metodo, args }` (ex.: pedidos.criar) e recebe o resultado.
 *
 * Quem pede precisa ter entrado (`/api/sessao/...`). Desde a fase B1 (15/10/2026) quem confere e-mail e senha é o
 * Supabase Auth (`autenticacao.ts`); o servidor guarda a sessão num cookie e confere o token em todo pedido. O papel e
 * a conta vêm da participação do usuário no buffet do endereço (F1, `membros.ts`; as contas antigas do Regra 3, de
 * `app_metadata`, gravado só pelo servidor) e o cadastro de sempre ainda precisa existir e, na equipe,
 * estar ativo. O administrador chama qualquer método; o cliente, o entregador e a cozinha só o que `politica.ts` deixa,
 * e a conta de quem pede vem da sessão, nunca do que a tela manda. Sem sessão: 401; com sessão sem permissão: 403.
 *
 * Os dados vêm de uma `FonteDeDados` (`fonte-de-dados.ts`): o armazenamento de sempre (um processo, uma chamada por vez)
 * ou, na hospedagem da Vercel (16/10/2026), a fonte sem estado, que a cada pedido lê do banco só as chaves previstas
 * (`chaves-dos-metodos.ts`) e grava só o que mudou, conferindo as versões. Nada do pedido fica na memória do servidor.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { cors } from 'hono/cors';
import { importarSemSobrescrever } from '@/dados/migracao';
import { CHAVE_DA_CAPA_DO_BUFFET, CHAVE_DO_LOGO_DO_BUFFET, CHAVE_DO_LOGO_ESCURO_DO_BUFFET, criarRepositoriosLocais, ErroDeAcesso, ErroForaDeVenda, type Repositorios } from '@/dados/repositorios';
import { PREFIXO_DAS_MIDIAS } from '@/dominio/produtos';
import { nomeDaLojaDoNome } from '@/dominio/endereco-da-loja';
import { CABECALHO_DA_ABA, CABECALHO_DA_AREA, destinoDepoisDeEntrar, INICIO_DA_ADMINISTRACAO_GERAL } from '@/dominio/destinos';
import { MENSAGEM_CONTA_DESATIVADA, MENSAGEM_LOGIN_OU_SENHA, MENSAGEM_LOJA_DE_TESTES, MINIMO_DA_SENHA, type ContaDaEquipe } from '@/dominio/usuarios';
import { criarArmazenamento, type ArmazenamentoDoServidor } from './armazenamento';
import { CHAVES_DA_EQUIPE, CHAVES_DE_QUEM_PEDE, CHAVES_DO_CLIENTE, chavesPrevistas } from './chaves-dos-metodos';
import { criarFonteLocal, ErroDeConcorrencia, type Execucao, type FonteDeDados } from './fonte-de-dados';
import { medicaoAtual, medirPedidos } from './medicao';
import { comPrefixoDaLoja } from './prefixo-da-loja';
import {
  BIBLIOTECA,
  buffetDoPedido,
  configuracaoDosEnderecos,
  criarCatalogoNaMemoria,
  MENSAGEM_BUFFET_INDISPONIVEL,
  MENSAGEM_BUFFET_PROTEGIDO,
  MENSAGEM_ENDERECO_NAO_ENCONTRADO,
  MENSAGEM_REGRA_3_SO_PARA_VER,
  REGRA_3,
  resolverBuffet,
  ROTAS_DA_RAIZ_SEM_BUFFET,
  type Buffet,
  type CatalogoDeBuffets,
  type ConfiguracaoDosEnderecos,
  type ResumoDoBuffet,
  type SituacaoDoBuffet,
} from './buffets';
import {
  assinarEntrada,
  cookieDaEntrada,
  criarRegistroDaPlataformaNaMemoria,
  DURACAO_DA_ENTRADA,
  erroDoSubdominio,
  excluirImportados,
  gravarDadosIniciais,
  importarDoRegra3,
  lerEntrada,
  copiarReceitasDoRegra3,
  marcarNoNatal,
  criarEvento,
  mudarEvento,
  excluirEvento,
  mudarItensDoEvento,
  marcarReceitasOferecidas,
  atualizarComORegra3,
  avisarOsBuffets,
  comDestinatarios,
  compartilharNovidade,
  copiarDoAviso,
  destinatarios,
  lerNovidadesDoRegra3,
  excluirNovidade,
  MENSAGEM_AVISO_SEM_MODELO,
  MENSAGEM_NOVIDADE_DESCONHECIDA,
  MENSAGEM_SEM_DESTINATARIOS,
  MENSAGEM_JA_RECEBERAM,
  MENSAGEM_PRODUTO_FORA_DOS_MODELOS,
  type Destinatario,
  type OrigemDoCompartilhar,
  MENSAGEM_AVISO_SEM_ATUALIZACAO,
  MENSAGEM_PRODUTO_DESCONHECIDO,
  MENSAGEM_RECEITA_DESCONHECIDA,
  MENSAGEM_SEM_A_COPIA,
  MENSAGEM_SO_NOS_OUTROS_BUFFETS,
  FONTE_DOS_MODELOS,
  nossosModelos,
  produtoParaVer,
  receitaParaVer,
  arquivoDoModelo,
  MENSAGEM_SUBDOMINIO_EM_USO,
  produtosFestasalva,
  type AcaoDaPlataforma,
  type EntradaAssinada,
  type RegistroDaPlataforma,
} from './plataforma';
import {
  criarAdministradoresNaMemoria,
  criarMembrosNaMemoria,
  DOMINIO_DAS_IDENTIDADES,
  ehEmailInterno,
  identidadeDoEmail,
  identidadeNoBuffet,
  identidadeParaEntrar,
  usuariosDoBuffet,
  type AdministradoresDaPlataforma,
  type Membro,
  type MembrosDosBuffets,
} from './membros';
import {
  administradorDoBuffet,
  atualizarAcessoDoAdministrador,
  fichaDoBuffet,
  gravarNomeDoAdministrador,
  MENSAGEM_ADMINISTRADOR_DESCONHECIDO,
  trocarEmailDoAdministrador,
} from './ficha-do-buffet';
import { apagarBuffetDeVez, apagarVencidos, ErroDoApagar, type DependenciasDoApagar } from './apagar-buffet';
import { comMidiasDaBiblioteca, excluirDaBiblioteca, MENSAGEM_EMBALAGEM_EM_USO, MENSAGEM_ITEM_DA_BIBLIOTECA_DESCONHECIDO, METODOS_DA_BIBLIOTECA } from './biblioteca';
import type { BancoDosBuffets } from './banco-de-chaves';
import { arquivoDoEnvio, limiteDoEnvio, PREFIXO_DOS_ENVIOS, recusaDoEnvio, referenciasDosArgumentos, trocarReferencias } from './envios';
import { TIPOS_DO_COMPROVANTE, type Pedido } from '@/dominio/pedidos';
import {
  MENSAGEM_DATA_INVALIDA,
  MENSAGEM_EVENTO_DESCONHECIDO,
  MENSAGEM_EVENTO_SEM_NOME,
  MENSAGEM_FIM_ANTES_DO_INICIO,
  MENSAGEM_ICONE_INVALIDO,
  MENSAGEM_MAXIMO_DE_EVENTOS,
  MENSAGEM_MAXIMO_DE_ITENS,
  MENSAGEM_NOME_DO_EVENTO_EM_USO,
} from '@/dominio/eventos-dos-modelos';
import { mensagemDoPedidoNovo, type EnviadorDeEmail } from '@/dominio/notificacoes';
import { autenticacaoIndisponivel, entrouEm, ErroDeAutenticacao, normalizarEmail, pareceEmail, type Declaracoes, type ServicoDeAutenticacao, type SessaoDoSupabase } from './autenticacao';
import { contaDoMembro, garantirUsuario, MENSAGEM_EMAIL_DE_OUTRA_CONTA, MENSAGEM_LOGIN_SEM_EMAIL, recusaDoEmail } from './contas-de-acesso';
import { criarEnviadorDeEmail } from './enviador-de-email';
import type { CarteiroDeSenha, TipoDoEmailDeSenha } from './carteiro-de-senha';
import { rotasDoGoogle } from './google';
import { anexoParaBaixar, avisosDaPlataforma, enviarAviso, lerAnexo, lerCaixaDeEntrada, marcarComoLidas, MENSAGEM_AVISO_SEM_TEXTO, MENSAGENS_DOS_ANEXOS } from './caixa-de-entrada';
import { PREFIXO_DOS_ANEXOS } from '@/dominio/anexos-do-aviso';
import type { MedidorDeDistancia } from '@/dominio/frete';
import { contaSemSenha, METODOS_DA_LOJA_DE_TESTES, METODOS_SEM_ATALHO_DO_ADM, regraPara, type AdministradoraNaLojaDeTestes, type QuemPede } from './politica';
import { comResponsavelDaSessao, nomeDasDeclaracoes } from './responsavel-da-sessao';
import { COOKIE_DA_RAIZ, gravarCookieDaRaiz, lerBuffetDaRaiz } from './raiz';
import { caminhoDosCookies, cookieDaSessao, criarSessoes, DURACAO_DA_SESSAO, ehTipoDaEquipe, enderecoDaLoja, origemDoPedido, pedidoEmHttps, tipoDoPapel, TIPOS_DE_SESSAO, type CofreDeSessoes, type CofresDeSessoes, type RegistroDeSessoes, type SessaoConferida, type TipoDaEquipe, type TipoDeSessao } from './sessoes';
import {
  ErroDeVinculo,
  ErroDoRegramaisForaDoAr,
  MENSAGEM_REGRAMAIS_BLOQUEADO,
  MENSAGEM_REGRAMAIS_FORA_DO_AR,
  MENSAGEM_REGRAMAIS_SEM_ABA,
  MENSAGEM_REGRAMAIS_SEM_SESSAO,
  MENSAGEM_REGRAMAIS_SEM_VINCULO,
  papelNasEncomendas,
  type ConferidorDoRegramais,
  type EntradaDoRegramais,
  type VinculosDoRegramais,
} from './regramais';

const ehTipoDeSessao = (v: unknown): v is TipoDeSessao => (TIPOS_DE_SESSAO as readonly unknown[]).includes(v);

/** O cadastro de quem entrou não existe mais (ou o acesso não tem cadastro): a pessoa não entra. */
class ErroSemCadastro extends ErroDeAcesso {}

export const MENSAGEM_ENTRE_DE_NOVO = 'Sua sessão expirou. Entre novamente para continuar.';
/** A página única de entrar (rodada 5): a mesma resposta para senha errada e e-mail sem conta, de qualquer papel. */
export const MENSAGEM_ENTRAR_INCORRETO = 'E-mail ou senha incorretos.';
export const MENSAGEM_SEM_CONTA = 'Não encontramos uma conta ligada a este acesso. Crie sua conta de cliente.';
export const MENSAGEM_SEM_PERMISSAO = 'Você não tem acesso a esta ação.';
export { MENSAGEM_LOJA_DE_TESTES } from '@/dominio/usuarios';
export const MENSAGEM_ADM_INCORRETO = 'E-mail ou senha incorretos.';
export const MENSAGEM_CLIENTE_INCORRETO = 'E-mail ou senha incorretos.';
export const MENSAGEM_CONTA_JA_EXISTE = 'Já existe uma conta com esse e-mail.';
export const MENSAGEM_ACESSO_INDISPONIVEL = 'O acesso ainda não foi configurado no servidor.';
export const MENSAGEM_MUITAS_TENTATIVAS = 'Muitas tentativas agora. Espere alguns minutos e tente novamente.';
export const MENSAGEM_LINK_INVALIDO = 'Este link expirou ou já foi usado. Peça um novo em "Esqueci minha senha".'; // padrão-dos-textos: manter (nome do link)
export const MENSAGEM_SENHA_CURTA = `Use pelo menos ${MINIMO_DA_SENHA} caracteres.`;
export const MENSAGEM_LINK_ENVIADO = 'Se houver conta com esse e-mail, o link para criar a senha chega em instantes.';
export const MENSAGEM_ACESSO_NAO_ATUALIZADO = 'O cadastro foi salvo, mas o acesso não foi atualizado. Salve de novo.';
/**
 * "Esqueci minha senha" nos buffets que não são o Regra 3 (F1): o e-mail com o nome de cada buffet depende do envio
 * próprio (domínio e Resend, depois). Até lá, a senha é trocada pelo administrador do buffet (equipe) e o cliente fala
 * com o buffet pelo contato dele. A mesma mensagem para todos (não diz se o e-mail tem conta nem de quem é).
 */
export const MENSAGEM_SENHA_PELO_BUFFET =
  'Nesta loja a senha ainda não é trocada por e-mail. Se você é da equipe, peça ao administrador da loja para redefinir a sua senha. Se você é cliente, fale com a loja pelo contato dela.';
/**
 * Entrar geral na raiz (04/11/2026): só o administrador entra pela raiz. Senha errada, e-mail sem conta, cliente e
 * equipe recebem a mesma resposta (não diz se o e-mail tem conta nem de quem é).
 */
export const MENSAGEM_ENTRADA_GERAL_INCORRETA = 'E-mail ou senha incorretos. Se você é cliente ou da equipe de uma loja, entre pelo endereço da loja.';
/** O mesmo e-mail administrador em mais de um buffet: a raiz não escolhe por ninguém (só depois da senha certa). */
export const MENSAGEM_ADMINISTRADOR_EM_DOIS_BUFFETS = 'Este e-mail é administrador de mais de uma loja. Fale com a administradora da plataforma para corrigir.';
/** A identidade da isca do login geral: um e-mail interno (`.invalid`) que nenhum usuário do Auth tem. */
export const IDENTIDADE_DA_ISCA = `entrada-geral-isca@${DOMINIO_DAS_IDENTIDADES}`;

export interface OpcoesDoApp {
  /**
   * Quem confere e-mail e senha (o Supabase Auth no servidor do dia a dia; uma versão na memória nos testes). Sem ela,
   * ninguém entra.
   */
  autenticacao?: ServicoDeAutenticacao;
  /** O relógio (os testes avançam o tempo). */
  agora?: () => number;
  /** O número do pedido novo pelo contador do banco (dados em tabelas, fase B2); sem ele, sai dos dados guardados. */
  reservarNumeroDoPedido?: (minimo: number) => Promise<number>;
  /** Quem mede a distância do frete (o Google Maps, com `GOOGLE_MAPS_CHAVE_DA_API`, ou o OpenRouteService); sem ele, o frete fica "A Combinar". */
  medidorDeDistancia?: MedidorDeDistancia;
  /** Onde ficam as sessões encerradas e as marcas dos usuários (padrão: na memória deste processo). */
  registroDeSessoes?: RegistroDeSessoes;
  /** Onde ficam os tokens das sessões de cada aba (padrão: na memória deste processo; na Vercel, no banco). */
  cofreDeSessoes?: CofreDeSessoes | CofresDeSessoes;
  /** O segredo que assina os cookies do Google (padrão: um novo a cada vez que o servidor liga). */
  segredoDosCookies?: Uint8Array;
  /**
   * Vários buffets (F0): onde achar o buffet de cada endereço (padrão: só o Regra 3, na memória) e a configuração dos
   * endereços (padrão: as variáveis de ambiente, ver `buffets.ts`).
   */
  buffets?: { catalogo?: CatalogoDeBuffets; configuracao?: ConfiguracaoDosEnderecos };
  /**
   * Vários buffets (F1): as participações de cada usuário num buffet (padrão: na memória deste processo; na Vercel, a
   * tabela `membros_dos_buffets`) e os administradores da plataforma (padrão: ninguém; na Vercel, a tabela
   * `administradores_da_plataforma`).
   */
  membros?: MembrosDosBuffets;
  administradoresDaPlataforma?: AdministradoresDaPlataforma;
  /** F4: onde fica o registro dos acessos da plataforma (padrão: na memória; na Vercel, `acessos_da_plataforma`). */
  registroDaPlataforma?: RegistroDaPlataforma;
  /**
   * Os e-mails de senha pelo Resend (29/10/2026, `carteiro-de-senha.ts`). Sem ele, o Regra 3 manda pelo Supabase e os
   * outros buffets mostram `MENSAGEM_SENHA_PELO_BUFFET`.
   */
  carteiro?: CarteiroDeSenha;
  /**
   * O e-mail de pedido novo aos administradores do buffet (04/11/2026): o mesmo enviador do Resend dos avisos ao
   * cliente, um por buffet. Sem ele (sem `EMAIL_CHAVE_DA_API`, ou o servidor do computador), nada sai.
   */
  enviadorDoAdm?: (buffetId: string) => EnviadorDeEmail;
  /** Excluídos (05/11/2026): os bancos dos buffets, para apagar os arquivos de um buffet apagado de vez. */
  bancos?: BancoDosBuffets;
  /** O segredo do cron da Vercel (`CRON_SECRET`): sem ele, a rota do cron sempre recusa. */
  segredoDoCron?: string;
  /**
   * A vitrine do Regra 3 só para os administradores (05/11/2026; ligada pelo `criarAppSemEstado`: na Vercel e no
   * servidor do computador com as chaves do Supabase): o servidor recusa a lista, o cadastro, a entrada do cliente e
   * as encomendas de quem não é administrador do Regra 3. A equipe do Regra 3 continua; os outros buffets continuam
   * públicos. Nada é apagado (clientes, pedidos e produtos ficam).
   */
  vitrineDoRegra3SoParaAdministradores?: boolean;
  /**
   * A loja Regra 3 (a Loja de Testes) só para a administradora da plataforma (pedido da dona de 11/11/2026: "ninguém
   * além de mim"; ligada pelo `criarAppSemEstado`): o ADM do Regra 3 de quem não está em `administradores_da_plataforma`
   * não entra (`MENSAGEM_LOJA_DE_TESTES`) e a sessão que já estava aberta deixa de valer. A equipe do Regra 3 (cozinha
   * e entregador) continua (correção da dona de 12/11/2026). Nada é apagado (as contas e os dados ficam).
   */
  regra3SoDaPlataforma?: boolean;
  /**
   * Com o armazenamento de sempre (a fonte local): os dados da biblioteca dos modelos (12/11/2026; no computador, a pasta
   * `dados/biblioteca`). Padrão: na memória deste processo.
   */
  biblioteca?: ArmazenamentoDoServidor;
  /**
   * Regra+ parte 1 (17/11/2026): a ponte do Regra+. Quem entrou no Regra+ chama esta API com o token dele
   * (`Authorization: Bearer`, sem cookies, das `origens`) e é o ADM (ou leitura) da loja ligada ao buffet dele. Sem
   * ela (sem as variáveis `REGRAMAIS_*`), um `Bearer` é ignorado como sempre foi.
   */
  regramais?: { conferidor: ConferidorDoRegramais; vinculos: VinculosDoRegramais; origens: readonly string[] };
}

/** Com a vitrine do Regra 3 fechada, o que continua aberto a todos lá: as cores e o logo da página de entrar. */
export const METODOS_ABERTOS_NO_REGRA_3: readonly string[] = ['identidade.obter'];

/** O cron diário da Vercel (`vercel.json`): apaga os buffets vencidos nos Excluídos. */
export const CAMINHO_DO_CRON = '/api/plataforma/cron/apagar-vencidos';

/** Quanto o pedido novo espera, no máximo, pelos e-mails aos administradores antes de responder ao cliente. */
const ESPERA_DO_AVISO_AO_ADM = 5000;

/**
 * F4: a administradora da plataforma DENTRO de outro buffet, nesta aba (`plataforma.ts`): o buffet e a sessão de
 * administrador do Regra 3 que o servidor conferiu neste pedido.
 */
interface EntradaConferida {
  buffet: ResumoDoBuffet;
  sessao: SessaoConferida;
  aba: string;
  /**
   * `troca`: no endereço do Regra 3, a aba troca de buffet (o modo de antes). `caminho` (04/11/2026): no endereço com
   * barra do buffet (`/<nome>/api`), com o cookie só naquele caminho.
   */
  modo: 'troca' | 'caminho';
}

declare module 'hono' {
  interface ContextVariableMap {
    plataforma: EntradaConferida;
    /** Regra+ (17/11/2026): quem chegou com o token do Regra+, já conferido, na loja ligada a ele (`buffet`). */
    regramais: { entrada: EntradaDoRegramais; papel: 'adm' | 'leitura' };
    /** Regra+: o token conferido (em todo pedido com ele, também nos vínculos, que não têm loja). */
    entradaDoRegramais: EntradaDoRegramais;
  }
}

/** O pedido que o Regra+ manda: `Authorization: Bearer <token>` (o token, que pode vir vazio), ou `undefined`. */
const tokenDoBearer = (c: Context): string | undefined => {
  const m = /^Bearer(?:\s+(.*))?$/i.exec(c.req.header('Authorization')?.trim() ?? '');
  return m ? (m[1] ?? '').trim() : undefined;
};

const MENSAGEM_PEDIDO_INVALIDO = 'Pedido inválido ao sistema.';
const CAMINHO_DOS_VINCULOS = '/api/regramais/vinculos';
const ehDosVinculos = (caminho: string) => caminho === CAMINHO_DOS_VINCULOS || caminho.startsWith(`${CAMINHO_DOS_VINCULOS}/`);
/** As sessões (cookies) e a plataforma continuam só com cookie nesta parte: o token do Regra+ não entra lá. */
const soComCookie = (caminho: string) => ['/api/sessao', '/api/plataforma'].some((p) => caminho === p || caminho.startsWith(`${p}/`));

/** As mensagens da aba "Outros buffets". */
export const MENSAGEM_NOME_DO_BUFFET = 'Escreva o nome da loja.';
export const MENSAGEM_NOME_DO_ADMINISTRADOR = 'Escreva o nome do administrador.';
export const MENSAGEM_LINK_SEM_ENVIO = 'O envio de e-mails ainda não foi configurado no servidor.';
export const MENSAGEM_CONFIRME_O_NOME = 'Para confirmar, digite o nome da loja como está na lista.';
export const MENSAGEM_SITUACAO_JA_MUDOU = 'A situação desta loja já mudou. Atualize a lista.';
export const MENSAGEM_CRIACAO_INDISPONIVEL = 'Criar lojas só funciona com os dados no Supabase.';
export const MENSAGEM_BUFFET_SEM_PREPARO = 'A loja foi criada, mas não foi possível terminar de prepará-la.';

/** Os grupos e métodos que a API aceita (a forma dos repositórios; os dados de verdade vêm da fonte a cada pedido). */
const FORMA_DOS_REPOSITORIOS = criarRepositoriosLocais(criarArmazenamento()) as unknown as Record<string, Record<string, unknown>>;

const ehFonte = (d: ArmazenamentoDoServidor | FonteDeDados): d is FonteDeDados => typeof (d as FonteDeDados).abrir === 'function';

/**
 * O app da API. `dados`: o armazenamento de sempre (vira uma fonte local, uma chamada por vez) ou uma fonte pronta (a
 * fonte sem estado da Vercel).
 */
export function criarApp(dados: ArmazenamentoDoServidor | FonteDeDados, opcoes: OpcoesDoApp = {}) {
  const fonte: FonteDeDados =
    ehFonte(dados)
      ? dados
      : criarFonteLocal(dados, {
          enviador: criarEnviadorDeEmail(),
          reservarNumeroDoPedido: opcoes.reservarNumeroDoPedido,
          medidorDeDistancia: opcoes.medidorDeDistancia,
          arquivosPorEndereco: true,
        }, opcoes.biblioteca ?? criarArmazenamento());
  const autenticacao = opcoes.autenticacao ?? autenticacaoIndisponivel;
  const agora = opcoes.agora ?? Date.now;
  const membros = opcoes.membros ?? criarMembrosNaMemoria();
  const administradores = opcoes.administradoresDaPlataforma ?? criarAdministradoresNaMemoria();
  const catalogo = opcoes.buffets?.catalogo ?? criarCatalogoNaMemoria();
  const registroDaPlataforma = opcoes.registroDaPlataforma ?? criarRegistroDaPlataformaNaMemoria();
  /** O que o middleware dos endereços já achou (esvaziado quando a plataforma muda um buffet). */
  const cacheDosBuffets = new Map<string, { buffet: Buffet | undefined; ate: number }>();
  /** Assina os cookies do Google e o da entrada da plataforma (padrão: um novo a cada vez que o servidor liga). */
  const segredo = opcoes.segredoDosCookies ?? randomBytes(32);
  const sessoes = criarSessoes(autenticacao, { agora, registro: opcoes.registroDeSessoes, cofre: opcoes.cofreDeSessoes, membros });
  /** Quem entrou, NESTE buffet (a participação; as contas antigas do Regra 3 pelo `app_metadata`). */
  const noBuffet = (c: Context, d: Declaracoes | null | undefined) => (d ? identidadeNoBuffet(membros, buffetDoPedido(c).id, d) : Promise.resolve(undefined));
  /**
   * Entra no Supabase com o e-mail digitado DENTRO do buffet do endereço: a identidade vem da participação (no Regra 3,
   * o próprio e-mail; nos outros, o e-mail interno). Sem conta com este e-mail aqui: como senha errada.
   */
  async function entrarNoBuffet(c: Context, email: string, senha: string): Promise<SessaoDoSupabase> {
    if (!pareceEmail(email) || !senha) throw new ErroDeAutenticacao('credenciais', 'e-mail ou senha vazios');
    const identidade = await identidadeParaEntrar(membros, buffetDoPedido(c).id, email);
    if (!identidade) throw new ErroDeAutenticacao('credenciais', 'sem conta com este e-mail neste buffet');
    return autenticacao.entrar(identidade, senha);
  }
  /**
   * O e-mail de senha pelo Resend: a identidade da conta com este e-mail no buffet, o link do Supabase (sem e-mail dele)
   * e o e-mail com o nome do buffet. Sem conta: nada sai (`false`), e quem chama responde igual.
   */
  async function mandarLinkDeSenha(carteiro: CarteiroDeSenha, buffetId: string, email: string, origem: string, tipo: TipoDoEmailDeSenha): Promise<boolean> {
    const identidade = await identidadeParaEntrar(membros, buffetId, email);
    const tokenHash = identidade && (await autenticacao.admin.gerarLinkDeSenha(identidade));
    if (!tokenHash) return false;
    const link = `${origem}/criar-senha?token_hash=${encodeURIComponent(tokenHash)}&type=recovery`;
    await carteiro.enviar({ para: email, nomeDoBuffet: await nomeDoBuffet(buffetId), link, tipo });
    return true;
  }
  /** O nome oficial do buffet (o do cadastro; no Regra 3, "Regra 3"), para mostrar. */
  const nomeOficial = async (buffetId: string) =>
    (await catalogo.porId?.(buffetId).catch(() => undefined))?.nome?.trim() || (buffetId === REGRA_3 ? 'Regra 3' : undefined);
  const nomeDoBuffet = async (buffetId: string) => (await catalogo.porId?.(buffetId))?.nome || (buffetId === REGRA_3 ? 'Regra 3' : 'Encomendas');
  /**
   * O e-mail de pedido novo a cada administrador ativo do buffet (pedido da dona de 04/11/2026), no e-mail de verdade da
   * participação (nunca a identidade interna `@contas.encomendas.invalid`), com o link do pedido no ADM. O pedido já
   * está gravado: um problema aqui (sem administrador, o Resend fora do ar) só vai para o registro do servidor, e a
   * resposta ao cliente espera no máximo `ESPERA_DO_AVISO_AO_ADM` (na Vercel, o que fica para depois da resposta pode
   * ser cortado: por isso espera, como os avisos ao cliente). Não entra na lista dos avisos ao cliente.
   */
  async function avisarAdministradores(c: Context, pedido: Pedido): Promise<void> {
    const enviadorDoBuffet = opcoes.enviadorDoAdm;
    if (!enviadorDoBuffet) return;
    const buffetId = buffetDoPedido(c).id;
    const link = `${enderecoDaLoja(c)}/adm/pedidos/${encodeURIComponent(pedido.id)}`;
    const envio = (async () => {
      const enviador = enviadorDoBuffet(buffetId);
      if (!enviador.ligado) return;
      const adms = (await membros.doBuffet(buffetId)).filter((m) => m.papel === 'adm' && m.ativo && m.email && !ehEmailInterno(m.email));
      if (adms.length === 0) return;
      const { assunto, texto } = mensagemDoPedidoNovo(pedido, await nomeDoBuffet(buffetId));
      const botao = { rotulo: 'Abrir pedido', link };
      const envios = await Promise.allSettled(adms.map((m) => enviador.enviar({ para: m.email, nome: '', assunto, texto, botao })));
      for (const e of envios) {
        const motivo = e.status === 'rejected' ? (e.reason instanceof Error ? e.reason.message : String(e.reason)) : e.value.enviado ? undefined : e.value.motivo;
        if (motivo) console.error('E-mail de pedido novo ao administrador não enviado.', motivo);
      }
    })().catch((erro) => console.error('E-mail de pedido novo ao administrador não enviado.', erro instanceof Error ? erro.message : erro));
    let relogio: ReturnType<typeof setTimeout> | undefined;
    const limite = new Promise<void>((pronto) => {
      relogio = setTimeout(() => {
        console.error('E-mail de pedido novo ao administrador: o envio passou do tempo; o pedido segue.');
        pronto();
      }, ESPERA_DO_AVISO_AO_ADM);
    });
    await Promise.race([envio, limite]);
    clearTimeout(relogio);
  }
  /** Os dados de cada pedido HTTP (uma execução por pedido, criada na primeira vez que alguém pede). */
  const execucoes = new WeakMap<Request, Execucao>();
  const execucaoDo = (c: Context): Execucao => {
    let exec = execucoes.get(c.req.raw);
    // os dados do buffet do endereço (o middleware `resolverBuffet` já achou); nunca de um valor mandado pela tela
    if (!exec) execucoes.set(c.req.raw, (exec = fonte.abrir(buffetDoPedido(c).id)));
    return exec;
  };
  /** Uma leitura (ou gravação) pelos repositórios, nos dados deste pedido; `chaves`: as que a tarefa usa (lidas antes). */
  const comRepos = async <T>(c: Context, chaves: readonly string[], tarefa: (repos: Repositorios) => Promise<T>) => {
    const exec = execucaoDo(c);
    await exec.precarregar([...CHAVES_DE_QUEM_PEDE, ...chaves]);
    return exec.executar((repos) => tarefa(repos));
  };

  /**
   * Quem pede, pelas sessões válidas. A conta da equipe precisa continuar ativa e com o mesmo perfil; a do cliente,
   * existir. Um cookie que não vale mais (vencido, encerrado, conta desativada) é apagado e marca `perdida`.
   * `previstas`: as chaves que o pedido vai usar depois (lidas junto, numa ida só ao banco).
   *
   * As sessões de cada área convivem no mesmo navegador (16/10/2026): as telas dizem de que área é o pedido
   * (`X-Area-Da-Tela`, ver `areaDoCaminho` em `dominio/destinos.ts`) e só a sessão daquela área vale: na tela da
   * cozinha, a sessão do administrador do mesmo navegador não conta (nem a da cliente na loja). O entregador e a
   * cozinha têm sessões separadas (16/10/2026): na tela do entregador vale só a do entregador e na da cozinha, só a da
   * cozinha. No ADM valem a do administrador e as da equipe (como antes). Sem o cabeçalho, valem todas; o cabeçalho
   * antigo `equipe` (uma tela aberta antes da troca) vale para as duas da equipe.
   *
   * `todas` (a pergunta "quem entrou?" das telas): lê todas as sessões, e o cabeçalho só diz qual conta da equipe
   * responde quando o navegador tem as duas.
   *
   * As sessões são da aba (`X-Sessao-Da-Aba`, ver `sessoes.ts`): a aba sem sessão do tipo da área passa a usar a única
   * sessão desse tipo no navegador; as dos outros tipos só são mostradas (sem gravar cookie nesta aba).
   */
  async function quemPede(
    c: Context,
    previstas: Iterable<string> = [],
    todas = false,
  ): Promise<QuemPede & { perdida: boolean; nomeDoAdm?: string; lidas: Partial<Record<TipoDeSessao, SessaoConferida>> }> {
    // Regra+ (17/11/2026): o token do Regra+ já conferido diz quem é, na loja ligada a ele; nenhum cookie é lido
    const doRegramais = c.get('regramais');
    if (doRegramais) {
      await execucaoDo(c).precarregar([...CHAVES_DE_QUEM_PEDE, ...previstas]);
      return { adm: doRegramais.papel === 'adm', leitura: doRegramais.papel === 'leitura', perdida: false, lidas: {} };
    }
    // F4: a administradora da plataforma dentro de outro buffet (nesta aba) é o administrador dele; as sessões da
    // equipe e do cliente do Regra 3 não valem lá
    const entrada = c.get('plataforma');
    if (entrada) {
      // a conta de cliente DESTA loja aberta nesta aba (14/11/2026: a dona entrou na loja pela Administração geral, foi à
      // vitrine e criou a conta ou entrou como cliente para comprar) vale como em qualquer aba. Só pelo caminho
      // (`/<nome>/api`): lá o cookie do cliente é o desta loja; na troca, ele é o do Regra 3 e fica como está.
      const area = c.req.header(CABECALHO_DA_AREA);
      const daAreaDoCliente = todas || !ehTipoDeSessao(area) || area === 'cliente';
      const lerCliente = entrada.modo === 'caminho' && daAreaDoCliente && sessoes.temCookie(c, 'cliente');
      const [lido] = await Promise.all([
        lerCliente ? sessoes.ler(c, 'cliente', !ehTipoDeSessao(area) || area === 'cliente') : undefined,
        execucaoDo(c).precarregar([...CHAVES_DE_QUEM_PEDE, ...(lerCliente ? CHAVES_DO_CLIENTE : []), ...previstas]),
      ]);
      const doCliente = lido && lido !== 'perdida' ? lido : undefined;
      const cliente = doCliente?.contaId ? await comRepos(c, [], (repos) => repos.contas.obter(doCliente.contaId ?? '')) : undefined;
      // a sessão de uma conta que não existe mais acaba (como nas outras abas)
      if (doCliente && !cliente) await sessoes.fechar(c, 'cliente');
      const nome = nomeDasDeclaracoes({ ...entrada.sessao.declaracoes, email: entrada.sessao.email });
      return {
        adm: true,
        ...(nome && { nomeDoAdm: nome }),
        ...(cliente && { cliente }),
        perdida: false,
        lidas: { adm: entrada.sessao, ...(cliente && doCliente && { cliente: doCliente }) },
      };
    }
    let perdida = false;
    const lidas: Partial<Record<TipoDeSessao, SessaoConferida>> = {};
    const area = c.req.header(CABECALHO_DA_AREA);
    const ler = async (tipo: TipoDeSessao) => {
      const s = await sessoes.ler(c, tipo, !ehTipoDeSessao(area) || area === tipo);
      if (s === 'perdida') perdida = true;
      if (s && s !== 'perdida') lidas[tipo] = s;
      return s === 'perdida' ? undefined : s;
    };
    const daArea = (tipo: TipoDeSessao) =>
      todas || !(ehTipoDeSessao(area) || area === 'equipe') || area === tipo || ((area === 'adm' || area === 'equipe') && ehTipoDaEquipe(tipo));
    const comCookie = (tipo: TipoDeSessao) => daArea(tipo) && sessoes.temCookie(c, tipo);
    const [admLido, entregadorLido, cozinhaLida, doCliente] = await Promise.all([
      daArea('adm') ? ler('adm') : undefined,
      daArea('entregador') ? ler('entregador') : undefined,
      daArea('cozinha') ? ler('cozinha') : undefined,
      daArea('cliente') ? ler('cliente') : undefined,
      execucaoDo(c).precarregar([
        ...CHAVES_DE_QUEM_PEDE,
        // o cadastro de quem tem cookie (da equipe, do cliente) desta área é conferido a cada pedido
        ...(comCookie('entregador') || comCookie('cozinha') ? CHAVES_DA_EQUIPE : []),
        ...(comCookie('cliente') ? CHAVES_DO_CLIENTE : []),
        ...previstas,
      ]),
    ]);
    // a Loja de Testes (11/11/2026): as sessões do ADM (de quem não é da plataforma) e da equipe do Regra 3 acabam
    const naLojaDeTestes = async (tipo: TipoDeSessao, s: SessaoConferida | undefined) => {
      if (!s || (await podeNaLojaDeTestes(c, tipo, s.usuarioId))) return s;
      perdida = true;
      delete lidas[tipo];
      await sessoes.fechar(c, tipo);
      return undefined;
    };
    const doAdm = await naLojaDeTestes('adm', admLido);
    const doEntregador = await naLojaDeTestes('entregador', entregadorLido);
    const daCozinha = await naLojaDeTestes('cozinha', cozinhaLida);
    const { entregador, cozinha, cliente } = await comRepos(c, [], async (repos) => ({
      entregador: doEntregador?.contaId ? await repos.usuarios.obter(doEntregador.contaId) : undefined,
      cozinha: daCozinha?.contaId ? await repos.usuarios.obter(daCozinha.contaId) : undefined,
      cliente: doCliente?.contaId ? await repos.contas.obter(doCliente.contaId) : undefined,
    }));
    // cada conta da equipe precisa continuar ativa e com o perfil da sessão; a que não vale mais acaba
    const valido = async (tipo: TipoDaEquipe, sessao: SessaoConferida | undefined, m: ContaDaEquipe | undefined) => {
      if (!sessao) return undefined;
      if (m?.ativo && m.perfil === sessao.papel) return m;
      perdida = true;
      delete lidas[tipo];
      await sessoes.fechar(c, tipo);
      return undefined;
    };
    const membros = { entregador: await valido('entregador', doEntregador, entregador), cozinha: await valido('cozinha', daCozinha, cozinha) };
    if (doCliente && !cliente) {
      perdida = true;
      await sessoes.fechar(c, 'cliente');
    }
    if (!cliente) delete lidas.cliente;
    // a conta da equipe de quem pede: a da área da tela; sem área da equipe (ADM, sem cabeçalho), a que houver
    const membro = ehTipoDaEquipe(area) ? membros[area] : (membros.entregador ?? membros.cozinha);
    // o e-mail de verdade (o da participação), nunca a identidade interna do Auth
    const nomeDoAdm = doAdm ? nomeDasDeclaracoes({ ...doAdm.declaracoes, email: doAdm.email }) : '';
    return { adm: !!doAdm, ...(nomeDoAdm && { nomeDoAdm }), ...(membro && { membro }), ...(cliente && { cliente }), perdida, lidas };
  }

  /**
   * A Loja de Testes (11/11/2026): com a opção ligada, no endereço do Regra 3, a sessão de administrador só vale para a
   * administradora da plataforma. A equipe do Regra 3 (cozinha e entregador) continua (correção da dona de 12/11/2026).
   * Fora do Regra 3 (ou sem a opção), sempre vale.
   */
  async function podeNaLojaDeTestes(c: Context, tipo: TipoDeSessao, usuarioId: string | undefined): Promise<boolean> {
    if (!opcoes.regra3SoDaPlataforma || buffetDoPedido(c).id !== REGRA_3 || ehTipoDaEquipe(tipo)) return true;
    return !!usuarioId && (await administradores.eh(usuarioId));
  }

  /** A vitrine do Regra 3 fechada (a opção ligada e o endereço é o Regra 3): o cliente não entra nem se cadastra lá. */
  const fechadoAosClientes = (c: Context) => !!opcoes.vitrineDoRegra3SoParaAdministradores && buffetDoPedido(c).id === REGRA_3;

  /**
   * A vitrine do Regra 3 fechada a quem pede: não é a administradora da plataforma dentro de outro buffet, nem
   * administrador, nem da equipe, e não tem sessão de administrador do Regra 3 nesta aba (a loja vista pelo ADM manda
   * a área `cliente`, que não lê a sessão do administrador).
   */
  async function fechadoAoPublico(c: Context, quem: QuemPede): Promise<boolean> {
    if (!fechadoAosClientes(c) || c.get('plataforma') || c.get('regramais') || quem.adm || quem.membro) return false;
    const adm = await sessoes.ler(c, 'adm', false);
    return !(adm && adm !== 'perdida' && adm.buffetId === REGRA_3 && adm.papel === 'adm' && (await podeNaLojaDeTestes(c, 'adm', adm.usuarioId)));
  }

  /** A resposta de uma recusa: 401 quando falta entrar (ou a sessão acabou), 403 quando entrou mas não tem permissão. */
  function recusar(c: Context, quem: QuemPede & { perdida: boolean }) {
    // quem chegou pelo Regra+ já entrou (o token foi conferido): sem permissão é 403, nunca "entre de novo"
    const entrou = quem.adm || !!quem.membro || !!quem.cliente || !!c.get('regramais');
    if (!entrou || quem.perdida) return c.json({ erro: MENSAGEM_ENTRE_DE_NOVO, sessao: true }, 401);
    return c.json({ erro: MENSAGEM_SEM_PERMISSAO, acesso: true }, 403);
  }

  function responderErro(c: Context, erro: unknown) {
    if (erro instanceof ErroDeConcorrencia) return c.json({ erro: erro.message, acesso: true }, 409);
    if (erro instanceof ErroForaDeVenda) return c.json({ erro: erro.message, foraDeVenda: true }, 409);
    if (erro instanceof ErroDeAcesso) return c.json({ erro: erro.message, acesso: true }, 400);
    console.error(erro);
    return c.json({ erro: erro instanceof Error ? erro.message : String(erro) }, 500);
  }

  /**
   * A recusa do Supabase Auth na tela: e-mail ou senha errados com a mensagem de cada área, muitas tentativas, serviço
   * fora. A mensagem original fica só no log do servidor.
   */
  function responderErroDeEntrada(c: Context, erro: unknown, mensagemDeCredenciais: string) {
    if (erro instanceof ErroDeAutenticacao) {
      if (erro.motivo === 'credenciais') return c.json({ erro: mensagemDeCredenciais, acesso: true }, 400);
      if (erro.motivo === 'bloqueado') return c.json({ erro: MENSAGEM_CONTA_DESATIVADA, acesso: true }, 400);
      if (erro.motivo === 'limite') return c.json({ erro: MENSAGEM_MUITAS_TENTATIVAS, acesso: true }, 429);
      if (erro.motivo === 'indisponivel') return c.json({ erro: MENSAGEM_ACESSO_INDISPONIVEL }, 503);
    }
    // o cliente na vitrine fechada do Regra 3: sem permissão (não é senha errada)
    if (erro instanceof ErroDeAcesso && erro.message === MENSAGEM_SEM_PERMISSAO) return c.json({ erro: erro.message, acesso: true }, 403);
    if (erro instanceof ErroDeAcesso) return c.json({ erro: erro.message, acesso: true }, 400);
    console.error(erro);
    return c.json({ erro: 'Não foi possível entrar agora. Tente novamente.' }, 502);
  }

  const lerCorpo = async (c: Context) => ((await c.req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const texto = (v: unknown) => (typeof v === 'string' ? v : '');

  /** Entra no Supabase e confere o papel para este tipo de sessão; o papel errado é como senha errada. */
  async function entrarComo(c: Context, tipo: TipoDeSessao, email: string, senha: string, mensagemDeCredenciais: string): Promise<SessaoConferida> {
    const sessao = await entrarNoBuffet(c, email, senha);
    return abrirConferindo(c, tipo, sessao, mensagemDeCredenciais);
  }

  /**
   * Abre a sessão deste tipo conferindo o cadastro (equipe ativa, cliente existente). F1: o papel e a conta vêm da
   * participação NESTE buffet (`noBuffet`); o administrador de um buffet não é administrador em outro endereço.
   */
  async function abrirConferindo(c: Context, tipo: TipoDeSessao, sessao: SessaoDoSupabase, mensagemDeCredenciais: string, lembrar = true): Promise<SessaoConferida> {
    const d = await autenticacao.verificar(sessao.tokenDeAcesso);
    const identidade = await noBuffet(c, d);
    const papel = identidade?.papel;
    // a Loja de Testes (11/11/2026): no Regra 3, o ADM só para a administradora da plataforma. Só quando o papel é o
    // desta entrada: o papel errado continua como senha errada (a recusa não diz que a senha estava certa)
    if (tipo === 'adm' && papel === tipo && !(await podeNaLojaDeTestes(c, tipo, d?.sub))) {
      await sessoes.descartar(sessao);
      throw new ErroDeAcesso(MENSAGEM_LOJA_DE_TESTES);
    }
    const contaId = identidade?.contaId ?? '';
    // a vitrine do Regra 3 fechada: o cliente não entra (a entrada do cliente, a página única e a volta do Google)
    if (tipo === 'cliente' && fechadoAosClientes(c)) {
      await sessoes.descartar(sessao);
      throw new ErroDeAcesso(MENSAGEM_SEM_PERMISSAO);
    }
    // a conta da equipe desativada não entra (a mesma mensagem de antes)
    if (ehTipoDaEquipe(tipo) && papel === tipo) {
      const membro = await comRepos(c, CHAVES_DA_EQUIPE, (repos) => repos.usuarios.obter(contaId));
      if (!membro || membro.perfil !== papel) {
        await sessoes.descartar(sessao);
        throw new ErroSemCadastro(MENSAGEM_LOGIN_OU_SENHA);
      }
      if (!membro.ativo) {
        await sessoes.descartar(sessao);
        throw new ErroDeAcesso(MENSAGEM_CONTA_DESATIVADA);
      }
    }
    if (tipo === 'cliente' && papel === 'cliente' && !(await comRepos(c, CHAVES_DO_CLIENTE, (repos) => repos.contas.obter(contaId)))) {
      await sessoes.descartar(sessao);
      throw new ErroSemCadastro(mensagemDeCredenciais);
    }
    const aberta = await sessoes.abrir(c, tipo, sessao, lembrar);
    if (!aberta) throw new ErroDeAcesso(mensagemDeCredenciais);
    return aberta;
  }

  /**
   * A página única de entrar (rodada 5) e o Google: o papel e a conta vêm SÓ da participação do usuário que entrou neste
   * buffet (o servidor grava; F1); o cadastro precisa existir e, na equipe, estar ativo e com o mesmo perfil. Abre SÓ a sessão do tipo
   * do papel (a anterior do mesmo tipo acaba); as sessões das outras áreas continuam (16/10/2026: a cozinha entrar no
   * navegador da dona não tira o administrador). Um usuário do Supabase continua tendo um papel só. Sem papel:
   * `ErroSemCadastro`.
   */
  async function abrirPeloPapel(c: Context, sessao: SessaoDoSupabase, lembrar = true): Promise<SessaoConferida> {
    const papel = (await noBuffet(c, await autenticacao.verificar(sessao.tokenDeAcesso)))?.papel;
    if (!papel) {
      await sessoes.descartar(sessao);
      throw new ErroSemCadastro(MENSAGEM_SEM_CONTA);
    }
    return abrirConferindo(c, tipoDoPapel(papel), sessao, MENSAGEM_ENTRAR_INCORRETO, lembrar);
  }

  /**
   * Para onde ir depois de entrar (na loja e pelo Google): `voltar`, quando é da área do papel; senão, o início dele. A
   * administradora da plataforma (no Regra 3) abre sempre a Administração geral (pedido da dona de 11/11/2026).
   */
  async function destinoDepoisDeAbrir(c: Context, aberta: SessaoConferida, voltar: unknown): Promise<string> {
    const daPlataforma = aberta.papel === 'adm' && aberta.buffetId === REGRA_3 && buffetDoPedido(c).id === REGRA_3 && (await administradores.eh(aberta.usuarioId));
    return destinoDepoisDeEntrar(aberta.papel, voltar, daPlataforma ? INICIO_DA_ADMINISTRACAO_GERAL : undefined);
  }

  /** O que a tela recebe depois de entrar: o papel, para onde ir e a conta (sem o resumo da senha). */
  async function respostaDeEntrada(c: Context, aberta: SessaoConferida, voltar: unknown) {
    const equipe = aberta.papel === 'entregador' || aberta.papel === 'cozinha' ? await comRepos(c, CHAVES_DA_EQUIPE, (repos) => repos.usuarios.obter(aberta.contaId ?? '')) : undefined;
    const cliente = aberta.papel === 'cliente' ? await comRepos(c, CHAVES_DO_CLIENTE, (repos) => repos.contas.obter(aberta.contaId ?? '')) : undefined;
    return {
      papel: aberta.papel,
      destino: await destinoDepoisDeAbrir(c, aberta, voltar),
      ...(equipe && { equipe }),
      ...(cliente && { cliente: contaSemSenha(cliente) }),
    };
  }

  /**
   * Entrar geral na raiz (04/11/2026): as participações de administrador ATIVAS com este e-mail, em qualquer buffet. Um
   * e-mail inválido ou interno não tem nenhuma.
   */
  async function administradoresAtivos(email: string): Promise<Membro[]> {
    if (!pareceEmail(email) || ehEmailInterno(email)) return [];
    return (await membros.administradoresPorEmail(email)).filter((m) => m.ativo);
  }
  /** O buffet pelo id, só se está ativo (suspenso, em exclusão ou desconhecido: `undefined`). */
  async function buffetAtivo(id: string): Promise<Buffet | undefined> {
    const resumo = await catalogo.porId?.(id);
    if (resumo?.situacao !== 'ativo') return undefined;
    return { id: resumo.id, subdominio: resumo.subdominios[0] ?? '', situacao: resumo.situacao };
  }

  /**
   * Abre, a partir da raiz, o ADM do buffet da participação `membro` com a sessão do Supabase que acabou de começar.
   * Fora do Regra 3, o ADM fica na raiz (`/adm`): a sessão vai para `/api` e o cookie assinado da raiz, sempre novo,
   * aponta este buffet. O Regra 3 abre em `/regra3/adm`, com os cookies em `/regra3/api` e sem cookie da raiz. Se o
   * cookie da raiz apontava outro buffet, a sessão do ADM daquele buffet nesta aba acaba antes (a mesma vaga de cookie).
   */
  async function abrirNaRaiz(c: Context, membro: Membro, sessao: SessaoDoSupabase, lembrar: boolean, voltar: unknown): Promise<{ papel: 'adm'; destino: string }> {
    const buffet = await buffetAtivo(membro.buffetId);
    if (!buffet) {
      await sessoes.descartar(sessao);
      throw new ErroDeAcesso(MENSAGEM_BUFFET_INDISPONIVEL);
    }
    // a sessão do ADM da raiz desta aba, de OUTRO buffet: só acaba depois que a nova abrir (falhando, ela fica)
    const anterior = lerBuffetDaRaiz(segredo, getCookie(c, COOKIE_DA_RAIZ), agora());
    const codigoAnterior = anterior && anterior.buffetId !== membro.buffetId ? getCookie(c, cookieDaSessao('adm', sessoes.aba(c))) : undefined;
    const prefixo = membro.buffetId === REGRA_3 ? '/regra3' : '';
    c.set('buffet', buffet);
    c.set('prefixoDaLoja', prefixo);
    await abrirConferindo(c, 'adm', sessao, MENSAGEM_ENTRADA_GERAL_INCORRETA, lembrar);
    if (anterior && codigoAnterior) await sessoes.encerrarNoBuffet(anterior.buffetId, codigoAnterior);
    if (membro.buffetId !== REGRA_3) gravarCookieDaRaiz(c, segredo, membro.buffetId, agora() + DURACAO_DA_SESSAO.adm, lembrar, agora());
    // o Regra 3 abre em /regra3: a raiz não aponta mais buffet nenhum
    else if (getCookie(c, COOKIE_DA_RAIZ) !== undefined) deleteCookie(c, COOKIE_DA_RAIZ, { path: '/api' });
    // a administradora da plataforma abre a Administração geral (11/11/2026); os outros administradores do Regra 3, a loja
    const daPlataforma = membro.buffetId === REGRA_3 && (await administradores.eh(membro.usuarioId));
    return { papel: 'adm', destino: prefixo + destinoDepoisDeEntrar('adm', voltar, daPlataforma ? INICIO_DA_ADMINISTRACAO_GERAL : undefined) };
  }

  /**
   * A página de entrar geral (na raiz): acha a participação de administrador pelo e-mail, em todos os buffets, e confere
   * a senha na conta de cada uma. Nenhum acerto (senha errada, e-mail sem conta, cliente, equipe): a mesma mensagem. O
   * e-mail administrador em mais de um buffet é recusado depois da senha certa (nunca escolhe um). O cookie da raiz só
   * sai depois de abrir a sessão do ADM.
   */
  async function entrarNaRaiz(c: Context, corpo: Record<string, unknown>) {
    const email = normalizarEmail(texto(corpo.email));
    const senha = texto(corpo.senha);
    const incorreto = () => c.json({ erro: MENSAGEM_ENTRADA_GERAL_INCORRETA, acesso: true }, 400);
    const acertos: { membro: Membro; sessao: SessaoDoSupabase }[] = [];
    const descartarTodas = async () => {
      for (const a of acertos) await sessoes.descartar(a.sessao);
    };
    try {
      const candidatos = senha ? await administradoresAtivos(email) : [];
      // sem candidato, uma ida ao Auth com uma identidade que nunca existe: o tempo da resposta (e o limite de
      // tentativas) não diz quais e-mails são de administrador
      if (!candidatos.length) {
        try {
          await sessoes.descartar(await autenticacao.entrar(IDENTIDADE_DA_ISCA, senha || 'isca'));
        } catch (erro) {
          if (!(erro instanceof ErroDeAutenticacao && (erro.motivo === 'credenciais' || erro.motivo === 'bloqueado'))) throw erro;
        }
        return incorreto();
      }
      for (const membro of candidatos) {
        try {
          acertos.push({ membro, sessao: await autenticacao.entrar(identidadeDoEmail(membro.buffetId, email), senha) });
        } catch (erro) {
          // senha errada (ou conta bloqueada) nesta conta: só não acertou; muitas tentativas e serviço fora seguem
          if (erro instanceof ErroDeAutenticacao && (erro.motivo === 'credenciais' || erro.motivo === 'bloqueado')) continue;
          throw erro;
        }
      }
      if (!acertos.length) return incorreto();
      if (candidatos.length > 1) {
        await descartarTodas();
        return c.json({ erro: MENSAGEM_ADMINISTRADOR_EM_DOIS_BUFFETS, acesso: true }, 400);
      }
      const [{ membro, sessao }] = acertos;
      return c.json(await abrirNaRaiz(c, membro, sessao, corpo.lembrar !== false, corpo.voltar));
    } catch (erro) {
      await descartarTodas();
      return responderErroDeEntrada(c, erro, MENSAGEM_ENTRADA_GERAL_INCORRETA);
    }
  }

  /**
   * "Esqueci minha senha" na raiz: o link só sai para o e-mail com exatamente uma participação de administrador ativa,
   * num buffet ativo (pelo Resend, com o link na raiz; sem ele, o e-mail do Supabase só no Regra 3). A resposta é sempre
   * a mesma. Limite conhecido: quem manda (o Resend, o Supabase) só é chamado quando há o administrador, então o tempo
   * da resposta pode ser um pouco diferente.
   */
  async function esqueciNaRaiz(c: Context) {
    const email = normalizarEmail(texto((await lerCorpo(c)).email));
    if (!pareceEmail(email)) return c.json({ erro: 'E-mail inválido.', acesso: true }, 400);
    try {
      const candidatos = await administradoresAtivos(email);
      const membro = candidatos.length === 1 ? candidatos[0] : undefined;
      if (membro && (await buffetAtivo(membro.buffetId))) {
        if (opcoes.carteiro) await mandarLinkDeSenha(opcoes.carteiro, membro.buffetId, email, origemDoPedido(c), 'troca');
        else if (membro.buffetId === REGRA_3) await autenticacao.enviarLinkDeSenha(email, `${origemDoPedido(c)}/criar-senha`);
      }
    } catch (erro) {
      if (erro instanceof ErroDeAutenticacao && erro.motivo === 'limite') return c.json({ erro: MENSAGEM_MUITAS_TENTATIVAS, acesso: true }, 429);
      if (erro instanceof ErroDeAutenticacao && erro.motivo === 'indisponivel') return c.json({ erro: MENSAGEM_ACESSO_INDISPONIVEL }, 503);
      console.error('Link de senha não enviado.', erro instanceof Error ? erro.message : erro);
    }
    return c.json({ mensagem: MENSAGEM_LINK_ENVIADO });
  }

  /**
   * "Criar senha" na raiz, com a senha já gravada: o administrador ativo de um buffet ativo entra no ADM dele (como no
   * login geral); qualquer outro (cliente, equipe, buffet parado) fica com a senha nova, mas não entra aqui.
   */
  async function criarSenhaNaRaiz(c: Context, sessao: SessaoDoSupabase) {
    try {
      const d = await autenticacao.verificar(sessao.tokenDeAcesso);
      const membro = d ? await membros.doUsuario(d.sub) : undefined;
      if (!membro || membro.papel !== 'adm' || !membro.ativo || !(await buffetAtivo(membro.buffetId))) {
        await sessoes.descartar(sessao);
        return c.json({ papel: null });
      }
      try {
        return c.json(await abrirNaRaiz(c, membro, sessao, true, undefined));
      } catch (erro) {
        // a senha foi criada; só não entra agora (a sessão nova do Supabase não fica aberta)
        if (erro instanceof ErroDeAcesso) {
          await sessoes.descartar(sessao);
          return c.json({ papel: 'adm', erro: erro.message });
        }
        throw erro;
      }
    } catch (erro) {
      await sessoes.descartar(sessao);
      return responderErroDeEntrada(c, erro, MENSAGEM_LINK_INVALIDO);
    }
  }

  const app = new Hono();

  // o tempo de cada pedido e as idas ao Supabase (o cabeçalho `Server-Timing`: só números e o nome do método)
  app.use('/api/*', medirPedidos());

  /** O que apagar um buffet de vez precisa (a rota da dona e o cron). */
  const dependenciasDoApagar: DependenciasDoApagar = { catalogo, bancos: opcoes.bancos, membros, autenticacao, registro: registroDaPlataforma };

  // o cron da Vercel (uma vez por dia): em qualquer endereço, antes do buffet do endereço, só com o segredo no cabeçalho
  app.get(CAMINHO_DO_CRON, async (c) => {
    const segredoDoCron = opcoes.segredoDoCron;
    const recebido = Buffer.from(c.req.header('Authorization') ?? '');
    const esperado = Buffer.from(`Bearer ${segredoDoCron}`);
    if (!segredoDoCron || recebido.length !== esperado.length || !timingSafeEqual(recebido, esperado)) return c.json({ erro: MENSAGEM_ENTRE_DE_NOVO }, 401);
    const rodada = await apagarVencidos(dependenciasDoApagar, agora());
    cacheDosBuffets.clear();
    return c.json(rodada);
  });

  /**
   * Regra+ parte 1 (17/11/2026): a ponte. Só com `opcoes.regramais`; sem ela, nada daqui existe e um `Bearer` é
   * ignorado como sempre foi. Com ela: o CORS só para as origens do Regra+ (sem credenciais: o navegador não manda
   * cookies daqui) e, num pedido com `Bearer`, nenhum cookie vale (nem para achar o buffet).
   */
  const ponte = opcoes.regramais;
  const comToken = (c: Context) => !!ponte && tokenDoBearer(c) !== undefined;
  if (ponte) {
    app.use(
      '/api/*',
      cors({ origin: [...ponte.origens], allowHeaders: ['Authorization', 'Content-Type', CABECALHO_DA_AREA, CABECALHO_DA_ABA], allowMethods: ['GET', 'POST', 'PUT', 'DELETE'] }),
    );
    // antes do buffet do endereço: a origem do pedido com o token e as rotas que continuam só com cookie
    app.use('/api/*', async (c, next) => {
      if (tokenDoBearer(c) === undefined) return next();
      const origem = c.req.header('Origin');
      if (origem !== undefined && !ponte.origens.includes(origem)) return c.json({ erro: MENSAGEM_PEDIDO_INVALIDO }, 403);
      if (soComCookie(c.req.path)) return c.json({ erro: MENSAGEM_PEDIDO_INVALIDO }, 400);
      await next();
    });
  }

  // antes de tudo: de qual buffet é o pedido, pelo endereço (desconhecido: 404)
  const enderecos = opcoes.buffets?.configuracao ?? configuracaoDosEnderecos();
  app.use(
    '/api/*',
    resolverBuffet(catalogo, {
      configuracao: enderecos,
      agora,
      cache: cacheDosBuffets,
      // na raiz: o cookie assinado escolhe o buffet da sessão do ADM em /adm (sem ele, só a página de entrar); com o
      // token do Regra+, nenhum cookie (a loja vem do vínculo, logo abaixo)
      buffetDaRaiz: (c) => (comToken(c) ? undefined : lerBuffetDaRaiz(segredo, getCookie(c, COOKIE_DA_RAIZ), agora())?.buffetId),
      // o buffet suspenso pelo endereço com barra: só a entrada da plataforma desta aba, a mesma conferência de sempre
      // (as fotos e os logos mandam a aba no endereço: lida antes, como no middleware da entrada)
      liberarIndisponivel: async (c) => {
        if (comToken(c)) return false;
        usarAbaDoEndereco(c);
        return (await entradaDaAba(c))?.modo === 'caminho';
      },
    }),
  );
  /**
   * Regra+: quem chega com o token. O Regra+ confere o token (fora do ar: 503, nunca os cookies); a conta bloqueada ou
   * sem a aba não entra (o admin do Regra+ entra); os vínculos só para quem é da plataforma (admin do Regra+ ou a lista da mão); nas outras rotas, a loja vem
   * SÓ do vínculo do buffet do Regra+ (por cima do endereço, do cabeçalho da loja e de qualquer cookie) e precisa estar
   * ativa. Depois daqui o middleware da plataforma não roda e `quemPede` não lê cookie nenhum.
   */
  /** Regra de 19/11/2026: toda conta admin do Regra+ é da plataforma; a tabela da mão segue como fonte extra (sem consulta ao banco quando é admin). */
  const daPlataformaNoRegramais = async (e: EntradaDoRegramais) => e.admin || (await ponte!.vinculos.ehAdministradora(e.usuarioId));
  if (ponte) {
    app.use('/api/*', async (c, next) => {
      const token = tokenDoBearer(c);
      if (token === undefined) return next();
      let entrada: EntradaDoRegramais | undefined;
      try {
        entrada = await ponte.conferidor.conferir(token);
      } catch (erro) {
        if (!(erro instanceof ErroDoRegramaisForaDoAr)) console.error('Não foi possível conferir o token do Regra+.', erro instanceof Error ? erro.message : erro);
        return c.json({ erro: MENSAGEM_REGRAMAIS_FORA_DO_AR }, 503);
      }
      if (!entrada) return c.json({ erro: MENSAGEM_REGRAMAIS_SEM_SESSAO }, 401);
      if (!entrada.admin && entrada.bloqueado !== null) return c.json({ erro: MENSAGEM_REGRAMAIS_BLOQUEADO, motivo: 'bloqueado' }, 403);
      if (!entrada.admin && !entrada.temAba) return c.json({ erro: MENSAGEM_REGRAMAIS_SEM_ABA, motivo: 'sem-aba' }, 403);
      let loja: ResumoDoBuffet | undefined;
      try {
        if (ehDosVinculos(c.req.path)) {
          if (!(await daPlataformaNoRegramais(entrada))) return c.json({ erro: MENSAGEM_PEDIDO_INVALIDO }, 403);
          c.set('entradaDoRegramais', entrada);
          return next();
        }
        const lojaId = await ponte.vinculos.lojaDoDono(entrada.donoId);
        if (!lojaId) {
          const semVinculo = { erro: MENSAGEM_REGRAMAIS_SEM_VINCULO, motivo: 'sem-vinculo' };
          if (c.req.path !== '/api/regramais/entrada') return c.json(semVinculo, 404);
          return c.json({ ...semVinculo, plataforma: await daPlataformaNoRegramais(entrada) }, 404);
        }
        loja = await catalogo.porId?.(lojaId);
        // a Loja de Testes (a regra de 11/11/2026, "ninguém além de mim"): ligada ao Regra 3, com a opção, só a
        // administradora da plataforma (admin do Regra+ ou a lista da mão) entra; a equipe do dono, não
        if (loja?.id === REGRA_3 && opcoes.regra3SoDaPlataforma && !(await daPlataformaNoRegramais(entrada))) {
          return c.json({ erro: MENSAGEM_REGRAMAIS_SEM_ABA, motivo: 'sem-aba' }, 403);
        }
      } catch (erro) {
        console.error('Não foi possível achar a loja do Regra+.', erro instanceof Error ? erro.message : erro);
        return c.json({ erro: 'Não foi possível abrir os dados do sistema.' }, 503);
      }
      if (!loja || loja.situacao !== 'ativo') return c.json({ erro: MENSAGEM_BUFFET_INDISPONIVEL, indisponivel: true }, 423);
      const subdominio = loja.subdominios[0] ?? '';
      c.set('buffet', { id: loja.id, subdominio, situacao: loja.situacao });
      // os links (e-mails, "Sua vitrine") pela loja com barra da loja ligada, nunca a do endereço
      c.set('prefixoDaLoja', subdominio ? `/${subdominio}` : '');
      c.set('enderecoNovo', '');
      c.set('entradaDoRegramais', entrada);
      c.set('regramais', { entrada, papel: papelNasEncomendas(entrada) });
      await next();
    });
  }
  // a raiz de um endereço principal (04/11/2026) não tem buffet: só a sessão, a versão e a página de entrar geral
  // respondem; todo o resto pede para entrar (o Regra+ já entrou: os vínculos não têm loja)
  app.use('/api/*', async (c, next) => {
    if (c.get('raiz') && !c.get('buffet') && !c.get('entradaDoRegramais') && !ROTAS_DA_RAIZ_SEM_BUFFET.includes(`${c.req.method} ${c.req.path}`)) {
      return c.json({ erro: MENSAGEM_ENTRE_DE_NOVO, sessao: true }, 401);
    }
    await next();
  });

  /**
   * F4: a entrada da administradora da plataforma num buffet, NESTA aba, conferida no servidor a cada pedido: o endereço
   * é o do Regra 3, o cookie da entrada desta aba é assinado pelo servidor e está no prazo, a sessão de administrador do
   * Regra 3 desta aba vale e é do mesmo usuário, e esse usuário está em `administradores_da_plataforma`. Qualquer coisa
   * fora disso: o cookie sai e a aba continua no Regra 3.
   */
  const entradasConferidas = new WeakMap<Request, Promise<EntradaConferida | undefined>>();
  const entradaDaAba = (c: Context) => {
    let e = entradasConferidas.get(c.req.raw);
    if (!e) entradasConferidas.set(c.req.raw, (e = conferirEntrada(c)));
    return e;
  };
  /** De que jeito a entrada vale neste endereço: a troca (no Regra 3), pelo caminho (`/<nome>/api`) ou nenhum. */
  const modoDaEntrada = (c: Context): EntradaConferida['modo'] | undefined =>
    buffetDoPedido(c).id === REGRA_3 ? 'troca' : (c.get('prefixoDaLoja') ?? '') !== '' ? 'caminho' : undefined;
  async function conferirEntrada(c: Context): Promise<EntradaConferida | undefined> {
    const modo = modoDaEntrada(c);
    if (!modo) return undefined;
    const aba = sessoes.aba(c);
    const nome = cookieDaEntrada(aba);
    const valor = getCookie(c, nome);
    if (valor === undefined) return undefined;
    const largar = () => {
      deleteCookie(c, nome, { path: caminhoDosCookies(c) });
      return undefined;
    };
    const lida = lerEntrada(segredo, valor, agora());
    if (!lida || lida.aba !== aba) return largar();
    if (modo === 'caminho') return conferirPeloCaminho(c, lida, largar);
    const adm = await sessoes.ler(c, 'adm', false);
    if (!adm || adm === 'perdida' || adm.buffetId !== REGRA_3 || adm.papel !== 'adm' || adm.usuarioId !== lida.usuarioId) return largar();
    if (!(await administradores.eh(adm.usuarioId))) return largar();
    const buffet = await catalogo.porId?.(lida.buffetId);
    if (!buffet || buffet.id === REGRA_3) return largar();
    return { buffet, sessao: adm, aba, modo };
  }
  /**
   * A entrada pelo endereço com barra (04/11/2026): aqui não chega o cookie da sessão do Regra 3 (ele fica em
   * `/regra3/api`), então vale o que o servidor assinou, conferido de novo a cada pedido: o buffet do cookie é o deste
   * endereço, a sessão do Supabase dentro dele ainda vale (não saiu, no tempo, sem senha trocada nem conta desativada),
   * o usuário está em `administradores_da_plataforma` e a participação dele (se houver) é de administrador ativo do
   * Regra 3. O token do Supabase não é reconferido a cada pedido (troca aceita no plano).
   */
  async function conferirPeloCaminho(c: Context, lida: EntradaAssinada, largar: () => undefined): Promise<EntradaConferida | undefined> {
    const doEndereco = buffetDoPedido(c).id;
    const { usuarioId, sessaoId, entrouEm: entrou } = lida;
    if (lida.buffetId !== doEndereco || doEndereco === REGRA_3 || sessaoId === undefined || entrou === undefined) return largar();
    if (!(await administradores.eh(usuarioId))) return largar();
    const membro = await membros.doUsuario(usuarioId);
    if (membro && !(membro.buffetId === REGRA_3 && membro.papel === 'adm' && membro.ativo)) return largar();
    if (!(await sessoes.aindaVale({ usuarioId, sessaoId, entrouEm: entrou, tipo: 'adm' }))) return largar();
    const buffet = await catalogo.porId?.(doEndereco);
    if (!buffet) return largar();
    const email = membro?.email ?? '';
    // o nome guardado dela (o responsável dos lançamentos); sem ele, o e-mail
    const nome = await nomeGuardado(usuarioId);
    const sessao: SessaoConferida = {
      declaracoes: { sub: usuarioId, email, exp: Math.floor(lida.ate / 1000), session_id: sessaoId, amr: [{ timestamp: entrou }], ...(nome && { app_metadata: { nome } }) },
      usuarioId,
      papel: 'adm',
      email,
      buffetId: REGRA_3,
      googleConectado: false,
    };
    return { buffet, sessao, aba: lida.aba, modo: 'caminho' };
  }
  /**
   * O nome guardado no usuário do Auth (`app_metadata.nome`, o que a ficha e o cadastro gravam), lembrado por 1 minuto
   * (a entrada pelo caminho é conferida a cada pedido). Sem nome ou numa falha: vazio (vale o e-mail).
   */
  const nomesGuardados = new Map<string, { nome: string; ate: number }>();
  async function nomeGuardado(usuarioId: string): Promise<string> {
    const lembrado = nomesGuardados.get(usuarioId);
    if (lembrado && lembrado.ate > agora()) return lembrado.nome;
    let nome = '';
    try {
      const salvo = (await autenticacao.admin.obter(usuarioId))?.appMetadata.nome;
      nome = typeof salvo === 'string' ? salvo.trim() : '';
    } catch (erro) {
      console.error('Nome da administradora não lido.', erro instanceof Error ? erro.message : erro);
      return '';
    }
    nomesGuardados.set(usuarioId, { nome, ate: agora() + 60_000 });
    return nome;
  }
  /** As fotos, os vídeos e os logos são pedidos pelo navegador sem o cabeçalho da aba: a tela põe a vaga no endereço. */
  function usarAbaDoEndereco(c: Context) {
    const abaNoEndereco = c.req.method === 'GET' && !c.req.header(CABECALHO_DA_ABA) ? c.req.query('aba') : undefined;
    if (abaNoEndereco) sessoes.naAba(c, abaNoEndereco);
  }
  /** Tira esta aba do buffet onde a plataforma entrou (o cookie sai; a saída fica registrada). `true`: estava dentro. */
  async function sairDoBuffetDaAba(c: Context): Promise<boolean> {
    const modo = modoDaEntrada(c);
    if (!modo) return false;
    const nome = cookieDaEntrada(sessoes.aba(c));
    const valor = getCookie(c, nome);
    if (valor === undefined) return false;
    deleteCookie(c, nome, { path: caminhoDosCookies(c) });
    // vencido também conta (a saída é registrada do mesmo jeito); inventado, não
    const lida = lerEntrada(segredo, valor, Number.NEGATIVE_INFINITY);
    if (!lida) return false;
    let email = '';
    if (modo === 'troca') {
      const adm = await sessoes.ler(c, 'adm', false);
      email = adm && adm !== 'perdida' && adm.usuarioId === lida.usuarioId ? adm.email : '';
    } else {
      // pelo caminho: só o cookie deste buffet (o e-mail vem da participação no Regra 3)
      if (lida.buffetId !== buffetDoPedido(c).id || lida.sessaoId === undefined) return false;
      const membro = await membros.doUsuario(lida.usuarioId);
      email = membro?.buffetId === REGRA_3 ? membro.email : '';
    }
    await registroDaPlataforma.registrar({ usuarioId: lida.usuarioId, email, buffetId: lida.buffetId, acao: 'sair' });
    return true;
  }
  // os pedidos de dados desta aba vão para o buffet onde a administradora entrou (as sessões e a plataforma, não); pelo
  // caminho, as sessões também (o `GET /api/sessao` daquele endereço vê a plataforma), só a plataforma não
  app.use('/api/*', async (c, next) => {
    // o Regra+ (17/11/2026): a loja já veio do vínculo; a entrada da plataforma (cookie) não vale
    if (!c.get('buffet') || c.get('entradaDoRegramais') || c.req.path.startsWith('/api/plataforma/')) return next();
    if (c.req.path.startsWith('/api/sessao') && modoDaEntrada(c) !== 'caminho') return next();
    usarAbaDoEndereco(c);
    const entrada = await entradaDaAba(c);
    if (entrada) {
      c.set('buffet', { id: entrada.buffet.id, subdominio: entrada.buffet.subdominios[0] ?? '', situacao: entrada.buffet.situacao });
      c.set('plataforma', entrada);
    }
    await next();
  });

  // público: não diz nada além de "algo mudou" (neste buffet)
  app.get('/api/versao', async (c) => {
    // na raiz do endereço principal não há dados de buffet: nada muda
    if (!c.get('buffet')) return c.json({ versao: 0 });
    return c.json({ versao: await fonte.versao(buffetDoPedido(c).id) });
  });

  // Regra+ parte 1 (17/11/2026): as rotas da ponte (só com a opção; quem pede já foi conferido no middleware dela)
  if (ponte) {
    /**
     * A loja como o Regra+ mostra: o id, o nome e o endereço público da vitrine, `https://<domínio principal>/<nome da
     * loja>` (o Regra 3, `/regra3`); sem o domínio principal configurado, a origem deste pedido.
     */
    const lojaParaORegramais = (c: Context, loja: { id: string; nome: string; subdominio: string }) => ({
      id: loja.id,
      nome: loja.nome,
      endereco: `${enderecos.dominioPrincipal ? `https://${enderecos.dominioPrincipal}` : origemDoPedido(c)}/${loja.subdominio}`,
    });
    const semSessao = (c: Context) => c.json({ erro: MENSAGEM_REGRAMAIS_SEM_SESSAO }, 401);
    const foraDoAr = (c: Context, erro: unknown) => {
      console.error('Ponte do Regra+.', erro instanceof Error ? erro.message : erro);
      return c.json({ erro: 'Não foi possível abrir os dados do sistema.' }, 503);
    };

    app.get('/api/regramais/entrada', async (c) => {
      const doRegramais = c.get('regramais');
      if (!doRegramais) return semSessao(c);
      const buffet = buffetDoPedido(c);
      try {
        const [nome, plataforma] = await Promise.all([nomeOficial(buffet.id), daPlataformaNoRegramais(doRegramais.entrada)]);
        return c.json({ loja: lojaParaORegramais(c, { id: buffet.id, nome: nome ?? '', subdominio: buffet.subdominio }), papel: doRegramais.papel, plataforma });
      } catch (erro) {
        return foraDoAr(c, erro);
      }
    });

    // os vínculos: só quem é da plataforma no Regra+ (admin do Regra+ ou a lista da mão; conferido no middleware)
    app.get(CAMINHO_DOS_VINCULOS, async (c) => {
      if (!c.get('entradaDoRegramais')) return semSessao(c);
      try {
        const [vinculos, lojas] = await Promise.all([ponte.vinculos.listar(), catalogo.listar?.() ?? []]);
        return c.json({
          vinculos,
          lojas: lojas
            .filter((b) => b.id !== BIBLIOTECA && (b.situacao === 'ativo' || b.situacao === 'suspenso'))
            .map((b) => lojaParaORegramais(c, { id: b.id, nome: b.nome, subdominio: b.subdominios[0] ?? '' })),
        });
      } catch (erro) {
        return foraDoAr(c, erro);
      }
    });
    const mudarVinculo = async (c: Context, mudanca: () => Promise<void>) => {
      if (!c.get('entradaDoRegramais')) return semSessao(c);
      try {
        await mudanca();
      } catch (erro) {
        if (erro instanceof ErroDeVinculo) return c.json({ erro: erro.message }, 400);
        return foraDoAr(c, erro);
      }
      return c.body(null, 204);
    };
    app.put(`${CAMINHO_DOS_VINCULOS}/:donoId`, async (c) => {
      const buffetId = texto((await lerCorpo(c)).buffetId);
      return mudarVinculo(c, () => ponte.vinculos.ligar(c.req.param('donoId'), buffetId));
    });
    app.delete(`${CAMINHO_DOS_VINCULOS}/:donoId`, (c) => mudarVinculo(c, () => ponte.vinculos.desligar(c.req.param('donoId'))));
  }

  /**
   * As sessões abertas neste navegador, cada uma da sua área (as telas perguntam ao abrir). A conta da equipe é a da
   * área da tela (`X-Area-Da-Tela`: a aba do entregador recebe a do entregador; a da cozinha, a da cozinha).
   */
  /**
   * "Sua vitrine" (04/11/2026): o endereço da loja do buffet `nome`. Na raiz do endereço principal e no endereço com
   * barra, `<origem>/<nome>`; pelo subdomínio, o subdomínio do buffet no domínio principal (sem ele, a origem).
   */
  function enderecoDaVitrine(c: Context, nome: string): string {
    const origem = origemDoPedido(c);
    // sem nome (não acontece com os buffets criados pela plataforma): o endereço deste pedido
    if (!nome) return enderecoDaLoja(c);
    if (c.get('raiz') || (c.get('prefixoDaLoja') ?? '') !== '') return `${origem}/${nome}`;
    if (enderecos.dominioPrincipal) return `${new URL(origem).protocol}//${nome}.${enderecos.dominioPrincipal}`;
    return origem;
  }

  /**
   * O nome e o link (06/11/2026): as sessões deste navegador no endereço de agora (as de todas as abas e a entrada da
   * plataforma) passam a valer também no link novo `/<novo>` do mesmo buffet. Ninguém precisa entrar de novo.
   */
  /** A entrada da plataforma da aba `de` passa a valer também nesta aba (só pelo caminho, só a deste buffet). */
  function levarEntradaDaAba(c: Context, de: string): boolean {
    const aba = sessoes.aba(c);
    if (!de || de === aba || modoDaEntrada(c) !== 'caminho') return false;
    const lida = lerEntrada(segredo, getCookie(c, cookieDaEntrada(de)), agora());
    if (!lida || lida.aba !== de || lida.buffetId !== buffetDoPedido(c).id || lida.buffetId === REGRA_3) return false;
    setCookie(c, cookieDaEntrada(aba), assinarEntrada(segredo, { ...lida, aba }), { httpOnly: true, sameSite: 'Strict', path: caminhoDosCookies(c), secure: pedidoEmHttps(c) });
    return true;
  }

  async function levarAoLinkNovo(c: Context, novo: string) {
    // o Regra+ não tem sessões de cookie para levar (e os cookies do pedido não valem para ele)
    if (c.get('entradaDoRegramais')) return;
    const caminho = `/${novo}/api`;
    await sessoes.levarPara(c, caminho);
    for (const [nome, valor] of Object.entries(getCookie(c))) {
      if (!nome.startsWith(cookieDaEntrada('')) || !lerEntrada(segredo, valor, agora())) continue;
      setCookie(c, nome, valor, { httpOnly: true, sameSite: 'Strict', path: caminho, secure: pedidoEmHttps(c) });
    }
  }

  app.get('/api/sessao', async (c) => {
    // a raiz do endereço principal: ninguém entrou em buffet nenhum (a tela mostra a página de entrar geral)
    if (!c.get('buffet')) return c.json({ adm: false, equipe: null, cliente: null, raiz: true });
    // pelo endereço antigo (ainda nos dias dele): as sessões vão junto para o link novo, e a tela vai para lá
    const enderecoNovo = c.get('enderecoNovo');
    if (enderecoNovo) await levarAoLinkNovo(c, enderecoNovo);
    const quem = await quemPede(c, [], true);
    // a aba ainda sem conta da área e o navegador com várias: a tela pergunta qual usar
    const area = c.req.header(CABECALHO_DA_AREA);
    const semContaDaArea =
      area === 'adm' ? !quem.adm : area === 'cliente' ? !quem.cliente : ehTipoDaEquipe(area) ? quem.membro?.perfil !== area : false;
    const contas = semContaDaArea && ehTipoDeSessao(area) ? await contasDeOutrasAbas(c, area) : [];
    // F4: dentro de outro buffet nesta aba (o aviso no topo); senão, a aba "Outros buffets" do menu, só para a
    // administradora da plataforma no Regra 3 (a tela nunca adivinha: é esta resposta que diz)
    const entrada = quem.adm ? await entradaDaAba(c) : undefined;
    const outrosBuffets = quem.adm && !entrada && (await ehAdministradorDaPlataforma(c, quem.lidas.adm));
    return c.json({
      adm: quem.adm,
      ...(quem.nomeDoAdm && { nomeDoAdm: quem.nomeDoAdm }),
      equipe: quem.membro ?? null,
      cliente: quem.cliente ? contaSemSenha(quem.cliente) : null,
      ...(contas.length > 1 && { contas }),
      ...(outrosBuffets && { outrosBuffets: true }),
      // o pedido de teste (12/11/2026): a vitrine do Regra 3 preenche o "cliente de teste" com os dados dela
      ...(outrosBuffets && quem.lidas.adm?.email && { clienteDeTeste: { nome: quem.nomeDoAdm ?? '', email: quem.lidas.adm.email } }),
      ...(entrada && { dentroDoBuffet: { id: entrada.buffet.id, nome: entrada.buffet.nome } }),
      ...(c.get('raiz') && { raiz: true }),
      // "Produtos Festa salva" (05/11/2026): o botão em Produtos e Receitas, só o administrador de outro buffet (nunca o Regra 3)
      // desde 12/11/2026 também na loja Regra 3 (ela copia da biblioteca dos modelos, como as outras)
      ...(quem.adm && { produtosFestasalva: true }),
      // só o administrador: o endereço da loja do buffet que ele vê (dentro de outro buffet, o daquele)
      ...(quem.adm && { enderecoDaVitrine: enderecoDaVitrine(c, entrada?.buffet.subdominios[0] ?? buffetDoPedido(c).subdominio) }),
      ...(enderecoNovo && { enderecoNovo: `/${enderecoNovo}` }),
    });
  });

  /**
   * As contas deste tipo abertas nas OUTRAS abas deste navegador (só o nome e o e-mail, nunca os tokens): a aba nova
   * escolhe uma (`/api/sessao/usar`) ou entra com outra conta.
   */
  async function contasDeOutrasAbas(c: Context, tipo: TipoDeSessao): Promise<{ aba: string; nome: string; email: string }[]> {
    const outras = await sessoes.deOutrasAbas(c, tipo);
    const lista: { aba: string; nome: string; email: string }[] = [];
    for (const { aba, conferida } of outras) {
      // o e-mail de verdade (o da participação), nunca a identidade interna do Auth
      const email = conferida.email;
      let nome = '';
      if (tipo === 'adm') nome = nomeDasDeclaracoes({ ...conferida.declaracoes, email });
      else if (ehTipoDaEquipe(tipo)) {
        const membro = await comRepos(c, CHAVES_DA_EQUIPE, (repos) => repos.usuarios.obter(conferida.contaId ?? ''));
        if (!membro?.ativo || membro.perfil !== tipo) continue;
        nome = membro.nome;
      } else {
        const conta = await comRepos(c, CHAVES_DO_CLIENTE, (repos) => repos.contas.obter(conferida.contaId ?? ''));
        if (!conta) continue;
        nome = [conta.nome, conta.sobrenome].filter(Boolean).join(' ');
      }
      lista.push({ aba, nome: nome || email, email });
    }
    return lista;
  }

  /** As contas da área da tela abertas nas outras abas deste navegador. */
  app.get('/api/sessao/contas', async (c) => {
    const area = c.req.header(CABECALHO_DA_AREA);
    if (!ehTipoDeSessao(area)) return c.json({ contas: [] });
    return c.json({ contas: await contasDeOutrasAbas(c, area) });
  });

  /**
   * Esta aba passa a usar a sessão de outra aba do mesmo navegador: a conta escolhida da área da tela (`tipo` pelo
   * cabeçalho da área) ou, com `todas`, todas as sessões da aba de origem (a aba duplicada que ganhou vaga nova).
   */
  app.post('/api/sessao/usar', async (c) => {
    const corpo = await lerCorpo(c);
    const area = c.req.header(CABECALHO_DA_AREA);
    const de = texto(corpo.de);
    // "Sua vitrine › Abrir" dentro de outro buffet (09/11/2026, decisão da dona: "funcionar da mesma forma como se fosse
    // um usuário adm daquele buffet"): a aba da vitrine que ele abriu leva a entrada da aba de onde veio (o cookie dela,
    // neste navegador, pelo endereço com barra e deste mesmo buffet). As outras abas continuam como estão.
    if (corpo.entrada === true) return c.json({ entrada: levarEntradaDaAba(c, de) });
    const usados = corpo.todas === true ? await sessoes.usar(c, de) : ehTipoDeSessao(area) ? await sessoes.usar(c, de, area) : [];
    return c.json({ usados });
  });

  /**
   * A PÁGINA ÚNICA de entrar (rodada 5): cliente, administrador, cozinha e entregador entram aqui com o e-mail e a
   * senha. O servidor descobre o papel pelo usuário que entrou (nunca pelo e-mail digitado nem pelo que a tela manda) e
   * devolve para onde ir (`voltar`, quando é da área do papel; senão, o início dele).
   */
  app.post('/api/sessao/entrar', async (c) => {
    const corpo = await lerCorpo(c);
    // a raiz do endereço principal (04/11/2026): o login geral do administrador (mesmo com o cookie da raiz)
    if (c.get('raiz')) return entrarNaRaiz(c, corpo);
    const email = texto(corpo.email);
    const senha = texto(corpo.senha);
    try {
      // "Lembrar de Mim": só `lembrar: false` faz o cookie acabar ao fechar o navegador (sem o campo, como sempre)
      const aberta = await abrirPeloPapel(c, await entrarNoBuffet(c, email, senha), corpo.lembrar !== false);
      return c.json(await respostaDeEntrada(c, aberta, corpo.voltar));
    } catch (erro) {
      if (erro instanceof ErroSemCadastro) return c.json({ erro: MENSAGEM_SEM_CONTA, acesso: true, semConta: true }, 400);
      return responderErroDeEntrada(c, erro, MENSAGEM_ENTRAR_INCORRETO);
    }
  });

  rotasDoGoogle(app, { autenticacao, execucaoDo, sessoes, agora, abrirPeloPapel, destinoDepoisDeAbrir, membros, segredoDosCookies: segredo, fechadoAosClientes });

  /** O administrador: o usuário do Supabase com o papel `adm` neste buffet. */
  app.post('/api/sessao/adm', async (c) => {
    const corpo = await lerCorpo(c);
    try {
      await entrarComo(c, 'adm', texto(corpo.email), texto(corpo.senha), MENSAGEM_ADM_INCORRETO);
      return c.json({ adm: true });
    } catch (erro) {
      return responderErroDeEntrada(c, erro, MENSAGEM_ADM_INCORRETO);
    }
  });

  app.post('/api/sessao/equipe', async (c) => {
    const corpo = await lerCorpo(c);
    try {
      const login = texto(corpo.login);
      const senha = texto(corpo.senha);
      // a sessão do papel da conta (entregador ou cozinha); outro papel é recusado como senha errada
      const sessao = await entrarNoBuffet(c, login, senha);
      const papel = (await noBuffet(c, await autenticacao.verificar(sessao.tokenDeAcesso)))?.papel;
      const aberta = await abrirConferindo(c, papel === 'cozinha' ? 'cozinha' : 'entregador', sessao, MENSAGEM_LOGIN_OU_SENHA);
      return c.json({ equipe: await comRepos(c, CHAVES_DA_EQUIPE, (repos) => repos.usuarios.obter(aberta.contaId ?? '')) });
    } catch (erro) {
      return responderErroDeEntrada(c, erro, MENSAGEM_LOGIN_OU_SENHA);
    }
  });

  app.post('/api/sessao/cliente', async (c) => {
    const corpo = await lerCorpo(c);
    try {
      const aberta = await entrarComo(c, 'cliente', texto(corpo.email), texto(corpo.senha), MENSAGEM_CLIENTE_INCORRETO);
      return c.json({ cliente: contaSemSenha((await comRepos(c, CHAVES_DO_CLIENTE, (repos) => repos.contas.obter(aberta.contaId ?? '')))!) });
    } catch (erro) {
      return responderErroDeEntrada(c, erro, MENSAGEM_CLIENTE_INCORRETO);
    }
  });

  /**
   * Criar a conta do cliente já deixa a pessoa dentro (como antes: sem e-mail de confirmação). O servidor cria o
   * usuário no Supabase (já confirmado, com o papel `cliente`) e o cadastro de sempre, e liga um ao outro. A senha fica
   * só no Supabase: o cadastro guarda um resumo sorteado, que não abre nada.
   *
   * F1: a conta é DESTE buffet. O e-mail no Auth é a identidade do buffet (no Regra 3, o próprio e-mail) e a
   * participação guarda o e-mail de verdade; o mesmo e-mail em outro buffet é outra conta, com outra senha.
   */
  app.post('/api/sessao/cliente/nova', async (c) => {
    if (fechadoAosClientes(c)) return c.json({ erro: MENSAGEM_SEM_PERMISSAO, acesso: true }, 403);
    const corpo = await lerCorpo(c);
    const dados = { nome: texto(corpo.nome).trim(), sobrenome: texto(corpo.sobrenome).trim(), email: normalizarEmail(texto(corpo.email)), senha: texto(corpo.senha) };
    if (!dados.nome || !dados.email || !dados.senha) return c.json({ erro: 'Preencha nome, e-mail e senha.', acesso: true }, 400);
    if (!pareceEmail(dados.email) || ehEmailInterno(dados.email)) return c.json({ erro: 'E-mail inválido.', acesso: true }, 400);
    if (dados.senha.length < MINIMO_DA_SENHA) return c.json({ erro: MENSAGEM_SENHA_CURTA, acesso: true }, 400);
    const buffet = buffetDoPedido(c).id;
    let usuarioId: string | undefined;
    try {
      if (await membros.porEmail(buffet, dados.email)) throw new ErroDeAutenticacao('ja-existe', 'e-mail com conta neste buffet');
      const usuario = await autenticacao.admin.criar({ email: identidadeDoEmail(buffet, dados.email), senha: dados.senha, appMetadata: { papel: 'cliente', buffet_id: buffet } });
      usuarioId = usuario.id;
      const conta = await comRepos(c, CHAVES_DO_CLIENTE, (repos) => repos.contas.criar({ ...dados, senha: globalThis.crypto.randomUUID() }));
      await autenticacao.admin.atualizar(usuario.id, { appMetadata: { papel: 'cliente', conta_id: conta.id, buffet_id: buffet } });
      await membros.gravar({ buffetId: buffet, usuarioId: usuario.id, email: dados.email, papel: 'cliente', contaId: conta.id, ativo: true });
      usuarioId = undefined; // ligado: daqui em diante o usuário fica
      const aberta = await entrarComo(c, 'cliente', dados.email, dados.senha, MENSAGEM_CLIENTE_INCORRETO);
      return c.json({ cliente: contaSemSenha((await comRepos(c, CHAVES_DO_CLIENTE, (repos) => repos.contas.obter(aberta.contaId ?? '')))!) });
    } catch (erro) {
      // o usuário criado agora sem cadastro ligado não fica para trás (a participação sai junto)
      if (usuarioId) {
        const sem = usuarioId;
        await membros.apagar(sem).catch(() => undefined);
        await autenticacao.admin.apagar(sem).catch((e: unknown) => console.error('Não foi possível apagar o usuário sem cadastro.', e));
      }
      if (erro instanceof ErroDeAutenticacao && erro.motivo === 'ja-existe') return c.json({ erro: MENSAGEM_CONTA_JA_EXISTE, acesso: true }, 400);
      if (erro instanceof ErroDeAutenticacao && erro.motivo === 'senha-fraca') return c.json({ erro: MENSAGEM_SENHA_CURTA, acesso: true }, 400);
      return responderErroDeEntrada(c, erro, MENSAGEM_CLIENTE_INCORRETO);
    }
  });

  /**
   * "Esqueci Minha Senha": o Supabase manda o e-mail com o link para a página Criar Senha deste mesmo endereço. A
   * resposta é sempre a mesma (não diz se o e-mail tem conta).
   *
   * F1: só no Regra 3 (o e-mail do Supabase vai para o e-mail de verdade, que lá é o do Auth). Nos outros buffets, até
   * existir o envio próprio, a senha é redefinida pelo administrador do buffet (`MENSAGEM_SENHA_PELO_BUFFET`).
   */
  app.post('/api/sessao/esqueci', async (c) => {
    if (c.get('raiz')) return esqueciNaRaiz(c);
    const buffet = buffetDoPedido(c);
    const carteiro = opcoes.carteiro;
    if (!carteiro && buffet.id !== REGRA_3) return c.json({ erro: MENSAGEM_SENHA_PELO_BUFFET, acesso: true }, 400);
    const email = normalizarEmail(texto((await lerCorpo(c)).email));
    if (!pareceEmail(email)) return c.json({ erro: 'E-mail inválido.', acesso: true }, 400);
    try {
      // com o Resend (29/10/2026): o link da conta DESTE buffet, com o nome dele, para o e-mail de verdade
      if (carteiro) await mandarLinkDeSenha(carteiro, buffet.id, email, enderecoDaLoja(c), 'troca');
      else await autenticacao.enviarLinkDeSenha(email, `${enderecoDaLoja(c)}/criar-senha`);
    } catch (erro) {
      if (erro instanceof ErroDeAutenticacao && erro.motivo === 'limite') return c.json({ erro: MENSAGEM_MUITAS_TENTATIVAS, acesso: true }, 429);
      if (erro instanceof ErroDeAutenticacao && erro.motivo === 'indisponivel') return c.json({ erro: MENSAGEM_ACESSO_INDISPONIVEL }, 503);
      // e-mail sem conta, endereço que o serviço de e-mail não aceita: a mesma resposta (fica no log)
      console.error('Link de senha não enviado.', erro instanceof Error ? erro.message : erro);
    }
    return c.json({ mensagem: MENSAGEM_LINK_ENVIADO });
  });

  /**
   * A página Criar Senha manda o `token_hash` do link do e-mail e a senha nova: o Supabase confere o link (só agora, no
   * clique do botão: um leitor de e-mail que abre o link sozinho não gasta o link), grava a senha e a pessoa já entra.
   */
  /** O dono da sessão usou um link que chegou no e-mail dele: `email_provado` (uma falha só vai para o registro). */
  async function marcarEmailProvado(sessao: SessaoDoSupabase) {
    try {
      const d = await autenticacao.verificar(sessao.tokenDeAcesso);
      const u = d ? await autenticacao.admin.obter(d.sub) : undefined;
      if (u && u.appMetadata.email_provado !== true) await autenticacao.admin.atualizar(u.id, { appMetadata: { ...u.appMetadata, email_provado: true } });
    } catch (erro) {
      console.error('E-mail provado não marcado.', erro instanceof Error ? erro.message : erro);
    }
  }

  app.post('/api/sessao/criar-senha', async (c) => {
    const corpo = await lerCorpo(c);
    const tokenHash = texto(corpo.tokenHash);
    const tipo = corpo.tipo === 'invite' ? 'invite' : 'recovery';
    const senha = texto(corpo.senha);
    if (senha.length < MINIMO_DA_SENHA) return c.json({ erro: MENSAGEM_SENHA_CURTA, acesso: true }, 400);
    if (!tokenHash || tokenHash.length > 500) return c.json({ erro: MENSAGEM_LINK_INVALIDO, acesso: true }, 400);
    let sessao: SessaoDoSupabase;
    try {
      sessao = await autenticacao.criarSenha(tokenHash, tipo, senha);
    } catch (erro) {
      if (erro instanceof ErroDeAutenticacao && (erro.motivo === 'link' || erro.motivo === 'credenciais')) return c.json({ erro: MENSAGEM_LINK_INVALIDO, acesso: true }, 400);
      if (erro instanceof ErroDeAutenticacao && erro.motivo === 'senha-fraca') return c.json({ erro: 'Escolha uma senha diferente da anterior.', acesso: true }, 400);
      return responderErroDeEntrada(c, erro, MENSAGEM_LINK_INVALIDO);
    }
    // o link chegou no e-mail da conta: o e-mail está provado (11/11/2026; o Google não troca mais a senha desta conta)
    await marcarEmailProvado(sessao);
    // na raiz do endereço principal (04/11/2026): o buffet vem da participação de quem criou a senha
    if (c.get('raiz')) return criarSenhaNaRaiz(c, sessao);
    // o papel NESTE buffet (a participação; F1)
    const papel = (await noBuffet(c, await autenticacao.verificar(sessao.tokenDeAcesso)))?.papel;
    if (!papel) {
      // um usuário sem papel aqui (não veio da troca nem das telas, ou é de outro buffet): a senha fica, mas não entra
      await sessoes.descartar(sessao);
      return c.json({ papel: null });
    }
    try {
      await abrirConferindo(c, tipoDoPapel(papel), sessao, MENSAGEM_LINK_INVALIDO);
      return c.json({ papel });
    } catch (erro) {
      // a senha foi criada; só não entra agora (conta desativada, por exemplo)
      if (erro instanceof ErroDeAcesso) return c.json({ papel, erro: erro.message });
      return responderErroDeEntrada(c, erro, MENSAGEM_LINK_INVALIDO);
    }
  });

  /**
   * Sair DESTA aba: a sessão deixa de valer no Supabase e aqui (se nenhuma outra aba usa a mesma). As telas mandam o
   * `tipo` (só a área delas); sem ele, sai de todas as desta aba. O `equipe` das telas antigas sai das duas da equipe.
   */
  app.post('/api/sessao/sair', async (c) => {
    // a raiz do endereço principal: não há sessão de buffet para fechar
    if (!c.get('buffet')) return c.json({ saiu: [] });
    const corpo = await lerCorpo(c);
    const tipos = TIPOS_DE_SESSAO.filter((t) => corpo.tipo === undefined || corpo.tipo === t || (corpo.tipo === 'equipe' && ehTipoDaEquipe(t)));
    // F4: sair do administrador nesta aba também tira a aba do buffet onde a plataforma tinha entrado
    if (tipos.includes('adm')) await sairDoBuffetDaAba(c);
    // o cliente (11/11/2026): Sair tira a conta de todas as abas deste navegador; a equipe e o ADM, só desta aba
    for (const tipo of tipos) await sessoes.fechar(c, tipo, { todasAsAbas: tipo === 'cliente' });
    return c.json({ saiu: tipos });
  });

  /**
   * Antes de o administrador salvar uma conta da equipe (Acessos da Equipe ou o acesso do entregador): o acesso
   * precisa ser um e-mail, que é como a pessoa entra no Supabase e recebe o link da senha.
   */
  function loginSemEmail(grupo: string, metodo: string, args: unknown[]): boolean {
    if (metodo !== 'salvar' || (grupo !== 'usuarios' && grupo !== 'entregadores')) return false;
    const login = texto((args[0] as { login?: unknown } | undefined)?.login).trim();
    return !!login && (!pareceEmail(login) || ehEmailInterno(login));
  }

  /** O buffet deste pedido para as contas de acesso (F1: tudo dentro do buffet do endereço). */
  const buffetDaConta = (c: Context) => ({ id: buffetDoPedido(c).id, membros });

  /**
   * Depois de o administrador salvar uma conta da equipe: o usuário do Supabase fica igual (e-mail, perfil, ativa ou
   * bloqueada) e, com senha nova ou conta desativada, as sessões abertas dessa pessoa acabam na hora.
   */
  async function sincronizarAcesso(c: Context, grupo: string, metodo: string, args: unknown[], resultado: unknown) {
    if (metodo !== 'salvar' || (grupo !== 'usuarios' && grupo !== 'entregadores')) return;
    const dados = args[0] as { senha?: unknown } | undefined;
    const contaId = grupo === 'usuarios' ? (resultado as ContaDaEquipe | undefined)?.id : (resultado as { contaId?: unknown } | undefined)?.contaId;
    if (typeof contaId !== 'string') return;
    const membro = await comRepos(c, CHAVES_DA_EQUIPE, (repos) => repos.usuarios.obter(contaId));
    if (!membro) return;
    const senha = typeof dados?.senha === 'string' && dados.senha ? dados.senha : undefined;
    const { usuario, validoDesde } = await garantirUsuario(autenticacao, contaDoMembro(membro), { senha, agora, buffet: buffetDaConta(c) });
    if (senha || !membro.ativo) await sessoes.encerrarDoUsuario(usuario.id, validoDesde);
  }

  /**
   * ANTES de o administrador salvar uma conta da equipe com acesso: o e-mail não pode ser de outro cadastro no Supabase
   * (outra pessoa da equipe, uma cliente, o administrador). Assim nunca fica um cadastro gravado com um acesso que o
   * Supabase recusou (rodada 5). Devolve a recusa, ou `undefined` quando pode seguir. F1: só os cadastros deste buffet.
   */
  async function emailRecusado(c: Context, grupo: string, metodo: string, args: unknown[]): Promise<string | undefined> {
    if (metodo !== 'salvar' || (grupo !== 'usuarios' && grupo !== 'entregadores')) return undefined;
    const dados = (args[0] ?? {}) as { id?: unknown; login?: unknown; perfil?: unknown };
    const login = texto(dados.login).trim();
    if (!login) return undefined;
    let contaId: string | undefined;
    let papel: 'entregador' | 'cozinha' = 'entregador';
    if (grupo === 'usuarios') {
      contaId = typeof dados.id === 'string' ? dados.id : undefined;
      papel = dados.perfil === 'cozinha' ? 'cozinha' : 'entregador';
    } else if (typeof dados.id === 'string') {
      contaId = (await comRepos(c, CHAVES_DA_EQUIPE, (repos) => repos.entregadores.listar())).find((e) => e.id === dados.id)?.contaId;
    }
    try {
      // só as contas DESTE buffet (o mesmo e-mail em outro buffet é outra conta; F1)
      return recusaDoEmail((await usuariosDoBuffet(autenticacao, membros, buffetDoPedido(c).id)).usuarios, { email: login, papel, contaId });
    } catch {
      return undefined; // sem conseguir conferir agora: a gravação segue e a sincronização avisa se der errado
    }
  }

  app.post('/api/repositorio', async (c) => {
    const corpo = (await c.req.json().catch(() => null)) as { grupo?: unknown; metodo?: unknown; args?: unknown } | null;
    const { grupo, metodo, args = [] } = corpo ?? {};
    const alvo = typeof grupo === 'string' && Object.hasOwn(FORMA_DOS_REPOSITORIOS, grupo) ? FORMA_DOS_REPOSITORIOS[grupo] : undefined;
    const funcao = alvo && typeof metodo === 'string' && Object.hasOwn(alvo, metodo) ? alvo[metodo] : undefined;
    if (typeof funcao !== 'function' || !Array.isArray(args)) return c.json({ erro: MENSAGEM_PEDIDO_INVALIDO }, 400);
    const previstas = chavesPrevistas(grupo as string, metodo as string, args);
    const medicao = medicaoAtual();
    if (medicao) medicao.rotulo = `${grupo as string}.${metodo as string}`;
    // a vitrine (produtos para a loja) pode vir guardada: as chaves dela só são lidas se precisar calcular
    const vitrine = grupo === 'produtos' && metodo === 'listar' && !!fonte.lembrar;
    const lida = await quemPede(c, vitrine ? [] : previstas);
    const nomeDoMetodo = `${grupo as string}.${metodo as string}`;
    // o pedido de teste (12/11/2026): na vitrine do Regra 3, sem conta de cliente, a administradora da plataforma
    const plataforma = !lida.cliente && !lida.membro && METODOS_DA_LOJA_DE_TESTES.includes(nomeDoMetodo) ? await daPlataformaNaLojaDeTestes(c) : undefined;
    // avaliar e o pedido de teste: nem o administrador chama direto, só pela regra (12/11/2026)
    const semAtalho = METODOS_SEM_ATALHO_DO_ADM.includes(nomeDoMetodo);
    const quem = { ...lida, adm: lida.adm && !semAtalho, ...(plataforma && { plataforma }) };
    // a vitrine do Regra 3 fechada: só o administrador e a equipe (e as cores e o logo da página de entrar)
    if (!quem.adm && !plataforma && !METODOS_ABERTOS_NO_REGRA_3.includes(nomeDoMetodo) && (await fechadoAoPublico(c, quem))) return recusar(c, quem);
    // o administrador chama o método como está; os outros, só pela regra da política (negado por padrão)
    const regra = quem.adm ? undefined : regraPara(grupo as string, metodo as string, quem);
    if (!quem.adm && !regra) return recusar(c, { ...quem, adm: lida.adm });
    if (quem.adm && loginSemEmail(grupo as string, metodo as string, args)) return c.json({ erro: MENSAGEM_LOGIN_SEM_EMAIL, acesso: true }, 400);
    const recusado = quem.adm ? await emailRecusado(c, grupo as string, metodo as string, args) : undefined;
    if (recusado) return c.json({ erro: recusado, acesso: true }, 400);
    // o nome oficial só sai na leitura: nunca é gravado em Configurações (a tela salva o que leu)
    if (grupo === 'configuracao' && metodo === 'salvar' && args[0] && typeof args[0] === 'object') delete (args[0] as Record<string, unknown>).nomeOficial;
    let resultado: unknown;
    try {
      const exec = execucaoDo(c);
      // os arquivos enviados direto ao Storage (`envio:<id>`): lidos junto, conferidos e postos no lugar da referência
      const envios = [...referenciasDosArgumentos(args)];
      if (envios.length) await exec.precarregar(envios.map((id) => PREFIXO_DOS_ENVIOS + id));
      exec.rotulo = `${grupo as string}.${metodo as string}`;
      // o guardado é só da vitrine pública: a leitura do Regra+ tem a regra dela (a lista do administrador), que nunca
      // entra nem sai do guardado (as chaves dela são lidas logo abaixo, como antes)
      if (vitrine && !quem.leitura && regra && !envios.length) {
        // igual para todos (a vitrine abre sem login desde 03/11/2026: quem não entrou também tem a regra dela):
        // calculada uma vez a cada mudança dos produtos, preços e estoque
        resultado = await fonte.lembrar!(buffetDoPedido(c).id, 'vitrine', [...CHAVES_DE_QUEM_PEDE, ...previstas], async (outra) => {
          outra.rotulo = exec.rotulo;
          await outra.precarregar([...CHAVES_DE_QUEM_PEDE, ...previstas]);
          return outra.executar((repos) => regra(repos, args));
        });
        return c.json({ resultado: resultado ?? null, vazio: resultado === undefined });
      }
      if (vitrine) await exec.precarregar(previstas);
      resultado = await exec.executar((repos, armazenamento) => {
        const arquivos = new Map<string, string>();
        for (const id of envios) {
          const lido = arquivoDoEnvio(armazenamento.getItem(PREFIXO_DOS_ENVIOS + id), quem.adm ? 'adm' : 'cliente');
          if ('recusa' in lido) throw new ErroDeAcesso(lido.recusa);
          arquivos.set(id, lido.dataUrl);
          armazenamento.removeItem(PREFIXO_DOS_ENVIOS + id); // sai do Storage depois de gravado o registro
        }
        const comArquivos = envios.length ? (trocarReferencias(args, arquivos) as unknown[]) : args;
        if (regra) return regra(repos, comArquivos);
        // o responsável dos lançamentos do estoque é quem entrou (o nome da sessão), não o que a tela digitou
        const comNome = comResponsavelDaSessao(grupo as string, metodo as string, comArquivos, quem.nomeDoAdm ?? '');
        const doPedido = (repos as unknown as Record<string, Record<string, (...a: unknown[]) => unknown>>)[grupo as string][metodo as string];
        return Promise.resolve(doPedido(...comNome));
      });
    } catch (erro) {
      return responderErro(c, erro);
    }
    // O nome oficial do buffet (09/11/2026, decisão da dona): o do cadastro (o que a ficha de "Outros buffets" e o
    // cartão "Mudar nome do buffet" mudam), só para mostrar. O "Nome do buffet" do Pagamento é outro campo (o nome de
    // quem recebe o PIX) e nunca é o nome mostrado. No Regra 3, "Regra 3". Vai em toda leitura (o administrador também).
    if (grupo === 'configuracao' && metodo === 'obter' && resultado && typeof resultado === 'object') {
      const oficial = await nomeOficial(buffetDoPedido(c).id);
      if (oficial) resultado = { ...resultado, nomeOficial: oficial };
    }
    // o topo da tela do entregador: o nome oficial, nunca o nome do PIX
    if (grupo === 'entregador' && metodo === 'painel' && resultado && typeof resultado === 'object') {
      const painel = resultado as { buffet?: Record<string, unknown> };
      if (painel.buffet) resultado = { ...painel, buffet: { ...painel.buffet, nome: (await nomeOficial(buffetDoPedido(c).id)) ?? '' } };
    }
    // o rodapé dos buffets (05/11/2026): a loja de outro buffet sabe que é de outro (o Regra 3 não recebe o campo)
    if (!quem.adm && !quem.leitura && grupo === 'configuracao' && metodo === 'obter' && buffetDoPedido(c).id !== REGRA_3 && resultado && typeof resultado === 'object') {
      return c.json({ resultado: { ...resultado, outroBuffet: true }, vazio: false });
    }
    // o cliente fez um pedido: o e-mail aos administradores do buffet (04/11/2026), depois de gravado
    if (!quem.adm && grupo === 'pedidos' && (metodo === 'criar' || metodo === 'criarDeTeste') && resultado) await avisarAdministradores(c, resultado as Pedido);
    if (quem.adm) {
      try {
        await sincronizarAcesso(c, grupo as string, metodo as string, args, resultado);
      } catch (erro) {
        console.error('Acesso da equipe não atualizado no Supabase.', erro instanceof Error ? erro.message : erro);
        const conhecida = erro instanceof ErroDeAutenticacao && (erro.motivo === 'ja-existe' || erro.message === MENSAGEM_LOGIN_SEM_EMAIL);
        const fraca = erro instanceof ErroDeAutenticacao && erro.motivo === 'senha-fraca';
        return c.json({ erro: conhecida ? (erro as Error).message : fraca ? MENSAGEM_SENHA_CURTA : MENSAGEM_ACESSO_NAO_ATUALIZADO, acesso: true }, 400);
      }
    }
    // gravou: a versão geral logo depois, para a tela saber que a mudança é dela (`src/dados/vigia-da-versao.ts`)
    const versao = execucaoDo(c).versaoGravada;
    return c.json({ resultado: resultado ?? null, vazio: resultado === undefined, ...(versao !== undefined && { versao }) });
  });

  /**
   * Dados antigos de um navegador: entram só as chaves que o servidor ainda não tem. Só com a sessão do administrador
   * (o navegador da dona); sem ela, o navegador tenta de novo na próxima vez que abrir.
   */
  app.post('/api/migrar', async (c) => {
    const quem = await quemPede(c);
    if (!quem.adm) return recusar(c, quem);
    const corpo = (await c.req.json().catch(() => null)) as { dados?: unknown } | null;
    const dados = corpo?.dados;
    if (!dados || typeof dados !== 'object' || Array.isArray(dados)) return c.json({ erro: 'Pedido inválido ao sistema.' }, 400);
    const exec = execucaoDo(c);
    await exec.precarregar(Object.keys(dados));
    const importadas = await exec.executar(async (_repos, armazenamento) => importarSemSobrescrever(armazenamento, dados as Record<string, unknown>));
    return c.json({ importadas });
  });

  /** O valor guardado de uma chave (um arquivo), nos dados deste pedido. */
  async function lerChave(c: Context, chave: string): Promise<string | null> {
    const exec = execucaoDo(c);
    await exec.precarregar([...CHAVES_DE_QUEM_PEDE, chave]);
    return exec.executar(async (_repos, armazenamento) => armazenamento.getItem(chave));
  }

  /**
   * Um envio de arquivo (`envios.ts`): o administrador ou o cliente (só comprovante) pede, com o tipo e o tamanho, e
   * recebe o endereço curto para mandar o arquivo direto (o do Storage na Vercel; o da própria API no computador).
   */
  app.post('/api/envios', async (c) => {
    const quem = await quemPede(c);
    // o comprovante do pedido de teste (12/11/2026): a administradora da plataforma na vitrine do Regra 3, como cliente
    const papel = quem.adm ? 'adm' : quem.cliente || (!quem.membro && (await daPlataformaNaLojaDeTestes(c))) ? 'cliente' : undefined;
    if (!papel) return recusar(c, quem);
    const corpo = await lerCorpo(c);
    const recusa = recusaDoEnvio(corpo.tipo, corpo.tamanho, papel);
    if (recusa) return c.json({ erro: recusa, acesso: true }, 400);
    const id = globalThis.crypto.randomUUID();
    const tipo = corpo.tipo as string;
    const destino = fonte.enderecoDeEnvio
      ? await fonte.enderecoDeEnvio(buffetDoPedido(c).id, PREFIXO_DOS_ENVIOS + id, tipo)
      : { url: `/api/envios/${id}`, cabecalhos: { 'Content-Type': tipo } };
    return c.json({ referencia: `envio:${id}`, metodo: 'PUT', ...destino });
  });

  /** Sem o Storage (no computador, nos arquivos de `dados/`): o arquivo do envio chega aqui. */
  app.put('/api/envios/:id', async (c) => {
    if (fonte.enderecoDeEnvio) return c.json({ erro: 'Endereço não encontrado' }, 404);
    const id = c.req.param('id');
    if (!/^[0-9a-f-]{36}$/.test(id)) return c.json({ erro: 'Pedido inválido ao sistema.' }, 400);
    const quem = await quemPede(c);
    // o comprovante do pedido de teste (12/11/2026): a administradora da plataforma na vitrine do Regra 3, como cliente
    const papel = quem.adm ? 'adm' : quem.cliente || (!quem.membro && (await daPlataformaNaLojaDeTestes(c))) ? 'cliente' : undefined;
    if (!papel) return recusar(c, quem);
    const tipo = (c.req.header('Content-Type') ?? '').split(';')[0].trim();
    const declarado = Number(c.req.header('Content-Length') ?? 0);
    const limite = limiteDoEnvio(tipo);
    if (limite === undefined || declarado > limite) return c.json({ erro: recusaDoEnvio(tipo, Math.max(declarado, 1), papel) || 'Tipo ou tamanho de arquivo não aceito.', acesso: true }, 400);
    const bytes = Buffer.from(await c.req.arrayBuffer());
    const recusa = recusaDoEnvio(tipo, bytes.length, papel);
    if (recusa) return c.json({ erro: recusa, acesso: true }, 400);
    const exec = execucaoDo(c);
    await exec.precarregar([PREFIXO_DOS_ENVIOS + id]);
    await exec.executar(async (_repos, armazenamento) => armazenamento.setItem(PREFIXO_DOS_ENVIOS + id, JSON.stringify(`data:${tipo};base64,${bytes.toString('base64')}`)));
    return c.body(null, 204);
  });

  /**
   * Entrega um arquivo guardado: na Vercel, pelo endereço assinado e curto do Storage (redireciona); no computador, a
   * própria API manda os bytes (com os trechos de `Range` para os vídeos). `tipos`: os que podem sair por aqui.
   */
  async function servirArquivo(c: Context, chave: string, cache: string, tipos?: readonly string[]) {
    if (fonte.enderecoDoArquivo) {
      const endereco = await fonte.enderecoDoArquivo(buffetDoPedido(c).id, chave);
      if (!endereco) return c.json({ erro: 'Arquivo não encontrado' }, 404);
      c.header('Cache-Control', cache);
      return c.redirect(endereco, 302);
    }
    const texto = await lerChave(c, chave);
    const conteudo = texto === null ? '' : (JSON.parse(texto) as string);
    const achado = /^data:([^;,]+);base64,/.exec(conteudo.slice(0, 200));
    if (!achado || (tipos && !tipos.includes(achado[1]))) return c.json({ erro: 'Arquivo não encontrado' }, 404);
    const bytes = Buffer.from(conteudo.slice(achado[0].length), 'base64');
    return c.body(new Uint8Array(bytes), 200, { 'Content-Type': achado[1], 'Content-Length': String(bytes.length), 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' });
  }

  /** O comprovante de um pedido: só o administrador e o cliente dono do pedido (pela sessão, não pelo endereço). */
  app.get('/api/midia/comprovante/:pedidoId', async (c) => {
    const pedidoId = c.req.param('pedidoId');
    const quem = await quemPede(c, ['encomendas:pedidos']);
    // o membro de leitura do Regra+ (18/11/2026) vê o comprovante como o administrador, na loja ligada a ele
    const vePedidosDaLoja = quem.adm || !!quem.leitura;
    if (!vePedidosDaLoja && !quem.cliente) return recusar(c, quem);
    const pedido = await comRepos(c, ['encomendas:pedidos'], (repos) => repos.pedidos.obter(pedidoId));
    if (!pedido?.comprovante || (!vePedidosDaLoja && pedido.contaId !== quem.cliente?.id)) return c.json({ erro: 'Arquivo não encontrado' }, 404);
    return servirArquivo(c, `encomendas:comprovante:${pedido.id}`, 'private, no-store', TIPOS_DO_COMPROVANTE);
  });

  /** A imagem de uma embalagem (o administrador e o membro de leitura do Regra+: a loja recebe as embalagens sem imagem). */
  app.get('/api/midia/embalagem/:id', async (c) => {
    const quem = await quemPede(c);
    if (!quem.adm && !quem.leitura) return recusar(c, quem);
    return servirArquivo(c, `encomendas:embalagem-imagem:${c.req.param('id')}`, 'private, max-age=300', ['image/jpeg', 'image/png', 'image/webp']);
  });

  /**
   * O arquivo de uma foto ou vídeo de produto, com o tipo certo. Aceita pedidos de trecho (`Range`), que o navegador
   * usa para tocar e avançar o vídeo. O id nunca muda de conteúdo: o navegador pode guardar por muito tempo.
   */
  // O vídeo é pedido em vários trechos seguidos: o último arquivo lido fica à mão enquanto nada for gravado.
  let ultima: { buffet: string; id: string; versao: number; tipo: string; bytes: Buffer } | undefined;
  app.get('/api/midia/:id', async (c) => {
    const id = c.req.param('id');
    // na fonte sem estado (Vercel), o navegador vai buscar direto no Storage, por um endereço assinado e curto
    if (fonte.enderecoDoArquivo) {
      const endereco = await fonte.enderecoDoArquivo(buffetDoPedido(c).id, PREFIXO_DAS_MIDIAS + id);
      if (!endereco) return c.json({ erro: 'Arquivo não encontrado' }, 404);
      c.header('Cache-Control', 'private, max-age=600');
      return c.redirect(endereco, 302);
    }
    const buffet = buffetDoPedido(c).id;
    const versao = await fonte.versao(buffet);
    if (ultima?.buffet !== buffet || ultima.id !== id || ultima.versao !== versao) {
      ultima = undefined;
      const texto = await lerChave(c, PREFIXO_DAS_MIDIAS + id);
      const conteudo = texto === null ? '' : (JSON.parse(texto) as string);
      const achado = /^data:([^;,]+);base64,/.exec(conteudo.slice(0, 200));
      if (!achado) return c.json({ erro: 'Arquivo não encontrado' }, 404);
      ultima = { buffet, id, versao, tipo: achado[1], bytes: Buffer.from(conteudo.slice(achado[0].length), 'base64') };
    }
    const { tipo, bytes } = ultima;
    const cabecalhos = { 'Content-Type': tipo, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=31536000, immutable' };
    const trecho = /^bytes=(\d*)-(\d*)$/.exec(c.req.header('Range') ?? '');
    if (!trecho || (!trecho[1] && !trecho[2])) return c.body(new Uint8Array(bytes), 200, { ...cabecalhos, 'Content-Length': String(bytes.length) });
    // "bytes=100-" (do 100 ao fim), "bytes=100-199" e "bytes=-500" (os últimos 500)
    const inicio = trecho[1] ? Number(trecho[1]) : Math.max(0, bytes.length - Number(trecho[2]));
    const fim = trecho[1] && trecho[2] ? Math.min(Number(trecho[2]), bytes.length - 1) : bytes.length - 1;
    if (inicio > fim || inicio >= bytes.length) return c.body(null, 416, { 'Content-Range': `bytes */${bytes.length}` });
    return c.body(new Uint8Array(bytes.subarray(inicio, fim + 1)), 206, {
      ...cabecalhos,
      'Content-Range': `bytes ${inicio}-${fim}/${bytes.length}`,
      'Content-Length': String(fim - inicio + 1),
    });
  });

  /**
   * Os logos do buffet (Configurações › Identidade Visual): o logo para fundo claro (`/api/logo-do-buffet`, o de sempre)
   * e o logo para fundo escuro (`/api/logo-escuro-do-buffet`, 16/10/2026), públicos como a identidade. As telas pedem com
   * `?v=versão`, que muda a cada logo novo: o navegador pode guardar por muito tempo. Só imagem JPG, PNG ou WebP sai
   * daqui (o mesmo que a gravação aceita).
   */
  const servirLogo = async (c: Context, chave: string) => {
    const texto = await lerChave(c, chave);
    const conteudo = texto === null ? '' : (JSON.parse(texto) as string);
    const achado = /^data:(image\/(?:jpeg|png|webp));base64,/.exec(conteudo.slice(0, 200));
    if (!achado) return c.json({ erro: 'Arquivo não encontrado' }, 404);
    const bytes = Buffer.from(conteudo.slice(achado[0].length), 'base64');
    return c.body(new Uint8Array(bytes), 200, {
      'Content-Type': achado[1],
      'Content-Length': String(bytes.length),
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
  };
  app.get('/api/logo-do-buffet', (c) => servirLogo(c, CHAVE_DO_LOGO_DO_BUFFET));
  app.get('/api/logo-escuro-do-buffet', (c) => servirLogo(c, CHAVE_DO_LOGO_ESCURO_DO_BUFFET));
  // a foto de capa da vitrine (03/11/2026): o mesmo caminho, pública como o logo
  app.get('/api/capa-do-buffet', (c) => servirLogo(c, CHAVE_DA_CAPA_DO_BUFFET));

  /**
   * A administradora da plataforma (F1; resposta 6 da dona): a sessão de administrador DO REGRA 3 (o endereço do pedido
   * é o Regra 3 e a sessão foi conferida lá) de um usuário que está em `administradores_da_plataforma`. Nunca pelo
   * `app_metadata` nem por algo que a tela manda. `adm`: a sessão de administrador já lida neste pedido.
   */
  async function ehAdministradorDaPlataforma(c: Context, adm?: SessaoConferida): Promise<boolean> {
    // o Regra+ (17/11/2026): nunca pelo cookie de administradora que estiver no navegador
    if (buffetDoPedido(c).id !== REGRA_3 || c.get('entradaDoRegramais')) return false;
    const sessao = adm ?? (await sessoes.ler(c, 'adm', false));
    if (!sessao || sessao === 'perdida' || sessao.buffetId !== REGRA_3 || sessao.papel !== 'adm') return false;
    return administradores.eh(sessao.usuarioId);
  }

  /**
   * O pedido de teste (12/11/2026): a administradora da plataforma na vitrine DO REGRA 3 (nunca dentro de outro buffet),
   * pela sessão de administradora dela no Regra 3 (a mesma conferência de `ehAdministradorDaPlataforma`). Devolve quem
   * ela é (o usuário, o e-mail e o nome da sessão) ou `undefined`.
   */
  async function daPlataformaNaLojaDeTestes(c: Context): Promise<AdministradoraNaLojaDeTestes | undefined> {
    if (c.get('plataforma') || c.get('entradaDoRegramais') || buffetDoPedido(c).id !== REGRA_3) return undefined;
    const sessao = await sessoes.ler(c, 'adm', false);
    if (!sessao || sessao === 'perdida' || !(await ehAdministradorDaPlataforma(c, sessao)) || !sessao.email) return undefined;
    return { usuarioId: sessao.usuarioId, email: sessao.email, nome: nomeDasDeclaracoes({ ...sessao.declaracoes, email: sessao.email }) };
  }

  // -------------------------------------------------------------------------------------------------------------------
  // F4: "Outros buffets" (a aba do ADM do Regra 3). Tudo em /api/plataforma/* só para a administradora da plataforma, só
  // no endereço do Regra 3 (nos outros, como um endereço que não existe); estas rotas nunca entram no buffet da aba.

  /** A sessão da administradora da plataforma, ou a resposta de recusa. */
  async function daPlataforma(c: Context): Promise<SessaoConferida | Response> {
    if (buffetDoPedido(c).id !== REGRA_3) return c.json({ erro: MENSAGEM_ENDERECO_NAO_ENCONTRADO }, 404);
    const quem = await quemPede(c);
    if (!quem.adm || !quem.lidas.adm) return recusar(c, quem);
    if (!(await ehAdministradorDaPlataforma(c, quem.lidas.adm))) return c.json({ erro: MENSAGEM_SEM_PERMISSAO, acesso: true }, 403);
    return quem.lidas.adm;
  }
  const registrar = (sessao: SessaoConferida, buffetId: string, acao: AcaoDaPlataforma, detalhes?: Record<string, unknown>) =>
    registroDaPlataforma.registrar({ usuarioId: sessao.usuarioId, email: sessao.email, buffetId, acao, ...(detalhes && { detalhes }) });

  app.get('/api/plataforma/buffets', async (c) => {
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    const buffets = ((await catalogo.listar?.()) ?? []).map((b) => (b.id === REGRA_3 ? { ...b, protegido: true } : b));
    // o domínio principal (ainda sem valor até a F3): sem ele, a tela mostra só o subdomínio
    return c.json({ buffets, dominio: enderecos.dominioPrincipal ?? null });
  });

  /** O subdomínio de um buffet novo, conferido enquanto a dona digita (formato, reservado, livre). */
  app.get('/api/plataforma/subdominio', async (c) => {
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    const nome = (c.req.query('nome') ?? '').trim().toLowerCase();
    const erro = erroDoSubdominio(nome) ?? ((await catalogo.subdominioEmUso?.(nome)) ? MENSAGEM_SUBDOMINIO_EM_USO : undefined);
    return c.json({ nome, disponivel: !erro, ...(erro && { erro }) });
  });

  /**
   * "Produtos Festa salva" (pedido da dona de 05/11/2026): só o administrador do buffet do endereço (ou a administradora da
   * plataforma que entrou nele por esta aba), nunca no Regra 3. Trazer do Regra 3 os produtos escolhidos (com receitas,
   * insumos sem saldo, embalagens, fotos e vídeos) ou tirar os que vieram de lá. O buffet vem sempre do endereço.
   */
  async function doAdmDeOutroBuffet(c: Context): Promise<Response | undefined> {
    const quem = await quemPede(c);
    if (!quem.adm) return recusar(c, quem);
    // desde 12/11/2026 a loja Regra 3 copia da biblioteca dos modelos, como as outras; a biblioteca nunca é o buffet de um
    // endereço (sem linha em `enderecos_dos_buffets`), e as regras recusam de novo (`MENSAGEM_SO_NOS_OUTROS_BUFFETS`)
    if (buffetDoPedido(c).id === FONTE_DOS_MODELOS) return c.json({ erro: MENSAGEM_SO_NOS_OUTROS_BUFFETS, acesso: true }, 403);
    return undefined;
  }
  /**
   * Regra+ parte 6 (02/12/2026): ver um modelo (o produto, a receita, as fotos). O administrador, como sempre, e o membro
   * de leitura do Regra+, na loja ligada a ele. Só para as rotas de ler: as que gravam ficam com `doAdmDeOutroBuffet`.
   */
  async function doAdmOuDaLeitura(c: Context): Promise<Response | undefined> {
    const quem = await quemPede(c);
    if (!quem.adm && !quem.leitura) return recusar(c, quem);
    if (buffetDoPedido(c).id === FONTE_DOS_MODELOS) return c.json({ erro: MENSAGEM_SO_NOS_OUTROS_BUFFETS, acesso: true }, 403);
    return undefined;
  }
  /**
   * `?endereco=1` nas rotas de arquivo (02/12/2026): em vez do arquivo, o endereço assinado em JSON, para o `<video>` do
   * Regra+ tocar aos pedaços (ele não manda o token). `null`: a fonte não assina e o arquivo sai pela própria API. Só
   * depois das conferências da rota.
   */
  const pedeOEndereco = (c: Context) => c.req.query('endereco') === '1';
  const responderEndereco = (c: Context, url: string | null) => c.json({ url }, 200, { 'Cache-Control': 'private, no-store' });
  const idsDoCorpo = (corpo: Record<string, unknown>) => (Array.isArray(corpo.ids) ? [...new Set(corpo.ids.filter((p): p is string => typeof p === 'string'))] : []);

  app.get('/api/produtos-festasalva', async (c) => {
    const recusa = await doAdmDeOutroBuffet(c);
    if (recusa) return recusa;
    return c.json({ produtos: await produtosFestasalva(fonte, buffetDoPedido(c).id) });
  });

  app.post('/api/produtos-festasalva/importar', async (c) => {
    const recusa = await doAdmDeOutroBuffet(c);
    if (recusa) return recusa;
    const ids = idsDoCorpo(await lerCorpo(c));
    try {
      return c.json({ importados: await importarDoRegra3(fonte, buffetDoPedido(c).id, ids) });
    } catch (erro) {
      if (erro instanceof Error && erro.message === MENSAGEM_PRODUTO_DESCONHECIDO) return c.json({ erro: erro.message, acesso: true }, 400);
      return responderErro(c, erro);
    }
  });

  app.post('/api/produtos-festasalva/excluir', async (c) => {
    const recusa = await doAdmDeOutroBuffet(c);
    if (recusa) return recusa;
    const ids = idsDoCorpo(await lerCorpo(c));
    try {
      return c.json({ excluidos: await excluirImportados(fonte, buffetDoPedido(c).id, ids) });
    } catch (erro) {
      return responderErro(c, erro);
    }
  });

  // -------------------------------------------------------------------------------------------------------------------
  // A caixa de entrada do ADM (09/11/2026): o sino no topo. Ler e marcar como lido: só o administrador do buffet do
  // endereço (a marca de lido é do buffet); o membro de leitura do Regra+ só lê (02/12/2026). Escrever um aviso
  // para os buffets: só a administradora da plataforma, no Regra 3.

  app.get('/api/caixa-de-entrada', async (c) => {
    const quem = await quemPede(c);
    if (!quem.adm && !quem.leitura) return recusar(c, quem);
    try {
      return c.json(await lerCaixaDeEntrada(fonte, buffetDoPedido(c).id, execucaoDo(c)));
    } catch (erro) {
      return responderErro(c, erro);
    }
  });

  app.post('/api/caixa-de-entrada/lidas', async (c) => {
    const quem = await quemPede(c);
    if (!quem.adm) return recusar(c, quem);
    const dados = await lerCorpo(c);
    const ids = dados.todas === true ? 'todas' : idsDoCorpo(dados);
    try {
      await marcarComoLidas(fonte, buffetDoPedido(c).id, execucaoDo(c), ids);
      return c.json({ ok: true });
    } catch (erro) {
      return responderErro(c, erro);
    }
  });

  // "Atualizar com a versão do Festa salva" (desenho de 09/11/2026, item 4): só o administrador do buffet do endereço (nunca
  // o Regra 3), e só com um aviso "modelo atualizado" mandado a este buffet (o servidor confere)
  app.post('/api/caixa-de-entrada/atualizar', async (c) => {
    const recusa = await doAdmDeOutroBuffet(c);
    if (recusa) return recusa;
    const corpo = await lerCorpo(c);
    try {
      await atualizarComORegra3(fonte, buffetDoPedido(c).id, texto(corpo.id));
      return c.json({ ok: true });
    } catch (erro) {
      const conhecidas = [MENSAGEM_AVISO_SEM_ATUALIZACAO, MENSAGEM_SEM_A_COPIA, MENSAGEM_PRODUTO_DESCONHECIDO, MENSAGEM_RECEITA_DESCONHECIDA];
      if (erro instanceof Error && conhecidas.includes(erro.message)) return c.json({ erro: erro.message, acesso: true }, 400);
      return responderErro(c, erro);
    }
  });

  // "Copiar para o meu buffet" no aviso com um produto ou uma receita (central de avisos, 09/11/2026): só o administrador
  // do buffet do endereço (nunca o Regra 3), e só com um aviso mandado a este buffet (o servidor confere)
  app.post('/api/caixa-de-entrada/copiar', async (c) => {
    const recusa = await doAdmDeOutroBuffet(c);
    if (recusa) return recusa;
    const corpo = await lerCorpo(c);
    try {
      await copiarDoAviso(fonte, buffetDoPedido(c).id, texto(corpo.id));
      return c.json({ ok: true });
    } catch (erro) {
      const conhecidas = [MENSAGEM_AVISO_SEM_MODELO, MENSAGEM_PRODUTO_DESCONHECIDO, MENSAGEM_RECEITA_DESCONHECIDA];
      if (erro instanceof Error && conhecidas.includes(erro.message)) return c.json({ erro: erro.message, acesso: true }, 400);
      return responderErro(c, erro);
    }
  });

  /** Os buffets que podem receber um aviso: os ativos e fora de exclusão (decisão da dona de 09/11/2026). */
  const buffetsAtivos = async (): Promise<Destinatario[]> =>
    // a loja Regra 3 recebe os avisos como as outras (decisão 6.4 da dona, 12/11/2026); a biblioteca nunca está na lista
    ((await catalogo.listar?.()) ?? []).filter((b) => b.situacao === 'ativo' && !b.apagarEm).map((b) => ({ id: b.id, nome: b.nome }));
  /** Os destinatários pedidos: `'todos'` (ou nada) ou a lista de ids. */
  const paraDoCorpo = (v: unknown): 'todos' | string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : 'todos');

  app.get('/api/plataforma/avisos', async (c) => {
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    // só aqui, no Regra 3, os avisos vão com os nomes dos buffets de destino
    return c.json({ avisos: comDestinatarios(await avisosDaPlataforma(fonte), ((await catalogo.listar?.()) ?? []).map((b) => ({ id: b.id, nome: b.nome }))) });
  });

  // o "Novo aviso": para todos os buffets (sem a lista, como antes: também os que vierem depois) ou só para os escolhidos
  // entre os ativos (central de avisos, 09/11/2026)
  app.post('/api/plataforma/avisos', async (c) => {
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    const dados = await lerCorpo(c);
    const pedidos = paraDoCorpo(dados.para);
    let para: string[] | undefined;
    if (pedidos !== 'todos') {
      const ativos = new Set((await buffetsAtivos()).map((b) => b.id));
      para = [...new Set(pedidos)].filter((id) => ativos.has(id));
      if (!para.length) return c.json({ erro: MENSAGEM_SEM_DESTINATARIOS, acesso: true }, 400);
    }
    try {
      // os anexos (11/11/2026): fotos, vídeos e PDF pelo envio de sempre, e links
      return c.json({ aviso: await enviarAviso(fonte, { titulo: texto(dados.titulo), texto: texto(dados.texto), ...(para && { para }) }, dados.anexos) });
    } catch (erro) {
      if (erro instanceof Error && (erro.message === MENSAGEM_AVISO_SEM_TEXTO || MENSAGENS_DOS_ANEXOS.includes(erro.message))) return c.json({ erro: erro.message, acesso: true }, 400);
      return responderErro(c, erro);
    }
  });

  /**
   * Um anexo (foto, vídeo ou PDF) de um aviso (11/11/2026): só o administrador (e, desde 02/12/2026, o membro de leitura
   * do Regra+) da loja a quem o aviso vale (pela lista do aviso; o id do anexo precisa estar nele) e, no
   * Regra 3, a administradora da plataforma (os avisos enviados). O vídeo sai aos pedaços (`Range`), para tocar na hora; o PDF, para baixar.
   */
  app.get('/api/caixa-de-entrada/anexos/:aviso/:anexo', async (c) => {
    const quem = await quemPede(c);
    if (!quem.adm && !quem.leitura) return recusar(c, quem);
    const buffetId = buffetDoPedido(c).id;
    const todos = buffetId === REGRA_3 && (await ehAdministradorDaPlataforma(c, quem.lidas.adm));
    const anexo = await anexoParaBaixar(fonte, buffetId, c.req.param('aviso'), c.req.param('anexo'), todos);
    if (!anexo) return c.json({ erro: 'Arquivo não encontrado' }, 404);
    const chave = PREFIXO_DOS_ANEXOS + anexo.id;
    const cache = 'private, max-age=300';
    if (fonte.enderecoDoArquivo) {
      const endereco = await fonte.enderecoDoArquivo(REGRA_3, chave);
      if (!endereco) return c.json({ erro: 'Arquivo não encontrado' }, 404);
      if (pedeOEndereco(c)) return responderEndereco(c, endereco);
      c.header('Cache-Control', cache);
      return c.redirect(endereco, 302);
    }
    if (pedeOEndereco(c)) return responderEndereco(c, null);
    const texto = await lerAnexo(fonte, anexo.id);
    const conteudo = texto === null ? '' : (JSON.parse(texto) as string);
    const achado = /^data:([^;,]+);base64,/.exec(conteudo.slice(0, 200));
    if (!achado || achado[1] !== anexo.mime) return c.json({ erro: 'Arquivo não encontrado' }, 404);
    const bytes = Buffer.from(conteudo.slice(achado[0].length), 'base64');
    const disposicao = anexo.tipo === 'arquivo' ? `attachment; filename*=UTF-8''${encodeURIComponent(anexo.nome ?? 'arquivo.pdf')}` : 'inline';
    return responderComTrechos(c, bytes, { 'Content-Type': achado[1], 'Cache-Control': cache, 'Content-Disposition': disposicao, 'X-Content-Type-Options': 'nosniff' });
  });

  /** Os bytes inteiros ou, com `Range` ("bytes=100-", "bytes=100-199", "bytes=-500"), só o trecho pedido. */
  function responderComTrechos(c: Context, bytes: Buffer, cabecalhos: Record<string, string>) {
    const todos = { ...cabecalhos, 'Accept-Ranges': 'bytes' };
    const trecho = /^bytes=(\d*)-(\d*)$/.exec(c.req.header('Range') ?? '');
    if (!trecho || (!trecho[1] && !trecho[2])) return c.body(new Uint8Array(bytes), 200, { ...todos, 'Content-Length': String(bytes.length) });
    const inicio = trecho[1] ? Number(trecho[1]) : Math.max(0, bytes.length - Number(trecho[2]));
    const fim = trecho[1] && trecho[2] ? Math.min(Number(trecho[2]), bytes.length - 1) : bytes.length - 1;
    if (inicio > fim || inicio >= bytes.length) return c.body(null, 416, { 'Content-Range': `bytes */${bytes.length}` });
    return c.body(new Uint8Array(bytes.subarray(inicio, fim + 1)), 206, { ...todos, 'Content-Range': `bytes ${inicio}-${fim}/${bytes.length}`, 'Content-Length': String(fim - inicio + 1) });
  }

  /**
   * A central de avisos do Regra 3 (desenho de 09/11/2026): as novidades do Regra 3, os destinatários e "Compartilhar".
   * Só a administradora da plataforma, no endereço do Regra 3 (como o "Novo aviso"); os outros buffets nunca veem.
   */
  async function doAdmDoRegra3(c: Context): Promise<Response | undefined> {
    const sessao = await daPlataforma(c);
    return sessao instanceof Response ? sessao : undefined;
  }

  app.get('/api/plataforma/novidades', async (c) => {
    const recusa = await doAdmDoRegra3(c);
    if (recusa) return recusa;
    try {
      return c.json(await lerNovidadesDoRegra3(fonte));
    } catch (erro) {
      return responderErro(c, erro);
    }
  });

  // "Excluir" uma novidade do sistema da lista (11/11/2026)
  app.post('/api/plataforma/novidades/excluir', async (c) => {
    const recusa = await doAdmDoRegra3(c);
    if (recusa) return recusa;
    try {
      await excluirNovidade(fonte, texto((await lerCorpo(c)).id));
      return c.json({ excluida: true });
    } catch (erro) {
      if (erro instanceof Error && erro.message === MENSAGEM_NOVIDADE_DESCONHECIDA) return c.json({ erro: erro.message, acesso: true }, 400);
      return responderErro(c, erro);
    }
  });

  app.get('/api/plataforma/destinatarios', async (c) => {
    const recusa = await doAdmDoRegra3(c);
    if (recusa) return recusa;
    const item = c.req.query('item');
    const tipo = c.req.query('origem');
    const id = c.req.query('id');
    try {
      // o item de Nossos modelos (`item`) ou a entrada / a novidade do sistema (`origem`), para dizer quem já recebeu
      const origem: OrigemDoCompartilhar | undefined =
        (item === 'produto' || item === 'receita') && id
          ? { tipo: 'modelo', item, id }
          : (tipo === 'registro' || tipo === 'sistema') && id
            ? { tipo, id }
            : undefined;
      return c.json({ buffets: await destinatarios(fonte, await buffetsAtivos(), origem) });
    } catch (erro) {
      const conhecidas = [MENSAGEM_PRODUTO_DESCONHECIDO, MENSAGEM_RECEITA_DESCONHECIDA, MENSAGEM_PRODUTO_FORA_DOS_MODELOS, MENSAGEM_NOVIDADE_DESCONHECIDA];
      if (erro instanceof Error && conhecidas.includes(erro.message)) return c.json({ erro: erro.message, acesso: true }, 400);
      return responderErro(c, erro);
    }
  });

  app.post('/api/plataforma/compartilhar', async (c) => {
    const recusa = await doAdmDoRegra3(c);
    if (recusa) return recusa;
    const corpo = await lerCorpo(c);
    const o = (corpo.origem ?? {}) as Record<string, unknown>;
    const origem: OrigemDoCompartilhar | undefined =
      (o.tipo === 'registro' || o.tipo === 'sistema') && typeof o.id === 'string'
        ? { tipo: o.tipo, id: o.id }
        : o.tipo === 'modelo' && (o.item === 'produto' || o.item === 'receita') && typeof o.id === 'string'
          ? { tipo: 'modelo', item: o.item, id: o.id }
          : undefined;
    if (!origem) return c.json({ erro: MENSAGEM_NOVIDADE_DESCONHECIDA, acesso: true }, 400);
    try {
      const { aviso, buffets } = await compartilharNovidade(fonte, await buffetsAtivos(), {
        origem,
        para: paraDoCorpo(corpo.para),
        titulo: texto(corpo.titulo),
        texto: texto(corpo.texto),
        anexos: corpo.anexos,
      });
      return c.json({ aviso: { id: aviso.id }, buffets });
    } catch (erro) {
      const conhecidas = [
        ...MENSAGENS_DOS_ANEXOS,
        MENSAGEM_SEM_DESTINATARIOS,
        MENSAGEM_NOVIDADE_DESCONHECIDA,
        MENSAGEM_AVISO_SEM_TEXTO,
        MENSAGEM_PRODUTO_DESCONHECIDO,
        MENSAGEM_RECEITA_DESCONHECIDA,
        MENSAGEM_JA_RECEBERAM,
        MENSAGEM_PRODUTO_FORA_DOS_MODELOS,
      ];
      if (erro instanceof Error && conhecidas.includes(erro.message)) return c.json({ erro: erro.message, acesso: true }, 400);
      return responderErro(c, erro);
    }
  });

  /**
   * "Nossos modelos" (09/11/2026): a lista vale para o administrador de qualquer buffet (no Regra 3 também, para ele ver e
   * arrumar o que é oferecido). Os produtos entram e saem pelas rotas de "Produtos Festa salva" (acima); as receitas, por
   * `/receitas/copiar` (só os outros buffets). A marca do Natal só o administrador do Regra 3 muda. O buffet vem sempre do endereço.
   */
  app.get('/api/nossos-modelos', async (c) => {
    const quem = await quemPede(c);
    if (!quem.adm && !quem.leitura) return recusar(c, quem);
    try {
      return c.json(await nossosModelos(fonte, buffetDoPedido(c).id));
    } catch (erro) {
      return responderErro(c, erro);
    }
  });

  app.post('/api/nossos-modelos/receitas/copiar', async (c) => {
    const recusa = await doAdmDeOutroBuffet(c);
    if (recusa) return recusa;
    const ids = idsDoCorpo(await lerCorpo(c));
    try {
      return c.json({ copiadas: await copiarReceitasDoRegra3(fonte, buffetDoPedido(c).id, ids) });
    } catch (erro) {
      if (erro instanceof Error && erro.message === MENSAGEM_RECEITA_DESCONHECIDA) return c.json({ erro: erro.message, acesso: true }, 400);
      return responderErro(c, erro);
    }
  });

  /**
   * Quem mexe nos modelos (Oferecer, Natal, Eventos, Avisar as lojas): só a administradora da plataforma, no endereço do
   * Regra 3 (decisão da dona de 11/11/2026, a Administração geral; antes, qualquer administrador do Regra 3). Fora do
   * Regra 3, a mesma recusa de antes (403). Ler a lista (`GET /api/nossos-modelos`) continua para todo administrador.
   */
  async function daPlataformaNosModelos(c: Context): Promise<Response | undefined> {
    const quem = await quemPede(c);
    if (!quem.adm) return recusar(c, quem);
    if (buffetDoPedido(c).id !== REGRA_3 || !(await ehAdministradorDaPlataforma(c, quem.lidas.adm))) return c.json({ erro: MENSAGEM_SEM_PERMISSAO, acesso: true }, 403);
    return undefined;
  }

  // as receitas oferecidas (decisão da dona de 09/11/2026): só a administradora da plataforma, no endereço do Regra 3
  app.post('/api/nossos-modelos/receitas/oferecer', async (c) => {
    const recusa = await daPlataformaNosModelos(c);
    if (recusa) return recusa;
    const corpo = await lerCorpo(c);
    // uma (`id`) ou várias (`ids`: "Oferecer todas" e "Tirar todas", proposta 10e)
    const pedidas = Array.isArray(corpo.ids) ? idsDoCorpo(corpo) : typeof corpo.id === 'string' ? [corpo.id] : [];
    if (!pedidas.length || typeof corpo.oferecida !== 'boolean') return c.json({ erro: MENSAGEM_RECEITA_DESCONHECIDA, acesso: true }, 400);
    try {
      await marcarReceitasOferecidas(fonte, FONTE_DOS_MODELOS, pedidas, corpo.oferecida);
      return c.json({ ok: true });
    } catch (erro) {
      if (erro instanceof Error && erro.message === MENSAGEM_RECEITA_DESCONHECIDA) return c.json({ erro: erro.message, acesso: true }, 400);
      return responderErro(c, erro);
    }
  });

  // "Avisar os buffets" (desenho de 09/11/2026, item 4): só a administradora da plataforma, no endereço do Regra 3; o
  // aviso vai só aos buffets que têm a cópia do produto ou da receita
  app.post('/api/nossos-modelos/avisar', async (c) => {
    const recusa = await daPlataformaNosModelos(c);
    if (recusa) return recusa;
    const corpo = await lerCorpo(c);
    const item = corpo.item === 'produto' || corpo.item === 'receita' ? corpo.item : undefined;
    if (!item || typeof corpo.id !== 'string') return c.json({ erro: MENSAGEM_PRODUTO_DESCONHECIDO, acesso: true }, 400);
    try {
      // só os buffets ativos (decisão da dona de 09/11/2026: o suspenso e o em exclusão não recebem)
      const buffets = ((await catalogo.listar?.()) ?? []).filter((b) => b.situacao === 'ativo' && !b.apagarEm).map((b) => b.id);
      return c.json(await avisarOsBuffets(fonte, buffets, { item, id: corpo.id, recado: texto(corpo.recado) }));
    } catch (erro) {
      if (erro instanceof Error && (erro.message === MENSAGEM_PRODUTO_DESCONHECIDO || erro.message === MENSAGEM_RECEITA_DESCONHECIDA))
        return c.json({ erro: erro.message, acesso: true }, 400);
      return responderErro(c, erro);
    }
  });

  app.post('/api/nossos-modelos/natal', async (c) => {
    const recusa = await daPlataformaNosModelos(c);
    if (recusa) return recusa;
    const corpo = await lerCorpo(c);
    if (typeof corpo.id !== 'string' || typeof corpo.natal !== 'boolean') return c.json({ erro: MENSAGEM_PRODUTO_DESCONHECIDO, acesso: true }, 400);
    try {
      await marcarNoNatal(fonte, FONTE_DOS_MODELOS, corpo.id, corpo.natal);
      return c.json({ ok: true });
    } catch (erro) {
      return erroDoEvento(c, erro);
    }
  });

  /**
   * Os eventos de Modelos festa salva (pedido da dona de 11/11/2026): só a administradora da plataforma, no endereço do
   * Regra 3, cria, muda, exclui e põe ou tira produtos. As lojas leem os eventos na lista (`GET /api/nossos-modelos`).
   */
  const MENSAGENS_DOS_EVENTOS = [
    MENSAGEM_PRODUTO_DESCONHECIDO,
    MENSAGEM_PRODUTO_FORA_DOS_MODELOS,
    MENSAGEM_EVENTO_SEM_NOME,
    MENSAGEM_DATA_INVALIDA,
    MENSAGEM_FIM_ANTES_DO_INICIO,
    MENSAGEM_ICONE_INVALIDO,
    MENSAGEM_NOME_DO_EVENTO_EM_USO,
    MENSAGEM_EVENTO_DESCONHECIDO,
    MENSAGEM_MAXIMO_DE_EVENTOS,
    MENSAGEM_MAXIMO_DE_ITENS,
  ];
  function erroDoEvento(c: Context, erro: unknown) {
    if (erro instanceof Error && MENSAGENS_DOS_EVENTOS.includes(erro.message)) return c.json({ erro: erro.message, acesso: true }, 400);
    return responderErro(c, erro);
  }
  const doAdmDoRegra3NosModelos = daPlataformaNosModelos;

  app.post('/api/nossos-modelos/eventos', async (c) => {
    const recusa = await doAdmDoRegra3NosModelos(c);
    if (recusa) return recusa;
    try {
      return c.json({ evento: await criarEvento(fonte, FONTE_DOS_MODELOS, await lerCorpo(c)) });
    } catch (erro) {
      return erroDoEvento(c, erro);
    }
  });

  app.post('/api/nossos-modelos/eventos/:id', async (c) => {
    const recusa = await doAdmDoRegra3NosModelos(c);
    if (recusa) return recusa;
    try {
      return c.json({ evento: await mudarEvento(fonte, FONTE_DOS_MODELOS, c.req.param('id'), await lerCorpo(c)) });
    } catch (erro) {
      return erroDoEvento(c, erro);
    }
  });

  app.post('/api/nossos-modelos/eventos/:id/excluir', async (c) => {
    const recusa = await doAdmDoRegra3NosModelos(c);
    if (recusa) return recusa;
    try {
      await excluirEvento(fonte, FONTE_DOS_MODELOS, c.req.param('id'));
      return c.json({ ok: true });
    } catch (erro) {
      return erroDoEvento(c, erro);
    }
  });

  app.post('/api/nossos-modelos/eventos/:id/itens', async (c) => {
    const recusa = await doAdmDoRegra3NosModelos(c);
    if (recusa) return recusa;
    const corpo = await lerCorpo(c);
    if (typeof corpo.dentro !== 'boolean') return c.json({ erro: MENSAGEM_PRODUTO_DESCONHECIDO, acesso: true }, 400);
    try {
      await mudarItensDoEvento(fonte, FONTE_DOS_MODELOS, c.req.param('id'), idsDoCorpo(corpo), corpo.dentro);
      return c.json({ ok: true });
    } catch (erro) {
      return erroDoEvento(c, erro);
    }
  });
  /**
   * Abrir produtos e receitas ao clicar (pedido da dona de 11/11/2026): o produto e a receita do Festa salva que a loja
   * ainda não copiou, inteiros e só para ler, e as fotos e os vídeos do produto. Só o administrador de outra loja (no Regra
   * 3 os itens são dele e abrem pelas telas de sempre) ou o membro de leitura dela no Regra+ (02/12/2026), e só o que o
   * Regra 3 oferece (o servidor confere).
   */
  app.get('/api/nossos-modelos/produtos/:id', async (c) => {
    const recusa = await doAdmOuDaLeitura(c);
    if (recusa) return recusa;
    try {
      return c.json({ produto: await produtoParaVer(fonte, buffetDoPedido(c).id, c.req.param('id')) });
    } catch (erro) {
      if (erro instanceof Error && erro.message === MENSAGEM_PRODUTO_DESCONHECIDO) return c.json({ erro: erro.message, acesso: true }, 400);
      return responderErro(c, erro);
    }
  });

  app.get('/api/nossos-modelos/receitas/:id', async (c) => {
    const recusa = await doAdmOuDaLeitura(c);
    if (recusa) return recusa;
    try {
      return c.json({ receita: await receitaParaVer(fonte, buffetDoPedido(c).id, c.req.param('id')) });
    } catch (erro) {
      if (erro instanceof Error && erro.message === MENSAGEM_RECEITA_DESCONHECIDA) return c.json({ erro: erro.message, acesso: true }, 400);
      return responderErro(c, erro);
    }
  });

  // a foto ou o vídeo do produto do Festa salva: só o arquivo do produto pedido, e só de produto oferecido
  app.get('/api/nossos-modelos/midia/:produto/:midia', async (c) => {
    const recusa = await doAdmOuDaLeitura(c);
    if (recusa) return recusa;
    const arquivo = await arquivoDoModelo(fonte, c.req.param('produto'), c.req.param('midia'));
    if (!arquivo) return c.json({ erro: 'Arquivo não encontrado' }, 404);
    if (fonte.enderecoDoArquivo) {
      const endereco = await fonte.enderecoDoArquivo(FONTE_DOS_MODELOS, arquivo.chave);
      if (!endereco) return c.json({ erro: 'Arquivo não encontrado' }, 404);
      if (pedeOEndereco(c)) return responderEndereco(c, endereco);
      c.header('Cache-Control', 'private, max-age=300');
      return c.redirect(endereco, 302);
    }
    if (pedeOEndereco(c)) return responderEndereco(c, null);
    const texto = await arquivo.ler();
    const conteudo = texto === null ? '' : (JSON.parse(texto) as string);
    const achado = /^data:((?:image|video)\/[a-z0-9.+-]+);base64,/.exec(conteudo.slice(0, 200));
    if (!achado) return c.json({ erro: 'Arquivo não encontrado' }, 404);
    const bytes = Buffer.from(conteudo.slice(achado[0].length), 'base64');
    return c.body(new Uint8Array(bytes), 200, { 'Content-Type': achado[1], 'Content-Length': String(bytes.length), 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff' });
  });

  // -------------------------------------------------------------------------------------------------------------------
  // A biblioteca dos modelos (12/11/2026, `biblioteca.ts`): Administração geral › Modelos festa salva. Só a administradora
  // da plataforma (`daPlataforma`: o endereço do Regra 3, a sessão de administrador dele e `administradores_da_plataforma`).
  // O buffet dos dados é SEMPRE a biblioteca, forçado aqui (nunca pelo corpo, por um cabeçalho ou pelo endereço), e só os
  // métodos de `METODOS_DA_BIBLIOTECA`. Estar em `/api/plataforma/` já faz a "entrada" num buffet não trocar nada.

  /** A lista da gestão (Oferecer, Eventos, Avisar as lojas), lida na biblioteca. */
  app.get('/api/plataforma/biblioteca/modelos', async (c) => {
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    try {
      return c.json(await nossosModelos(fonte, FONTE_DOS_MODELOS, { gestao: true }));
    } catch (erro) {
      return responderErro(c, erro);
    }
  });

  app.post('/api/plataforma/biblioteca/repositorio', async (c) => {
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    const corpo = (await c.req.json().catch(() => null)) as { grupo?: unknown; metodo?: unknown; args?: unknown } | null;
    const { grupo, metodo, args = [] } = corpo ?? {};
    const nome = `${String(grupo)}.${String(metodo)}`;
    if (typeof grupo !== 'string' || typeof metodo !== 'string' || !Array.isArray(args)) return c.json({ erro: 'Pedido inválido ao sistema.' }, 400);
    if (!METODOS_DA_BIBLIOTECA.includes(nome)) return c.json({ erro: MENSAGEM_SEM_PERMISSAO, acesso: true }, 403);
    try {
      const exec = fonte.abrir(FONTE_DOS_MODELOS);
      exec.rotulo = nome;
      // os arquivos enviados direto ao Storage da biblioteca (`envio:<id>`), como em `/api/repositorio`
      const envios = [...referenciasDosArgumentos(args)];
      await exec.precarregar([...CHAVES_DE_QUEM_PEDE, ...chavesPrevistas(grupo, metodo, args), ...envios.map((id) => PREFIXO_DOS_ENVIOS + id)]);
      const resultado = await exec.executar((repos, armazenamento) => {
        const arquivos = new Map<string, string>();
        for (const id of envios) {
          const lido = arquivoDoEnvio(armazenamento.getItem(PREFIXO_DOS_ENVIOS + id), 'adm');
          if ('recusa' in lido) throw new ErroDeAcesso(lido.recusa);
          arquivos.set(id, lido.dataUrl);
          armazenamento.removeItem(PREFIXO_DOS_ENVIOS + id);
        }
        const comArquivos = envios.length ? (trocarReferencias(args, arquivos) as unknown[]) : args;
        const doPedido = (repos as unknown as Record<string, Record<string, (...a: unknown[]) => unknown>>)[grupo][metodo];
        return Promise.resolve(doPedido(...comArquivos));
      });
      return c.json({ resultado: comMidiasDaBiblioteca(resultado ?? null), vazio: resultado === undefined });
    } catch (erro) {
      return responderErro(c, erro);
    }
  });

  /** Excluir um produto ou uma embalagem da biblioteca (os repositórios não têm). */
  app.post('/api/plataforma/biblioteca/excluir', async (c) => {
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    const corpo = await lerCorpo(c);
    if ((corpo.tipo !== 'produto' && corpo.tipo !== 'embalagem') || typeof corpo.id !== 'string') return c.json({ erro: MENSAGEM_ITEM_DA_BIBLIOTECA_DESCONHECIDO, acesso: true }, 400);
    try {
      await excluirDaBiblioteca(fonte, corpo.tipo, corpo.id);
      return c.json({ ok: true });
    } catch (erro) {
      if (erro instanceof Error && (erro.message === MENSAGEM_ITEM_DA_BIBLIOTECA_DESCONHECIDO || erro.message === MENSAGEM_EMBALAGEM_EM_USO)) return c.json({ erro: erro.message, acesso: true }, 400);
      return responderErro(c, erro);
    }
  });

  /** O envio de um arquivo (foto, vídeo, imagem da embalagem) para a biblioteca, como `/api/envios`. */
  app.post('/api/plataforma/biblioteca/envios', async (c) => {
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    const corpo = await lerCorpo(c);
    const recusa = recusaDoEnvio(corpo.tipo, corpo.tamanho, 'adm');
    if (recusa) return c.json({ erro: recusa, acesso: true }, 400);
    const id = globalThis.crypto.randomUUID();
    const tipo = corpo.tipo as string;
    const destino = fonte.enderecoDeEnvio
      ? await fonte.enderecoDeEnvio(FONTE_DOS_MODELOS, PREFIXO_DOS_ENVIOS + id, tipo)
      : { url: `/api/plataforma/biblioteca/envios/${id}`, cabecalhos: { 'Content-Type': tipo } };
    return c.json({ referencia: `envio:${id}`, metodo: 'PUT', ...destino });
  });

  /** Sem o Storage (no computador): o arquivo do envio chega aqui e fica nos dados da biblioteca. */
  app.put('/api/plataforma/biblioteca/envios/:id', async (c) => {
    if (fonte.enderecoDeEnvio) return c.json({ erro: 'Endereço não encontrado' }, 404);
    const id = c.req.param('id');
    if (!/^[0-9a-f-]{36}$/.test(id)) return c.json({ erro: 'Pedido inválido ao sistema.' }, 400);
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    const tipo = (c.req.header('Content-Type') ?? '').split(';')[0].trim();
    const bytes = Buffer.from(await c.req.arrayBuffer());
    const recusa = recusaDoEnvio(tipo, bytes.length, 'adm');
    if (recusa) return c.json({ erro: recusa, acesso: true }, 400);
    const exec = fonte.abrir(FONTE_DOS_MODELOS);
    await exec.precarregar([...CHAVES_DE_QUEM_PEDE, PREFIXO_DOS_ENVIOS + id]);
    await exec.executar(async (_repos, armazenamento) => armazenamento.setItem(PREFIXO_DOS_ENVIOS + id, JSON.stringify(`data:${tipo};base64,${bytes.toString('base64')}`)));
    return c.body(null, 204);
  });

  /**
   * As fotos, os vídeos e as imagens das embalagens da biblioteca (o navegador pede sem o cabeçalho da aba: a tela põe a
   * vaga no endereço). Na Vercel, o endereço assinado do Storage da biblioteca; no computador, os bytes.
   */
  async function midiaDaBiblioteca(c: Context, chave: string, tipos?: readonly string[]) {
    usarAbaDoEndereco(c);
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    if (fonte.enderecoDoArquivo) {
      const endereco = await fonte.enderecoDoArquivo(FONTE_DOS_MODELOS, chave);
      if (!endereco) return c.json({ erro: 'Arquivo não encontrado' }, 404);
      c.header('Cache-Control', 'private, max-age=300');
      return c.redirect(endereco, 302);
    }
    const exec = fonte.abrir(FONTE_DOS_MODELOS);
    await exec.precarregar([...CHAVES_DE_QUEM_PEDE, chave]);
    const texto = await exec.executar(async (_repos, arm) => arm.getItem(chave));
    const conteudo = texto === null ? '' : (JSON.parse(texto) as string);
    const achado = /^data:([^;,]+);base64,/.exec(conteudo.slice(0, 200));
    if (!achado || (tipos && !tipos.includes(achado[1]))) return c.json({ erro: 'Arquivo não encontrado' }, 404);
    const bytes = Buffer.from(conteudo.slice(achado[0].length), 'base64');
    return c.body(new Uint8Array(bytes), 200, { 'Content-Type': achado[1], 'Content-Length': String(bytes.length), 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff' });
  }
  app.get('/api/plataforma/biblioteca/midia/embalagem/:id', (c) => midiaDaBiblioteca(c, `encomendas:embalagem-imagem:${c.req.param('id')}`, ['image/jpeg', 'image/png', 'image/webp']));
  app.get('/api/plataforma/biblioteca/midia/:id', (c) => midiaDaBiblioteca(c, PREFIXO_DAS_MIDIAS + c.req.param('id')));

  /**
   * "Novo buffet": a linha do buffet e o endereço, a conta do administrador do buffet (com a senha que a dona digitou e
   * passa para ele; o convite por e-mail espera o domínio e o envio próprio) e o catálogo vazio (desde 05/11/2026 o
   * buffet traz os produtos do Regra 3 que quiser pelo botão "Produtos Festa salva").
   */
  app.post('/api/plataforma/buffets', async (c) => {
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    const corpo = await lerCorpo(c);
    const adm = (corpo.administrador ?? {}) as Record<string, unknown>;
    const nome = texto(corpo.nome).trim();
    const subdominio = texto(corpo.subdominio).trim().toLowerCase();
    const admNome = texto(adm.nome).trim();
    const admEmail = normalizarEmail(texto(adm.email));
    const admSenha = texto(adm.senha);
    const recusa = (erro: string) => c.json({ erro, acesso: true }, 400);
    if (!nome) return recusa(MENSAGEM_NOME_DO_BUFFET);
    const erroDoEndereco = erroDoSubdominio(subdominio);
    if (erroDoEndereco) return recusa(erroDoEndereco);
    if (!admNome) return recusa(MENSAGEM_NOME_DO_ADMINISTRADOR);
    if (!pareceEmail(admEmail) || ehEmailInterno(admEmail)) return recusa('E-mail inválido.');
    if (admSenha.length < MINIMO_DA_SENHA) return recusa(MENSAGEM_SENHA_CURTA);
    if (!catalogo.criar || !catalogo.porId) return c.json({ erro: MENSAGEM_CRIACAO_INDISPONIVEL }, 503);
    if (await catalogo.subdominioEmUso?.(subdominio)) return recusa(MENSAGEM_SUBDOMINIO_EM_USO);
    const id = globalThis.crypto.randomUUID();
    try {
      await catalogo.criar({ id, nome, subdominio });
    } catch (erro) {
      console.error('Buffet não criado.', erro instanceof Error ? erro.message : erro);
      if (await catalogo.subdominioEmUso?.(subdominio).catch(() => false)) return recusa(MENSAGEM_SUBDOMINIO_EM_USO);
      return c.json({ erro: 'Não foi possível criar a loja agora. Tente novamente.' }, 500);
    }
    cacheDosBuffets.clear();
    await registrar(sessao, id, 'criar', { subdominio, administrador: admEmail });
    try {
      await garantirUsuario(autenticacao, { email: admEmail, papel: 'adm', ativo: true, nome: admNome }, { senha: admSenha, agora, buffet: { id, membros }, nome: admNome });
      await gravarDadosIniciais(fonte, id);
      return c.json({ buffet: await catalogo.porId(id) });
    } catch (erro) {
      console.error('Buffet criado sem terminar de preparar.', erro instanceof Error ? erro.message : erro);
      return c.json({ erro: MENSAGEM_BUFFET_SEM_PREPARO, buffet: await catalogo.porId(id).catch(() => undefined) }, 500);
    }
  });

  /**
   * "Entrar no buffet": SÓ esta aba passa a ver e cuidar dos dados do buffet (resposta 6 da dona), com o cookie da
   * entrada desta aba; as outras abas continuam no Regra 3. Fica registrado.
   */
  app.post('/api/plataforma/buffets/:id/entrar', async (c) => {
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    const buffet = await catalogo.porId?.(c.req.param('id'));
    if (!buffet) return c.json({ erro: 'Loja não encontrada.' }, 404);
    if (buffet.id === REGRA_3) return c.json({ erro: 'Você já está no Regra 3.', acesso: true }, 400);
    const aba = sessoes.aba(c);
    // pelo endereço com barra (/regra3/adm): o ADM do buffet abre em /<nome>/adm, com o cookie só em /<nome>/api e a
    // sessão do Regra 3 dentro dele (conferida a cada pedido); pelo subdomínio, a troca de antes no mesmo endereço
    let entrada: string;
    let caminho = caminhoDosCookies(c);
    let endereco = '/adm/pedidos';
    if ((c.get('prefixoDaLoja') ?? '') !== '') {
      const nome = buffet.subdominios[0];
      if (!nome) return c.json({ erro: MENSAGEM_ENDERECO_NAO_ENCONTRADO }, 400);
      const sessaoId = sessao.declaracoes.session_id;
      if (!sessaoId) return c.json({ erro: MENSAGEM_ENTRE_DE_NOVO, sessao: true }, 401);
      const entrou = entrouEm(sessao.declaracoes);
      const ate = Math.min(agora() + DURACAO_DA_ENTRADA, entrou * 1000 + DURACAO_DA_SESSAO.adm);
      entrada = assinarEntrada(segredo, { usuarioId: sessao.usuarioId, buffetId: buffet.id, aba, ate, sessaoId, entrouEm: entrou });
      caminho = `/${nome}/api`;
      endereco = `/${nome}/adm/pedidos`;
    } else entrada = assinarEntrada(segredo, { usuarioId: sessao.usuarioId, buffetId: buffet.id, aba, ate: agora() + DURACAO_DA_ENTRADA });
    // sem validade: acaba ao fechar o navegador (e vale só para a vaga desta aba)
    setCookie(c, cookieDaEntrada(aba), entrada, { httpOnly: true, sameSite: 'Strict', path: caminho, secure: pedidoEmHttps(c) });
    await registrar(sessao, buffet.id, 'entrar');
    return c.json({ buffet: { id: buffet.id, nome: buffet.nome }, endereco });
  });

  /** "Voltar à administração geral": esta aba sai do buffet onde tinha entrado (fica registrado). */
  app.post('/api/plataforma/sair', async (c) => {
    // na troca, no endereço do Regra 3; pelo caminho, no endereço do buffet (onde está o cookie da entrada)
    const modo = modoDaEntrada(c);
    if (!modo) return c.json({ erro: MENSAGEM_ENDERECO_NAO_ENCONTRADO }, 404);
    // "Voltar à administração geral" (11/11/2026): a lista das lojas da Administração geral
    const voltar = modo === 'caminho' ? '/regra3/adm/geral/lojas' : `${c.get('prefixoDaLoja') ?? ''}/adm/geral/lojas`;
    return c.json({ saiu: await sairDoBuffetDaAba(c), voltar });
  });

  // -------------------------------------------------------------------------------------------------------------------
  // A ficha do buffet (pedido da dona de 28/10/2026): o cadastro do buffet e dos administradores dele, para ver e mudar
  // (`ficha-do-buffet.ts`). O Regra 3 abre só para ver. Estas rotas vêm antes da das mudanças de situação (`/:id/:mudanca`).

  /** O buffet da ficha; com `mudar`, o Regra 3 é recusado (só para ver). */
  async function buffetDaFicha(c: Context, mudar: boolean): Promise<ResumoDoBuffet | Response> {
    const buffet = await catalogo.porId?.(c.req.param('id') ?? '');
    if (!buffet) return c.json({ erro: 'Loja não encontrada.' }, 404);
    if (mudar && buffet.id === REGRA_3) return c.json({ erro: MENSAGEM_REGRA_3_SO_PARA_VER, acesso: true }, 400);
    return buffet;
  }
  /** O administrador da ficha (precisa ser administrador DESTE buffet). */
  async function administradorDaFicha(c: Context, buffet: ResumoDoBuffet): Promise<Membro | Response> {
    const m = await administradorDoBuffet(membros, buffet.id, c.req.param('usuario') ?? '');
    return m ?? c.json({ erro: MENSAGEM_ADMINISTRADOR_DESCONHECIDO }, 404);
  }
  const respostaDaFicha = async (c: Context, buffetId: string) => {
    const buffet = await catalogo.porId?.(buffetId);
    if (!buffet) return c.json({ erro: 'Loja não encontrada.' }, 404);
    return c.json({ ficha: await fichaDoBuffet(autenticacao, membros, buffet), dominio: enderecos.dominioPrincipal ?? null });
  };
  /** As recusas do Auth na ficha (e-mail de outra conta, senha curta); o resto, erro do servidor (o detalhe só no log). */
  function responderErroDaFicha(c: Context, erro: unknown) {
    if (erro instanceof ErroDeAutenticacao && erro.motivo === 'ja-existe') return c.json({ erro: MENSAGEM_EMAIL_DE_OUTRA_CONTA, acesso: true }, 400);
    if (erro instanceof ErroDeAutenticacao && erro.motivo === 'senha-fraca') return c.json({ erro: MENSAGEM_SENHA_CURTA, acesso: true }, 400);
    console.error('Ficha do buffet não salva.', erro instanceof Error ? erro.message : erro);
    return c.json({ erro: 'Não foi possível salvar agora. Tente novamente.' }, 500);
  }
  const recusaDaFicha = (c: Context, erro: string) => c.json({ erro, acesso: true }, 400);

  app.get('/api/plataforma/buffets/:id', async (c) => {
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    const buffet = await buffetDaFicha(c, false);
    if (buffet instanceof Response) return buffet;
    return respostaDaFicha(c, buffet.id);
  });

  /** O nome do buffet. */
  app.patch('/api/plataforma/buffets/:id', async (c) => {
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    const buffet = await buffetDaFicha(c, true);
    if (buffet instanceof Response) return buffet;
    // os espaços como no nome salvo pelo administrador do buffet (um só entre as palavras)
    const nome = texto((await lerCorpo(c)).nome).replace(/\s+/g, ' ').trim();
    if (!nome) return recusaDaFicha(c, MENSAGEM_NOME_DO_BUFFET);
    if (!catalogo.renomear) return c.json({ erro: MENSAGEM_CRIACAO_INDISPONIVEL }, 503);
    // o link muda junto com o nome (06/11/2026), com a mesma regra da criação
    const link = await linkDoNome(buffet, nome);
    if (link.erro) return recusaDaFicha(c, link.erro);
    if (nome !== buffet.nome || link.novo) {
      try {
        // o link primeiro: se a troca do link falhar, o nome e o link ficam como estavam
        if (link.novo) await mudarLink(buffet.id, link.novo);
        if (nome !== buffet.nome) await catalogo.renomear(buffet.id, nome);
      } catch (erro) {
        if (link.novo && (await catalogo.subdominioEmUso?.(link.novo, buffet.id).catch(() => false))) return recusaDaFicha(c, MENSAGEM_SUBDOMINIO_EM_USO);
        return responderErroDaFicha(c, erro);
      }
      await registrar(sessao, buffet.id, 'renomear buffet', { de: buffet.nome, para: nome, ...(link.novo && { endereco: { de: buffet.subdominios[0], para: link.novo } }) });
    }
    return respostaDaFicha(c, buffet.id);
  });

  /**
   * O nome do buffet pelo administrador do buffet (pedido da dona de 06/11/2026), em Configurações › Informações do
   * buffet. Um campo só: o nome muda e o link muda junto (a mesma regra da criação); o link antigo leva ao novo por
   * `PRAZO_DO_ENDERECO_ANTIGO_EM_DIAS` dias. O Regra 3 fica sempre em /regra3 (muda só o nome). O buffet vem sempre do
   * endereço (ou da entrada da plataforma nesta aba).
   */
  async function buffetDoAdm(c: Context): Promise<ResumoDoBuffet | Response> {
    const quem = await quemPede(c);
    if (!quem.adm) return recusar(c, quem);
    const buffet = await catalogo.porId?.(buffetDoPedido(c).id);
    return buffet ?? c.json({ erro: MENSAGEM_ENDERECO_NAO_ENCONTRADO }, 404);
  }

  /** O link que o nome daria: `muda` com o endereço novo (para a confirmação), ou o erro de quando ele não serve. */
  app.get('/api/buffet/link', async (c) => {
    const buffet = await buffetDoAdm(c);
    if (buffet instanceof Response) return buffet;
    const link = await linkDoNome(buffet, (c.req.query('nome') ?? '').trim());
    if (link.erro) return c.json({ muda: false, erro: link.erro });
    return c.json({ muda: !!link.novo, ...(link.novo && { endereco: enderecoDaVitrine(c, link.novo) }) });
  });

  /**
   * Salva o nome oficial (no cadastro; nunca o nome do PIX do Pagamento, 09/11/2026) e, quando muda, o link. Pela loja com barra, as sessões deste navegador
   * vão junto para o link novo e a resposta diz para onde a tela vai (`ir`, `/<nome novo>`).
   */
  app.post('/api/buffet/nome', async (c) => {
    const buffet = await buffetDoAdm(c);
    if (buffet instanceof Response) return buffet;
    const nome = texto((await lerCorpo(c)).nome).replace(/\s+/g, ' ').trim();
    if (!nome) return c.json({ erro: MENSAGEM_NOME_DO_BUFFET, acesso: true }, 400);
    const link = await linkDoNome(buffet, nome);
    if (link.erro) return c.json({ erro: link.erro, acesso: true }, 400);
    try {
      // o link primeiro: se a troca do link falhar, o nome e o link ficam como estavam
      if (link.novo) await mudarLink(buffet.id, link.novo);
      if (buffet.id !== REGRA_3 && nome && nome !== buffet.nome) await catalogo.renomear?.(buffet.id, nome);
    } catch (erro) {
      if (link.novo && (await catalogo.subdominioEmUso?.(link.novo, buffet.id).catch(() => false))) return c.json({ erro: MENSAGEM_SUBDOMINIO_EM_USO, acesso: true }, 400);
      return responderErro(c, erro);
    }
    const entrada = c.get('plataforma');
    if (entrada) await registrar(entrada.sessao, buffet.id, 'renomear buffet', { de: buffet.nome, para: nome, ...(link.novo && { endereco: { de: buffet.subdominios[0], para: link.novo } }) });
    // pela loja com barra: a tela recarrega no link novo, com as sessões levadas junto
    if (link.novo && (c.get('prefixoDaLoja') ?? '') !== '') {
      await levarAoLinkNovo(c, link.novo);
      return c.json({ ir: `/${link.novo}` });
    }
    return c.json({});
  });

  /**
   * O link de um nome (06/11/2026): o nome depois da barra tirado do nome, como na criação (`nomeDaLojaDoNome`),
   * conferido como na criação (formato, reservado, livre; os endereços antigos do próprio buffet estão livres para ele).
   * Sem mudança (o Regra 3, nome vazio, o mesmo endereço de hoje): `{}`.
   */
  async function linkDoNome(buffet: ResumoDoBuffet, nome: string): Promise<{ novo?: string; erro?: string }> {
    if (buffet.id === REGRA_3 || !nome.trim()) return {};
    const novo = nomeDaLojaDoNome(nome);
    if (novo === buffet.subdominios[0]) return {};
    const erro = erroDoSubdominio(novo) ?? ((await catalogo.subdominioEmUso?.(novo, buffet.id)) ? MENSAGEM_SUBDOMINIO_EM_USO : undefined);
    return erro ? { erro } : { novo };
  }
  async function mudarLink(buffetId: string, novo: string) {
    if (!catalogo.mudarEndereco) throw new Error(MENSAGEM_CRIACAO_INDISPONIVEL);
    await catalogo.mudarEndereco(buffetId, novo);
    cacheDosBuffets.clear();
  }

  /** "Adicionar administrador": os mesmos campos e regras do primeiro administrador (na criação do buffet). */
  app.post('/api/plataforma/buffets/:id/administradores', async (c) => {
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    const buffet = await buffetDaFicha(c, true);
    if (buffet instanceof Response) return buffet;
    const corpo = await lerCorpo(c);
    const nome = texto(corpo.nome).trim();
    const email = normalizarEmail(texto(corpo.email));
    const senha = texto(corpo.senha);
    if (!nome) return recusaDaFicha(c, MENSAGEM_NOME_DO_ADMINISTRADOR);
    if (!pareceEmail(email) || ehEmailInterno(email)) return recusaDaFicha(c, 'E-mail inválido.');
    if (senha.length < MINIMO_DA_SENHA) return recusaDaFicha(c, MENSAGEM_SENHA_CURTA);
    // o e-mail é uma conta só dentro do buffet (de qualquer papel): nunca muda a conta que já existe
    if (await membros.porEmail(buffet.id, email)) return recusaDaFicha(c, MENSAGEM_EMAIL_DE_OUTRA_CONTA);
    try {
      await garantirUsuario(autenticacao, { email, papel: 'adm', ativo: true, nome }, { senha, agora, buffet: { id: buffet.id, membros }, nome });
    } catch (erro) {
      return responderErroDaFicha(c, erro);
    }
    await registrar(sessao, buffet.id, 'adicionar administrador', { administrador: email });
    return respostaDaFicha(c, buffet.id);
  });

  /** O nome e o e-mail do administrador (o e-mail novo passa a ser o da entrada; o antigo deixa de entrar). */
  app.patch('/api/plataforma/buffets/:id/administradores/:usuario', async (c) => {
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    const buffet = await buffetDaFicha(c, true);
    if (buffet instanceof Response) return buffet;
    const m = await administradorDaFicha(c, buffet);
    if (m instanceof Response) return m;
    const corpo = await lerCorpo(c);
    const nome = texto(corpo.nome).trim();
    const email = normalizarEmail(texto(corpo.email));
    if (!nome) return recusaDaFicha(c, MENSAGEM_NOME_DO_ADMINISTRADOR);
    if (!pareceEmail(email) || ehEmailInterno(email)) return recusaDaFicha(c, 'E-mail inválido.');
    const nomeAntes = (await autenticacao.admin.obter(m.usuarioId))?.appMetadata.nome;
    try {
      // o e-mail antes (é o que pode ser recusado); o nome depois
      await trocarEmailDoAdministrador(autenticacao, membros, m, email);
      await gravarNomeDoAdministrador(autenticacao, m, nome);
    } catch (erro) {
      return responderErroDaFicha(c, erro);
    }
    const mudouEmail = email !== m.email;
    const mudouNome = nome !== nomeAntes;
    if (mudouEmail || mudouNome)
      await registrar(sessao, buffet.id, 'editar administrador', {
        administrador: m.email,
        ...(mudouEmail && { emailNovo: email }),
        ...(mudouNome && { nomeNovo: nome }),
      });
    return respostaDaFicha(c, buffet.id);
  });

  /** "Redefinir senha": a senha temporária que a dona digita e passa ao administrador (as sessões abertas dele caem). */
  app.post('/api/plataforma/buffets/:id/administradores/:usuario/senha', async (c) => {
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    const buffet = await buffetDaFicha(c, true);
    if (buffet instanceof Response) return buffet;
    const m = await administradorDaFicha(c, buffet);
    if (m instanceof Response) return m;
    const senha = texto((await lerCorpo(c)).senha);
    if (senha.length < MINIMO_DA_SENHA) return recusaDaFicha(c, MENSAGEM_SENHA_CURTA);
    try {
      const { validoDesde } = await atualizarAcessoDoAdministrador(autenticacao, membros, m, { senha }, agora);
      // como em Acessos da equipe: as sessões abertas antes da senha nova deixam de valer
      await sessoes.encerrarDoUsuario(m.usuarioId, validoDesde);
    } catch (erro) {
      return responderErroDaFicha(c, erro);
    }
    // a senha nunca vai para o registro
    await registrar(sessao, buffet.id, 'redefinir senha do administrador', { administrador: m.email });
    return respostaDaFicha(c, buffet.id);
  });

  /**
   * "Enviar link por e-mail" (29/10/2026): o administrador cria a própria senha pelo link (a senha temporária continua
   * como reserva). Quem nunca entrou recebe o convite; quem já entrou, a troca. O link abre no endereço do buffet: com o
   * domínio configurado, o subdomínio; sem ele (03/11/2026), a loja com barra no endereço principal de onde a
   * administradora da plataforma pediu (`<origem>/<nome>`).
   */
  app.post('/api/plataforma/buffets/:id/administradores/:usuario/link', async (c) => {
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    const buffet = await buffetDaFicha(c, true);
    if (buffet instanceof Response) return buffet;
    const m = await administradorDaFicha(c, buffet);
    if (m instanceof Response) return m;
    const carteiro = opcoes.carteiro;
    if (!carteiro) return recusaDaFicha(c, MENSAGEM_LINK_SEM_ENVIO);
    const subdominio = buffet.subdominios[0];
    if (!subdominio) return recusaDaFicha(c, MENSAGEM_ENDERECO_NAO_ENCONTRADO);
    const enderecoDoBuffet = enderecos.dominioPrincipal ? `https://${subdominio}.${enderecos.dominioPrincipal}` : `${origemDoPedido(c)}/${subdominio}`;
    try {
      const jaEntrou = (await autenticacao.admin.obter(m.usuarioId))?.jaEntrou === true;
      const enviado = await mandarLinkDeSenha(carteiro, buffet.id, m.email, enderecoDoBuffet, jaEntrou ? 'troca' : 'convite');
      if (!enviado) return c.json({ erro: MENSAGEM_ADMINISTRADOR_DESCONHECIDO }, 404);
    } catch (erro) {
      return responderErroDaFicha(c, erro);
    }
    await registrar(sessao, buffet.id, 'enviar link de senha ao administrador', { administrador: m.email });
    return respostaDaFicha(c, buffet.id);
  });

  /** Desativar (não entra mais; as sessões dele caem) ou reativar o administrador. */
  app.post('/api/plataforma/buffets/:id/administradores/:usuario/ativo', async (c) => {
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    const buffet = await buffetDaFicha(c, true);
    if (buffet instanceof Response) return buffet;
    const m = await administradorDaFicha(c, buffet);
    if (m instanceof Response) return m;
    const ativo = (await lerCorpo(c)).ativo;
    if (typeof ativo !== 'boolean') return recusaDaFicha(c, MENSAGEM_SITUACAO_JA_MUDOU);
    if (ativo !== m.ativo) {
      try {
        const { validoDesde } = await atualizarAcessoDoAdministrador(autenticacao, membros, m, { ativo }, agora);
        // desativado: as sessões abertas dele caem (como em Acessos da equipe)
        if (!ativo) await sessoes.encerrarDoUsuario(m.usuarioId, validoDesde);
      } catch (erro) {
        return responderErroDaFicha(c, erro);
      }
      await registrar(sessao, buffet.id, ativo ? 'reativar administrador' : 'desativar administrador', { administrador: m.email });
    }
    return respostaDaFicha(c, buffet.id);
  });

  /**
   * Suspender, reativar, excluir (marca "em exclusão": os dados ficam 3 dias e dá para desfazer) e desfazer a exclusão.
   * Suspender e excluir pedem o nome do buffet digitado. O Regra 3 nunca. Tudo registrado.
   */
  const MUDANCAS: Record<string, { de: readonly SituacaoDoBuffet[]; para: SituacaoDoBuffet; acao: AcaoDaPlataforma; confirmar: boolean }> = {
    suspender: { de: ['ativo'], para: 'suspenso', acao: 'suspender', confirmar: true },
    reativar: { de: ['suspenso'], para: 'ativo', acao: 'reativar', confirmar: false },
    // padrão-dos-textos: manter (o valor guardado no banco, sem acento)
    excluir: { de: ['ativo', 'suspenso'], para: 'em exclusao', acao: 'excluir', confirmar: true },
    // padrão-dos-textos: manter (o valor guardado no banco, sem acento)
    'desfazer-exclusao': { de: ['em exclusao'], para: 'ativo', acao: 'desfazer exclusao', confirmar: false },
  };
  /**
   * "Apagar definitivamente" (Excluídos, 05/11/2026): só um buffet em exclusão, com o nome digitado, nunca o Regra 3.
   * Tudo do buffet sai (`apagar-buffet.ts`) e o endereço fica livre.
   */
  app.post('/api/plataforma/buffets/:id/apagar-definitivamente', async (c) => {
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    const recusa = (motivo: ErroDoApagar['motivo']) =>
      motivo === 'desconhecido'
        ? c.json({ erro: 'Loja não encontrada.' }, 404)
        : c.json({ erro: motivo === 'protegido' ? MENSAGEM_BUFFET_PROTEGIDO : MENSAGEM_SITUACAO_JA_MUDOU, acesso: true }, 400);
    const buffet = await catalogo.porId?.(c.req.param('id'));
    if (!buffet) return recusa('desconhecido');
    if (buffet.id === REGRA_3) return recusa('protegido');
    // padrão-dos-textos: manter (o valor guardado no banco, sem acento)
    if (buffet.situacao !== 'em exclusao') return recusa('situacao');
    if (texto((await lerCorpo(c)).confirmacao).trim() !== buffet.nome.trim()) return c.json({ erro: MENSAGEM_CONFIRME_O_NOME, acesso: true }, 400);
    try {
      await apagarBuffetDeVez(dependenciasDoApagar, buffet.id, { usuarioId: sessao.usuarioId, email: sessao.email });
    } catch (erro) {
      if (erro instanceof ErroDoApagar) return recusa(erro.motivo);
      throw erro;
    } finally {
      cacheDosBuffets.clear();
    }
    return c.json({ apagado: true });
  });

  app.post('/api/plataforma/buffets/:id/:mudanca', async (c) => {
    const mudanca = Object.hasOwn(MUDANCAS, c.req.param('mudanca')) ? MUDANCAS[c.req.param('mudanca')] : undefined;
    if (!mudanca) return c.json({ erro: 'Endereço não encontrado' }, 404);
    const sessao = await daPlataforma(c);
    if (sessao instanceof Response) return sessao;
    const buffet = await catalogo.porId?.(c.req.param('id'));
    if (!buffet || !catalogo.mudarSituacao) return c.json({ erro: 'Loja não encontrada.' }, 404);
    if (buffet.id === REGRA_3) return c.json({ erro: MENSAGEM_BUFFET_PROTEGIDO, acesso: true }, 400);
    if (!mudanca.de.includes(buffet.situacao)) return c.json({ erro: MENSAGEM_SITUACAO_JA_MUDOU, acesso: true }, 400);
    if (mudanca.confirmar && texto((await lerCorpo(c)).confirmacao).trim() !== buffet.nome.trim()) return c.json({ erro: MENSAGEM_CONFIRME_O_NOME, acesso: true }, 400);
    const novo = await catalogo.mudarSituacao(buffet.id, mudanca.para);
    cacheDosBuffets.clear();
    await registrar(sessao, buffet.id, mudanca.acao, { de: buffet.situacao, para: novo.situacao, ...(novo.apagarEm && { apagarEm: novo.apagarEm }) });
    return c.json({ buffet: novo });
  });

  app.all('/api/*', (c) => c.json({ erro: 'Endereço não encontrado' }, 404));
  // a loja com barra (03/11/2026): `/<nome>/api/...` entra como `/api/...` com o nome da loja (`prefixo-da-loja.ts`)
  return comPrefixoDaLoja(app);
}
