import { resumoDaSenha } from '@/autenticacao/senha';
import { normalizarNome, type TabelaDePrecos } from '@/dominio/custos';
import {
  adicionarNaLista,
  chaveDoIngrediente,
  desfazerCompra,
  marcarComoComprado,
  migrarFaltas,
  migrarLista,
  porFalta,
  tirarFalta,
  tirarFaltasDoItem,
  tirarItem,
  tirarOrigem,
  type FaltasDaProducao,
  type ItemDaLista,
  type OrigemDaCompra,
} from '@/dominio/compras';
import type { DadosPessoais, Endereco } from '@/dominio/contas';
import { MENSAGEM_AGUARDANDO_CONFIRMACAO, podeMudarEntrega, type NovoPedido, type Pedido, type SituacaoDaEntrega } from '@/dominio/pedidos';
import { estaAVenda, type Embalagem, type Produto, type Receita } from '@/dominio/produtos';
import type { Veiculo } from '@/dominio/veiculos';
import { EMBALAGEM_DA_PLANILHA, PRODUTOS_DA_PLANILHA, RECEITAS } from './semente';

export interface Conta {
  id: string;
  nome: string;
  sobrenome: string;
  email: string;
  resumoDaSenha: string;
  dados?: DadosPessoais;
  endereco?: Endereco;
}
export interface Configuracao {
  chavePix: string;
  whatsapp: string;
  /** Vazio = retirada no local desligada. Ao ler, sempre vem preenchido (dados antigos: o da antiga Agenda, ou vazio). */
  enderecoRetirada?: string;
}
export class ErroDeAcesso extends Error {}

/** `pedidos.criar` recusa um pedido por PIX sem o comprovante (decisão da dona de 07/10/2026). */
export const MENSAGEM_PEDIDO_PIX_SEM_COMPROVANTE = 'O pedido por PIX precisa do comprovante do pagamento.';

export const MENSAGEM_FORA_DE_VENDA ='Este produto não está mais à venda.';
/** O pedido traz um produto que esgotou ou saiu do catálogo (`pedidos.criar` recusa; nada é gravado). */
export class ErroForaDeVenda extends Error {
  constructor() {
    super(MENSAGEM_FORA_DE_VENDA);
    this.name = 'ErroForaDeVenda';
  }
}

/** Tudo assíncrono para trocar o armazenamento do navegador por uma API sem mexer nas telas. */
export interface Repositorios {
  // Quando isto virar API, o cliente deve receber uma visão sem custo, percentualVenda e valores de embalagem.
  produtos: { listar(): Promise<Produto[]>; salvar(p: Produto): Promise<void> };
  embalagens: { listar(): Promise<Embalagem[]>; salvar(e: Embalagem): Promise<void> };
  receitas: { listar(): Promise<Receita[]>; salvar(r: Receita): Promise<void> };
  /** Preço por kg (ou L) de cada ingrediente editado, guardado pelo nome normalizado. */
  precos: { obter(): Promise<TabelaDePrecos>; definir(nome: string, precoKg: number): Promise<void> };
  pedidos: {
    listar(): Promise<Pedido[]>; // mais novo primeiro
    daConta(contaId: string): Promise<Pedido[]>; // mais novo primeiro
    obter(id: string): Promise<Pedido | undefined>;
    criar(novo: NovoPedido): Promise<Pedido>;
    salvar(p: Pedido): Promise<void>;
    /** Manda para a lixeira (marca `excluidoEm`); `listar`, `daConta` e `obter` continuam devolvendo o pedido. */
    excluir(id: string): Promise<void>;
    /** Tira da lixeira. */
    restaurar(id: string): Promise<void>;
    /** Apaga de vez o pedido e o arquivo do comprovante. */
    apagar(id: string): Promise<void>;
  };
  contas: {
    criar(c: { nome: string; sobrenome: string; email: string; senha: string }): Promise<Conta>;
    entrar(email: string, senha: string): Promise<Conta>;
    obter(id: string): Promise<Conta | undefined>;
    salvar(c: Conta): Promise<void>;
  };
  /** Chave PIX, WhatsApp e endereço de retirada (página Configurações). */
  configuracao: { obter(): Promise<Configuracao & { enderecoRetirada: string }>; salvar(c: Configuracao): Promise<void> };
  /** Veículos com motorista; remover não mexe nos pedidos que já o usaram. */
  veiculos: { listar(): Promise<Veiculo[]>; salvar(v: Veiculo): Promise<void>; remover(id: string): Promise<void> };
  /**
   * Lista de compras alimentada pela Produção. `adicionar` também marca a falta da linha na origem (o produto);
   * `removerOrigem` tira só o pendente daquela origem (e desmarca a falta); `remover` tira o pendente do item e
   * desmarca a falta dele em todas as origens (o já comprado fica). `comprar` marca o item como comprado;
   * `desfazerCompra` o devolve à lista pendente, marcado de novo nas origens. `faltas`: as linhas marcadas como "Falta"
   * em cada origem. Os dados antigos (origens com data) já são lidos no formato de hoje (`migrarLista`/`migrarFaltas`).
   */
  compras: {
    listar(): Promise<ItemDaLista[]>;
    adicionar(ingrediente: { nome: string; unidade: string; quantidade: number }, origem: OrigemDaCompra): Promise<void>;
    remover(chave: string): Promise<void>;
    removerOrigem(chave: string, origem: OrigemDaCompra, unidade?: string): Promise<void>;
    comprar(chave: string): Promise<void>;
    desfazerCompra(chave: string): Promise<void>;
    faltas(): Promise<FaltasDaProducao>;
  };
}

/** Chave dos produtos no navegador: a loja escuta mudanças nela feitas em outra aba (o ADM esgotou um produto, por exemplo). */
export const CHAVE_DOS_PRODUTOS = 'encomendas:produtos';

const CHAVES = {
  produtos: CHAVE_DOS_PRODUTOS,
  embalagens: 'encomendas:embalagens',
  pedidos: 'encomendas:pedidos',
  ultimoNumero: 'encomendas:ultimo-numero',
  contas: 'encomendas:contas',
  configuracao: 'encomendas:configuracao',
  receitas: 'encomendas:receitas',
  precos: 'encomendas:precos-ingredientes',
  /** Da antiga Agenda (saiu em 07/10/2026): só é lida para trazer o endereço de retirada. */
  agendaAntiga: 'encomendas:agenda',
  veiculos: 'encomendas:veiculos',
  compras: 'encomendas:lista-de-compras',
  faltas: 'encomendas:producao-faltas',
};
/** A imagem de cada embalagem fica numa chave própria, para não encher a lista de embalagens. */
const chaveDaImagemDaEmbalagem = (id: string) => `encomendas:embalagem-imagem:${id}`;
/** O arquivo de cada comprovante fica numa chave própria, para não encher a lista de pedidos. */
const chaveDoComprovante = (pedidoId: string) => `encomendas:comprovante:${pedidoId}`;

const normalizarEmail = (e: string) => e.trim().toLowerCase();

export function criarRepositoriosLocais(armazenamento: Storage): Repositorios {
  function ler<T>(chave: string, padrao: () => T): T {
    const texto = armazenamento.getItem(chave);
    return texto === null ? padrao() : (JSON.parse(texto) as T);
  }
  function gravar(chave: string, valor: unknown) {
    try {
      armazenamento.setItem(chave, JSON.stringify(valor));
    } catch {
      throw new ErroDeAcesso('Sem espaço no navegador para guardar o arquivo. Tente uma imagem menor.');
    }
  }

  /** Troca pelo id ou acrescenta ao fim, mantendo a ordem. */
  function guardar<T extends { id: string }>(lista: T[], item: T): T[] {
    return lista.some((x) => x.id === item.id) ? lista.map((x) => (x.id === item.id ? item : x)) : [...lista, item];
  }

  const produtos = () => ler<Produto[]>(CHAVES.produtos, () => [...PRODUTOS_DA_PLANILHA]);
  const embalagensSemImagem = () => ler<Embalagem[]>(CHAVES.embalagens, () => [EMBALAGEM_DA_PLANILHA]);
  const embalagens = () =>
    embalagensSemImagem().map((e) => {
      const imagem = armazenamento.getItem(chaveDaImagemDaEmbalagem(e.id));
      return imagem === null ? e : { ...e, imagem: JSON.parse(imagem) as string };
    });
  /** Guarda (ou apaga) a imagem à parte, antes da lista, e devolve a embalagem sem ela. */
  function embalagemSemImagem(e: Embalagem): Embalagem {
    const { imagem, ...resto } = e;
    if (imagem) gravar(chaveDaImagemDaEmbalagem(e.id), imagem);
    else armazenamento.removeItem(chaveDaImagemDaEmbalagem(e.id));
    return resto;
  }
  /** Receitas guardadas; se faltar `ligacoes` (dados antigos), usa as da semente da mesma receita. */
  const receitas = () =>
    ler<Receita[]>(CHAVES.receitas, () => RECEITAS).map((r) => {
      // só para dados antigos sem ligacoes; supõe a mesma ordem de preparos
      const daSemente = RECEITAS.find((s) => s.id === r.id);
      return {
        ...r,
        blocos: r.blocos.map((b, i) => (b.ligacoes ? b : { ...b, ligacoes: daSemente?.blocos[i]?.ligacoes ?? b.ingredientes.map(() => null) })),
      };
    });
  const precos = () => ler<TabelaDePrecos>(CHAVES.precos, () => ({}));
  /** Pedidos antigos guardavam `situacaoDoPedido`; ao ler, viram `situacaoDaEntrega` (a gravação seguinte já leva só o campo novo). */
  const comEntrega = (p: Pedido): Pedido => {
    const { situacaoDoPedido, ...resto } = p as Pedido & { situacaoDoPedido?: string };
    if (resto.situacaoDaEntrega) return resto;
    const antiga = situacaoDoPedido;
    const entrega: SituacaoDaEntrega = antiga === 'Finalizado' ? 'Entregue' : antiga === 'Pronto' || antiga === 'Em preparação' ? antiga : 'A preparar';
    return { ...resto, situacaoDaEntrega: entrega };
  };
  const pedidosSemArquivo = () => ler<Pedido[]>(CHAVES.pedidos, () => []).map(comEntrega);
  const comArquivo = (p: Pedido): Pedido => {
    if (!p.comprovante) return p;
    const conteudo = ler<string>(chaveDoComprovante(p.id), () => '');
    return { ...p, comprovante: { ...p.comprovante, conteudo } };
  };
  const pedidos = () => pedidosSemArquivo().map(comArquivo);
  /** Guarda o arquivo do comprovante à parte e devolve o pedido sem ele, pronto para a lista. */
  function semArquivo(p: Pedido): Pedido {
    if (!p.comprovante) return p;
    gravar(chaveDoComprovante(p.id), p.comprovante.conteudo);
    return { ...p, comprovante: { ...p.comprovante, conteudo: '' } };
  }
  const contas = () => ler<Conta[]>(CHAVES.contas, () => []);
  const veiculos = () => ler<Veiculo[]>(CHAVES.veiculos, () => []);
  const listaDeCompras = () => migrarLista(ler<ItemDaLista[]>(CHAVES.compras, () => []));
  const faltas = () => migrarFaltas(ler<FaltasDaProducao>(CHAVES.faltas, () => ({})));
  const maisNovoPrimeiro = (l: Pedido[]) => [...l].sort((a, b) => b.numero - a.numero);

  return {
    produtos: {
      listar: async () => produtos(),
      salvar: async (p) => gravar(CHAVES.produtos, guardar(produtos(), p)),
    },
    embalagens: {
      listar: async () => embalagens(),
      salvar: async (e) => gravar(CHAVES.embalagens, guardar(embalagensSemImagem(), embalagemSemImagem(e))),
    },
    receitas: {
      listar: async () => receitas(),
      salvar: async (r) => gravar(CHAVES.receitas, guardar(receitas(), r)),
    },
    precos: {
      obter: async () => precos(),
      definir: async (nome, precoKg) => gravar(CHAVES.precos, { ...precos(), [normalizarNome(nome)]: precoKg }),
    },
    pedidos: {
      listar: async () => maisNovoPrimeiro(pedidos()),
      daConta: async (contaId) => maisNovoPrimeiro(pedidos().filter((p) => p.contaId === contaId)),
      obter: async (id) => pedidos().find((p) => p.id === id),
      criar: async (novo) => {
        // Uma sacola antiga pode trazer um produto que esgotou ou saiu do catálogo: o pedido não nasce com ele.
        const catalogo = produtos();
        const aVenda = (id: string) => {
          const produto = catalogo.find((p) => p.id === id);
          return produto !== undefined && estaAVenda(produto);
        };
        if (novo.itens.some((i) => !aVenda(i.produtoId))) throw new ErroForaDeVenda();
        // PIX só fecha com o comprovante anexado.
        if (novo.formaDePagamento === 'pix' && !novo.comprovante?.conteudo) throw new ErroDeAcesso(MENSAGEM_PEDIDO_PIX_SEM_COMPROVANTE);
        const todos = pedidosSemArquivo();
        // Contador permanente: o número de um pedido apagado de vez nunca volta. Sem contador, parte do maior número guardado.
        const maiorGuardado = todos.reduce((maior, p) => Math.max(maior, p.numero), 0);
        const numero = Math.max(ler<number>(CHAVES.ultimoNumero, () => 0), maiorGuardado) + 1;
        const pedido: Pedido = {
          ...novo,
          id: globalThis.crypto.randomUUID(),
          numero,
          criadoEm: new Date().toISOString(),
        };
        gravar(CHAVES.pedidos, [...todos, semArquivo(pedido)]);
        gravar(CHAVES.ultimoNumero, numero);
        return pedido;
      },
      salvar: async (p) => {
        const todos = pedidosSemArquivo();
        // O preparo só começa com o pagamento confirmado. Vale só quando a entrega muda: dados antigos continuam abrindo.
        const guardado = todos.find((x) => x.id === p.id);
        if (guardado && guardado.situacaoDaEntrega !== p.situacaoDaEntrega && !podeMudarEntrega({ ...guardado, situacaoDoPagamento: p.situacaoDoPagamento }, p.situacaoDaEntrega))
          throw new ErroDeAcesso(MENSAGEM_AGUARDANDO_CONFIRMACAO);
        gravar(CHAVES.pedidos, guardar(todos, semArquivo(p)));
      },
      excluir: async (id) => gravar(CHAVES.pedidos, pedidosSemArquivo().map((p) => (p.id === id ? { ...p, excluidoEm: new Date().toISOString() } : p))),
      restaurar: async (id) =>
        gravar(
          CHAVES.pedidos,
          pedidosSemArquivo().map((p) => {
            if (p.id !== id) return p;
            const { excluidoEm: _fora, ...ativo } = p;
            return ativo;
          }),
        ),
      apagar: async (id) => {
        gravar(CHAVES.pedidos, pedidosSemArquivo().filter((p) => p.id !== id));
        armazenamento.removeItem(chaveDoComprovante(id));
      },
    },
    contas: {
      criar: async ({ nome, sobrenome, email, senha }) => {
        const emailLimpo = normalizarEmail(email);
        const resumo = await resumoDaSenha(senha);
        const todas = contas(); // lido depois do await, para não perder conta criada no intervalo
        if (todas.some((c) => c.email === emailLimpo)) throw new ErroDeAcesso('Já existe uma conta com esse e-mail.');
        const conta: Conta = { id: globalThis.crypto.randomUUID(), nome, sobrenome, email: emailLimpo, resumoDaSenha: resumo };
        gravar(CHAVES.contas, [...todas, conta]);
        return conta;
      },
      entrar: async (email, senha) => {
        const emailLimpo = normalizarEmail(email);
        const resumo = await resumoDaSenha(senha);
        const conta = contas().find((c) => c.email === emailLimpo && c.resumoDaSenha === resumo);
        if (!conta) throw new ErroDeAcesso('E-mail ou senha incorretos.');
        return conta;
      },
      obter: async (id) => contas().find((c) => c.id === id),
      salvar: async (c) => gravar(CHAVES.contas, guardar(contas(), c)),
    },
    configuracao: {
      obter: async () => {
        const c = ler<Configuracao>(CHAVES.configuracao, () => ({ chavePix: '', whatsapp: '' }));
        // Enquanto a dona não salvar Configurações, o endereço de retirada vem da antiga Agenda (se houver).
        const daAgenda = () => ler<{ enderecoRetirada?: string }>(CHAVES.agendaAntiga, () => ({})).enderecoRetirada?.trim() ?? '';
        return { ...c, enderecoRetirada: c.enderecoRetirada ?? daAgenda() };
      },
      salvar: async (c) => gravar(CHAVES.configuracao, c),
    },
    veiculos: {
      listar: async () => veiculos(),
      salvar: async (v) => gravar(CHAVES.veiculos, guardar(veiculos(), v)),
      remover: async (id) => gravar(CHAVES.veiculos, veiculos().filter((v) => v.id !== id)),
    },
    compras: {
      listar: async () => listaDeCompras(),
      adicionar: async (ingrediente, origem) => {
        gravar(CHAVES.compras, adicionarNaLista(listaDeCompras(), ingrediente, origem));
        gravar(CHAVES.faltas, porFalta(faltas(), origem, chaveDoIngrediente(ingrediente.nome, ingrediente.unidade)));
      },
      remover: async (chave) => {
        gravar(CHAVES.compras, tirarItem(listaDeCompras(), chave));
        gravar(CHAVES.faltas, tirarFaltasDoItem(faltas(), chave));
      },
      removerOrigem: async (chave, origem, unidade) => {
        gravar(CHAVES.compras, tirarOrigem(listaDeCompras(), chave, origem, unidade));
        // sem unidade, desmarca todas as linhas do ingrediente nessa produção
        const linhas = (faltas()[origem] ?? []).filter((c) => (unidade === undefined ? c.split('|')[0] === chave : c === chaveDoIngrediente(chave, unidade)));
        gravar(CHAVES.faltas, linhas.reduce((f, c) => tirarFalta(f, origem, c), faltas()));
      },
      comprar: async (chave) => gravar(CHAVES.compras, marcarComoComprado(listaDeCompras(), chave)),
      desfazerCompra: async (chave) => {
        const item = listaDeCompras().find((i) => i.chave === chave);
        if (!item) return;
        gravar(CHAVES.compras, desfazerCompra(listaDeCompras(), chave));
        gravar(CHAVES.faltas, item.partes.reduce((f, p) => porFalta(f, p.origem, chaveDoIngrediente(item.nome, p.unidade)), faltas()));
      },
      faltas: async () => faltas(),
    },
  };
}
