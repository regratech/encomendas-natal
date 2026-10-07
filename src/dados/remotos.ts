import { ErroDeAcesso, ErroForaDeVenda, type Repositorios } from './repositorios';

export type Buscar = (endereco: string, opcoes?: RequestInit) => Promise<Response>;

const SEM_CONEXAO = 'Sem conexão com o sistema. Confira se o computador da loja está ligado e na mesma rede.';
const buscarPadrao: Buscar = (endereco, opcoes) => globalThis.fetch(endereco, opcoes);

/**
 * Lê a resposta da API. Os erros das regras voltam com o mesmo tipo e a mesma mensagem: produto fora de venda como
 * `ErroForaDeVenda`; um erro de acesso (ex.: "E-mail ou senha incorretos.") como `ErroDeAcesso`.
 */
async function lerResposta(resposta: Response): Promise<Record<string, unknown>> {
  const corpo = (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
  if (resposta.ok) return corpo;
  if (corpo.foraDeVenda) throw new ErroForaDeVenda();
  const mensagem = typeof corpo.erro === 'string' ? corpo.erro : `O sistema não respondeu (${resposta.status}).`;
  throw corpo.acesso ? new ErroDeAcesso(mensagem) : new Error(mensagem);
}

async function pedir(buscar: Buscar, endereco: string, corpo?: unknown) {
  let resposta: Response;
  try {
    resposta = await buscar(
      endereco,
      corpo === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) },
    );
  } catch {
    throw new Error(SEM_CONEXAO);
  }
  return lerResposta(resposta);
}

/**
 * Os mesmos repositórios, mas guardados no servidor local (todos os navegadores e o celular veem os mesmos dados).
 * Qualquer `grupo.metodo(...)` vira `POST {base}/repositorio` com `{ grupo, metodo, args }`: um método novo em
 * `Repositorios` funciona sem mudar nada aqui nem no servidor.
 */
export function criarRepositoriosRemotos(base = '/api', buscar: Buscar = buscarPadrao): Repositorios {
  const chamar = async (grupo: string, metodo: string, args: unknown[]) => {
    // JSON troca `undefined` por `null` dentro de listas: argumentos opcionais vazios do fim não vão
    const enviados = [...args];
    while (enviados.length && enviados[enviados.length - 1] === undefined) enviados.pop();
    const corpo = await pedir(buscar, `${base}/repositorio`, { grupo, metodo, args: enviados });
    return corpo.vazio ? undefined : corpo.resultado;
  };
  const grupos = new Map<string, Record<string, (...args: unknown[]) => Promise<unknown>>>();
  return new Proxy({} as Repositorios, {
    get(_alvo, grupo) {
      if (typeof grupo !== 'string' || grupo === 'then') return undefined; // não é uma promessa
      if (!grupos.has(grupo)) {
        const metodos = new Proxy({} as Record<string, (...args: unknown[]) => Promise<unknown>>, {
          get: (_m, metodo) =>
            typeof metodo !== 'string' || metodo === 'then' ? undefined : (...args: unknown[]) => chamar(grupo, metodo, args),
        });
        grupos.set(grupo, metodos);
      }
      return grupos.get(grupo);
    },
  });
}

/** Número que muda a cada gravação no servidor. */
export async function versaoDoServidor(base = '/api', buscar: Buscar = buscarPadrao): Promise<number> {
  const corpo = await pedir(buscar, `${base}/versao`);
  return Number(corpo.versao);
}

/** Envia os dados antigos de um navegador; o servidor só guarda as chaves que ainda não tem. Devolve as que entraram. */
export async function enviarDadosAntigos(dados: Record<string, string>, base = '/api', buscar: Buscar = buscarPadrao): Promise<string[]> {
  const corpo = await pedir(buscar, `${base}/migrar`, { dados });
  return Array.isArray(corpo.importadas) ? (corpo.importadas as string[]) : [];
}
