/**
 * O acesso dos testes de tela (repositórios locais): as sessões ficam guardadas no navegador, como eram antes do
 * servidor conferir quem entra. Só a preparação dos testes carrega este arquivo (`registrarAcessoLocal`); as telas
 * publicadas usam o acesso do servidor e nunca levam o acesso de teste do administrador.
 */
import type { Repositorios } from '@/dados/repositorios';
import { destinoDepoisDeEntrar } from '@/dominio/destinos';
import { ErroDeAcesso } from '@/dominio/erros';
import { MENSAGEM_CONTA_DESATIVADA, MENSAGEM_LOGIN_OU_SENHA } from '@/dominio/usuarios';
import type { Acesso } from './acesso';

/**
 * O administrador dos testes (as telas com os repositórios locais e o servidor com o Supabase Auth de mentira). Não é
 * um acesso de verdade: desde a fase B1 o administrador é um usuário do Supabase Auth com o papel `adm`.
 */
export const ACESSO_ADM_DE_TESTE = { email: 'adm@teste.invalid', senha: 'adm-de-teste' } as const;
const ACESSO_ADM = ACESSO_ADM_DE_TESTE;

const CHAVE_CLIENTE = 'encomendas:sessao-cliente';
const CHAVE_ADM = 'encomendas:sessao-adm';
/** A conta da equipe (entregador ou cozinha) que entrou neste navegador. */
const CHAVE_EQUIPE = 'encomendas:sessao-equipe';

function lerChave(chave: string): string | null {
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}

/** Nos testes de tela (sem servidor) o Google nunca está ligado. */
const semGoogle = async (): Promise<never> => {
  throw new ErroDeAcesso('Entrar com Google Ainda Não Está Disponível.');
};

export function criarAcessoLocal({ contas, usuarios }: Repositorios): Acesso {
  return {
    imediato: () => ({ adm: lerChave(CHAVE_ADM) === '1', esperarEquipe: lerChave(CHAVE_EQUIPE) !== null }),
    estado: async () => {
      const idDaEquipe = lerChave(CHAVE_EQUIPE);
      const idDoCliente = lerChave(CHAVE_CLIENTE);
      const [membro, conta] = await Promise.all([
        idDaEquipe ? usuarios.obter(idDaEquipe).catch(() => undefined) : undefined,
        idDoCliente ? contas.obter(idDoCliente).catch(() => undefined) : undefined,
      ]);
      // conta da equipe desativada ou que não existe mais: a sessão acaba
      if (idDaEquipe && !membro?.ativo) localStorage.removeItem(CHAVE_EQUIPE);
      return { adm: lerChave(CHAVE_ADM) === '1', equipe: membro?.ativo ? membro : null, cliente: conta ?? null };
    },
    // a página única de entrar: o administrador, depois a equipe, depois o cliente; uma sessão só por vez
    entrar: async (email, senha, voltar) => {
      const so = (chave: string, valor: string) => {
        for (const k of [CHAVE_ADM, CHAVE_EQUIPE, CHAVE_CLIENTE]) localStorage.removeItem(k);
        localStorage.setItem(chave, valor);
      };
      if (email.trim().toLowerCase() === ACESSO_ADM.email.toLowerCase() && senha === ACESSO_ADM.senha) {
        so(CHAVE_ADM, '1');
        return { papel: 'adm', destino: destinoDepoisDeEntrar('adm', voltar) };
      }
      try {
        const m = await usuarios.entrar(email, senha);
        so(CHAVE_EQUIPE, m.id);
        return { papel: m.perfil, destino: destinoDepoisDeEntrar(m.perfil, voltar) };
      } catch (erro) {
        if (erro instanceof Error && erro.message === MENSAGEM_CONTA_DESATIVADA) throw erro;
      }
      try {
        const c = await contas.entrar(email, senha);
        so(CHAVE_CLIENTE, c.id);
        return { papel: 'cliente', destino: destinoDepoisDeEntrar('cliente', voltar) };
      } catch {
        throw new ErroDeAcesso(MENSAGEM_LOGIN_OU_SENHA);
      }
    },
    googleDisponivel: async () => false,
    entrarComGoogle: semGoogle,
    conectarGoogle: semGoogle,
    googlePendente: semGoogle,
    concluirGoogle: semGoogle,
    cancelarGoogle: async () => undefined,
    entrarAdm: async (email, senha) => {
      const ok = email.trim().toLowerCase() === ACESSO_ADM.email.toLowerCase() && senha === ACESSO_ADM.senha;
      if (ok) localStorage.setItem(CHAVE_ADM, '1');
      return ok;
    },
    entrarEquipe: async (login, senha) => {
      const m = await usuarios.entrar(login, senha);
      localStorage.setItem(CHAVE_EQUIPE, m.id);
      return m;
    },
    entrarCliente: async (email, senha) => {
      const c = await contas.entrar(email, senha);
      localStorage.setItem(CHAVE_CLIENTE, c.id);
      return c;
    },
    criarConta: async (dados) => {
      const c = await contas.criar(dados);
      localStorage.setItem(CHAVE_CLIENTE, c.id);
      return c;
    },
    esqueciASenha: async () => undefined,
    criarSenha: async () => ({ papel: null }),
    sair: async (tipo) => {
      localStorage.removeItem(tipo === 'adm' ? CHAVE_ADM : tipo === 'equipe' ? CHAVE_EQUIPE : CHAVE_CLIENTE);
    },
  };
}
