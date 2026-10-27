/**
 * Vários buffets, F4: o que a aba "Outros buffets" pede ao servidor (`/api/plataforma/*`, só para a administradora da
 * plataforma, conferido lá). A área e a vaga da aba vão junto, como em todo pedido das telas.
 */
import { marcarDentroDeOutroBuffet } from '@/autenticacao/aba';
import { cabecalhosDaTela, type Buscar } from './remotos';
import { ErroDeAcesso } from './repositorios';

// padrão-dos-textos: manter (o valor guardado no banco, sem acento)
export type SituacaoDoBuffet = 'ativo' | 'suspenso' | 'em exclusao';

export interface BuffetDaLista {
  id: string;
  nome: string;
  situacao: SituacaoDoBuffet;
  subdominios: string[];
  /** Em exclusão: quando os dados serão apagados (ISO). */
  apagarEm?: string;
  /** O Regra 3: não pode ser suspenso nem excluído (nem é preciso entrar nele). */
  protegido?: boolean;
}

export interface ProdutoParaCopiar {
  id: string;
  nome: string;
  categoria: string;
  midias: number;
}

export interface NovoBuffet {
  nome: string;
  subdominio: string;
  administrador: { nome: string; email: string; senha: string };
  /** Vazio: começa sem produtos. */
  produtos: string[];
}

export type MudancaDeSituacao = 'suspender' | 'reativar' | 'excluir' | 'desfazer-exclusao';

const buscarPadrao: Buscar = (endereco, opcoes) => globalThis.fetch(endereco, opcoes);

async function pedir(buscar: Buscar, endereco: string, corpo?: unknown): Promise<Record<string, unknown>> {
  let resposta: Response;
  try {
    resposta = await buscar(
      endereco,
      corpo === undefined
        ? { headers: cabecalhosDaTela() }
        : { method: 'POST', headers: { 'Content-Type': 'application/json', ...cabecalhosDaTela() }, body: JSON.stringify(corpo) },
    );
  } catch {
    throw new Error('Sem conexão com o sistema.');
  }
  const lido = (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resposta.ok) throw new ErroDeAcesso(typeof lido.erro === 'string' ? lido.erro : `O sistema não respondeu (${resposta.status}).`);
  return lido;
}

export function criarPlataforma(base = '/api/plataforma', buscar: Buscar = buscarPadrao) {
  return {
    async listar(): Promise<{ buffets: BuffetDaLista[]; dominio: string | null }> {
      const r = await pedir(buscar, `${base}/buffets`);
      return { buffets: (r.buffets as BuffetDaLista[]) ?? [], dominio: typeof r.dominio === 'string' ? r.dominio : null };
    },
    async conferirSubdominio(nome: string): Promise<{ disponivel: boolean; erro?: string }> {
      const r = await pedir(buscar, `${base}/subdominio?nome=${encodeURIComponent(nome)}`);
      return { disponivel: r.disponivel === true, ...(typeof r.erro === 'string' && { erro: r.erro }) };
    },
    async produtosDoRegra3(): Promise<ProdutoParaCopiar[]> {
      return ((await pedir(buscar, `${base}/produtos-do-regra-3`)).produtos as ProdutoParaCopiar[]) ?? [];
    },
    async criar(novo: NovoBuffet): Promise<BuffetDaLista> {
      return (await pedir(buscar, `${base}/buffets`, novo)).buffet as BuffetDaLista;
    },
    async mudar(id: string, mudanca: MudancaDeSituacao, confirmacao?: string): Promise<BuffetDaLista> {
      return (await pedir(buscar, `${base}/buffets/${encodeURIComponent(id)}/${mudanca}`, confirmacao === undefined ? {} : { confirmacao })).buffet as BuffetDaLista;
    },
    /** Esta aba entra no buffet (o servidor guarda no cookie da vaga desta aba). */
    async entrar(id: string): Promise<void> {
      await pedir(buscar, `${base}/buffets/${encodeURIComponent(id)}/entrar`, {});
      marcarDentroDeOutroBuffet(true);
    },
    /** Esta aba volta ao Regra 3. */
    async voltar(): Promise<void> {
      await pedir(buscar, `${base}/sair`, {});
      marcarDentroDeOutroBuffet(false);
    },
  };
}

export type Plataforma = ReturnType<typeof criarPlataforma>;
