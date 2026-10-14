/**
 * A parte dos repositórios que cuida dos usuários (as contas de acesso da equipe), da atribuição das entregas e do acesso do entregador (etapa 2). Fica
 * num arquivo próprio e é montada dentro de `criarRepositoriosLocais`, por isso roda no servidor como o resto.
 *
 * As regras do entregador valem AQUI, não só na tela: os métodos de `entregador` recebem o id da conta de quem está
 * agindo e só devolvem ou mudam o que está atribuído a essa conta (conta desativada ou de outro perfil não recebe nada).
 * AVISO: o servidor local ainda não confere quem faz o pedido (não há login de verdade na API); a proteção completa vem
 * com a hospedagem. Até lá, o id da conta é o que identifica o entregador.
 */
import { resumoDaSenha } from '@/autenticacao/senha';
import {
  APLICATIVOS_DE_ENTREGA,
  contatoDoBuffetLido,
  MAXIMO_DAS_OBSERVACOES_DA_ENTREGA,
  MAXIMO_DE_TELEFONES_DO_BUFFET,
  MENSAGEM_ENTREGA_DE_OUTRO,
  type AtribuicaoDaEntrega,
  type ContatoDoBuffet,
  type EntregaDoEntregador,
  type NovaAtribuicao,
  type PainelDoEntregador,
} from '@/dominio/atribuicao';
import { ErroDeAcesso } from '@/dominio/erros';
import {
  errosDaConta,
  MENSAGEM_CONTA_DESATIVADA,
  MENSAGEM_LOGIN_OU_SENHA,
  MENSAGEM_MEMBRO_NAO_ENCONTRADO,
  MENSAGEM_SEM_ACESSO_AS_ENTREGAS,
  normalizarLogin,
  semSenha,
  type DadosDaConta,
  type ContaDaEquipe,
  type ContaGuardada,
} from '@/dominio/usuarios';
import {
  MENSAGEM_JA_NESSA_SITUACAO,
  MENSAGEM_PEDIDO_CANCELADO,
  MENSAGEM_PEDIDO_NA_LIXEIRA,
  MENSAGEM_PEDIDO_NAO_ENCONTRADO,
  type MudancaEmLote,
  type Pedido,
  type ResultadoDaMudanca,
} from '@/dominio/pedidos';
import type { Veiculo } from '@/dominio/veiculos';

export interface RepositoriosDeEntregas {
  /**
   * As contas da equipe (Entregador e Cozinha), cadastradas pelo administrador. Nenhum método devolve o resumo da
   * senha. `salvar` cria (sem `id`; senha obrigatória) ou edita (senha em branco continua a mesma; preenchida é
   * redefinida; `ativo: false` desativa). `entrar` recusa a conta desativada.
   */
  usuarios: {
    listar(): Promise<ContaDaEquipe[]>;
    obter(id: string): Promise<ContaDaEquipe | undefined>;
    salvar(dados: DadosDaConta): Promise<ContaDaEquipe>;
    entrar(login: string, senha: string): Promise<ContaDaEquipe>;
  };
  /**
   * O acesso do entregador. `contaId` é a conta de quem está agindo: precisa existir, estar ativa e ter o perfil
   * Entregador. `painel` devolve só as entregas atribuídas a ela que estão Em Transporte (as atribuídas que ainda não
   * saíram não aparecem) e as que ela já entregou, só com o necessário para entregar (sem valores nem pagamento).
   * `marcarComoEntregue` é a única mudança possível e só vale para o pedido dela Em Transporte: recusa o pedido de outra
   * pessoa e o que ainda não saiu para entrega; grava quando e quem.
   */
  entregador: {
    painel(contaId: string): Promise<PainelDoEntregador>;
    marcarComoEntregue(contaId: string, pedidoId: string): Promise<EntregaDoEntregador>;
  };
  /**
   * O contato do responsável pelo buffet (Configurações); `null` = não configurado. Nome e telefones vazios apagam;
   * preenchido, precisa do nome e de pelo menos um telefone com DDD (o primeiro é o principal; a ordem fica).
   */
  contatoDoBuffet: { obter(): Promise<ContatoDoBuffet | null>; salvar(c: ContatoDoBuffet | null): Promise<void> };
}

/**
 * `pedidos.atribuirEntrega`: guarda no pedido quem leva a entrega (`null` tira). Confere tudo de novo: o entregador
 * precisa ser uma conta ativa com o perfil Entregador; o aplicativo precisa de nome; o veículo precisa existir.
 * Atribuir a outra pessoa tira o pedido da lista da anterior.
 */
export type AtribuirEntrega = (pedidoId: string, nova: NovaAtribuicao) => Promise<void>;

export const CHAVE_DA_EQUIPE = 'encomendas:equipe';
export const CHAVE_DO_CONTATO_DO_BUFFET = 'encomendas:contato-do-buffet';

export const MENSAGEM_AINDA_NAO_PODE_ENTREGAR = 'Este Pedido Ainda Não Pode Ser Marcado como Entregue. Fale com o Responsável pelo Buffet.';
export const MENSAGEM_JA_ENTREGUE = 'Este Pedido Já Foi Marcado como Entregue.';

/** O que esta parte precisa do repositório principal. */
interface Base {
  ler<T>(chave: string, padrao: () => T): T;
  gravar(chave: string, valor: unknown): void;
  /** Os pedidos como ficam na lista (sem o arquivo do comprovante). */
  pedidos(): Pedido[];
  gravarPedidos(todos: Pedido[]): void;
  veiculos(): Veiculo[];
  /** A troca de situação de sempre (`pedidos.mudarEmLote`): as regras da entrega ficam num lugar só. */
  mudarEmLote(mudanca: MudancaEmLote): Promise<ResultadoDaMudanca[]>;
}

const texto = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const telefoneValido = (v: string) => [10, 11].includes(v.replace(/\D/g, '').length);

/** O pedido está atribuído a esta conta de entregador? */
const ehDoEntregador = (p: Pedido, contaId: string) => !p.excluidoEm && !p.cancelamento && p.atribuicao?.modalidade === 'entregador' && p.atribuicao.entregadorId === contaId;

/** O pedido como o entregador recebe: nada de valores, pagamento, comprovante ou e-mail do cliente. */
function paraOEntregador(p: Pedido): EntregaDoEntregador {
  const base = { id: p.id, numero: p.numero, situacaoDaEntrega: p.situacaoDaEntrega };
  if (p.situacaoDaEntrega === 'Entregue') {
    // entregue: o endereço, os contatos e os itens não são mais necessários
    const confirmada = p.entregaConfirmada && { em: p.entregaConfirmada.em, porNome: p.entregaConfirmada.porNome };
    return { ...base, cliente: { nome: p.dados.nomeCompleto }, ...(confirmada && { entregaConfirmada: confirmada }) };
  }
  return {
    ...base,
    cliente: { nome: p.dados.nomeCompleto, contato: p.dados.whatsapp },
    ...(p.endereco && { endereco: p.endereco }),
    ...(p.horarioParaReceber && { horarioParaReceber: p.horarioParaReceber }),
    ...(p.responsavelPeloRecebimento && { responsavelPeloRecebimento: p.responsavelPeloRecebimento }),
    itens: p.itens.map((i) => ({ nome: i.nome, modo: i.modo, quantidade: i.quantidade })),
  };
}

export function criarRepositoriosDeEntregas(base: Base): RepositoriosDeEntregas & { atribuirEntrega: AtribuirEntrega } {
  const { ler, gravar } = base;
  const equipe = () => ler<ContaGuardada[]>(CHAVE_DA_EQUIPE, () => []);
  // o contato guardado antes, com um telefone só, vira a lista de um telefone
  const contato = () => contatoDoBuffetLido(ler<unknown>(CHAVE_DO_CONTATO_DO_BUFFET, () => null));

  /** A conta de quem está agindo: existe, está ativa e é de entregador. Senão, nada feito. */
  function exigirEntregador(contaId: unknown): ContaGuardada {
    const membro = typeof contaId === 'string' ? equipe().find((m) => m.id === contaId) : undefined;
    if (!membro) throw new ErroDeAcesso(MENSAGEM_MEMBRO_NAO_ENCONTRADO);
    if (!membro.ativo) throw new ErroDeAcesso(MENSAGEM_CONTA_DESATIVADA);
    if (membro.perfil !== 'entregador') throw new ErroDeAcesso(MENSAGEM_SEM_ACESSO_AS_ENTREGAS);
    return membro;
  }

  /** A atribuição conferida e limpa, pronta para o pedido. */
  function atribuicaoConferida(nova: NonNullable<NovaAtribuicao>): AtribuicaoDaEntrega {
    if (nova.modalidade === 'entregador') {
      const quem = equipe().find((m) => m.id === nova.entregadorId);
      if (!quem || quem.perfil !== 'entregador' || !quem.ativo) throw new ErroDeAcesso('Escolha um Entregador Ativo.');
      return { modalidade: 'entregador', entregadorId: quem.id };
    }
    if (nova.modalidade === 'aplicativo') {
      const aplicativo = texto(nova.aplicativo).slice(0, 40);
      if (!aplicativo) throw new ErroDeAcesso('Informe o Nome do Aplicativo.');
      // o nome da lista fica sempre escrito do mesmo jeito
      const daLista = APLICATIVOS_DE_ENTREGA.find((a) => a.toLowerCase() === aplicativo.toLowerCase());
      const observacoes = texto(nova.observacoes).slice(0, MAXIMO_DAS_OBSERVACOES_DA_ENTREGA).trim();
      return { modalidade: 'aplicativo', aplicativo: daLista ?? aplicativo, ...(observacoes && { observacoes }) };
    }
    if (nova.modalidade === 'carro' || nova.modalidade === 'moto') return { modalidade: nova.modalidade };
    throw new ErroDeAcesso('Atribuição Inválida.');
  }

  return {
    usuarios: {
      listar: async () => equipe().map(semSenha),
      obter: async (id) => {
        const membro = equipe().find((m) => m.id === id);
        return membro && semSenha(membro);
      },
      salvar: async (dados) => {
        const d = dados ?? ({} as DadosDaConta);
        const erros = Object.values(errosDaConta(d, equipe()));
        if (erros.length) throw new ErroDeAcesso(`${erros.join('. ')}.`);
        const resumo = d.senha ? await resumoDaSenha(d.senha) : undefined;
        const todos = equipe(); // lido depois do await, para não perder conta criada no intervalo
        const atual = d.id === undefined ? undefined : todos.find((m) => m.id === d.id);
        if (d.id !== undefined && !atual) throw new ErroDeAcesso(MENSAGEM_MEMBRO_NAO_ENCONTRADO);
        const login = normalizarLogin(d.login);
        if (todos.some((m) => m.id !== atual?.id && m.login === login)) throw new ErroDeAcesso('Já Existe um Usuário com Esse E-mail ou Nome de Usuário.');
        const salvo: ContaGuardada = {
          id: atual?.id ?? globalThis.crypto.randomUUID(),
          nome: texto(d.nome),
          contato: d.contato.trim(),
          login,
          perfil: d.perfil,
          ativo: typeof d.ativo === 'boolean' ? d.ativo : (atual?.ativo ?? true),
          criadoEm: atual?.criadoEm ?? new Date().toISOString(),
          resumoDaSenha: resumo ?? atual!.resumoDaSenha,
        };
        gravar(CHAVE_DA_EQUIPE, atual ? todos.map((m) => (m.id === salvo.id ? salvo : m)) : [...todos, salvo]);
        return semSenha(salvo);
      },
      entrar: async (login, senha) => {
        const resumo = await resumoDaSenha(typeof senha === 'string' ? senha : '');
        const membro = equipe().find((m) => m.login === normalizarLogin(typeof login === 'string' ? login : '') && m.resumoDaSenha === resumo);
        if (!membro) throw new ErroDeAcesso(MENSAGEM_LOGIN_OU_SENHA);
        if (!membro.ativo) throw new ErroDeAcesso(MENSAGEM_CONTA_DESATIVADA);
        return semSenha(membro);
      },
    },
    entregador: {
      painel: async (contaId) => {
        const membro = exigirEntregador(contaId);
        const dele = base.pedidos().filter((p) => ehDoEntregador(p, membro.id));
        // só o que já saiu para entrega: o pedido atribuído que ainda está na cozinha não aparece
        const aFazer = dele.filter((p) => p.situacaoDaEntrega === 'Em transporte').sort((a, b) => a.numero - b.numero);
        const feitas = dele
          .filter((p) => p.situacaoDaEntrega === 'Entregue')
          .sort((a, b) => (b.entregaConfirmada?.em ?? '').localeCompare(a.entregaConfirmada?.em ?? '') || b.numero - a.numero);
        return { entregas: [...aFazer, ...feitas].map(paraOEntregador), contatoDoBuffet: contato() };
      },
      marcarComoEntregue: async (contaId, pedidoId) => {
        const membro = exigirEntregador(contaId);
        const pedido = base.pedidos().find((p) => p.id === pedidoId);
        // pedido que não existe, na lixeira ou de outra pessoa: a mesma recusa (não conta o que existe)
        if (!pedido || !ehDoEntregador(pedido, membro.id)) throw new ErroDeAcesso(MENSAGEM_ENTREGA_DE_OUTRO);
        if (pedido.situacaoDaEntrega === 'Entregue') throw new ErroDeAcesso(MENSAGEM_JA_ENTREGUE);
        if (pedido.situacaoDaEntrega !== 'Em transporte') throw new ErroDeAcesso(MENSAGEM_AINDA_NAO_PODE_ENTREGAR);
        const [resultado] = await base.mudarEmLote({ ids: [pedido.id], campo: 'situacaoDaEntrega', valor: 'Entregue' });
        if (!resultado?.alterado) throw new ErroDeAcesso(resultado?.motivo === MENSAGEM_JA_NESSA_SITUACAO ? MENSAGEM_JA_ENTREGUE : MENSAGEM_AINDA_NAO_PODE_ENTREGAR);
        const entregaConfirmada = { em: new Date().toISOString(), porId: membro.id, porNome: membro.nome };
        const todos = base.pedidos().map((p) => (p.id === pedido.id ? { ...p, entregaConfirmada } : p));
        base.gravarPedidos(todos);
        return paraOEntregador(todos.find((p) => p.id === pedido.id)!);
      },
    },
    contatoDoBuffet: {
      obter: async () => contato(),
      salvar: async (c) => {
        const nome = texto(c?.nome);
        const lista: unknown[] = Array.isArray(c?.telefones) ? c.telefones : [];
        const telefones = lista.map(texto).filter(Boolean);
        if (!nome && !telefones.length) return gravar(CHAVE_DO_CONTATO_DO_BUFFET, null);
        if (!nome) throw new ErroDeAcesso('Informe o Nome do Responsável.');
        if (!telefones.length) throw new ErroDeAcesso('Informe pelo Menos um Telefone com DDD.');
        if (telefones.length > MAXIMO_DE_TELEFONES_DO_BUFFET) throw new ErroDeAcesso(`No Máximo ${MAXIMO_DE_TELEFONES_DO_BUFFET} Telefones.`);
        if (!telefones.every(telefoneValido)) throw new ErroDeAcesso('Telefone com DDD.');
        gravar(CHAVE_DO_CONTATO_DO_BUFFET, { nome, telefones });
      },
    },
    atribuirEntrega: async (pedidoId, nova) => {
      const todos = base.pedidos();
      const atual = todos.find((p) => p.id === pedidoId);
      if (!atual) throw new ErroDeAcesso(MENSAGEM_PEDIDO_NAO_ENCONTRADO);
      if (atual.excluidoEm) throw new ErroDeAcesso(MENSAGEM_PEDIDO_NA_LIXEIRA);
      if (atual.cancelamento) throw new ErroDeAcesso(MENSAGEM_PEDIDO_CANCELADO);
      const { atribuicao: _antiga, veiculoId: veiculoAtual, ...sem } = atual;
      let novo: Pedido = sem;
      if (nova) {
        const atribuicao = atribuicaoConferida(nova);
        novo = { ...sem, atribuicao };
        // só o carro e a moto do buffet guardam veículo: `null` tira, sem o campo fica o que o pedido já tinha
        if (atribuicao.modalidade === 'carro' || atribuicao.modalidade === 'moto') {
          const veiculoId = nova.veiculoId === undefined ? veiculoAtual : nova.veiculoId;
          if (typeof nova.veiculoId === 'string' && !base.veiculos().some((v) => v.id === nova.veiculoId)) throw new ErroDeAcesso('Veículo Não Encontrado.');
          if (veiculoId) novo = { ...novo, veiculoId };
        }
      }
      base.gravarPedidos(todos.map((p) => (p.id === atual.id ? novo : p)));
    },
  };
}
