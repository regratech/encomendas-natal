import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Label } from '@/componentes/ui/label';
import { Seletor } from '@/componentes/ui/seletor';
import { invalidarEstoque, useMovimentacoes } from '@/dados/consultas-estoque';
import { useRepositorios } from '@/dados/contexto';
import { lerNumero, numeroBR } from '@/dominio/dinheiro';
import { ErroDeAcesso } from '@/dominio/erros';
import { ajusteParaSaldo, type AlvoDoEstoque, type Movimentacao, type NovaMovimentacao, type TipoDeMovimentacao } from '@/dominio/estoque';
import { converter, mesmaGrandeza, UNIDADES, type SituacaoDoEstoque, type Unidade } from '@/dominio/insumos';
import { emTitulo } from '@/lib/titulo';
import { cn } from '@/lib/utils';

/** Minúsculas e sem acento, para as buscas ignorarem os dois. */
export function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** "2,5 kg" (até três casas). */
export const quantidadeComUnidade = (quantidade: number, unidade: string) => `${numeroBR(quantidade, 3)} ${unidade}`;
/** "+2,5 kg" ou "−1 kg": o sinal diz se entrou ou saiu. */
export const quantidadeComSinal = (quantidade: number, unidade: string) => `${quantidade < 0 ? '−' : '+'}${numeroBR(Math.abs(quantidade), 3)} ${unidade}`;

/** O número de um campo de formulário como texto ("12,5"); vazio quando não há. */
export const textoDoNumero = (n: number | undefined) => (n === undefined ? '' : String(n).replace('.', ','));

/** A mensagem de uma regra recusada (do domínio ou do servidor), escrita como as telas do estoque; senão, `padrao`. */
export function mensagemDoErro(erro: unknown, padrao: string): string {
  return erro instanceof ErroDeAcesso ? emTitulo(erro.message) : padrao;
}

export const ROTULO_DO_TIPO: Record<TipoDeMovimentacao, string> = {
  compra: 'Entrada (Compra)',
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
  if (origem.startsWith('compra:')) return 'Lista de Compras';
  if (origem.startsWith('receita:')) return 'Receita';
  if (origem.startsWith('tarefa:')) return 'Tarefa de Produção';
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
export function Janela({ titulo, aoFechar, larga, children }: { titulo: string; aoFechar(): void; larga?: boolean; children: ReactNode }) {
  return (
    <Dialog open onOpenChange={(aberta) => !aberta && aoFechar()}>
      <DialogContent aria-describedby={undefined} className={cn('max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto p-0', larga && 'max-w-2xl')}>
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

interface PropsDaMovimentacao {
  alvo: AlvoDoEstoque;
  item: ItemDoEstoque;
  tipo: TipoDeMovimentacao;
  aoFechar(): void;
  aoLancar(movimentacao: Movimentacao): void;
}

/**
 * Lançar uma movimentação (entrada, produção, consumo, perda ou ajuste): a única forma de mudar o saldo. O ajuste pede
 * o saldo contado e lança a diferença. A chave da operação nasce quando a janela abre: clicar duas vezes, ou tentar de
 * novo depois de uma falha de conexão, nunca lança duas vezes.
 */
export function JanelaDeMovimentacao({ alvo, item, tipo, aoFechar, aoLancar }: PropsDaMovimentacao) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const [chaveDaOperacao] = useState(() => globalThis.crypto.randomUUID());
  const [quantidade, setQuantidade] = useState('');
  const [unidade, setUnidade] = useState<Unidade>(item.unidade);
  const [responsavel, setResponsavel] = useState('');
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
  const exigeResponsavel = ehAjuste || tipo === 'perda';

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (lancar.isPending) return;
    setErroDoCampo('');
    const numero = lerNumero(quantidade);
    const comum = { alvo, alvoId: item.id, tipo, chaveDaOperacao, responsavel, observacao };
    if (!ehAjuste) return lancar.mutate({ ...comum, quantidade: numero ?? Number.NaN, unidade });
    if (numero === null || numero < 0) return setErroDoCampo('Informe o Saldo Contado.');
    const ajuste = ajusteParaSaldo(item.saldo, converter(numero, unidade, item.unidade));
    if (!ajuste) return setErroDoCampo('O Saldo Contado É Igual ao Saldo Atual.');
    lancar.mutate({ ...comum, quantidade: ajuste.quantidade, unidade: item.unidade, sentido: ajuste.sentido });
  }

  const erro = erroDoCampo || (lancar.isError ? mensagemDoErro(lancar.error, 'Não Foi Possível Lançar a Movimentação.') : '');
  return (
    <Janela titulo={`${ROTULO_DA_ACAO[tipo]}: ${item.nome}`} aoFechar={aoFechar}>
      <form onSubmit={enviar} noValidate className="grid gap-4 px-6 pt-4">
        <dl>
          <Dado rotulo="Saldo Atual">{quantidadeComUnidade(item.saldo, item.unidade)}</Dado>
        </dl>
        <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
          <Campo rotulo={ehAjuste ? 'Saldo Contado' : 'Quantidade'} inputMode="decimal" autoComplete="off" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
          <CampoSeletor rotulo="Unidade" value={unidade} onChange={(e) => setUnidade(e.target.value as Unidade)}>
            {UNIDADES.filter((u) => mesmaGrandeza(u, item.unidade)).map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </CampoSeletor>
        </div>
        <Campo rotulo={exigeResponsavel ? 'Responsável' : 'Responsável (Opcional)'} autoComplete="off" value={responsavel} onChange={(e) => setResponsavel(e.target.value)} />
        <Campo rotulo="Observação (Opcional)" autoComplete="off" value={observacao} onChange={(e) => setObservacao(e.target.value)} />
        {erro && <Alerta className="mb-0">{erro}</Alerta>}
        <RodapeDaJanela aoCancelar={aoFechar} acao={lancar.isPending ? 'Lançando…' : 'Lançar'} ocupado={lancar.isPending} />
      </form>
    </Janela>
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
            {m.responsavel && <p className="break-words text-[13px] text-muted-foreground">Responsável: {m.responsavel}</p>}
            {m.observacao && <p className="break-words text-[13px] text-muted-foreground">Observação: {m.observacao}</p>}
          </div>
          <div className="sm:text-right">
            <p className={cn('numeros font-semibold', m.quantidade < 0 ? 'text-destructive' : 'text-success')}>{quantidadeComSinal(m.quantidade, m.unidade)}</p>
            <p className="numeros text-[13px] text-muted-foreground">Saldo Depois: {quantidadeComUnidade(m.saldoDepois, m.unidadeDoSaldo)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** O histórico de um insumo ou preparo: todas as movimentações dele, a mais nova primeiro. */
export function JanelaDoHistorico({ alvo, item, aoFechar }: { alvo: AlvoDoEstoque; item: ItemDoEstoque; aoFechar(): void }) {
  const historico = useMovimentacoes({ alvo, alvoId: item.id });
  return (
    <Janela titulo={`Histórico: ${item.nome}`} aoFechar={aoFechar} larga>
      <div className="px-6 py-4">
        <dl className="mb-2">
          <Dado rotulo="Saldo Atual">{quantidadeComUnidade(item.saldo, item.unidade)}</Dado>
        </dl>
        {historico.isLoading && <Carregando />}
        {historico.isError && <Alerta className="mb-0">Não Foi Possível Carregar o Histórico.</Alerta>}
        {historico.data &&
          (historico.data.length ? <ListaDeMovimentacoes movimentacoes={historico.data} /> : <p className="py-6 text-center text-muted-foreground">Nenhuma Movimentação.</p>)}
      </div>
    </Janela>
  );
}

/** Os botões dos lançamentos de um item (e o histórico). */
export function AcoesDoEstoque(props: { nome: string; tipos: readonly TipoDeMovimentacao[]; aoLancar(tipo: TipoDeMovimentacao): void; aoVerHistorico(): void; aoEditar(): void }) {
  const { nome, tipos, aoLancar, aoVerHistorico, aoEditar } = props;
  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {tipos.map((t) => (
        <Button key={t} variant="outline" size="sm" onClick={() => aoLancar(t)} aria-label={`${ROTULO_DA_ACAO[t]}: ${nome}`}>
          {ROTULO_DA_ACAO[t]}
        </Button>
      ))}
      <Button variant="ghost" size="sm" onClick={aoVerHistorico} aria-label={`Histórico: ${nome}`}>
        Histórico
      </Button>
      <Button variant="ghost" size="sm" onClick={aoEditar} aria-label={`Editar: ${nome}`}>
        Editar
      </Button>
    </div>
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
