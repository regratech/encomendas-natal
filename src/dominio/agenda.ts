/**
 * Agenda das encomendas: tudo o que vale aqui (prazo, endereço de retirada, datas, horários e limites) é a dona quem
 * configura no ADM. A agenda começa vazia.
 * REGRA PENDENTE: nenhuma data, horário ou limite vem fixo no código; a taxa de entrega continua "a combinar".
 */

export type TipoDeEntrega = 'entrega' | 'retirada';
export const TIPOS_DE_ENTREGA: readonly TipoDeEntrega[] = ['entrega', 'retirada'];
export const NOME_DO_TIPO: Record<TipoDeEntrega, string> = { entrega: 'Entrega', retirada: 'Retirada' };

export interface DataDaAgenda {
  id: string;
  /** 'AAAA-MM-DD' */
  data: string;
  /** Faixas "10:00–12:00". */
  horarios: string[];
  /** Pedidos aceitos na data; sem o campo, sem limite. */
  limite?: number;
  tipos: TipoDeEntrega[];
}

export interface Agenda {
  /** Data e hora locais 'AAAA-MM-DDTHH:MM'; sem o campo, sem prazo. */
  prazoFinal?: string;
  /** Vazio = retirada no local desligada. */
  enderecoRetirada: string;
  datas: DataDaAgenda[];
}

export const AGENDA_VAZIA: Agenda = { enderecoRetirada: '', datas: [] };

/** Como o cliente recebe a encomenda (pedidos antigos não têm). */
export interface EntregaDoPedido {
  tipo: TipoDeEntrega;
  data?: string;
  horario?: string;
  /** Na retirada: cópia do endereço de retirada da hora do pedido (pedidos antigos não têm). */
  enderecoRetirada?: string;
}

/** O mínimo de um pedido para contar as vagas de uma data. */
type PedidoNaAgenda = { entrega?: Pick<EntregaDoPedido, 'data'>; excluidoEm?: string };

const doisDigitos = (n: number) => String(n).padStart(2, '0');

/** A data local de `agora`, 'AAAA-MM-DD'. */
export function dataLocal(agora: Date): string {
  return `${agora.getFullYear()}-${doisDigitos(agora.getMonth() + 1)}-${doisDigitos(agora.getDate())}`;
}

/** Pedidos (fora da lixeira) marcados para a data. */
export function pedidosNaData(pedidos: readonly PedidoNaAgenda[], data: string): number {
  return pedidos.filter((p) => !p.excluidoEm && p.entrega?.data === data).length;
}

/** As datas que o cliente pode escolher: do tipo pedido, depois de hoje e com vaga; em ordem. */
export function datasDisponiveis(agenda: Agenda, pedidos: readonly PedidoNaAgenda[], tipo: TipoDeEntrega, agora: Date): DataDaAgenda[] {
  const hoje = dataLocal(agora);
  return agenda.datas
    .filter((d) => d.tipos.includes(tipo) && d.data > hoje && (d.limite === undefined || pedidosNaData(pedidos, d.data) < d.limite))
    .sort((a, b) => a.data.localeCompare(b.data));
}

/**
 * 'sem-datas': a ADM ainda não pôs datas para o tipo (o pedido segue sem data);
 * 'esgotadas': há datas para o tipo, mas todas lotaram ou já passaram (o pedido não segue);
 * 'disponiveis': há o que escolher.
 */
export type SituacaoDasDatas = 'sem-datas' | 'disponiveis' | 'esgotadas';

export function situacaoDasDatas(agenda: Agenda, pedidos: readonly PedidoNaAgenda[], tipo: TipoDeEntrega, agora: Date): SituacaoDasDatas {
  if (!agenda.datas.some((d) => d.tipos.includes(tipo))) return 'sem-datas';
  return datasDisponiveis(agenda, pedidos, tipo, agora).length > 0 ? 'disponiveis' : 'esgotadas';
}

export function mensagemSemDatas(tipo: TipoDeEntrega): string {
  return `Não há mais datas disponíveis para ${tipo === 'entrega' ? 'entrega' : 'retirada'}.`;
}

/** Passou do prazo final (quando há prazo). */
export function encomendasEncerradas(agenda: Agenda, agora: Date): boolean {
  if (!agenda.prazoFinal) return false;
  const prazo = new Date(agenda.prazoFinal);
  return !Number.isNaN(prazo.getTime()) && agora.getTime() >= prazo.getTime();
}

/**
 * Confere a entrega escolhida contra a agenda e os pedidos de agora (na hora de registrar): prazo, retirada ligada,
 * data obrigatória quando o tipo tem datas, vaga na data e horário ainda existente. Sem erro, `undefined`.
 */
export function erroDaEntrega(agenda: Agenda, pedidos: readonly PedidoNaAgenda[], entrega: EntregaDoPedido, agora: Date): string | undefined {
  if (encomendasEncerradas(agenda, agora)) return 'Encomendas encerradas.';
  if (entrega.tipo === 'retirada' && !agenda.enderecoRetirada.trim()) return 'A retirada no local não está mais disponível. Volte ao passo Entrega.';
  const situacao = situacaoDasDatas(agenda, pedidos, entrega.tipo, agora);
  if (!entrega.data) return situacao === 'sem-datas' ? undefined : 'Volte ao passo Entrega e escolha a data.';
  const daData = datasDisponiveis(agenda, pedidos, entrega.tipo, agora).find((d) => d.data === entrega.data);
  if (!daData) return 'Essa data não tem mais vaga. Volte ao passo Entrega e escolha outra.';
  if (daData.horarios.length > 0 && !daData.horarios.includes(entrega.horario ?? '')) {
    return 'Esse horário não está mais disponível. Volte ao passo Entrega e escolha outro.';
  }
  return undefined;
}

const TRACO = '–';
const HORARIO = /^([01]\d|2[0-3]):([0-5]\d)\s*[–-]\s*([01]\d|2[0-3]):([0-5]\d)$/;

/** Formata enquanto digita: "1000" → "10:00", "10001200" → "10:00–12:00". */
export function mascararHorario(texto: string): string {
  const d = texto.replace(/\D/g, '').slice(0, 8);
  const hora = (x: string) => (x.length <= 2 ? x : `${x.slice(0, 2)}:${x.slice(2)}`);
  return d.length <= 4 ? hora(d) : `${hora(d.slice(0, 4))}${TRACO}${hora(d.slice(4))}`;
}

export function erroDoHorario(texto: string): string | undefined {
  const m = HORARIO.exec(texto.trim());
  if (!m) return 'Use o formato 10:00–12:00';
  const inicio = Number(m[1]) * 60 + Number(m[2]);
  const fim = Number(m[3]) * 60 + Number(m[4]);
  return inicio < fim ? undefined : 'O fim vem depois do início';
}

/** "10:00-12:00" → "10:00–12:00" (o traço de faixa). */
function normalizarHorario(texto: string): string {
  const m = HORARIO.exec(texto.trim());
  return m ? `${m[1]}:${m[2]}${TRACO}${m[3]}:${m[4]}` : texto.trim();
}

export function erroDoLimite(texto: string): string | undefined {
  const t = texto.trim();
  if (!t) return undefined;
  return /^\d+$/.test(t) && Number(t) >= 1 ? undefined : 'Número inteiro a partir de 1';
}

/** A agenda como a tela do ADM edita: o limite e o prazo como texto. */
export interface RascunhoDaData {
  id: string;
  data: string;
  horarios: string[];
  limite: string;
  tipos: TipoDeEntrega[];
}
export interface RascunhoDaAgenda {
  prazoFinal: string;
  enderecoRetirada: string;
  datas: RascunhoDaData[];
}

export function rascunhoDaAgenda(a: Agenda): RascunhoDaAgenda {
  return {
    prazoFinal: a.prazoFinal ?? '',
    enderecoRetirada: a.enderecoRetirada,
    datas: a.datas.map((d) => ({ id: d.id, data: d.data, horarios: [...d.horarios], limite: d.limite === undefined ? '' : String(d.limite), tipos: [...d.tipos] })),
  };
}

export function agendaDoRascunho(r: RascunhoDaAgenda): Agenda {
  const agenda: Agenda = {
    enderecoRetirada: r.enderecoRetirada.trim(),
    datas: r.datas
      .map((d) => {
        const data: DataDaAgenda = { id: d.id, data: d.data, horarios: d.horarios.map(normalizarHorario), tipos: TIPOS_DE_ENTREGA.filter((t) => d.tipos.includes(t)) };
        if (d.limite.trim()) data.limite = Number(d.limite.trim());
        return data;
      })
      .sort((a, b) => a.data.localeCompare(b.data)),
  };
  if (r.prazoFinal) agenda.prazoFinal = r.prazoFinal;
  return agenda;
}

export interface ErrosDaData {
  data?: string;
  limite?: string;
  tipos?: string;
  /** Pela posição do horário na lista. */
  horarios?: Record<number, string>;
}

/** Erros de cada data, pelo id (só as datas com algum erro aparecem). */
export function errosDoRascunho(r: RascunhoDaAgenda): Record<string, ErrosDaData> {
  const erros: Record<string, ErrosDaData> = {};
  const vistas = new Set<string>();
  for (const d of r.datas) {
    const e: ErrosDaData = {};
    if (!d.data) e.data = 'Escolha a data';
    else if (vistas.has(d.data)) e.data = 'Data repetida';
    vistas.add(d.data);
    const limite = erroDoLimite(d.limite);
    if (limite) e.limite = limite;
    if (d.tipos.length === 0) e.tipos = 'Marque entrega, retirada ou as duas';
    d.horarios.forEach((h, i) => {
      const erro = erroDoHorario(h);
      if (erro) e.horarios = { ...e.horarios, [i]: erro };
    });
    if (Object.keys(e).length > 0) erros[d.id] = e;
  }
  return erros;
}

export function temErros(erros: Record<string, ErrosDaData>): boolean {
  return Object.keys(erros).length > 0;
}

const DIAS_DA_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** 'AAAA-MM-DD' → "qui, 24/12". */
export function formatarDataCurta(data: string): string {
  const [ano, mes, dia] = data.split('-').map(Number);
  const d = new Date(ano, mes - 1, dia);
  return `${DIAS_DA_SEMANA[d.getDay()]}, ${doisDigitos(dia)}/${doisDigitos(mes)}`;
}

/** "Entrega · qui, 24/12 · 10:00–12:00" (o que houver). */
export function rotuloDaEntrega(e: EntregaDoPedido): string {
  return [NOME_DO_TIPO[e.tipo], e.data && formatarDataCurta(e.data), e.horario].filter(Boolean).join(' · ');
}
