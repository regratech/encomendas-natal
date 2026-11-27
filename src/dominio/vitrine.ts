/**
 * O que sai do servidor para quem não é o administrador (rodada de segurança de 14/10/2026): a loja e o cliente recebem
 * os produtos SEM custo, % de venda, peso da receita nem valor da embalagem. O preço de venda já vem pronto, calculado
 * no servidor pela mesma conta da tela do ADM (`custoDoProduto` + `precoDeVenda`), como um preço informado: a loja
 * mostra e cobra exatamente o mesmo valor de antes, sem receber de onde ele veio.
 */
import { custoDoProdutoNovo } from './cadastro-de-produto';
import { custoDoProduto, type TabelaDePrecos } from './custos';
import type { Cadastro } from './fichas';
import type { Pedido } from './pedidos';
import { precoDeVenda } from './precificacao';
import { disponibilidadeDe, fotosDaVitrine, pesosDe, videoDaVitrine, vendidoPorPeso, type Embalagem, type Midia, type Produto, type Receita } from './produtos';

/** Os insumos e os preparos prontos: o custo das receitas dos produtos cadastrados à mão sai deles. */
export type EstoqueDoCusto = Pick<Cadastro, 'insumos' | 'preparos'>;

/**
 * O produto completo com o custo em uso: o da receita, quando ela já tem os preços; senão, o da planilha. O produto
 * cadastrado à mão tira o custo da receita ligada (precisa de `estoque`; sem ele, fica o custo guardado, 0).
 */
export function comCustoEmUso(p: Produto, receitas: readonly Receita[], precos: TabelaDePrecos, estoque?: EstoqueDoCusto): Produto {
  if (p.criadoNoAdm) return estoque ? { ...p, custo: custoDoProdutoNovo(p, { ...estoque, receitas }) } : p;
  return { ...p, custo: custoDoProduto(p, receitas.find((r) => r.id === p.receitaId), precos) };
}

/** O preço de venda de uma unidade, como o ADM e a loja calculavam (ou `null`, sem preço). */
export function precoDaVitrine(p: Produto, receitas: readonly Receita[], precos: TabelaDePrecos, embalagens: readonly Embalagem[], estoque?: EstoqueDoCusto): number | null {
  return precoDeVenda(comCustoEmUso(p, receitas, precos, estoque), embalagens.find((e) => e.id === p.embalagemId));
}

/** A foto ou o vídeo como a loja recebe: o id, o tipo e a versão pequena (nunca o arquivo). */
const midiaDaVitrine = (m: Midia): Midia => ({ id: m.id, tipo: m.tipo, ...(m.miniatura && { miniatura: m.miniatura }) });

/**
 * O produto como a loja recebe: o que o cliente vê e o preço pronto; os números da planilha ficam zerados. Das fotos e
 * dos vídeos, só o que a vitrine mostra (26/10/2026): as 4 primeiras fotos e um vídeo (o link ou o primeiro arquivo).
 */
export function produtoDaVitrine(p: Produto, receitas: readonly Receita[], precos: TabelaDePrecos, embalagens: readonly Embalagem[], estoque?: EstoqueDoCusto): Produto {
  const preco = precoDaVitrine(p, receitas, precos, embalagens, estoque);
  const fotos = fotosDaVitrine(p).map(midiaDaVitrine);
  const video = videoDaVitrine(p);
  return {
    id: p.id,
    nome: p.nome,
    categoria: p.categoria,
    ...(p.descricao !== undefined && { descricao: p.descricao }),
    ...(fotos.length > 0 && { fotos }),
    ...(video?.tipo === 'arquivo' && { videos: [midiaDaVitrine(video.midia)] }),
    ...(video?.tipo === 'link' && { videoExterno: { ...video.video } }),
    ...(p.pesoOuQuantidade !== undefined && { pesoOuQuantidade: p.pesoOuQuantidade }),
    ...(p.servePessoas !== undefined && { servePessoas: p.servePessoas }),
    ...(p.unidadeDeVenda !== undefined && { unidadeDeVenda: p.unidadeDeVenda }),
    // a venda por peso (26/11/2026): os pesos à venda; o preço (o do kg digitado) já vem em `precoInformado`
    ...(vendidoPorPeso(p) && { vendaPorPeso: { pesos: pesosDe(p) } }),
    unidade: p.unidade,
    porPax: 0,
    pesoUnitario: 0,
    pesoReceita: 0,
    custo: 0,
    percentualVenda: 0,
    embalagemId: p.embalagemId,
    disponibilidade: disponibilidadeDe(p),
    modoDePreco: 'informado',
    ...(preco !== null && { precoInformado: preco }),
  };
}

/** A embalagem como a loja recebe: o nome e o tamanho (que o cliente lê no produto); nada de valor, fornecedor ou imagem. */
export function embalagemDaVitrine(e: Embalagem): Embalagem {
  return { id: e.id, nome: e.nome, custo: 0, ...(e.tamanho?.trim() && { tamanho: e.tamanho.trim() }) };
}

/**
 * O pedido para quem só tem o link (`/acompanhar/:id`) ou não é o dono: o número, as situações, como e quando sai e o
 * primeiro nome do cliente. Nada de itens, valores, contatos, endereço ou comprovante.
 */
export function pedidoPublico(p: Pedido): Pedido {
  const primeiroNome = (p.dados?.nomeCompleto ?? '').trim().split(/\s+/)[0] ?? '';
  return {
    id: p.id,
    numero: p.numero,
    contaId: '',
    criadoEm: p.criadoEm,
    itens: [],
    subtotal: 0,
    total: 0,
    formaDePagamento: p.formaDePagamento,
    situacaoDoPagamento: p.situacaoDoPagamento,
    situacaoDaEntrega: p.situacaoDaEntrega,
    dados: { nomeCompleto: primeiroNome, email: '', whatsapp: '' },
    ...(p.entrega && { entrega: { tipo: p.entrega.tipo, ...(p.entrega.data && { data: p.entrega.data }), ...(p.entrega.horario && { horario: p.entrega.horario }) } }),
    ...(p.cancelamento && { cancelamento: { em: p.cancelamento.em } }),
    ...(p.excluidoEm && { excluidoEm: p.excluidoEm }),
  };
}
