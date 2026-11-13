/**
 * A biblioteca dos modelos na tela (12/11/2026): a Administração geral › Modelos festa salva usa as telas de sempre
 * (Produtos, Receitas, Insumos, Embalagens) com os repositórios da biblioteca, que vão para a rota dela
 * (`/api/plataforma/biblioteca/repositorio`: só a administradora da plataforma, com o buffet forçado no servidor e a
 * lista fechada `METODOS_DA_BIBLIOTECA`). A prévia local e os testes de tela trocam por repositórios na memória.
 */
import { METODOS_DA_BIBLIOTECA } from '@/dominio/biblioteca';
import { ErroDeAcesso } from '@/dominio/erros';
import { baseDaApi } from './base-da-api';
import { pedir } from './plataforma';
import { criarRepositoriosRemotos, type Buscar } from './remotos';
import type { Repositorios } from './repositorios';

/** `/api/plataforma/biblioteca` (ou `/regra3/api/...`, pelo endereço desta aba). */
export const baseDaBiblioteca = () => `${baseDaApi()}/plataforma/biblioteca`;

/** O que as telas da biblioteca usam: os repositórios e o "Excluir" que os repositórios não têm (produto, embalagem). */
export interface DadosDaBiblioteca {
  repositorios: Repositorios;
  excluir(tipo: 'produto' | 'embalagem', id: string): Promise<void>;
}

const buscarPadrao: Buscar = (endereco, opcoes) => globalThis.fetch(endereco, opcoes);

export const MENSAGEM_FORA_DA_BIBLIOTECA = 'Isto não existe na biblioteca dos modelos.';

/**
 * Só os métodos da lista fechada vão ao servidor. As telas de sempre pedem também coisas de loja (a lista de compras, o
 * histórico do estoque): na biblioteca elas não existem, a leitura volta vazia e a gravação recusa, sem ir ao servidor
 * (que recusaria com 403 e faria a tela perguntar de novo quem entrou).
 */
export function soDaBiblioteca(repos: Repositorios): Repositorios {
  return new Proxy(repos, {
    get(alvo, grupo) {
      const metodos = (alvo as unknown as Record<string | symbol, unknown>)[grupo];
      if (typeof grupo !== 'string' || grupo === 'then' || !metodos) return metodos;
      return new Proxy(metodos as Record<string, unknown>, {
        get(lista, metodo) {
          if (typeof metodo !== 'string' || metodo === 'then') return undefined;
          if (METODOS_DA_BIBLIOTECA.includes(`${grupo}.${metodo}`)) return lista[metodo];
          return async () => {
            if (/^(listar|movimentacoes|faltas)$/.test(metodo)) return [];
            if (/^(obter|ligado)$/.test(metodo)) return undefined;
            throw new ErroDeAcesso(MENSAGEM_FORA_DA_BIBLIOTECA);
          };
        },
      });
    },
  });
}

function remotos(): DadosDaBiblioteca {
  return {
    repositorios: soDaBiblioteca(criarRepositoriosRemotos(baseDaBiblioteca())),
    excluir: async (tipo, id) => {
      await pedir(buscarPadrao, `${baseDaBiblioteca()}/excluir`, { tipo, id });
    },
  };
}

let fabrica: () => DadosDaBiblioteca = remotos;

/** Só a prévia local e os testes de tela: a biblioteca sem servidor (na memória). */
export function registrarBibliotecaLocal(nova: () => DadosDaBiblioteca) {
  fabrica = nova;
}

export const dadosDaBiblioteca = (): DadosDaBiblioteca => fabrica();
