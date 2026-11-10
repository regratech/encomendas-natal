import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownToLine, ArrowRight, Scale, Trash2, type LucideIcon } from 'lucide-react';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Label } from '@/componentes/ui/label';
import { Seletor } from '@/componentes/ui/seletor';
import { invalidarEstoque } from '@/dados/consultas-estoque';
import { useAcesso, useRepositorios } from '@/dados/contexto';
import { lerNumero, numeroBR } from '@/dominio/dinheiro';
import { ErroDeAcesso } from '@/dominio/erros';
import { ajusteParaSaldo, motivoDaPerda, MOTIVOS_DA_PERDA, OUTRO_MOTIVO, previaDoSaldo, type AlvoDoEstoque, type Movimentacao, type NovaMovimentacao, type TipoDeMovimentacao } from '@/dominio/estoque';
import { converter, mesmaGrandeza, UNIDADES, type SituacaoDoEstoque, type Unidade } from '@/dominio/insumos';
import { emFrase, rotuloDoValor } from '@/lib/titulo';
import { cn } from '@/lib/utils';

/** Minúsculas e sem acento, para as buscas ignorarem os dois. */
export function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** "2,5 kg" (até três casas). */
export const quantidadeComUnidade = (quantidade: number, unidade: string) => `${numeroBR(quantidade, 3)} ${unidade}`;
/** "+2,5 kg" ou "−1 kg": o sinal diz se entrou ou saiu. */
export const quantidadeComSinal = (quantidade: number, unidade: string) => `${quantidade < 0 ? '−' : quantidade > 0 ? '+' : ''}${numeroBR(Math.abs(quantidade), 3)} ${unidade}`;

/** O número de um campo de formulário como texto ("12,5"); vazio quando não há. */
export const textoDoNumero = (n: number | undefined) => (n === undefined ? '' : String(n).replace('.', ','));

/** A mensagem de uma regra recusada (do domínio ou do servidor), escrita como as telas do estoque; senão, `padrao`. */
export function mensagemDoErro(erro: unknown, padrao: string): string {
  return erro instanceof ErroDeAcesso ? emFrase(erro.message) : padrao;
}

export const ROTULO_DO_TIPO: Record<TipoDeMovimentacao, string> = {
  compra: 'Entrada (compra)',
  producao: 'Produção',
  consumo: 'Consumo',
  perda: 'Perda',
  ajuste: 'Ajuste',
};
/** O nome do botão de cada lançamento. */
export const ROTULO_DA_ACAO: Record<TipoDeMovimentacao, string> = { compra: 'Entrada', producao: 'Produção', consumo: 'Consumo', perda: 'Perda', ajuste: 'Ajuste' };

/** De onde a movimentação veio, em palavras ("manual", "compra:<item>", "receita:<id>"); outra origem aparece como está. */
export function rotuloDaOrigem(origem: string): string {
  if (origem === 'manual') return 'Manual';
  if (origem.startsWith('compra:')) return 'Lista de compras';
  if (origem.startsWith('receita:')) return 'Receita';
  if (origem.startsWith('tarefa:')) return 'Tarefa de produção';
  if (origem.startsWith('producao-do-preparo:')) return 'Produção do preparo';
  if (origem === 'importacao') return 'Importação de planilha';
  if (origem === 'inventario') return 'Inventário';
  return origem;
}

export const dataEHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const TOM_DO_SELO: Record<SituacaoDoEstoque, string> = {
  Normal: 'bg-success-suave text-success',
  Baixo: 'bg-accent text-accent-foreground',
  Zerado: 'bg-destructive/10 text-destructive',
};

/** O selo da situação do estoque: Normal, Baixo ou Zerado. */
export function SeloDoEstoque({ situacao }: { situacao: SituacaoDoEstoque }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold', TOM_DO_SELO[situacao])}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      {situacao}
    </span>
  );
}

/** O selo do insumo marcado como "Não uso" (pedido da dona de 03/11/2026): fica no lugar do selo do estoque. */
export function SeloNaoUso() {
  return <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-semibold text-muted-foreground">Não uso</span>;
}

/** Um valor com o seu rótulo pequeno em cima (as "colunas" de cada item, que no celular ficam empilhadas). */
export function Dado({ rotulo, children, className }: { rotulo: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <dt className="sobretitulo">{rotulo}</dt>
      <dd className="numeros break-words text-sm">{children}</dd>
    </div>
  );
}

/** Janela dos formulários do estoque: uma rolagem só (a da janela), com o título sempre à vista. */
/** `classe`: classes a mais da janela (ex.: outra largura). */
export function Janela({ titulo, aoFechar, larga, classe, children }: { titulo: string; aoFechar(): void; larga?: boolean; classe?: string; children: ReactNode }) {
  return (
    <Dialog open onOpenChange={(aberta) => !aberta && aoFechar()}>
      <DialogContent aria-describedby={undefined} className={cn('max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto p-0', larga && 'max-w-2xl', classe)}>
        <DialogHeader className="sticky top-0 z-10 border-b border-border/60 bg-card px-6 py-4 pr-12">
          <DialogTitle className="break-words">{titulo}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** O rodapé fixo das janelas: Cancelar e a ação principal. */
export function RodapeDaJanela({ aoCancelar, acao, ocupado }: { aoCancelar(): void; acao: string; ocupado?: boolean }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-6 flex flex-col-reverse gap-2 border-t border-border/60 bg-card px-6 py-3 sm:flex-row sm:justify-end">
      <Button type="button" variant="ghost" onClick={aoCancelar}>
        Cancelar
      </Button>
      <Button type="submit" disabled={ocupado}>
        {acao}
      </Button>
    </div>
  );
}

/** Um seletor com o rótulo em cima, como os campos de texto. */
export function CampoSeletor({ rotulo, children, ...props }: { rotulo: string; children: ReactNode } & React.ComponentProps<typeof Seletor>) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      <Seletor id={id} {...props}>
        {children}
      </Seletor>
    </div>
  );
}

/** As mensagens das regras, uma por linha. */
export function ListaDeErros({ erros }: { erros: string[] }) {
  if (!erros.length) return null;
  return (
    <Alerta className="mb-0">
      <ul className="grid gap-0.5">
        {erros.map((e) => (
          <li key={e}>{e}</li>
        ))}
      </ul>
    </Alerta>
  );
}

/** O que tem saldo: um insumo ou um preparo pronto. */
export interface ItemDoEstoque {
  id: string;
  nome: string;
  unidade: Unidade;
  saldo: number;
}

/** Os lançamentos que a dona faz à mão no estoque (o consumo e a produção ficam para a cozinha). */
export const LANCAMENTOS_MANUAIS = ['compra', 'perda', 'ajuste'] as const;
export type LancamentoManual = (typeof LANCAMENTOS_MANUAIS)[number];

/**
 * A cara de cada lançamento: o ícone, o que ele faz com o saldo e o tom (Entrada no verde do "ok", Perda no vermelho
 * do erro, Ajuste no ocre da marca). Os tons são os do sistema, no claro e no escuro.
 */
export const ESTILO_DO_LANCAMENTO: Record<LancamentoManual, { Icone: LucideIcon; efeito: string; descricao: string; tom: string; botao: string }> = {
  compra: {
    Icone: ArrowDownToLine,
    efeito: 'Soma ao saldo',
    descricao: 'Recebimento ou compra: a quantidade que chegou soma ao saldo.',
    tom: 'border-success/30 bg-success-suave text-success',
    botao: 'hover:border-success/50 hover:bg-success-suave/60 aria-[expanded=true]:border-success/60 aria-[expanded=true]:bg-success-suave',
  },
  perda: {
    Icone: Trash2,
    efeito: 'Tira do saldo',
    descricao: 'Descarte, vencimento, deterioração ou outro motivo: a quantidade perdida sai do saldo, nunca mais que o saldo.',
    tom: 'border-destructive/30 bg-destructive/10 text-destructive',
    botao: 'hover:border-destructive/45 hover:bg-destructive/5 aria-[expanded=true]:border-destructive/55 aria-[expanded=true]:bg-destructive/10',
  },
  ajuste: {
    Icone: Scale,
    efeito: 'Corrige pela contagem',
    descricao: 'Digite a quantidade final contada no estoque: o saldo passa a ser esse número, e a diferença fica no histórico.',
    tom: 'border-primary/30 bg-accent text-primary-forte',
    botao: 'hover:border-primary/50 hover:bg-accent/60 aria-[expanded=true]:border-primary/60 aria-[expanded=true]:bg-accent',
  },
};

/**
 * Os três botões dos lançamentos (Entrada, Perda e Ajuste), lado a lado e bem diferentes entre si: ícone, nome e o que
 * fazem com o saldo. O aberto fica marcado (`aria-expanded`); clicar de novo fecha.
 */
export function BotoesDeLancamento({
  aberto,
  controla,
  aoEscolher,
  tipos = LANCAMENTOS_MANUAIS,
}: {
  aberto: LancamentoManual | null;
  controla?: string;
  aoEscolher(tipo: LancamentoManual | null): void;
  /** Os lançamentos oferecidos (o preparo pronto não tem Entrada: ele entra por "Produzir"). */
  tipos?: readonly LancamentoManual[];
}) {
  return (
    <div role="group" aria-label="Lançar no estoque" className={cn('grid gap-2', tipos.length === 2 ? 'grid-cols-2' : 'grid-cols-3')}>
      {tipos.map((tipo) => {
        const { Icone, efeito, tom, botao } = ESTILO_DO_LANCAMENTO[tipo];
        return (
          <button
            key={tipo}
            type="button"
            aria-expanded={aberto === tipo}
            aria-controls={aberto === tipo ? controla : undefined}
            onClick={() => aoEscolher(aberto === tipo ? null : tipo)}
            className={cn(
              'group flex min-w-0 flex-col items-center gap-1.5 rounded-lg border border-border bg-card px-2 py-3 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:gap-2.5 sm:px-3 sm:text-left',
              botao,
            )}
          >
            <span aria-hidden className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full border', tom)}>
              <Icone className="h-[1.1rem] w-[1.1rem]" />
            </span>
            <span className="min-w-0">
              <span className="block text-[14px] font-semibold leading-tight">{ROTULO_DA_ACAO[tipo]}</span>
              <span className="block text-[11.5px] leading-tight text-muted-foreground">{efeito}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface PropsDaMovimentacao {
  alvo: AlvoDoEstoque;
  item: ItemDoEstoque;
  tipo: LancamentoManual;
  /** id do painel (o botão do lançamento aponta para ele). */
  id?: string;
  aoFechar(): void;
  aoLancar(movimentacao: Movimentacao): void;
}

/**
 * O nome de quem entrou como administrador, pelo servidor (o responsável dos lançamentos). `undefined` quando não se sabe
 * (sem servidor, nos testes de tela): então a tela pede o nome digitado, como reserva.
 */
export function useNomeDoAdm(): string | undefined {
  const acesso = useAcesso();
  const q = useQuery({ queryKey: ['sessao', 'nome-do-adm'], queryFn: async () => (await acesso.estado()).nomeDoAdm ?? null, staleTime: 5 * 60_000 });
  return q.data ?? undefined;
}

/**
 * Lançar uma Entrada, uma Perda ou um Ajuste: a única forma de mudar o saldo à mão (revisto em 16/10/2026).
 *  - Entrada: recebimento ou compra; soma ao saldo.
 *  - Perda: descarte, vencimento, deterioração ou outro motivo (o motivo é obrigatório); tira do saldo, nunca mais que
 *    o saldo (a regra recusa e diz quanto há).
 *  - Ajuste: a pessoa digita a quantidade FINAL contada; a tela mostra Saldo Atual → Novo Saldo e a diferença, e quem
 *    lança a diferença é o servidor (`saldoContado`), pelo saldo de agora. O motivo é obrigatório.
 * O responsável é quem entrou (o nome da sessão); sem ele, o nome digitado. A chave da operação nasce quando o painel
 * abre: clicar duas vezes, ou tentar de novo depois de uma falha, nunca lança duas vezes.
 */
export function PainelDeMovimentacao({ alvo, item, tipo, id, aoFechar, aoLancar }: PropsDaMovimentacao) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const campo = useId();
  const nomeDaSessao = useNomeDoAdm();
  const [chaveDaOperacao] = useState(() => globalThis.crypto.randomUUID());
  const [quantidade, setQuantidade] = useState('');
  const [unidade, setUnidade] = useState<Unidade>(item.unidade);
  const [responsavel, setResponsavel] = useState('');
  const [motivoEscolhido, setMotivoEscolhido] = useState('');
  const [motivoTexto, setMotivoTexto] = useState('');
  const [observacao, setObservacao] = useState('');
  const [erroDoCampo, setErroDoCampo] = useState('');
  const lancar = useMutation({
    mutationFn: (nova: NovaMovimentacao) => repos.estoque.lancar(nova),
    onSuccess: async (movimentacao) => {
      await invalidarEstoque(consultas);
      aoLancar(movimentacao);
    },
  });
  const ehAjuste = tipo === 'ajuste';
  const ehPerda = tipo === 'perda';
  const exigeResponsavel = ehAjuste || ehPerda;
  const { Icone, tom, descricao } = ESTILO_DO_LANCAMENTO[tipo];
  const numero = lerNumero(quantidade);
  const previa = previaDoSaldo(item, tipo, numero, unidade);
  const motivo = ehPerda ? motivoDaPerda(motivoEscolhido, motivoTexto) : motivoTexto.trim();

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (lancar.isPending) return;
    setErroDoCampo('');
    const comum = { alvo, alvoId: item.id, tipo, chaveDaOperacao, responsavel: nomeDaSessao ?? responsavel, observacao, ...(motivo ? { motivo } : {}) };
    if (!ehAjuste) return lancar.mutate({ ...comum, quantidade: numero ?? Number.NaN, unidade });
    if (numero === null || numero < 0) return setErroDoCampo('Informe a quantidade contada.');
    if (!ajusteParaSaldo(item.saldo, converter(numero, unidade, item.unidade))) return setErroDoCampo('O saldo contado é igual ao saldo atual.');
    // o servidor lança a diferença pelo saldo de agora: o que fica é sempre o contado
    lancar.mutate({ ...comum, quantidade: numero, saldoContado: numero, unidade });
  }

  const erro = erroDoCampo || (lancar.isError ? mensagemDoErro(lancar.error, 'Não foi possível lançar a movimentação.') : '');
  const novo = previa && 'novo' in previa ? previa : null;
  return (
    <section id={id} aria-label={`${ROTULO_DA_ACAO[tipo]}: ${item.nome}`} className="rounded-lg border border-border bg-card shadow-cartao">
      <div className="flex items-center gap-2.5 border-b border-border/70 px-4 py-2.5">
        <span aria-hidden className={cn('grid h-7 w-7 place-items-center rounded-full border', tom)}>
          <Icone className="h-4 w-4" />
        </span>
        <h4 className="text-[15px] font-semibold leading-snug">{ROTULO_DA_ACAO[tipo]}</h4>
      </div>
      <form onSubmit={enviar} noValidate className="grid gap-3.5 px-4 pb-4 pt-3.5">
        <p className="text-[13px] leading-snug text-muted-foreground">{descricao}</p>
        <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
          <Campo
            id={`${campo}-quantidade`}
            rotulo={ehAjuste ? 'Quantidade contada (final)' : ehPerda ? 'Quantidade perdida' : 'Quantidade recebida'}
            inputMode="decimal"
            autoComplete="off"
            className="numeros"
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
          />
          <CampoSeletor rotulo="Unidade" value={unidade} onChange={(e) => setUnidade(e.target.value as Unidade)}>
            {UNIDADES.filter((u) => mesmaGrandeza(u, item.unidade)).map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </CampoSeletor>
        </div>
        {/* o que vai mudar, antes de confirmar */}
        <div aria-label="O que vai mudar" role="group" className="numeros grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-md bg-muted/60 px-3 py-2.5">
          <div className="min-w-0">
            <p className="sobretitulo">Saldo atual</p>
            <p className="text-[15px] font-semibold">{quantidadeComUnidade(item.saldo, item.unidade)}</p>
          </div>
          <ArrowRight aria-hidden className="h-4 w-4 text-fraca" />
          <div className="min-w-0 text-right">
            <p className="sobretitulo">Novo saldo</p>
            <p data-novo-saldo className="text-[15px] font-semibold">
              {novo ? quantidadeComUnidade(novo.novo, item.unidade) : <span className="text-fraca">Sem valor</span>}
            </p>
            {novo && (
              <p className={cn('text-[12px] font-medium', novo.diferenca < 0 ? 'text-destructive' : 'text-success')}>{quantidadeComSinal(novo.diferenca, item.unidade)}</p>
            )}
          </div>
          {previa && 'erro' in previa && (
            <p className="col-span-3 text-[12.5px] leading-snug text-destructive">{emFrase(previa.erro)}</p>
          )}
        </div>
        {ehPerda && (
          <div className="grid gap-3 sm:grid-cols-2">
            <CampoSeletor rotulo="Motivo da perda" value={motivoEscolhido} onChange={(e) => setMotivoEscolhido(e.target.value)}>
              <option value="">Escolha</option>
              {MOTIVOS_DA_PERDA.map((m) => (
                <option key={m} value={m}>
                  {rotuloDoValor(m)}
                </option>
              ))}
            </CampoSeletor>
            <Campo
              rotulo={motivoEscolhido === OUTRO_MOTIVO ? 'Qual motivo' : 'Detalhe do motivo (opcional)'}
              autoComplete="off"
              value={motivoTexto}
              onChange={(e) => setMotivoTexto(e.target.value)}
            />
          </div>
        )}
        {ehAjuste && <Campo rotulo="Motivo do ajuste" autoComplete="off" placeholder="Ex.: contagem do estoque" value={motivoTexto} onChange={(e) => setMotivoTexto(e.target.value)} />}
        {nomeDaSessao ? (
          <p className="text-[13px] text-muted-foreground">
            Responsável: <span className="font-semibold text-foreground">{nomeDaSessao}</span> (quem entrou).
          </p>
        ) : (
          <Campo rotulo={exigeResponsavel ? 'Responsável' : 'Responsável (opcional)'} autoComplete="name" value={responsavel} onChange={(e) => setResponsavel(e.target.value)} />
        )}
        <Campo rotulo="Observação (opcional)" autoComplete="off" value={observacao} onChange={(e) => setObservacao(e.target.value)} />
        {erro && <Alerta className="mb-0">{erro}</Alerta>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" onClick={aoFechar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={lancar.isPending}>
            {lancar.isPending ? 'Lançando…' : `Confirmar ${ROTULO_DA_ACAO[tipo].toLocaleLowerCase('pt-BR')}`}
          </Button>
        </div>
      </form>
    </section>
  );
}

/**
 * As movimentações, uma por linha (no celular, empilhadas): data, item (quando `nomeDoAlvo` é dado), tipo, quantidade
 * com sinal e unidade, origem, responsável e o saldo depois.
 */
export function ListaDeMovimentacoes({ movimentacoes, nomeDoAlvo }: { movimentacoes: readonly Movimentacao[]; nomeDoAlvo?(m: Movimentacao): string }) {
  return (
    <ul aria-label="Movimentações" className="grid">
      {movimentacoes.map((m) => (
        <li key={m.id} className="grid gap-x-4 gap-y-1 border-t border-border/60 py-3 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            {nomeDoAlvo && <p className="break-words font-semibold">{nomeDoAlvo(m)}</p>}
            <p className={cn('text-sm', !nomeDoAlvo && 'font-semibold')}>{ROTULO_DO_TIPO[m.tipo]}</p>
            <p className="numeros text-[13px] text-muted-foreground">{dataEHora(m.data)}</p>
            <p className="break-words text-[13px] text-muted-foreground">Origem: {rotuloDaOrigem(m.origem)}</p>
            {m.motivo && <p className="break-words text-[13px] text-muted-foreground">Motivo: {rotuloDoValor(m.motivo)}</p>}
            {m.responsavel && <p className="break-words text-[13px] text-muted-foreground">Responsável: {m.responsavel}</p>}
            {m.observacao && <p className="break-words text-[13px] text-muted-foreground">Observação: {m.observacao}</p>}
          </div>
          <div className="sm:text-right">
            <p className={cn('numeros font-semibold', m.quantidade < 0 ? 'text-destructive' : 'text-success')}>{quantidadeComSinal(m.quantidade, m.unidade)}</p>
            <p className="numeros text-[13px] text-muted-foreground">Saldo depois: {quantidadeComUnidade(m.saldoDepois, m.unidadeDoSaldo)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** O aviso de sucesso do topo da página ("Insumo Salvo."). */
export function AvisoDeSucesso({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="mb-3 rounded-md border border-success/20 bg-success-suave px-4 py-2.5 text-sm font-medium text-success">
      {children}
    </p>
  );
}
