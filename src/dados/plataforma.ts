/**
 * Vários buffets, F4: o que a aba "Outros buffets" pede ao servidor (`/api/plataforma/*`, só para a administradora da
 * plataforma, conferido lá). A área e a vaga da aba vão junto, como em todo pedido das telas.
 */
import { marcarDentroDeOutroBuffet } from '@/autenticacao/aba';
import type { BuffetDaPlataforma } from '@/autenticacao/acesso';
import { enderecoDaApi } from './base-da-api';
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

/** Um administrador do buffet na ficha (o e-mail de verdade). */
export interface AdministradorDaFicha {
  id: string;
  nome: string;
  email: string;
  ativo: boolean;
  /** Quando a conta foi criada (ISO). */
  criadoEm?: string;
}

/** A ficha do buffet (pedido da dona de 28/10/2026): o cadastro do buffet e dos administradores dele. */
export interface FichaDoBuffet extends BuffetDaLista {
  /** Quando o buffet foi criado (ISO). */
  criadoEm?: string;
  /** Suspenso: desde quando (ISO). */
  suspensoEm?: string;
  administradores: AdministradorDaFicha[];
}

const buscarPadrao: Buscar = (endereco, opcoes) => globalThis.fetch(endereco, opcoes);

async function pedir(buscar: Buscar, endereco: string, corpo?: unknown, metodo: 'POST' | 'PATCH' = 'POST'): Promise<Record<string, unknown>> {
  let resposta: Response;
  try {
    resposta = await buscar(
      endereco,
      corpo === undefined
        ? { headers: cabecalhosDaTela() }
        : { method: metodo, headers: { 'Content-Type': 'application/json', ...cabecalhosDaTela() }, body: JSON.stringify(corpo) },
    );
  } catch {
    throw new Error('Sem conexão com o sistema.');
  }
  const lido = (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resposta.ok) throw new ErroDeAcesso(typeof lido.erro === 'string' ? lido.erro : `O sistema não respondeu (${resposta.status}).`);
  return lido;
}

const lerFicha = (r: Record<string, unknown>) => ({ ficha: r.ficha as FichaDoBuffet, dominio: typeof r.dominio === 'string' ? r.dominio : null });

export function criarPlataforma(base = enderecoDaApi('/plataforma'), buscar: Buscar = buscarPadrao) {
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
    // a ficha do buffet: cada mudança devolve a ficha atualizada
    async ficha(id: string): Promise<{ ficha: FichaDoBuffet; dominio: string | null }> {
      return lerFicha(await pedir(buscar, `${base}/buffets/${encodeURIComponent(id)}`));
    },
    async renomear(id: string, nome: string) {
      return lerFicha(await pedir(buscar, `${base}/buffets/${encodeURIComponent(id)}`, { nome }, 'PATCH'));
    },
    async salvarAdministrador(id: string, usuario: string, dados: { nome: string; email: string }) {
      return lerFicha(await pedir(buscar, `${base}/buffets/${encodeURIComponent(id)}/administradores/${encodeURIComponent(usuario)}`, dados, 'PATCH'));
    },
    async redefinirSenha(id: string, usuario: string, senha: string) {
      return lerFicha(await pedir(buscar, `${base}/buffets/${encodeURIComponent(id)}/administradores/${encodeURIComponent(usuario)}/senha`, { senha }));
    },
    /** O link por e-mail para o administrador criar a própria senha (29/10/2026). */
    async enviarLinkDeSenha(id: string, usuario: string) {
      return lerFicha(await pedir(buscar, `${base}/buffets/${encodeURIComponent(id)}/administradores/${encodeURIComponent(usuario)}/link`, {}));
    },
    async ativarAdministrador(id: string, usuario: string, ativo: boolean) {
      return lerFicha(await pedir(buscar, `${base}/buffets/${encodeURIComponent(id)}/administradores/${encodeURIComponent(usuario)}/ativo`, { ativo }));
    },
    async adicionarAdministrador(id: string, dados: { nome: string; email: string; senha: string }) {
      return lerFicha(await pedir(buscar, `${base}/buffets/${encodeURIComponent(id)}/administradores`, dados));
    },
    /**
     * Esta aba entra no buffet (o servidor guarda no cookie da vaga desta aba). `endereco`: onde o ADM do buffet abre
     * (`/<nome>/adm/pedidos` pelo endereço com barra; `/adm/pedidos` pelo subdomínio), dito pelo servidor.
     */
    async entrar(id: string): Promise<{ buffet: BuffetDaPlataforma; endereco: string }> {
      const r = await pedir(buscar, `${base}/buffets/${encodeURIComponent(id)}/entrar`, {});
      marcarDentroDeOutroBuffet(true);
      return { buffet: r.buffet as BuffetDaPlataforma, endereco: String(r.endereco ?? '') };
    },
    /** Esta aba volta ao Regra 3. `voltar`: a página de "Outros buffets" do Regra 3, dita pelo servidor. */
    async sair(): Promise<{ saiu: boolean; voltar: string }> {
      const r = await pedir(buscar, `${base}/sair`, {});
      marcarDentroDeOutroBuffet(false);
      return { saiu: r.saiu === true, voltar: String(r.voltar ?? '') };
    },
  };
}

export type Plataforma = ReturnType<typeof criarPlataforma>;
