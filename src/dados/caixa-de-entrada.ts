/**
 * A caixa de entrada do ADM (09/11/2026): o que o sino e a página pedem ao servidor (`/api/caixa-de-entrada*`, só o
 * administrador do buffet; `/api/plataforma/avisos`, só a administradora da plataforma no Regra 3; a central de avisos,
 * `/api/plataforma/novidades`, `/destinatarios` e `/compartilhar`, só o administrador do Regra 3; conferido lá).
 */
import type { AvisoDaPlataforma, CaixaDeEntrada } from '@/dominio/caixa-de-entrada';
import type { Compartilhamento, NovidadeDoRegra3, OrigemDaNovidade } from '@/dominio/novidades-do-regra3';
import type { NovidadeDoSistema } from '@/dominio/novidades-do-sistema';
import { enderecoDaApi } from './base-da-api';
import { pedir } from './plataforma';
import { subirArquivos, type Buscar } from './remotos';
import { comAbaNoEndereco } from '@/autenticacao/aba';
import type { AnexoPedido } from '@/dominio/anexos-do-aviso';

const buscarPadrao: Buscar = (endereco, opcoes) => globalThis.fetch(endereco, opcoes);
const lista = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** Um aviso enviado como o Regra 3 vê: com os nomes dos buffets de destino (sem a lista: todos). */
export type AvisoEnviado = AvisoDaPlataforma & { destinatarios?: string[] };
/** Um buffet da janela "Compartilhar"; `temCopia`: já tem o item (vem marcado); `jaRecebeu`: já recebeu isto (proposta 10a). */
export interface Destinatario {
  id: string;
  nome: string;
  temCopia?: boolean;
  jaRecebeu?: boolean;
}
export interface NovidadesDoRegra3 {
  entradas: NovidadeDoRegra3[];
  sistema: (NovidadeDoSistema & { compartilhado?: Compartilhamento })[];
}
/** O que se compartilha (a entrada, a novidade do sistema ou o item de Nossos modelos). */
export type OrigemDoCompartilhar = OrigemDaNovidade | { tipo: 'modelo'; item: 'produto' | 'receita'; id: string };
/** Os destinatários: `'todos'` ou os ids escolhidos. */
export type Para = 'todos' | string[];

export function criarCaixaDeEntrada(buscar: Buscar = buscarPadrao) {
  const base = () => enderecoDaApi('/caixa-de-entrada');
  return {
    async ler(): Promise<CaixaDeEntrada> {
      const r = await pedir(buscar, base());
      return {
        festaSalva: lista(r.festaSalva),
        meuBuffet: lista(r.meuBuffet),
        naoLidas: typeof r.naoLidas === 'number' ? r.naoLidas : 0,
        ...(r.regra3 === true && { regra3: true }),
      };
    },
    /**
     * `aoSair` (10/11/2026): a aba está fechando ou indo para o fundo; o pedido vai com `keepalive`, para o navegador
     * terminar de mandar mesmo depois de a página fechar (com os mesmos cabeçalhos da tela, que o `sendBeacon` não leva).
     */
    async marcarComoLidas(ids: string[], opcoes: { aoSair?: boolean } = {}): Promise<void> {
      const comKeepalive: Buscar = (endereco, o) => buscar(endereco, { ...o, keepalive: true });
      await pedir(opcoes.aoSair ? comKeepalive : buscar, `${base()}/lidas`, { ids });
    },
    async marcarTodas(): Promise<void> {
      await pedir(buscar, `${base()}/lidas`, { todas: true });
    },
    /** "Atualizar com a versão do Festa salva": troca a cópia do buffet pelo item do aviso (o servidor confere). */
    async atualizarModelo(id: string): Promise<void> {
      await pedir(buscar, `${base()}/atualizar`, { id });
    },
    /** "Copiar para o meu buffet" no aviso com um produto ou uma receita (o servidor confere). */
    async copiarModelo(id: string): Promise<void> {
      await pedir(buscar, `${base()}/copiar`, { id });
    },
    /** A aba "Novidades do Regra 3" (só o administrador do Regra 3). */
    async novidades(): Promise<NovidadesDoRegra3> {
      const r = await pedir(buscar, enderecoDaApi('/plataforma/novidades'));
      return { entradas: lista(r.entradas), sistema: lista(r.sistema) };
    },
    /** "Excluir" uma novidade do sistema da lista (11/11/2026). */
    async excluirNovidade(id: string): Promise<void> {
      await pedir(buscar, enderecoDaApi('/plataforma/novidades/excluir'), { id });
    },
    /**
     * Os buffets da janela "Compartilhar"; com a origem, os que já receberam vêm com `jaRecebeu`; com o item de Nossos
     * modelos, os que têm a cópia vêm com `temCopia`.
     */
    async destinatarios(origem?: OrigemDoCompartilhar): Promise<Destinatario[]> {
      const busca = !origem
        ? ''
        : origem.tipo === 'modelo'
          ? `?item=${encodeURIComponent(origem.item)}&id=${encodeURIComponent(origem.id)}`
          : `?origem=${origem.tipo}&id=${encodeURIComponent(origem.id)}`;
      return lista((await pedir(buscar, enderecoDaApi(`/plataforma/destinatarios${busca}`))).buffets);
    },
    /** "Compartilhar": devolve a quantos buffets foi. */
    async compartilhar(pedido: { origem: OrigemDoCompartilhar; para: Para; titulo: string; texto: string; anexos?: AnexoPedido[] }): Promise<number> {
      const { anexos, ...resto } = pedido;
      const r = await pedir(buscar, enderecoDaApi('/plataforma/compartilhar'), { ...resto, ...(await comAnexosEnviados(anexos, buscar)) });
      return typeof r.buffets === 'number' ? r.buffets : 0;
    },
    /** Os avisos que o Regra 3 já mandou (só a administradora da plataforma). */
    async avisosEnviados(): Promise<AvisoEnviado[]> {
      return lista((await pedir(buscar, enderecoDaApi('/plataforma/avisos'))).avisos);
    },
    /** O "Novo aviso": sem `para` (ou `'todos'`), para todos os buffets. */
    async enviarAviso(titulo: string, texto: string, para: Para = 'todos', anexos: AnexoPedido[] = []): Promise<AvisoDaPlataforma> {
      return (await pedir(buscar, enderecoDaApi('/plataforma/avisos'), { titulo, texto, ...(para !== 'todos' && { para }), ...(await comAnexosEnviados(anexos, buscar)) }))
        .aviso as AvisoDaPlataforma;
    },
  };
}

/** Os anexos com os arquivos já enviados (as data URLs viram `envio:<id>`); sem anexos, nada vai (o pedido de antes). */
async function comAnexosEnviados(anexos: AnexoPedido[] | undefined, buscar: Buscar): Promise<{ anexos?: AnexoPedido[] }> {
  if (!anexos?.length) return {};
  return { anexos: (await subirArquivos(anexos, buscar)) as AnexoPedido[] };
}

/** O endereço de um anexo (foto, vídeo ou PDF) de um aviso, como o navegador pede (com a vaga da aba, se for preciso). */
export const enderecoDoAnexo = (avisoId: string, anexoId: string) =>
  comAbaNoEndereco(enderecoDaApi(`/caixa-de-entrada/anexos/${encodeURIComponent(avisoId)}/${encodeURIComponent(anexoId)}`));

export type ClienteDaCaixa = ReturnType<typeof criarCaixaDeEntrada>;
