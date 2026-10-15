/**
 * As sessões do servidor local (rodada de segurança de 14/10/2026). Quem entra recebe um código aleatório (32 bytes do
 * gerador seguro do Node), que vai num cookie HttpOnly e SameSite=Strict: as telas nunca leem o código, e nenhum outro
 * site consegue usá-lo. O servidor guarda só o resumo SHA-256 de cada código (quem ler o arquivo das sessões não
 * consegue entrar com ele), com o tipo da sessão, a conta e quando ela vence.
 *
 * São três sessões independentes no mesmo navegador, como as telas já eram: a do administrador, a da equipe (entregador
 * ou cozinha) e a do cliente. Cada uma tem o próprio cookie.
 *
 * Com `arquivo`, as sessões ficam gravadas (o servidor pode ser religado sem todos entrarem de novo); sem ele (testes),
 * ficam só na memória. O arquivo fica fora das chaves dos repositórios: entrar ou sair não muda a versão dos dados.
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const TIPOS_DE_SESSAO = ['adm', 'equipe', 'cliente'] as const;
export type TipoDeSessao = (typeof TIPOS_DE_SESSAO)[number];

/** Quanto tempo cada sessão vale depois de entrar. */
export const DURACAO_DA_SESSAO: Record<TipoDeSessao, number> = {
  adm: 12 * 60 * 60 * 1000,
  equipe: 12 * 60 * 60 * 1000,
  cliente: 30 * 24 * 60 * 60 * 1000,
};

/** O nome do cookie de cada sessão. */
export const COOKIE_DA_SESSAO: Record<TipoDeSessao, string> = {
  adm: 'encomendas_sessao_adm',
  equipe: 'encomendas_sessao_equipe',
  cliente: 'encomendas_sessao_cliente',
};

export interface Sessao {
  tipo: TipoDeSessao;
  /** A conta da equipe ou do cliente (o administrador não tem conta). */
  contaId?: string;
  /** O perfil da conta da equipe na hora de entrar (se mudar depois, a sessão deixa de valer). */
  perfil?: string;
  criadaEm: number;
  expiraEm: number;
}

const resumo = (codigo: string) => createHash('sha256').update(codigo).digest('hex');

export function criarSessoes(opcoes: { arquivo?: string; agora?: () => number } = {}) {
  const agora = opcoes.agora ?? Date.now;
  const sessoes = new Map<string, Sessao>();
  if (opcoes.arquivo) {
    try {
      const guardadas = JSON.parse(readFileSync(opcoes.arquivo, 'utf8')) as Record<string, Sessao>;
      for (const [chave, s] of Object.entries(guardadas)) if (s && s.expiraEm > agora()) sessoes.set(chave, s);
    } catch {
      // sem arquivo ainda (ou estragado): todos entram de novo
    }
  }

  function gravar() {
    if (!opcoes.arquivo) return;
    try {
      mkdirSync(dirname(opcoes.arquivo), { recursive: true });
      const temporario = `${opcoes.arquivo}.${process.pid}.tmp`;
      writeFileSync(temporario, JSON.stringify(Object.fromEntries(sessoes)), 'utf8');
      renameSync(temporario, opcoes.arquivo);
    } catch (erro) {
      // a sessão continua valendo na memória; só não sobrevive a religar o servidor
      console.error('Não foi possível gravar as sessões.', erro);
    }
  }

  function limparVencidas() {
    const t = agora();
    for (const [chave, s] of sessoes) if (s.expiraEm <= t) sessoes.delete(chave);
  }

  return {
    /** Abre uma sessão e devolve o código (só quem entrou recebe; o servidor guarda o resumo). */
    criar(tipo: TipoDeSessao, dados: { contaId?: string; perfil?: string } = {}): { codigo: string; sessao: Sessao } {
      limparVencidas();
      const codigo = randomBytes(32).toString('base64url');
      const criadaEm = agora();
      const sessao: Sessao = { tipo, ...(dados.contaId && { contaId: dados.contaId }), ...(dados.perfil && { perfil: dados.perfil }), criadaEm, expiraEm: criadaEm + DURACAO_DA_SESSAO[tipo] };
      sessoes.set(resumo(codigo), sessao);
      gravar();
      return { codigo, sessao };
    },
    /** A sessão deste código, se existe, é do tipo pedido e não venceu. */
    ler(tipo: TipoDeSessao, codigo: string | undefined): Sessao | undefined {
      if (!codigo || codigo.length > 200) return undefined;
      const chave = resumo(codigo);
      const s = sessoes.get(chave);
      if (!s || s.tipo !== tipo) return undefined;
      if (s.expiraEm <= agora()) {
        sessoes.delete(chave);
        gravar();
        return undefined;
      }
      return s;
    },
    /** Sair: o código deixa de valer na hora. */
    encerrar(codigo: string | undefined) {
      if (codigo && sessoes.delete(resumo(codigo))) gravar();
    },
    /** Encerra todas as sessões de uma conta (senha redefinida pelo administrador). */
    encerrarDaConta(contaId: string) {
      let mudou = false;
      for (const [chave, s] of sessoes) if (s.contaId === contaId && sessoes.delete(chave)) mudou = true;
      if (mudou) gravar();
    },
  };
}

export type Sessoes = ReturnType<typeof criarSessoes>;
