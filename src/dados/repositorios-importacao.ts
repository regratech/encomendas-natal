/**
 * A importação da planilha padrão (pedido da dona de 26/10/2026): um método por aba, que roda a prévia DE NOVO sobre os
 * dados de agora (o servidor nunca confia na prévia da tela) e grava tudo de uma vez, numa gravação por chave. Só o
 * administrador (`server/politica.ts`). Linhas com erro ficam de fora e voltam no resumo; o resto entra. Rodar de novo
 * com a mesma planilha não muda nada: o que já está igual fica em "Sem mudança".
 */
import { chaveDoInsumo, precoPorUnidade, type Insumo } from '@/dominio/insumos';
import { ErroDeAcesso } from '@/dominio/erros';
import { aplicarMovimentacao, MENSAGEM_SEM_RESPONSAVEL, type Movimentacao } from '@/dominio/estoque';
import type { Cadastro } from '@/dominio/fichas';
import { resumoDaPrevia, type LinhaBruta, type Previa, type ResumoDaImportacao } from '@/dominio/importacao';
import { chavesDasMovimentacoes, movimentacaoDaContagem, previaDoEstoque } from '@/dominio/importacao-estoque';
import { insumosComAPrevia, previaDosInsumos } from '@/dominio/importacao-insumos';
import { previaDosProdutos, produtosComAPrevia } from '@/dominio/importacao-produtos';
import { previaDasReceitas, receitasComAPrevia } from '@/dominio/importacao-receitas';
import type { Produto, Receita } from '@/dominio/produtos';

export interface RepositoriosDeImportacao {
  importacao: {
    /** A aba Insumos: cria os novos e atualiza os que existem (só as células preenchidas). */
    aplicarInsumos(dados: { linhas: LinhaBruta[] }): Promise<ResumoDaImportacao>;
    /**
     * A aba Estoque: um ajuste por linha até a quantidade contada, com a chave do arquivo e da linha (`arquivo`, o
     * código do arquivo). O responsável é quem entrou (no servidor, o nome da sessão vale no lugar do enviado).
     */
    aplicarEstoque(dados: { arquivo: string; linhas: LinhaBruta[]; responsavel?: string }): Promise<ResumoDaImportacao>;
    /** As abas Receitas e Passo a passo: receitas novas (ou as novas de mesmo nome atualizadas). */
    aplicarReceitas(dados: { linhas: LinhaBruta[]; passos?: LinhaBruta[] }): Promise<ResumoDaImportacao>;
    /** A aba Produtos: os novos como o "Novo produto" e os que existem atualizados (nunca um segundo de mesmo nome). */
    aplicarProdutos(dados: { linhas: LinhaBruta[] }): Promise<ResumoDaImportacao>;
  };
}

export interface DependenciasDaImportacao {
  insumos(): Insumo[];
  cadastro(): Cadastro;
  receitas(): Receita[];
  produtos(): Produto[];
  /** As categorias da vitrine do buffet (04/11/2026), em que produtos e receitas da planilha são conferidos. */
  categorias(): string[];
  movimentacoes(): Movimentacao[];
  gravarInsumos(lista: Insumo[], alterados: { antes?: Insumo; depois: Insumo }[]): void;
  gravarMovimentacoes(lista: Movimentacao[]): void;
  gravarReceitas(lista: Receita[]): void;
  /** Grava os produtos que mudaram (conferidos pelas regras de sempre), numa gravação só. */
  gravarProdutos(alterados: Produto[]): void;
}

const linhasDe = (dados: unknown, campo = 'linhas'): unknown => (dados && typeof dados === 'object' ? (dados as Record<string, unknown>)[campo] : undefined);

/** Recusa a aba inteira (mais linhas que o limite, formato errado): nada é gravado. */
function exigirAba(previa: Previa) {
  if (previa.erro) throw new ErroDeAcesso(previa.erro);
}

export function criarRepositoriosDeImportacao(d: DependenciasDaImportacao): RepositoriosDeImportacao {
  return {
    importacao: {
      aplicarInsumos: async (dados) => {
        const insumos = d.insumos();
        const c = d.cadastro();
        const previa = previaDosInsumos(linhasDe(dados), { insumos, receitas: c.receitas, produtos: d.produtos() });
        exigirAba(previa);
        const { insumos: lista, alterados } = insumosComAPrevia(insumos, previa);
        if (alterados.length) d.gravarInsumos(lista, alterados.map((depois) => ({ antes: insumos.find((i) => i.id === depois.id), depois })));
        return resumoDaPrevia(previa);
      },
      aplicarEstoque: async (dados) => {
        const arquivo = typeof dados?.arquivo === 'string' ? dados.arquivo.trim().slice(0, 100) : '';
        if (!arquivo) throw new ErroDeAcesso('Planilha inválida.');
        const responsavel = typeof dados?.responsavel === 'string' ? dados.responsavel.trim() : '';
        let todas = d.movimentacoes();
        const lista = d.insumos();
        const previa = previaDoEstoque(linhasDe(dados), arquivo, { insumos: lista, chavesLancadas: chavesDasMovimentacoes(todas) });
        exigirAba(previa);
        const comPlano = previa.itens.filter((i) => i.plano);
        if (comPlano.length && !responsavel) throw new ErroDeAcesso(MENSAGEM_SEM_RESPONSAVEL);
        const agora = new Date().toISOString();
        const alterados = new Map<string, { antes: Insumo; depois: Insumo }>();
        for (const item of comPlano) {
          const indice = lista.findIndex((i) => i.id === item.plano!.insumoId);
          const insumo = lista[indice];
          try {
            const { movimentacao, saldo, repetida } = aplicarMovimentacao({ saldo: insumo.saldo, unidade: insumo.unidade, ultimaMovimentacaoEm: insumo.ultimaMovimentacaoEm }, todas, movimentacaoDaContagem(item.plano!, responsavel), {
              id: globalThis.crypto.randomUUID(),
              data: agora,
              custoUnitario: precoPorUnidade(insumo),
            });
            if (repetida) {
              Object.assign(item, { situacao: 'igual', plano: undefined });
              continue;
            }
            todas = [...todas, movimentacao];
            lista[indice] = { ...insumo, saldo, ultimaMovimentacaoEm: movimentacao.data };
            alterados.set(insumo.id, { antes: alterados.get(insumo.id)?.antes ?? insumo, depois: lista[indice] });
          } catch (erro) {
            Object.assign(item, { situacao: 'erro', plano: undefined, erros: [erro instanceof Error ? erro.message : String(erro)] });
          }
        }
        if (alterados.size) {
          d.gravarMovimentacoes(todas);
          d.gravarInsumos(lista, [...alterados.values()]);
        }
        return resumoDaPrevia(previa);
      },
      aplicarReceitas: async (dados) => {
        const c = d.cadastro();
        const previa = previaDasReceitas(linhasDe(dados), linhasDe(dados, 'passos') ?? [], c, d.categorias());
        exigirAba(previa);
        if (previa.itens.some((i) => i.plano)) d.gravarReceitas(receitasComAPrevia(c.receitas, previa));
        return resumoDaPrevia(previa);
      },
      aplicarProdutos: async (dados) => {
        const produtos = d.produtos();
        const previa = previaDosProdutos(linhasDe(dados), { produtos, receitas: d.receitas(), categorias: d.categorias() });
        exigirAba(previa);
        const { alterados } = produtosComAPrevia(produtos, previa);
        if (alterados.length) d.gravarProdutos(alterados);
        return resumoDaPrevia(previa);
      },
    },
  };
}

/** Os nomes antigos (renomeados pela importação) que saem dos alertas da lista de compras. */
export const nomesQueSairam = (alterados: { antes?: Insumo; depois: Insumo }[]) =>
  alterados.filter((a) => a.antes && chaveDoInsumo(a.antes.nome) !== chaveDoInsumo(a.depois.nome)).map((a) => chaveDoInsumo(a.antes!.nome));
