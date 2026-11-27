/**
 * A parte dos repositórios que cuida dos usuários (as contas de acesso da equipe), do cadastro dos entregadores, da atribuição das entregas e do acesso do entregador (etapa 2). Fica
 * num arquivo próprio e é montada dentro de `criarRepositoriosLocais`, por isso roda no servidor como o resto.
 *
 * As regras do entregador valem AQUI, não só na tela: os métodos de `entregador` recebem o id da conta de quem está
 * agindo e só devolvem ou mudam o que está atribuído a essa conta (conta desativada ou de outro perfil não recebe nada).
 * Desde 14/10/2026 o servidor confere quem pede (`server/politica.ts`): para o entregador, esse id vem SEMPRE da sessão
 * dele no servidor, nunca do que a tela manda; e ele não chama nenhum outro método.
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
  type IdentificacaoDoBuffet,
  type NovaAtribuicao,
  type PainelDoEntregador,
} from '@/dominio/atribuicao';
import {
  ehTipoDeVeiculo,
  entregadoresLidos,
  errosDoEntregador,
  MAXIMO_DAS_OBSERVACOES_DO_ENTREGADOR,
  mensagensDosErros,
  telefonesPreenchidos,
  temErros,
  type DadosDoEntregador,
  type Entregador,
  type EntregadorNaTela,
} from '@/dominio/entregadores';
import { ErroDeAcesso } from '@/dominio/erros';
import {
  errosDaConta,
  MENSAGEM_CONTA_DESATIVADA,
  MENSAGEM_EMAIL_REPETIDO,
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
  ehRetirada,
  MENSAGEM_JA_NESSA_SITUACAO,
  MENSAGEM_PEDIDO_CANCELADO,
  MENSAGEM_RETIRADA_SEM_ENTREGADOR,
  MENSAGEM_PEDIDO_NA_LIXEIRA,
  MENSAGEM_PEDIDO_NAO_ENCONTRADO,
  type MudancaEmLote,
  type Pedido,
  type ResultadoDaMudanca,
} from '@/dominio/pedidos';
import { MENSAGEM_VEICULO_SEM_TIPO, type Veiculo } from '@/dominio/veiculos';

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
   * O cadastro dos entregadores (Entregas › Entregadores), com todos os dados de cada um. `listar` traz também as contas
   * de entregador de antes do cadastro (o id é o da conta) e o login de quem tem acesso, nunca a senha. `salvar`
   * cadastra (sem `id`) ou edita, e cria ou atualiza o acesso à tela do entregador (a conta da equipe com o perfil
   * Entregador): o login preenchido dá o acesso (a senha é obrigatória na primeira vez); o nome, o primeiro telefone e o
   * ativo do cadastro valem também para a conta. Ninguém é apagado: desativado, sai da lista de atribuir e não entra.
   */
  entregadores: {
    listar(): Promise<EntregadorNaTela[]>;
    salvar(dados: DadosDoEntregador): Promise<EntregadorNaTela>;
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
export const CHAVE_DOS_ENTREGADORES = 'encomendas:entregadores';

export const MENSAGEM_AINDA_NAO_PODE_ENTREGAR = 'Este pedido ainda não pode ser marcado como entregue. Fale com o responsável pela loja.';
export const MENSAGEM_JA_ENTREGUE = 'Este pedido já foi marcado como entregue.';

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
  /** O nome do buffet (Configurações) e o logo, para o topo da tela do entregador. */
  buffet(): IdentificacaoDoBuffet;
}

const texto = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const telefoneValido = (v: string) => [10, 11].includes(v.replace(/\D/g, '').length);

/**
 * O pedido está atribuído a este entregador? `ids`: o id da conta e os dos cadastros ligados a ela. A retirada (o cliente
 * busca no buffet) nunca é de entregador nenhum, nem com uma atribuição antiga guardada.
 */
const ehDoEntregador = (p: Pedido, ids: ReadonlySet<string>) =>
  !p.excluidoEm && !p.cancelamento && !ehRetirada(p) && p.atribuicao?.modalidade === 'entregador' && !!p.atribuicao.entregadorId && ids.has(p.atribuicao.entregadorId);

const textoOuVazio = (v: unknown) => (typeof v === 'string' ? v : '');

/**
 * O pedido como o entregador recebe (privacidade do cliente, 26/10/2026): um objeto NOVO, campo a campo, nunca uma
 * cópia de partes do pedido (um campo novo no pedido não vaza sozinho). Nada de telefone, WhatsApp, e-mail, CPF, conta
 * do cliente, valores, pagamento ou comprovante. Quem recebe: só o nome (o responsável pelo recebimento ou o cliente).
 */
function paraOEntregador(p: Pedido): EntregaDoEntregador {
  const quemRecebe = textoOuVazio(p.responsavelPeloRecebimento?.nome).trim() || textoOuVazio(p.dados?.nomeCompleto).trim();
  // o pedido de teste (12/11/2026): só a marca, para o entregador saber
  const base = { id: p.id, numero: p.numero, situacaoDaEntrega: p.situacaoDaEntrega, quemRecebe, ...(p.teste && { teste: true as const }) };
  if (p.situacaoDaEntrega === 'Entregue') {
    // entregue: o endereço e os itens não são mais necessários
    const confirmada = p.entregaConfirmada && { em: p.entregaConfirmada.em, porNome: p.entregaConfirmada.porNome };
    return { ...base, ...(confirmada && { entregaConfirmada: confirmada }) };
  }
  const e = p.endereco;
  const h = p.horarioParaReceber;
  return {
    ...base,
    ...(e && {
      endereco: {
        cep: textoOuVazio(e.cep),
        logradouro: textoOuVazio(e.logradouro),
        numero: textoOuVazio(e.numero),
        complemento: textoOuVazio(e.complemento),
        bairro: textoOuVazio(e.bairro),
        cidade: textoOuVazio(e.cidade),
        uf: textoOuVazio(e.uf),
        ...(e.referencia && { referencia: textoOuVazio(e.referencia) }),
      },
    }),
    ...(h && { horarioParaReceber: { periodo: h.periodo, ...(h.de && { de: h.de }), ...(h.ate && { ate: h.ate }) } }),
    itens: p.itens.map((i) => ({ nome: i.nome, modo: i.modo, quantidade: i.quantidade, ...(i.pesoEscolhido && { pesoEscolhido: i.pesoEscolhido }) })),
  };
}

export function criarRepositoriosDeEntregas(base: Base): RepositoriosDeEntregas & { atribuirEntrega: AtribuirEntrega } {
  const { ler, gravar } = base;
  const equipe = () => ler<ContaGuardada[]>(CHAVE_DA_EQUIPE, () => []);
  // o contato guardado antes, com um telefone só, vira a lista de um telefone
  const contato = () => contatoDoBuffetLido(ler<unknown>(CHAVE_DO_CONTATO_DO_BUFFET, () => null));

  const guardados = () => ler<Entregador[]>(CHAVE_DOS_ENTREGADORES, () => []);
  /** Os entregadores do cadastro e as contas de entregador de antes dele. */
  const entregadores = () => entregadoresLidos(guardados(), equipe().map(semSenha));
  /** O id da conta e os dos cadastros ligados a ela: as entregas atribuídas a qualquer um são desta pessoa. */
  const idsDaPessoa = (contaId: string) => new Set([contaId, ...entregadores().filter((e) => e.contaId === contaId).map((e) => e.id)]);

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
      const quem = entregadores().find((e) => e.id === nova.entregadorId);
      if (!quem || !quem.ativo) throw new ErroDeAcesso('Escolha um entregador ativo.');
      if (nova.tipoDeVeiculo !== undefined && !ehTipoDeVeiculo(nova.tipoDeVeiculo)) throw new ErroDeAcesso('Escolha moto ou carro.');
      return { modalidade: 'entregador', entregadorId: quem.id, ...(nova.tipoDeVeiculo && { tipoDeVeiculo: nova.tipoDeVeiculo }) };
    }
    if (nova.modalidade === 'aplicativo') {
      const aplicativo = texto(nova.aplicativo).slice(0, 40);
      if (!aplicativo) throw new ErroDeAcesso('Informe o nome do aplicativo.');
      // o nome da lista fica sempre escrito do mesmo jeito
      const daLista = APLICATIVOS_DE_ENTREGA.find((a) => a.toLowerCase() === aplicativo.toLowerCase());
      const observacoes = texto(nova.observacoes).slice(0, MAXIMO_DAS_OBSERVACOES_DA_ENTREGA).trim();
      return { modalidade: 'aplicativo', aplicativo: daLista ?? aplicativo, ...(observacoes && { observacoes }) };
    }
    throw new ErroDeAcesso('Atribuição inválida.');
  }

  /** Cria ou edita a conta da equipe (a mesma regra para Acessos da Equipe e para o acesso do entregador). */
  async function salvarConta(dados: DadosDaConta): Promise<ContaDaEquipe> {
    const d = dados ?? ({} as DadosDaConta);
    const erros = Object.values(errosDaConta(d, equipe()));
    if (erros.length) throw new ErroDeAcesso(erros.join(' '));
    const resumo = d.senha ? await resumoDaSenha(d.senha) : undefined;
    const todos = equipe(); // lido depois do await, para não perder conta criada no intervalo
    const atual = d.id === undefined ? undefined : todos.find((m) => m.id === d.id);
    if (d.id !== undefined && !atual) throw new ErroDeAcesso(MENSAGEM_MEMBRO_NAO_ENCONTRADO);
    const login = normalizarLogin(d.login);
    if (todos.some((m) => m.id !== atual?.id && m.login === login)) throw new ErroDeAcesso(MENSAGEM_EMAIL_REPETIDO);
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
  }

  return {
    entregadores: {
      listar: async () => entregadores(),
      salvar: async (dados) => {
        const d = (dados ?? {}) as DadosDoEntregador;
        const atual = d.id === undefined ? undefined : entregadores().find((e) => e.id === d.id);
        if (d.id !== undefined && !atual) throw new ErroDeAcesso('Entregador não encontrado.');
        const erros = errosDoEntregador(d, equipe(), atual?.contaId);
        if (temErros(erros)) throw new ErroDeAcesso(mensagensDosErros(erros).join(' '));
        const telefones = telefonesPreenchidos(d.telefones);
        const ativo = typeof d.ativo === 'boolean' ? d.ativo : (atual?.ativo ?? true);
        const nome = texto(d.nome);
        // o acesso: a conta da equipe com o perfil Entregador, criada ou atualizada com os dados do cadastro
        const login = texto(d.login);
        const conta = login
          ? await salvarConta({ ...(atual?.contaId && { id: atual.contaId }), nome, contato: telefones[0], login, perfil: 'entregador', ...(d.senha && { senha: d.senha }), ativo })
          : undefined;
        const observacoes = texto(d.observacoes).slice(0, MAXIMO_DAS_OBSERVACOES_DO_ENTREGADOR);
        const salvo: Entregador = {
          id: atual?.id ?? globalThis.crypto.randomUUID(),
          nome,
          telefones,
          ...(ehTipoDeVeiculo(d.tipoDeVeiculo) && { tipoDeVeiculo: d.tipoDeVeiculo }),
          vinculo: d.vinculo,
          ...(observacoes && { observacoes }),
          ativo,
          ...(conta && { contaId: conta.id }),
          criadoEm: atual?.criadoEm ?? new Date().toISOString(),
        };
        // lido de novo depois do await; as contas de antes do cadastro passam a ser guardadas aqui também (a conta que
        // acabou de ser criada para este cadastro não vira outro entregador)
        const todos = entregadores()
          .filter((e) => e.id === salvo.id || !salvo.contaId || e.contaId !== salvo.contaId)
          .map(({ login: _login, ...e }) => e);
        gravar(CHAVE_DOS_ENTREGADORES, todos.some((e) => e.id === salvo.id) ? todos.map((e) => (e.id === salvo.id ? salvo : e)) : [...todos, salvo]);
        return entregadores().find((e) => e.id === salvo.id)!;
      },
    },
    usuarios: {
      listar: async () => equipe().map(semSenha),
      obter: async (id) => {
        const membro = equipe().find((m) => m.id === id);
        return membro && semSenha(membro);
      },
      salvar: salvarConta,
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
        const ids = idsDaPessoa(membro.id);
        const dele = base.pedidos().filter((p) => ehDoEntregador(p, ids));
        // só o que já saiu para entrega: o pedido atribuído que ainda está na cozinha não aparece
        const aFazer = dele.filter((p) => p.situacaoDaEntrega === 'Em transporte').sort((a, b) => a.numero - b.numero);
        const feitas = dele
          .filter((p) => p.situacaoDaEntrega === 'Entregue')
          .sort((a, b) => (b.entregaConfirmada?.em ?? '').localeCompare(a.entregaConfirmada?.em ?? '') || b.numero - a.numero);
        return { entregas: [...aFazer, ...feitas].map(paraOEntregador), contatoDoBuffet: contato(), buffet: base.buffet() };
      },
      marcarComoEntregue: async (contaId, pedidoId) => {
        const membro = exigirEntregador(contaId);
        const pedido = base.pedidos().find((p) => p.id === pedidoId);
        // pedido que não existe, na lixeira ou de outra pessoa: a mesma recusa (não conta o que existe)
        if (!pedido || !ehDoEntregador(pedido, idsDaPessoa(membro.id))) throw new ErroDeAcesso(MENSAGEM_ENTREGA_DE_OUTRO);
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
        if (!nome) throw new ErroDeAcesso('Informe o nome do responsável.');
        if (!telefones.length) throw new ErroDeAcesso('Informe pelo menos um telefone com DDD.');
        if (telefones.length > MAXIMO_DE_TELEFONES_DO_BUFFET) throw new ErroDeAcesso(`No máximo ${MAXIMO_DE_TELEFONES_DO_BUFFET} telefones.`);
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
      // a retirada não tem entregador nem veículo (tirar o que estiver guardado continua valendo)
      if (nova && ehRetirada(atual)) throw new ErroDeAcesso(MENSAGEM_RETIRADA_SEM_ENTREGADOR);
      const { atribuicao: _antiga, veiculoId: veiculoAtual, ...sem } = atual;
      let novo: Pedido = sem;
      if (nova) {
        const atribuicao = atribuicaoConferida(nova);
        novo = { ...sem, atribuicao };
        // só o Entregador Particular guarda veículo (do tipo escolhido): `null` tira, sem o campo fica o que o pedido já tinha
        if (atribuicao.modalidade === 'entregador' && nova.modalidade === 'entregador') {
          const veiculoId = nova.veiculoId === undefined ? veiculoAtual : nova.veiculoId;
          if (typeof nova.veiculoId === 'string') {
            const veiculo = base.veiculos().find((v) => v.id === nova.veiculoId);
            if (!veiculo) throw new ErroDeAcesso('Veículo não encontrado.');
            // o veículo sem tipo não vale até ganhar o tipo em Veículos (nada é adivinhado)
            if (!veiculo.tipo) throw new ErroDeAcesso(MENSAGEM_VEICULO_SEM_TIPO);
            if (atribuicao.tipoDeVeiculo && veiculo.tipo !== atribuicao.tipoDeVeiculo) throw new ErroDeAcesso('O veículo não é do tipo escolhido.');
          }
          if (veiculoId) novo = { ...novo, veiculoId };
        }
      }
      base.gravarPedidos(todos.map((p) => (p.id === atual.id ? novo : p)));
    },
  };
}
