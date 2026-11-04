import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Input } from '@/componentes/ui/input';
import { Label } from '@/componentes/ui/label';
import { Seletor } from '@/componentes/ui/seletor';
import { invalidarCompras } from '@/dados/consultas';
import { invalidarEstoque } from '@/dados/consultas-estoque';
import { useRepositorios } from '@/dados/contexto';
import { aguardandoEntrada, parteADefinir, pendenteDaParte, type ItemDaLista, type ParteDaCompra } from '@/dominio/compras';
import { lerNumero } from '@/dominio/dinheiro';
import { ErroDeAcesso } from '@/dominio/erros';
import { converter, insumoAtivo, insumoPeloNome, mesmaGrandeza, UNIDADES, type Insumo } from '@/dominio/insumos';
import { emFrase } from '@/lib/titulo';
import { cn } from '@/lib/utils';

const numeroNoCampo = (n: number) => String(Number(n.toFixed(3))).replace('.', ',');
/** Texto digitado → número; o que não é número vai como está para a regra recusar (nunca vira "sem quantidade"). */
const lerQuantidade = (texto: string) => lerNumero(texto) ?? Number.NaN;

/** A mensagem da regra (com as maiúsculas das telas) ou, numa falha qualquer, o aviso de sempre. */
export const mensagemDoErro = (erro: unknown, preservar: readonly string[] = []) =>
  erro instanceof ErroDeAcesso ? emFrase(erro.message, preservar) : 'Não foi possível salvar.';

function Janela({ titulo, aoFechar, aoEnviar, erro, ocupado, confirmar, children }: { titulo: string; aoFechar(): void; aoEnviar(): void; erro: string | null; ocupado: boolean; confirmar: string; children: ReactNode }) {
  function enviar(e: FormEvent) {
    e.preventDefault();
    aoEnviar();
  }
  return (
    <Dialog open onOpenChange={(aberta) => !aberta && aoFechar()}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
        </DialogHeader>
        <form onSubmit={enviar} noValidate className="grid gap-4">
          {children}
          {erro && <Alerta className="mb-0">{erro}</Alerta>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={aoFechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={ocupado}>
              {confirmar}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** "Adicionar Item": nome (com os insumos do cadastro como sugestão), quantidade e unidade. */
export function JanelaDeItemManual({ insumos, aoFechar }: { insumos: readonly Insumo[]; aoFechar(): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const id = useId();
  const [nome, setNome] = useState('');
  const [quantidade, setQuantidade] = useState('');
  const [unidade, setUnidade] = useState('');
  const adicionar = useMutation({
    mutationFn: () => repos.compras.adicionarManual({ nome, unidade, quantidade: lerQuantidade(quantidade) }),
    onSuccess: async () => {
      await invalidarCompras(consultas);
      aoFechar();
    },
  });

  function mudarNome(novo: string) {
    setNome(novo);
    // item do cadastro: a unidade dele já vem escolhida
    const insumo = novo.trim() ? insumoPeloNome(insumos, novo) : undefined;
    if (insumo) setUnidade(insumo.unidade);
  }

  return (
    <Janela titulo="Adicionar item" confirmar="Adicionar" aoFechar={aoFechar} aoEnviar={() => adicionar.mutate()} ocupado={adicionar.isPending} erro={adicionar.isError ? mensagemDoErro(adicionar.error, [nome]) : null}>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-nome`}>Nome</Label>
        <Input id={`${id}-nome`} list={`${id}-insumos`} autoComplete="off" value={nome} onChange={(e) => mudarNome(e.target.value)} />
        <datalist id={`${id}-insumos`}>
          {/* o insumo desativado não é sugerido */}
          {insumos.filter(insumoAtivo).map((i) => (
            <option key={i.id} value={i.nome} />
          ))}
        </datalist>
      </div>
      <div className="flex gap-3">
        <div className="grid min-w-0 flex-1 gap-1.5">
          <Label htmlFor={`${id}-quantidade`}>Quantidade</Label>
          <Input id={`${id}-quantidade`} inputMode="decimal" autoComplete="off" className="numeros" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
        </div>
        <div className="grid w-28 gap-1.5">
          <Label htmlFor={`${id}-unidade`}>Unidade</Label>
          <Seletor id={`${id}-unidade`} value={unidade} onChange={(e) => setUnidade(e.target.value)}>
            <option value="">Escolha</option>
            {UNIDADES.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </Seletor>
        </div>
      </div>
    </Janela>
  );
}

/** Ainda há o que comprar desta parte (ou é um alerta com a quantidade a definir). */
export const partePendente = (p: ParteDaCompra) => pendenteDaParte(p) > 1e-3 || parteADefinir(p);

/** As unidades da mesma medida (g e kg; ml e L; und). Unidade fora da lista fica só ela. */
const unidadesDaMedida = (unidade: string) => {
  const mesmas = UNIDADES.filter((u) => mesmaGrandeza(u, unidade));
  return mesmas.length ? [...mesmas] : [unidade];
};

/**
 * A unidade em que o total do item aparece e é editado: a do insumo do cadastro, quando todas as partes são da mesma
 * medida dele; senão, a da primeira parte, se todas forem da mesma medida. `null`: partes de medidas diferentes (não
 * dá para somar).
 */
function unidadeDoTotal(partes: readonly ParteDaCompra[], insumo?: Pick<Insumo, 'unidade'>): string | null {
  if (!partes.length) return null;
  if (insumo && partes.every((p) => mesmaGrandeza(p.unidade, insumo.unidade))) return insumo.unidade;
  return partes.every((p) => mesmaGrandeza(p.unidade, partes[0].unidade)) ? partes[0].unidade : null;
}

/** "0,8", "800 g" ou "0,8 kg" → o número e a unidade (a do campo, quando não vem nenhuma). `null`: não é uma quantidade. */
export function lerQuantidadeComUnidade(texto: string, unidadeDoCampo: string, aceitas: readonly string[]): { quantidade: number; unidade: string } | null {
  const m = texto.trim().match(/^(-?[\d.,]+)\s*([A-Za-z]+)?$/);
  if (!m) return null;
  const quantidade = lerNumero(m[1]);
  const unidade = m[2] ? aceitas.find((u) => u.toLowerCase() === m[2].toLowerCase()) : unidadeDoCampo;
  return quantidade === null || !unidade ? null : { quantidade, unidade };
}

/**
 * A quantidade de um item pendente, editável na própria célula (15/10/2026): clicar no número abre o campo ali mesmo,
 * com o TOTAL que falta comprar; Enter ou sair do campo grava, Esc desiste. Vem na unidade do insumo (o que a Ordem de
 * Produção mandou em g aparece em kg, se o insumo é em kg) e aceita outra unidade da mesma medida digitada junto
 * ("800 g"). Recusa o que não é um número maior que zero. Quem divide o total entre as origens é a regra
 * (`compras.definirTotal`): a mais vira "Ajuste Manual"; a menos diminui as origens na proporção. Com mais de uma parte,
 * o "Detalhe" abaixo do número mostra quanto cada uma pede.
 */
export function QuantidadeNaCelula({
  item,
  insumo,
  desativado,
  rotuloDaParte,
  children,
}: {
  item: ItemDaLista;
  insumo?: Pick<Insumo, 'unidade'>;
  desativado?: boolean;
  /** O nome de cada parte no detalhe ("Produção: Pedido #0001", "Ajuste Manual"). */
  rotuloDaParte(p: ParteDaCompra): string;
  /** O que a célula mostra quando não está editando. */
  children: ReactNode;
}) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const id = useId();
  const partes = item.partes.filter(partePendente);
  const unidade = unidadeDoTotal(partes, insumo);
  const aDefinir = item.partes.some(parteADefinir);
  const total = unidade ? partes.reduce((s, p) => s + converter(pendenteDaParte(p), p.unidade, unidade), 0) : 0;
  const inicial = total > 1e-9 ? numeroNoCampo(total) : '';
  const [editando, setEditando] = useState(false);
  const [verDetalhe, setVerDetalhe] = useState(false);
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  /** O que acabou de ser gravado, mostrado na hora (até a lista relida chegar). */
  const [gravado, setGravado] = useState<string | null>(null);
  const desistiu = useRef(false);
  const salvar = useMutation({
    mutationFn: (q: { quantidade: number; unidade: string }) => repos.compras.definirTotal(item.chave, q.quantidade, q.unidade),
    onSuccess: () => {
      setEditando(false);
      setErro('');
    },
    onError: (falha) => {
      setGravado(null);
      setErro(mensagemDoErro(falha, [item.nome]));
    },
    onSettled: () => invalidarCompras(consultas),
  });
  // a lista relida (com o item novo) substitui o que estava sendo mostrado
  useEffect(() => setGravado(null), [item]);

  function abrir() {
    if (!unidade) return;
    desistiu.current = false;
    setTexto(inicial);
    setErro('');
    setEditando(true);
  }
  function confirmar() {
    if (desistiu.current || salvar.isPending || !unidade) return;
    if (texto.trim() === inicial) {
      setEditando(false);
      setErro('');
      return;
    }
    const aceitas = unidadesDaMedida(unidade);
    const lido = lerQuantidadeComUnidade(texto, unidade, aceitas);
    if (!lido || !(lido.quantidade > 0)) {
      setErro(lido ? 'A quantidade precisa ser maior que zero.' : `Informe um número (em ${aceitas.join(' ou ')}).`);
      return;
    }
    setGravado(`${numeroNoCampo(lido.quantidade)} ${lido.unidade}`);
    salvar.mutate(lido);
  }
  function desistir() {
    desistiu.current = true;
    setEditando(false);
    setErro('');
  }

  const aviso = erro && (
    <span role="alert" className="max-w-[14rem] text-right font-sans text-[12px] font-medium text-destructive">
      {erro}
    </span>
  );
  const detalhe = partes.length > 1 && (
    <>
      <button
        type="button"
        aria-expanded={verDetalhe}
        aria-controls={`${id}-detalhe`}
        aria-label={`Detalhe: ${emFrase(item.nome)}`}
        onClick={() => setVerDetalhe((v) => !v)}
        className="-mr-1 inline-flex items-center gap-1 rounded px-1 font-sans text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring print:hidden"
      >
        Detalhe
        <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', verDetalhe && 'rotate-180')} aria-hidden />
      </button>
      {verDetalhe && (
        <ul id={`${id}-detalhe`} aria-label={`Detalhe da quantidade: ${emFrase(item.nome)}`} className="grid min-w-[12rem] gap-0.5 rounded-md bg-muted/70 px-2.5 py-1.5 text-[12px]">
          {partes.map((p) => (
            <li key={`${p.origem}|${p.unidade}`} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 break-words text-left font-sans text-muted-foreground">{rotuloDaParte(p)}</span>
              <span className="shrink-0">{parteADefinir(p) ? 'A definir' : `${numeroNoCampo(converter(pendenteDaParte(p), p.unidade, unidade ?? p.unidade))} ${unidade ?? p.unidade}`}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );

  if (editando && unidade)
    return (
      <span className="grid justify-items-end gap-1 font-sans">
        <span className="flex items-center justify-end gap-1.5">
          <Input
            autoFocus
            aria-label={`Quantidade: ${emFrase(item.nome)}`}
            aria-invalid={erro ? true : undefined}
            inputMode="decimal"
            autoComplete="off"
            className="numeros h-9 w-24 text-right"
            value={texto}
            disabled={salvar.isPending}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => {
              setTexto(e.target.value);
              setErro('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                confirmar();
              } else if (e.key === 'Escape') {
                // só fecha o campo (não a página nem uma janela por cima)
                e.preventDefault();
                e.stopPropagation();
                desistir();
              }
            }}
            onBlur={confirmar}
          />
          <span className="text-[13px] text-muted-foreground">{unidade}</span>
        </span>
        {aviso}
      </span>
    );
  return (
    <span className="grid justify-items-end gap-1">
      <button
        type="button"
        disabled={desativado || !unidade}
        onClick={abrir}
        aria-label={`${aDefinir && !(total > 1e-9) ? 'Definir' : 'Editar'} quantidade: ${emFrase(item.nome)}`}
        title={unidade ? 'Clique para editar' : 'Partes em medidas diferentes'}
        className="-mr-1.5 rounded-md px-1.5 py-0.5 text-right underline decoration-border decoration-dotted underline-offset-4 transition-colors hover:bg-accent hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:no-underline disabled:opacity-100"
      >
        {gravado ? <span className="block">{gravado}</span> : children}
      </button>
      {aviso}
      {detalhe}
    </span>
  );
}

/**
 * "Registrar Entrada No Estoque": confirma quanto do comprado entra no estoque do insumo, na unidade dele. Vem com o
 * que a lista marca como comprado, quando está na mesma medida do insumo.
 */
export function JanelaDeEntrada({ item, insumo, aoFechar }: { item: ItemDaLista; insumo: Insumo; aoFechar(): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const id = useId();
  const compradas = aguardandoEntrada(item);
  const somavel = compradas.every((c) => mesmaGrandeza(c.unidade, insumo.unidade));
  const [quantidade, setQuantidade] = useState(() => (somavel ? numeroNoCampo(compradas.reduce((s, c) => s + converter(c.quantidade, c.unidade, insumo.unidade), 0)) : ''));
  const registrar = useMutation({
    mutationFn: () => repos.compras.registrarEntrada(item.chave, { quantidade: lerQuantidade(quantidade), unidade: insumo.unidade }),
    onSuccess: aoFechar,
    onSettled: () => Promise.all([invalidarCompras(consultas), invalidarEstoque(consultas)]),
  });

  return (
    <Janela
      titulo={`Registrar entrada no estoque: ${emFrase(item.nome)}`}
      confirmar="Registrar entrada"
      aoFechar={aoFechar}
      aoEnviar={() => registrar.mutate()}
      ocupado={registrar.isPending}
      erro={registrar.isError ? mensagemDoErro(registrar.error, [item.nome, insumo.nome]) : null}
    >
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-quantidade`}>Quantidade comprada</Label>
        <div className="flex items-center gap-2">
          <Input id={`${id}-quantidade`} inputMode="decimal" autoComplete="off" className="numeros w-32" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
          <span className="text-muted-foreground">{insumo.unidade}</span>
        </div>
      </div>
    </Janela>
  );
}
