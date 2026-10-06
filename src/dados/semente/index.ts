import type { Embalagem, Produto, Receita } from '@/dominio/produtos';
import produtos from './produtos.json';
import receitas from './receitas.json';

export { ACESSO_ADM } from './acesso-adm';

export const PRODUTOS_DA_PLANILHA = produtos as Produto[];
export const RECEITAS = receitas as unknown as Receita[];
export const EMBALAGEM_DA_PLANILHA: Embalagem = {
  id: 'embalagem-da-planilha',
  nome: 'Embalagem da planilha',
  custo: 10,
  unidade: 'unidade',
};
// PAX base da planilha (D.pax).
export const PAX_BASE_DA_PLANILHA = 10;
