/**
 * "Nossos modelos" (desenho de 09/11/2026): o que a aba pede ao servidor (`/api/nossos-modelos*`, só o administrador do
 * buffet do endereço, conferido lá). Os produtos entram e saem pelas mesmas rotas do botão "Produtos Festa salva"
 * (`criarProdutosFestasalva`: o produto sempre com a receita); as receitas sozinhas e a marca do Natal têm rota própria.
 */
import { enderecoDaApi } from './base-da-api';
import { pedir } from './plataforma';
import { criarProdutosFestasalva } from './produtos-festasalva';
import type { Buscar } from './remotos';
import type { ProdutoParaVer, ReceitaParaVer } from '@/dominio/modelos-para-ver';
import type { IconeDoEvento } from '@/dominio/eventos-dos-modelos';

export interface ProdutoDosModelos {
  id: string;
  nome: string;
  categoria: string;
  /** Do evento Natal (o Regra 3 decide). */
  natal: boolean;
  /** O buffet já tem: "Já está no seu buffet". */
  noBuffet: boolean;
}
export interface ReceitaDosModelos {
  id: string;
  titulo: string;
  categoria: string;
  noBuffet: boolean;
  /** Só no Regra 3: a receita é oferecida aos buffets (o ADM do Regra 3 escolhe). */
  oferecida?: boolean;
}
export interface NossosModelos {
  /** A tela no próprio Regra 3: só a marca do Natal, sem copiar. */
  regra3: boolean;
  produtos: ProdutoDosModelos[];
  receitas: ReceitaDosModelos[];
  /** Os eventos (11/11/2026), cada um com os ids dos produtos (só os da lista `produtos`). */
  eventos: EventoDosModelosNaTela[];
}

/** Um evento de Modelos festa salva como a tela recebe. */
export interface EventoDosModelosNaTela {
  id: string;
  nome: string;
  inicio?: string;
  fim?: string;
  descricao?: string;
  /** O ícone (11/11/2026); sem ele, o calendário. */
  icone?: IconeDoEvento;
  produtos: string[];
}
/** O que a tela manda ao criar ou mudar um evento (o servidor confere). */
export type DadosDoEventoNaTela = Pick<EventoDosModelosNaTela, 'nome' | 'inicio' | 'fim' | 'descricao' | 'icone'>;

const buscarPadrao: Buscar = (endereco, opcoes) => globalThis.fetch(endereco, opcoes);

/**
 * `gestao` (12/11/2026): a lista da Administração geral › Modelos festa salva, lida na biblioteca dos modelos (só a
 * administradora da plataforma); sem ele, a lista da loja (a loja Regra 3 também). As marcas (Oferecer, Eventos, Avisar)
 * vão pelas rotas de sempre, que gravam na biblioteca.
 */
export function criarNossosModelos(buscar: Buscar = buscarPadrao, { gestao = false }: { gestao?: boolean } = {}) {
  const base = () => enderecoDaApi('/nossos-modelos');
  const produtos = criarProdutosFestasalva(buscar);
  return {
    async listar(): Promise<NossosModelos> {
      const r = await pedir(buscar, gestao ? enderecoDaApi('/plataforma/biblioteca/modelos') : base());
      return {
        regra3: r.regra3 === true,
        produtos: (r.produtos as ProdutoDosModelos[]) ?? [],
        receitas: (r.receitas as ReceitaDosModelos[]) ?? [],
        eventos: Array.isArray(r.eventos) ? (r.eventos as EventoDosModelosNaTela[]) : [],
      };
    },
    /** Os eventos (só o ADM do Regra 3; o servidor confere). */
    async criarEvento(dados: DadosDoEventoNaTela): Promise<EventoDosModelosNaTela> {
      return (await pedir(buscar, `${base()}/eventos`, dados)).evento as EventoDosModelosNaTela;
    },
    async mudarEvento(id: string, dados: DadosDoEventoNaTela): Promise<EventoDosModelosNaTela> {
      return (await pedir(buscar, `${base()}/eventos/${encodeURIComponent(id)}`, dados)).evento as EventoDosModelosNaTela;
    },
    async excluirEvento(id: string): Promise<void> {
      await pedir(buscar, `${base()}/eventos/${encodeURIComponent(id)}/excluir`, {});
    },
    /** Põe (`dentro`) ou tira produtos do evento. */
    async itensDoEvento(id: string, ids: string[], dentro: boolean): Promise<void> {
      await pedir(buscar, `${base()}/eventos/${encodeURIComponent(id)}/itens`, { ids, dentro });
    },
    /** Os produtos com as receitas (a mesma cópia do botão "Produtos Festa salva"). */
    copiarProdutos: (ids: string[]) => produtos.importar(ids),
    /** Devolve os ids (no Regra 3) dos que ficaram por ter encomenda em aberto. */
    excluirProdutos: (ids: string[]) => produtos.excluir(ids),
    async copiarReceitas(ids: string[]): Promise<void> {
      await pedir(buscar, `${base()}/receitas/copiar`, { ids });
    },
    async oferecerReceita(id: string, oferecida: boolean): Promise<void> {
      await pedir(buscar, `${base()}/receitas/oferecer`, { id, oferecida });
    },
    /** "Oferecer todas" e "Tirar todas" (proposta 10e): várias de uma vez, numa gravação só. */
    async oferecerReceitas(ids: string[], oferecida: boolean): Promise<void> {
      await pedir(buscar, `${base()}/receitas/oferecer`, { ids, oferecida });
    },
    /** "Avisar os buffets" (só o Regra 3): devolve a quantos buffets o aviso foi (os que têm a cópia). */
    async avisar(item: 'produto' | 'receita', id: string, recado: string): Promise<number> {
      const r = await pedir(buscar, `${base()}/avisar`, { item, id, recado });
      return typeof r.buffets === 'number' ? r.buffets : 0;
    },
    /** O produto do Festa salva inteiro, só para ler (11/11/2026: abrir ao clicar o que a loja ainda não copiou). */
    async verProduto(id: string): Promise<ProdutoParaVer> {
      return (await pedir(buscar, `${base()}/produtos/${encodeURIComponent(id)}`)).produto as ProdutoParaVer;
    },
    /** A receita do Festa salva inteira, só para ler. */
    async verReceita(id: string): Promise<ReceitaParaVer> {
      return (await pedir(buscar, `${base()}/receitas/${encodeURIComponent(id)}`)).receita as ReceitaParaVer;
    },
    async marcarNatal(id: string, natal: boolean): Promise<void> {
      await pedir(buscar, `${base()}/natal`, { id, natal });
    },
  };
}
