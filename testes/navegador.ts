/**
 * Um "navegador" de teste para o app do servidor em memória: guarda os cookies que o servidor manda (como o navegador
 * de verdade) e os devolve nos pedidos seguintes. Cada chamada de `navegador(app)` é um aparelho diferente.
 */
import type { Buscar } from '@/dados/remotos';
import { ACESSO_ADM_DE_TESTE as ACESSO_ADM } from '@/autenticacao/acesso-local';

interface AppDeTeste {
  request(endereco: string, opcoes?: RequestInit): Response | Promise<Response>;
}

export function navegador(app: AppDeTeste) {
  const cookies = new Map<string, string>();
  const buscar: Buscar = async (endereco, opcoes = {}) => {
    const cabecalhos = new Headers(opcoes.headers);
    if (cookies.size) cabecalhos.set('Cookie', [...cookies].map(([nome, valor]) => `${nome}=${valor}`).join('; '));
    const resposta = await app.request(endereco, { ...opcoes, headers: cabecalhos });
    for (const linha of resposta.headers.getSetCookie()) {
      const [par] = linha.split(';');
      const igual = par.indexOf('=');
      const nome = par.slice(0, igual).trim();
      const valor = par.slice(igual + 1).trim();
      if (!valor || /max-age=0\b/i.test(linha)) cookies.delete(nome);
      else cookies.set(nome, valor);
    }
    return resposta;
  };
  const postar = (endereco: string, corpo: unknown) => buscar(endereco, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  /** Chama um método dos repositórios e devolve a resposta inteira (para conferir o código). */
  const chamar = (grupo: string, metodo: string, ...args: unknown[]) => postar('/api/repositorio', { grupo, metodo, args });
  return {
    buscar,
    postar,
    chamar,
    cookies,
    entrarComoAdm: () => postar('/api/sessao/adm', { email: ACESSO_ADM.email, senha: ACESSO_ADM.senha }),
    entrarDaEquipe: (login: string, senha: string) => postar('/api/sessao/equipe', { login, senha }),
    entrarComoCliente: (email: string, senha: string) => postar('/api/sessao/cliente', { email, senha }),
    criarConta: (dados: { nome: string; sobrenome: string; email: string; senha: string }) => postar('/api/sessao/cliente/nova', dados),
    sair: (tipo?: string) => postar('/api/sessao/sair', tipo ? { tipo } : {}),
  };
}

/** O resultado de uma chamada que deu certo. */
export async function resultado<T = unknown>(resposta: Response | Promise<Response>): Promise<T> {
  const r = await resposta;
  const corpo = (await r.json()) as { resultado?: T; erro?: string };
  if (!r.ok) throw new Error(`${r.status}: ${corpo.erro}`);
  return corpo.resultado as T;
}

/**
 * O `fetch` das telas do administrador: entra uma vez (na primeira chamada) e depois manda o cookie em todas. Os testes
 * das regras dos repositórios pela API usam este; quem pode o quê está em `server/acessos.test.ts`.
 */
export function buscarComoAdm(app: AppDeTeste): Buscar {
  const n = navegador(app);
  let entrou: Promise<unknown> | undefined;
  return async (endereco, opcoes) => {
    entrou ??= n.entrarComoAdm();
    await entrou;
    return n.buscar(endereco, opcoes);
  };
}
