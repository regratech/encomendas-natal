/**
 * Quem pode chamar o quê no servidor (rodada de segurança de 14/10/2026). O administrador chama qualquer método dos
 * repositórios. Para os outros, vale SÓ o que está nesta tabela; o que não está aqui é recusado (negado por padrão).
 *
 * As regras recebem os repositórios completos e devolvem o resultado já cortado para quem pediu. A identidade vem
 * SEMPRE da sessão do servidor (`QuemPede`), nunca dos argumentos: o id da conta que a tela manda é ignorado.
 *
 *   anônimo (todos)  configuração (só os campos públicos) e identidade visual (públicas: a página de entrar mostra o nome, o logo e as cores)
 *                    e o andamento de um pedido pelo link (sem itens, valores ou contatos); conferir UM código de cupom
 *                    na sacola (04/11/2026: só o desconto daquele código, nunca a lista dos cupons); a lista das
 *                    categorias da vitrine, na ordem das abas (04/11/2026)
 *   cliente          produtos e embalagens da vitrine (sem custo; desde 26/10/2026 a loja só abre depois de entrar);
 *                    a própria conta e os próprios pedidos; criar pedido (preços, frete e cupom refeitos aqui), calcular o frete
 *                    do endereço (com limite de consultas novas ao mapa por conta) e enviar o comprovante
 *   entregador       só o painel e o "Marcar como Entregue" dele; o painel só com o nome de quem recebe, sem telefone,
 *                    e-mail ou conta do cliente (26/10/2026); e nem o andamento público de um pedido pelo id
 *   cozinha          só as comandas e as ações da cozinha (começar, concluir e cancelar a etapa; concluir a comanda;
 *                    escolher o responsável da etapa, entre as pessoas ativas da Equipe da Cozinha)
 *
 * O que entrou depois na tela do ADM (ver os usos, excluir ou desativar um insumo; desfazer, apagar ou limpar os
 * comprados da Lista de Compras; editar o total de um item da Lista de Compras, `compras.definirTotal`; registrar um
 * preparo pronto) não está na tabela: fica só com o administrador.
 * Os métodos de 16/10/2026 (`preparos.produzir`, `planosDeEvento.listar` e `compras.gerarDoPax`) estão na tabela SEM
 * papel nenhum: só o administrador, dito de propósito.
 */
import type { Endereco } from '@/dominio/contas';
import { MENSAGEM_FRETE_MUDOU, type FreteDoPedido } from '@/dominio/frete';
import { pesosDe, vendidoPorPeso, type PesoDeVenda } from '@/dominio/produtos';
import { MENSAGEM_PEDIDO_NAO_ENCONTRADO, comComprovante, montarItem, totais, TAMANHO_MAXIMO_DO_COMPROVANTE, TIPOS_DO_COMPROVANTE, type ItemDoPedido, type NovoPedido, type Pedido } from '@/dominio/pedidos';
import { precoDeVenda } from '@/dominio/precificacao';
import { comCustoEmUso, embalagemDaVitrine, pedidoPublico, produtoDaVitrine } from '@/dominio/vitrine';
import { configuracaoPublica } from '@/dominio/vitrine-publica';
import { MENSAGEM_VITRINE_FECHADA, situacaoDaVitrine } from '@/dominio/vitrine-aberta';
import { ErroDeAcesso, ErroForaDeVenda, type Conta, type Repositorios } from '@/dados/repositorios';
import type { ContaDaEquipe } from '@/dominio/usuarios';

/**
 * `plataforma` (12/11/2026): a administradora da plataforma na vitrine do Regra 3, sem conta de cliente, no pedido de
 * teste (o servidor confere a sessão de administradora dela no Regra 3: `daPlataformaNaLojaDeTestes`, em `app.ts`).
 */
export type Papel = 'anonimo' | 'cliente' | 'entregador' | 'cozinha' | 'plataforma' | 'leitura';

/** Quem fez o pedido, pelas sessões válidas do navegador. */
export interface QuemPede {
  adm: boolean;
  cliente?: Conta;
  membro?: ContaDaEquipe;
  /** A administradora da plataforma na vitrine do Regra 3 (só nos métodos do pedido de teste, 12/11/2026). */
  plataforma?: AdministradoraNaLojaDeTestes;
  /**
   * Regra+ parte 1 (17/11/2026): o membro de leitura da equipe do Regra+ na loja ligada ao buffet dele (o papel
   * `leitura`, conferido no servidor pelo token). Só os métodos de ler das telas do Regra+ têm regra `leitura`: cada parte
   * acrescenta os da tela que traz (parte 2: os de Pedidos).
   */
  leitura?: boolean;
}

/** Quem faz o pedido de teste: o usuário, o e-mail e o nome da sessão de administradora (nunca o que a tela manda). */
export interface AdministradoraNaLojaDeTestes {
  usuarioId: string;
  email: string;
  nome: string;
}

/** A conta dos pedidos de teste de uma administradora (não é uma conta de cliente). */
export const contaDoTeste = (usuarioId: string) => `teste:${usuarioId}`;

/**
 * Os métodos em que a sessão da administradora da plataforma na vitrine do Regra 3 é conferida (o papel `plataforma`):
 * o pedido de teste, o frete dele e a página "Encomenda recebida" dele.
 */
export const METODOS_DA_LOJA_DE_TESTES: readonly string[] = ['pedidos.criarDeTeste', 'frete.calcular', 'pedidos.obter'];

/**
 * Os métodos que nem o administrador chama direto (12/11/2026): só pela regra da tabela. Avaliar é do cliente dono do
 * pedido (a loja nunca avalia por ele) e o pedido de teste é só da administradora da plataforma.
 */
export const METODOS_SEM_ATALHO_DO_ADM: readonly string[] = ['avaliacoes.avaliar', 'pedidos.criarDeTeste'];

type Regra = (r: Repositorios, args: unknown[], quem: Required<QuemPede>) => Promise<unknown>;

/** A conta do cliente como as telas recebem: sem o resumo da senha. */
export const contaSemSenha = (c: Conta): Conta => ({ ...c, resumoDaSenha: '' });

const texto = (v: unknown) => (typeof v === 'string' ? v : '');

/**
 * Regra+ parte 2 (18/11/2026): o membro de leitura vê o mesmo que o administrador recebe (o método do repositório
 * como está, sem recorte). Quem grava continua só com o administrador.
 */
const comoAdm =
  (grupo: keyof Repositorios, metodo: string): Regra =>
  (r, args) =>
    Promise.resolve((r[grupo] as unknown as Record<string, (...a: unknown[]) => unknown>)[metodo](...args));

/** O que a conta do preço precisa: os produtos, as receitas, os preços, as embalagens e o estoque (insumos e preparos). */
async function dadosDoPreco(r: Repositorios) {
  const [produtos, receitas, precos, embalagens, insumos, preparos] = await Promise.all([
    r.produtos.listar(),
    r.receitas.listar(),
    r.precos.obter(),
    r.embalagens.listar(),
    r.insumos.listar(),
    r.preparos.listar(),
  ]);
  return { produtos, receitas, precos, embalagens, estoque: { insumos, preparos } };
}

async function vitrine(r: Repositorios) {
  const { produtos, receitas, precos, embalagens, estoque } = await dadosDoPreco(r);
  return produtos.map((p) => produtoDaVitrine(p, receitas, precos, embalagens, estoque));
}

/** O frete que a tela mostrou ao cliente é outro? (Só a situação e o valor contam.) */
const freteMudou = (mostrado: Partial<FreteDoPedido> | undefined, agora: FreteDoPedido | undefined) =>
  (mostrado?.situacao ?? 'a-combinar') !== (agora?.situacao ?? 'a-combinar') ||
  (agora?.situacao === 'calculado' && (mostrado as { valor?: unknown } | undefined)?.valor !== agora.valor);

/**
 * O pedido que o cliente manda, refeito aqui: a conta é a da sessão; cada item tem o preço do catálogo de agora (a
 * mesma conta da sacola); na entrega em casa, o frete é calculado de novo aqui (o valor da tela não vale: se mudou, o
 * pedido volta para o cliente conferir); o pedido nasce "A preparar", aguardando o pagamento (ou com o comprovante
 * enviado, no PIX). O que só o administrador muda (atribuição, cancelamento, lixeira…) não entra.
 */
async function pedidoDoCliente(r: Repositorios, novo: unknown, contaId: string): Promise<NovoPedido> {
  const n = (novo ?? {}) as Partial<NovoPedido>;
  if (!Array.isArray(n.itens) || n.itens.length === 0) throw new ErroDeAcesso('A encomenda precisa de pelo menos um produto.');
  const { produtos, receitas, precos, embalagens, estoque } = await dadosDoPreco(r);
  const itens = n.itens.map((i: Partial<ItemDoPedido>): ItemDoPedido => {
    const quantidade = Number(i?.quantidade);
    if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 10_000) throw new ErroDeAcesso('Quantidade inválida.');
    const modo = i?.modo === 'pessoas' ? 'pessoas' : 'unidades';
    const produto = produtos.find((p) => p.id === i?.produtoId);
    // produto que não existe: segue como veio e `pedidos.criar` recusa como fora de venda
    if (!produto) return { produtoId: texto(i?.produtoId), nome: texto(i?.nome), modo, quantidade, precoAplicado: 0, valor: 0 };
    const comCusto = comCustoEmUso(produto, receitas, precos, estoque);
    const embalagem = embalagens.find((e) => e.id === produto.embalagemId);
    // sem preço de venda agora (a receita perdeu o custo, por exemplo): não se vende
    if (precoDeVenda(comCusto, embalagem) === null) throw new ErroForaDeVenda();
    // a venda por peso (26/11/2026): o peso vem do cliente, mas só vale se o produto o oferece; o preço é sempre o daqui.
    // Peso num produto por unidade, peso fora dos marcados e produto por peso sem peso são recusados como indisponível.
    const mandouPeso = i?.pesoEscolhido !== undefined;
    if (vendidoPorPeso(produto) !== mandouPeso) throw new ErroForaDeVenda();
    if (mandouPeso) {
      const peso = (pesosDe(produto) as number[]).find((g) => g === i.pesoEscolhido);
      if (peso === undefined) throw new ErroForaDeVenda();
      return montarItem(comCusto, embalagem, 'unidades', quantidade, peso as PesoDeVenda);
    }
    return montarItem(comCusto, embalagem, modo, quantidade);
  });
  const emCasa = n.entrega?.tipo !== 'retirada';
  const frete = emCasa && n.endereco ? await r.frete.calcular(n.endereco as Endereco) : undefined;
  if (emCasa && freteMudou(n.frete, frete)) throw new ErroDeAcesso(MENSAGEM_FRETE_MUDOU);
  const pix = n.formaDePagamento === 'pix';
  const comprovante = pix && n.comprovante?.conteudo ? n.comprovante : undefined;
  // a observação vai como veio (só texto): `pedidos.criar` limpa e confere o tamanho (10/11/2026)
  const observacoes = typeof n.observacoes === 'string' ? n.observacoes : undefined;
  return {
    contaId,
    itens,
    ...totais(itens, frete),
    formaDePagamento: pix ? 'pix' : 'a-combinar',
    situacaoDoPagamento: comprovante ? 'Comprovante enviado' : 'Aguardando pagamento',
    situacaoDaEntrega: 'A preparar',
    dados: { nomeCompleto: texto(n.dados?.nomeCompleto), email: texto(n.dados?.email), whatsapp: texto(n.dados?.whatsapp) },
    ...(n.endereco && { endereco: n.endereco }),
    ...(n.entrega && { entrega: n.entrega }),
    ...(n.horarioParaReceber !== undefined && { horarioParaReceber: n.horarioParaReceber }),
    ...(n.responsavelPeloRecebimento !== undefined && { responsavelPeloRecebimento: n.responsavelPeloRecebimento }),
    // na retirada: quem retira e o horário escolhido (conferido em `pedidos.criar` pelo horário de funcionamento)
    ...(n.responsavelPelaRetirada !== undefined && { responsavelPelaRetirada: n.responsavelPelaRetirada }),
    ...(n.horarioDaRetirada !== undefined && { horarioDaRetirada: n.horarioDaRetirada }),
    ...(comprovante && { comprovante }),
    ...(observacoes && { observacoes }),
    ...(frete && { frete }),
    // o cupom vai só com o código: `pedidos.criar` confere, calcula o desconto e conta o uso (04/11/2026)
    ...(n.cupom !== undefined && { cupom: { codigo: texto(n.cupom?.codigo), desconto: 0 } }),
  };
}

/** O pedido do cliente: o dono vê inteiro; outra pessoa, só o andamento (como pelo link). */
const pedidoPara = (p: Pedido | undefined, contaId?: string) => (p ? (contaId && p.contaId === contaId ? p : pedidoPublico(p)) : undefined);

/** Os métodos da tela da cozinha, além das comandas. */
const daCozinha = (metodo: 'comandas' | 'comecarEtapa' | 'concluirEtapa' | 'cancelar' | 'concluirComanda' | 'atribuirEtapa'): Regra => (r, args) =>
  (r.tarefas[metodo] as (...a: unknown[]) => Promise<unknown>)(...args);

export const POLITICA: Record<string, Partial<Record<Papel, Regra>>> = {
  // a vitrine (03/11/2026): abre sem login, para qualquer visitante; a conta só é pedida ao fechar a compra
  'produtos.listar': { leitura: comoAdm('produtos', 'listar'), anonimo: (r) => vitrine(r) },
  // Regra+ parte 4 (23/11/2026): o membro de leitura vê as embalagens e os fornecedores como o administrador (custo, imagem)
  'embalagens.listar': { leitura: comoAdm('embalagens', 'listar'), anonimo: async (r) => (await r.embalagens.listar()).map(embalagemDaVitrine) },
  // a loja pergunta as receitas e os preços para refazer o custo: fora do ADM, nada sai (o preço já vem pronto)
  'receitas.listar': { leitura: comoAdm('receitas', 'listar'), anonimo: async () => [] },
  'precos.obter': { leitura: comoAdm('precos', 'obter'), anonimo: async () => ({}) },
  // só os campos públicos (pagamento, retirada, contatos do rodapé e o modo da loja): o resto fica com o administrador
  'configuracao.obter': { leitura: comoAdm('configuracao', 'obter'), anonimo: async (r) => configuracaoPublica(await r.configuracao.obter()) },
  'identidade.obter': { anonimo: (r) => r.identidade.obter() },
  'pedidos.obter': {
    leitura: comoAdm('pedidos', 'obter'),
    anonimo: async (r, [id]) => pedidoPara(await r.pedidos.obter(texto(id))),
    cliente: async (r, [id], q) => pedidoPara(await r.pedidos.obter(texto(id)), q.cliente.id),
    // a administradora da plataforma vê inteiro só o pedido de teste dela (a página "Encomenda recebida")
    plataforma: async (r, [id], q) => pedidoPara(await r.pedidos.obter(texto(id)), contaDoTeste(q.plataforma.usuarioId)),
    // a sessão do entregador (26/10/2026): nem o andamento público (o primeiro nome do cliente e o pagamento) de
    // pedido nenhum; tudo o que ele precisa vem no painel. Responde como pedido não encontrado.
    entregador: async () => undefined,
  },
  'pedidos.daConta': { cliente: (r, _args, q) => r.pedidos.daConta(q.cliente.id) },
  // o frete do endereço, antes de confirmar: as consultas novas ao mapa contam no limite da conta da sessão
  // só se o cálculo pela distância está ligado (sem nenhum número da conta)
  'frete.ligado': { anonimo: (r) => r.frete.ligado() },
  // a sacola confere um código de cupom (04/11/2026), com ou sem conta: só o código e o desconto dele; listar e criar
  // cupons ficam com o administrador
  'cupons.conferir': { anonimo: (r, [codigo, subtotal]) => r.cupons.conferir(texto(codigo), Number(subtotal)) },
  // a lista das categorias da vitrine (04/11/2026), na ordem das abas: a vitrine abre sem login; criar, renomear,
  // excluir e mover ficam com o administrador
  'fornecedores.listar': { leitura: comoAdm('fornecedores', 'listar') },
  'categorias.listar': { anonimo: (r) => r.categorias.listar() },
  // o ícone de cada categoria (11/11/2026): a barra da vitrine mostra; escolher fica com o administrador
  'categorias.icones': { anonimo: (r) => r.categorias.icones() },
  'frete.calcular': {
    cliente: (r, [endereco], q) => r.frete.calcular((endereco ?? {}) as Endereco, { limitarPor: q.cliente.id }),
    // o pedido de teste (12/11/2026): as consultas ao mapa contam no limite da conta de teste dela
    plataforma: (r, [endereco], q) => r.frete.calcular((endereco ?? {}) as Endereco, { limitarPor: contaDoTeste(q.plataforma.usuarioId) }),
  },
  // o pedido de teste (12/11/2026): só a administradora da plataforma na vitrine do Regra 3, sem conta de cliente. O
  // mesmo pedido do cliente (preços, frete e cupom refeitos aqui), na conta de teste dela e com o e-mail da sessão
  // dela (os avisos ao "cliente" vão para ela); o nome e o WhatsApp são os que ela digitou.
  'pedidos.criarDeTeste': {
    plataforma: async (r, [novo], q) => {
      if (!situacaoDaVitrine((await r.configuracao.obter()).vitrineAberta, new Date()).aberta) throw new ErroDeAcesso(MENSAGEM_VITRINE_FECHADA);
      const pedido = await pedidoDoCliente(r, novo, contaDoTeste(q.plataforma.usuarioId));
      return r.pedidos.criarDeTeste({ ...pedido, dados: { ...pedido.dados, nomeCompleto: pedido.dados.nomeCompleto.trim() || q.plataforma.nome, email: q.plataforma.email } });
    },
  },
  // as avaliações (12/11/2026): o cliente avalia o próprio pedido (a conta é a da sessão; o administrador não avalia
  // por ninguém, ver METODOS_SEM_ATALHO_DO_ADM); a loja mostra a qualquer visitante só as visíveis, com o mínimo.
  // Listar todas, responder e esconder ficam com o administrador.
  'avaliacoes.avaliar': {
    // o segundo argumento (a conta) que a tela manda não vale: a conta é a da sessão
    cliente: (r, [pedidoId, , nota, comentario], q) => r.avaliacoes.avaliar(texto(pedidoId), q.cliente.id, nota as number, comentario as string | undefined),
  },
  'avaliacoes.daLoja': { anonimo: (r) => r.avaliacoes.daLoja() },
  'avaliacoes.listar': { leitura: comoAdm('avaliacoes', 'listar') },
  // as telas de Pedidos do Regra+ (18/11/2026): só ler; gravar continua só com o administrador
  'pedidos.listar': { leitura: comoAdm('pedidos', 'listar') },
  'veiculos.listar': { leitura: comoAdm('veiculos', 'listar') },
  'entregadores.listar': { leitura: comoAdm('entregadores', 'listar') },
  // padrão-dos-textos: manter (a chave do método, sem acento)
  'notificacoes.doPedido': { leitura: comoAdm('notificacoes', 'doPedido') },
  'avaliacoes.responder': {},
  'avaliacoes.esconder': {},
  'pedidos.criar': {
    cliente: async (r, [novo], q) => {
      // a vitrine fechada (06/11/2026): recusa logo, antes dos preços e do frete (nenhuma consulta ao mapa); `pedidos.criar` confere de novo
      if (!situacaoDaVitrine((await r.configuracao.obter()).vitrineAberta, new Date()).aberta) throw new ErroDeAcesso(MENSAGEM_VITRINE_FECHADA);
      return r.pedidos.criar(await pedidoDoCliente(r, novo, q.cliente.id));
    },
  },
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
      if (!valido) throw new ErroDeAcesso('Comprovante inválido.');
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
  'tarefas.comandas': { leitura: comoAdm('tarefas', 'comandas'), cozinha: daCozinha('comandas') },
  'tarefas.comecarEtapa': { cozinha: daCozinha('comecarEtapa') },
  'tarefas.concluirEtapa': { cozinha: daCozinha('concluirEtapa') },
  'tarefas.cancelar': { cozinha: daCozinha('cancelar') },
  'tarefas.concluirComanda': { cozinha: daCozinha('concluirComanda') },
  // o responsável de cada etapa da comanda (15/10/2026): só gente ativa da Equipe da Cozinha, só o nome e a função
  'tarefas.atribuirEtapa': { cozinha: daCozinha('atribuirEtapa') },
  'equipeDaCozinha.listar': {
    leitura: comoAdm('equipeDaCozinha', 'listar'),
    cozinha: async (r) => (await r.equipeDaCozinha.listar()).filter((m) => m.ativo).map(({ id, nome, funcao, ativo }) => ({ id, nome, funcao, ativo })),
  },
  // só o administrador (16/10/2026): produzir um preparo baixa insumos; os planos de evento mostram custos e compras
  'preparos.produzir': {},
  'planosDeEvento.listar': { leitura: comoAdm('planosDeEvento', 'listar') },
  // o PAX da lista de Produtos gera a lista de compras do evento
  'compras.gerarDoPax': {},
  // excluir uma receita (21/10/2026): só o administrador
  'receitas.excluir': {},
  // excluir uma embalagem da loja (16/11/2026): só o administrador
  'embalagens.excluir': {},
  // a importação da planilha padrão (26/10/2026): só o administrador (grava insumos, estoque, receitas e produtos)
  'importacao.aplicarInsumos': {},
  'importacao.aplicarEstoque': {},
  'importacao.aplicarReceitas': {},
  'importacao.aplicarProdutos': {},
  // o Inventário (03/11/2026): só o administrador (lança ajustes no estoque)
  'estoque.inventario': {},
  // as telas de produção do Regra+ (19/11/2026): o membro de leitura só lê (insumos, preparos, compras, faltas e tarefas);
  // produtos, receitas, preços, comandas, equipe e planos de evento têm a regra de leitura na linha deles
  'insumos.listar': { leitura: comoAdm('insumos', 'listar') },
  'preparos.listar': { leitura: comoAdm('preparos', 'listar') },
  'compras.listar': { leitura: comoAdm('compras', 'listar') },
  'compras.faltas': { leitura: comoAdm('compras', 'faltas') },
  'tarefas.listar': { leitura: comoAdm('tarefas', 'listar') },
  // Regra+ parte 5 (26/11/2026): as telas de receitas, insumos e preparos também leem o histórico do estoque e os usos de
  // um insumo; receitas, preços, categorias e fornecedores já têm a regra de leitura na linha deles. Gravar segue só do ADM
  'estoque.movimentacoes': { leitura: comoAdm('estoque', 'movimentacoes') },
  'insumos.usos': { leitura: comoAdm('insumos', 'usos') },
  // Regra+ parte 7 (03/12/2026): as Configurações da loja. A configuração, a identidade, os entregadores e os veículos já
  // respondem à leitura; a lista das contas da equipe sai sem o resumo da senha (`semSenha`). Gravar segue só do ADM
  'frete.obter': { leitura: comoAdm('frete', 'obter') },
  'cupons.listar': { leitura: comoAdm('cupons', 'listar') },
  'contatoDoBuffet.obter': { leitura: comoAdm('contatoDoBuffet', 'obter') },
  'usuarios.listar': { leitura: comoAdm('usuarios', 'listar') },
};

/**
 * A regra que vale para quem pediu, ou `undefined` (recusado). A conta da equipe vale primeiro, depois a do cliente e,
 * por fim, o que é público.
 */
export function regraPara(grupo: string, metodo: string, quem: QuemPede): ((r: Repositorios, args: unknown[]) => Promise<unknown>) | undefined {
  const regras = Object.hasOwn(POLITICA, `${grupo}.${metodo}`) ? POLITICA[`${grupo}.${metodo}`] : undefined;
  if (!regras) return undefined;
  const papeis: Papel[] = [];
  // o membro de leitura do Regra+ (17/11/2026): a regra `leitura` primeiro, depois o que é público
  if (quem.leitura) papeis.push('leitura');
  if (quem.membro && (quem.membro.perfil === 'entregador' || quem.membro.perfil === 'cozinha')) papeis.push(quem.membro.perfil);
  if (quem.cliente) papeis.push('cliente');
  else if (quem.plataforma) papeis.push('plataforma');
  papeis.push('anonimo');
  const papel = papeis.find((p) => regras[p]);
  if (!papel) return undefined;
  return (r, args) => regras[papel]!(r, args, quem as Required<QuemPede>);
}
