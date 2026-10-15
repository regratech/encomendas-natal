/**
 * Quem pode chamar o quê no servidor (rodada de segurança de 14/10/2026). O administrador chama qualquer método dos
 * repositórios. Para os outros, vale SÓ o que está nesta tabela; o que não está aqui é recusado (negado por padrão).
 *
 * As regras recebem os repositórios completos e devolvem o resultado já cortado para quem pediu. A identidade vem
 * SEMPRE da sessão do servidor (`QuemPede`), nunca dos argumentos: o id da conta que a tela manda é ignorado.
 *
 *   anônimo (todos)  produtos e embalagens da vitrine (sem custo), configuração e identidade visual (públicas) e o
 *                    andamento de um pedido pelo link (sem itens, valores ou contatos)
 *   cliente          a própria conta e os próprios pedidos; criar pedido (preços refeitos aqui) e enviar o comprovante
 *   entregador       só o painel e o "Marcar como Entregue" dele
 *   cozinha          só as comandas e as ações da cozinha (começar, concluir e cancelar a etapa; concluir a comanda;
 *                    escolher o responsável da etapa, entre as pessoas ativas da Equipe da Cozinha)
 *
 * O que entrou depois na tela do ADM (ver os usos, excluir ou desativar um insumo; desfazer, apagar ou limpar os
 * comprados da Lista de Compras; editar o total de um item da Lista de Compras, `compras.definirTotal`; registrar um
 * preparo pronto) não está na tabela: fica só com o administrador.
 * Os métodos de 16/10/2026 (`preparos.produzir` e `planosDeEvento.*`) estão na tabela SEM papel nenhum: só o
 * administrador, dito de propósito.
 */
import { MENSAGEM_PEDIDO_NAO_ENCONTRADO, comComprovante, montarItem, observacoesLimpas, totais, TAMANHO_MAXIMO_DO_COMPROVANTE, TIPOS_DO_COMPROVANTE, type ItemDoPedido, type NovoPedido, type Pedido } from '@/dominio/pedidos';
import { comCustoEmUso, embalagemDaVitrine, pedidoPublico, produtoDaVitrine } from '@/dominio/vitrine';
import { ErroDeAcesso, type Conta, type Repositorios } from '@/dados/repositorios';
import type { ContaDaEquipe } from '@/dominio/usuarios';

export type Papel = 'anonimo' | 'cliente' | 'entregador' | 'cozinha';

/** Quem fez o pedido, pelas sessões válidas do navegador. */
export interface QuemPede {
  adm: boolean;
  cliente?: Conta;
  membro?: ContaDaEquipe;
}

type Regra = (r: Repositorios, args: unknown[], quem: Required<QuemPede>) => Promise<unknown>;

/** A conta do cliente como as telas recebem: sem o resumo da senha. */
export const contaSemSenha = (c: Conta): Conta => ({ ...c, resumoDaSenha: '' });

const texto = (v: unknown) => (typeof v === 'string' ? v : '');

async function vitrine(r: Repositorios) {
  const [produtos, receitas, precos, embalagens] = await Promise.all([r.produtos.listar(), r.receitas.listar(), r.precos.obter(), r.embalagens.listar()]);
  return produtos.map((p) => produtoDaVitrine(p, receitas, precos, embalagens));
}

/**
 * O pedido que o cliente manda, refeito aqui: a conta é a da sessão; cada item tem o preço do catálogo de agora (a
 * mesma conta da sacola); o pedido nasce "A preparar", aguardando o pagamento (ou com o comprovante enviado, no PIX). O
 * que só o administrador muda (atribuição, cancelamento, lixeira…) não entra.
 */
async function pedidoDoCliente(r: Repositorios, novo: unknown, contaId: string): Promise<NovoPedido> {
  const n = (novo ?? {}) as Partial<NovoPedido>;
  if (!Array.isArray(n.itens) || n.itens.length === 0) throw new ErroDeAcesso('A Encomenda Precisa de pelo Menos um Produto.');
  const [produtos, receitas, precos, embalagens] = await Promise.all([r.produtos.listar(), r.receitas.listar(), r.precos.obter(), r.embalagens.listar()]);
  const itens = n.itens.map((i: Partial<ItemDoPedido>): ItemDoPedido => {
    const quantidade = Number(i?.quantidade);
    if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 10_000) throw new ErroDeAcesso('Quantidade Inválida.');
    const modo = i?.modo === 'pessoas' ? 'pessoas' : 'unidades';
    const produto = produtos.find((p) => p.id === i?.produtoId);
    // produto que não existe: segue como veio e `pedidos.criar` recusa como fora de venda
    if (!produto) return { produtoId: texto(i?.produtoId), nome: texto(i?.nome), modo, quantidade, precoAplicado: 0, valor: 0 };
    return montarItem(comCustoEmUso(produto, receitas, precos), embalagens.find((e) => e.id === produto.embalagemId), modo, quantidade);
  });
  const pix = n.formaDePagamento === 'pix';
  const comprovante = pix && n.comprovante?.conteudo ? n.comprovante : undefined;
  const observacoes = typeof n.observacoes === 'string' ? observacoesLimpas(n.observacoes) : undefined;
  return {
    contaId,
    itens,
    ...totais(itens),
    formaDePagamento: pix ? 'pix' : 'a-combinar',
    situacaoDoPagamento: comprovante ? 'Comprovante enviado' : 'Aguardando pagamento',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: texto(n.dados?.nomeCompleto), email: texto(n.dados?.email), whatsapp: texto(n.dados?.whatsapp) },
    ...(n.endereco && { endereco: n.endereco }),
    ...(n.entrega && { entrega: n.entrega }),
    ...(n.horarioParaReceber !== undefined && { horarioParaReceber: n.horarioParaReceber }),
    ...(n.responsavelPeloRecebimento !== undefined && { responsavelPeloRecebimento: n.responsavelPeloRecebimento }),
    ...(comprovante && { comprovante }),
    ...(observacoes && { observacoes }),
  };
}

/** O pedido do cliente: o dono vê inteiro; outra pessoa, só o andamento (como pelo link). */
const pedidoPara = (p: Pedido | undefined, contaId?: string) => (p ? (contaId && p.contaId === contaId ? p : pedidoPublico(p)) : undefined);

/** Os métodos da tela da cozinha, além das comandas. */
const daCozinha = (metodo: 'comandas' | 'comecarEtapa' | 'concluirEtapa' | 'cancelar' | 'concluirComanda' | 'atribuirEtapa'): Regra => (r, args) =>
  (r.tarefas[metodo] as (...a: unknown[]) => Promise<unknown>)(...args);

export const POLITICA: Record<string, Partial<Record<Papel, Regra>>> = {
  'produtos.listar': { anonimo: (r) => vitrine(r) },
  'embalagens.listar': { anonimo: async (r) => (await r.embalagens.listar()).map(embalagemDaVitrine) },
  // a loja pergunta as receitas e os preços para refazer o custo: fora do ADM, nada sai (o preço já vem pronto)
  'receitas.listar': { anonimo: async () => [] },
  'precos.obter': { anonimo: async () => ({}) },
  'configuracao.obter': { anonimo: (r) => r.configuracao.obter() },
  'identidade.obter': { anonimo: (r) => r.identidade.obter() },
  'pedidos.obter': {
    anonimo: async (r, [id]) => pedidoPara(await r.pedidos.obter(texto(id))),
    cliente: async (r, [id], q) => pedidoPara(await r.pedidos.obter(texto(id)), q.cliente.id),
  },
  'pedidos.daConta': { cliente: (r, _args, q) => r.pedidos.daConta(q.cliente.id) },
  'pedidos.criar': { cliente: async (r, [novo], q) => r.pedidos.criar(await pedidoDoCliente(r, novo, q.cliente.id)) },
  // o cliente só envia o comprovante do próprio pedido: o resto do que a tela manda é ignorado
  'pedidos.salvar': {
    cliente: async (r, [enviado], q) => {
      const e = (enviado ?? {}) as Partial<Pedido>;
      const atual = await r.pedidos.obter(texto(e.id));
      if (!atual || atual.contaId !== q.cliente.id) throw new ErroDeAcesso(MENSAGEM_PEDIDO_NAO_ENCONTRADO);
      const c = e.comprovante;
      const tipo = texto(c?.tipo);
      const conteudo = texto(c?.conteudo);
      const valido = TIPOS_DO_COMPROVANTE.includes(tipo) && conteudo.startsWith(`data:${tipo};base64,`) && conteudo.length <= (TAMANHO_MAXIMO_DO_COMPROVANTE * 4) / 3 + 200;
      if (!valido) throw new ErroDeAcesso('Comprovante Inválido.');
      let novo: Pedido;
      try {
        novo = comComprovante(atual, { nomeDoArquivo: texto(c?.nomeDoArquivo).slice(0, 200), tipo, conteudo, enviadoEm: new Date().toISOString() });
      } catch (erro) {
        throw new ErroDeAcesso(erro instanceof Error ? erro.message : String(erro));
      }
      await r.pedidos.salvar(novo);
    },
  },
  'contas.obter': { cliente: async (r, [id], q) => (id === q.cliente.id ? contaSemSenha(q.cliente) : undefined) },
  // a própria conta: nome e dados de entrega; o e-mail e a senha continuam os guardados
  'contas.salvar': {
    cliente: async (r, [enviada], q) => {
      const e = (enviada ?? {}) as Partial<Conta>;
      const guardada = (await r.contas.obter(q.cliente.id)) ?? q.cliente;
      await r.contas.salvar({
        ...guardada,
        ...(typeof e.nome === 'string' && { nome: e.nome }),
        ...(typeof e.sobrenome === 'string' && { sobrenome: e.sobrenome }),
        ...(e.dados && { dados: { nomeCompleto: texto(e.dados.nomeCompleto), email: texto(e.dados.email), whatsapp: texto(e.dados.whatsapp) } }),
        ...(e.endereco && { endereco: e.endereco }),
      });
    },
  },
  // o entregador: a conta é a da sessão; o id que a tela manda não vale
  'entregador.painel': { entregador: (r, _args, q) => r.entregador.painel(q.membro.id) },
  'entregador.marcarComoEntregue': { entregador: (r, [, pedidoId], q) => r.entregador.marcarComoEntregue(q.membro.id, texto(pedidoId)) },
  'tarefas.comandas': { cozinha: daCozinha('comandas') },
  'tarefas.comecarEtapa': { cozinha: daCozinha('comecarEtapa') },
  'tarefas.concluirEtapa': { cozinha: daCozinha('concluirEtapa') },
  'tarefas.cancelar': { cozinha: daCozinha('cancelar') },
  'tarefas.concluirComanda': { cozinha: daCozinha('concluirComanda') },
  // o responsável de cada etapa da comanda (15/10/2026): só gente ativa da Equipe da Cozinha, só o nome e a função
  'tarefas.atribuirEtapa': { cozinha: daCozinha('atribuirEtapa') },
  'equipeDaCozinha.listar': {
    cozinha: async (r) => (await r.equipeDaCozinha.listar()).filter((m) => m.ativo).map(({ id, nome, funcao, ativo }) => ({ id, nome, funcao, ativo })),
  },
  // só o administrador (16/10/2026): produzir um preparo baixa insumos; os planos de evento mostram custos e compras
  'preparos.produzir': {},
  'planosDeEvento.listar': {},
  'planosDeEvento.salvar': {},
  'planosDeEvento.excluir': {},
  'planosDeEvento.gerarListaDeCompras': {},
};

/**
 * A regra que vale para quem pediu, ou `undefined` (recusado). A conta da equipe vale primeiro, depois a do cliente e,
 * por fim, o que é público.
 */
export function regraPara(grupo: string, metodo: string, quem: QuemPede): ((r: Repositorios, args: unknown[]) => Promise<unknown>) | undefined {
  const regras = Object.hasOwn(POLITICA, `${grupo}.${metodo}`) ? POLITICA[`${grupo}.${metodo}`] : undefined;
  if (!regras) return undefined;
  const papeis: Papel[] = [];
  if (quem.membro && (quem.membro.perfil === 'entregador' || quem.membro.perfil === 'cozinha')) papeis.push(quem.membro.perfil);
  if (quem.cliente) papeis.push('cliente');
  papeis.push('anonimo');
  const papel = papeis.find((p) => regras[p]);
  if (!papel) return undefined;
  return (r, args) => regras[papel]!(r, args, quem as Required<QuemPede>);
}
