import { useMutation, useQueryClient } from '@tanstack/react-query';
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
import { emTitulo } from '@/lib/titulo';

const numeroNoCampo = (n: number) => String(Number(n.toFixed(3))).replace('.', ',');
/** Texto digitado → número; o que não é número vai como está para a regra recusar (nunca vira "sem quantidade"). */
const lerQuantidade = (texto: string) => lerNumero(texto) ?? Number.NaN;

/** A mensagem da regra (com as maiúsculas das telas) ou, numa falha qualquer, o aviso de sempre. */
export const mensagemDoErro = (erro: unknown, preservar: readonly string[] = []) =>
  erro instanceof ErroDeAcesso ? emTitulo(erro.message, preservar) : 'Não Foi Possível Salvar.';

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
    <Janela titulo="Adicionar Item" confirmar="Adicionar" aoFechar={aoFechar} aoEnviar={() => adicionar.mutate()} ocupado={adicionar.isPending} erro={adicionar.isError ? mensagemDoErro(adicionar.error, [nome]) : null}>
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

/** As unidades da mesma medida da parte (g e kg; ml e L; und). Unidade fora da lista fica só ela. */
const unidadesDaParte = (p: ParteDaCompra) => {
  const mesmas = UNIDADES.filter((u) => mesmaGrandeza(u, p.unidade));
  return mesmas.length ? [...mesmas] : [p.unidade];
};
/** A unidade em que a quantidade aparece: a do insumo do cadastro, quando é da mesma medida; senão, a da parte. */
const unidadeParaMostrar = (p: ParteDaCompra, insumo?: Pick<Insumo, 'unidade'>) => (insumo && mesmaGrandeza(p.unidade, insumo.unidade) ? insumo.unidade : p.unidade);

/** "0,8", "800 g" ou "0,8 kg" → o número e a unidade (a do campo, quando não vem nenhuma). `null`: não é uma quantidade. */
export function lerQuantidadeComUnidade(texto: string, unidadeDoCampo: string, aceitas: readonly string[]): { quantidade: number; unidade: string } | null {
  const m = texto.trim().match(/^(-?[\d.,]+)\s*([A-Za-z]+)?$/);
  if (!m) return null;
  const quantidade = lerNumero(m[1]);
  const unidade = m[2] ? aceitas.find((u) => u.toLowerCase() === m[2].toLowerCase()) : unidadeDoCampo;
  return quantidade === null || !unidade ? null : { quantidade, unidade };
}

/**
 * A quantidade de um item pendente, editável na própria célula (15/10/2026): clicar no número abre o campo ali mesmo;
 * Enter ou sair do campo grava, Esc desiste. Vem na unidade do insumo (o que a Ordem de Produção mandou em g aparece em
 * kg, se o insumo é em kg) e aceita outra unidade da mesma medida digitada junto ("800 g"); o que é gravado volta para a
 * unidade da parte (a mesma parte, sem duplicar). Recusa o que não é um número maior que zero. Item com mais de uma
 * origem abre a janela de antes (um campo por origem), para não espalhar a soma sozinho.
 */
export function QuantidadeNaCelula({
  item,
  insumo,
  desativado,
  aoAbrirJanela,
  children,
}: {
  item: ItemDaLista;
  insumo?: Pick<Insumo, 'unidade'>;
  desativado?: boolean;
  aoAbrirJanela(): void;
  /** O que a célula mostra quando não está editando. */
  children: ReactNode;
}) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const partes = item.partes.filter(partePendente);
  const parte = partes.length === 1 ? partes[0] : undefined;
  const aDefinir = item.partes.some(parteADefinir);
  const unidade = parte ? unidadeParaMostrar(parte, insumo) : '';
  const inicial = parte && !parteADefinir(parte) ? numeroNoCampo(converter(parte.quantidade, parte.unidade, unidade)) : '';
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  /** O que acabou de ser gravado, mostrado na hora (até a lista relida chegar). */
  const [gravado, setGravado] = useState<string | null>(null);
  const desistiu = useRef(false);
  const salvar = useMutation({
    mutationFn: (q: number) => repos.compras.definirQuantidade(item.chave, parte!.origem, parte!.unidade, q),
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
    if (!parte) return aoAbrirJanela();
    desistiu.current = false;
    setTexto(inicial);
    setErro('');
    setEditando(true);
  }
  function confirmar() {
    if (desistiu.current || salvar.isPending || !parte) return;
    if (texto.trim() === inicial) {
      setEditando(false);
      setErro('');
      return;
    }
    const lido = lerQuantidadeComUnidade(texto, unidade, unidadesDaParte(parte));
    if (!lido || !(lido.quantidade > 0)) {
      setErro(lido ? 'A Quantidade Precisa Ser Maior que Zero.' : `Informe um Número (em ${unidadesDaParte(parte).join(' ou ')}).`);
      return;
    }
    setGravado(`${numeroNoCampo(lido.quantidade)} ${lido.unidade}`);
    salvar.mutate(Number(converter(lido.quantidade, lido.unidade, parte.unidade).toFixed(6)));
  }
  function desistir() {
    desistiu.current = true;
    setEditando(false);
    setErro('');
  }

  if (editando && parte)
    return (
      <span className="grid justify-items-end gap-1 font-sans">
        <span className="flex items-center justify-end gap-1.5">
          <Input
            autoFocus
            aria-label={`Quantidade: ${item.nome}`}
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
        {erro && (
          <span role="alert" className="max-w-[14rem] text-right text-[12px] font-medium text-destructive">
            {erro}
          </span>
        )}
      </span>
    );
  return (
    <span className="grid justify-items-end gap-1">
      <button
        type="button"
        disabled={desativado}
        onClick={abrir}
        aria-label={`${aDefinir ? 'Definir' : 'Editar'} Quantidade: ${item.nome}`}
        title={parte ? 'Clique para Editar' : 'Editar Quantidade de Cada Origem'}
        className="-mr-1.5 rounded-md px-1.5 py-0.5 text-right underline decoration-border decoration-dotted underline-offset-4 transition-colors hover:bg-accent hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
      >
        {gravado ? <span className="block">{gravado}</span> : children}
      </button>
      {erro && (
        <span role="alert" className="max-w-[14rem] text-right font-sans text-[12px] font-medium text-destructive">
          {erro}
        </span>
      )}
    </span>
  );
}

/**
 * "Editar Quantidade": a quantidade que cada origem pede do item (um campo por origem e unidade). Com o insumo no
 * cadastro, o campo vem na unidade dele (o que a Ordem de Produção mandou em g aparece em kg, se o insumo é em kg), e
 * dá para escolher outra unidade da mesma medida; o que é gravado volta para a unidade da parte (a mesma parte, sem
 * duplicar). Só grava as que mudaram.
 */
export function JanelaDeQuantidade({ item, insumo, rotuloDaParte, aoFechar }: { item: ItemDaLista; insumo?: Pick<Insumo, 'unidade'>; rotuloDaParte(p: ParteDaCompra): string; aoFechar(): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const id = useId();
  const partes = item.partes.filter(partePendente);
  const unidadeInicial = (p: ParteDaCompra) => (insumo && mesmaGrandeza(p.unidade, insumo.unidade) ? insumo.unidade : p.unidade);
  const inicial = (p: ParteDaCompra) => (parteADefinir(p) ? '' : numeroNoCampo(converter(p.quantidade, p.unidade, unidadeInicial(p))));
  const [textos, setTextos] = useState(() => partes.map(inicial));
  const [unidades, setUnidades] = useState(() => partes.map(unidadeInicial));
  /** As unidades da mesma medida da parte (g e kg; ml e L; und). Unidade fora da lista fica só ela. */
  const opcoes = (p: ParteDaCompra) => {
    const mesmas = UNIDADES.filter((u) => mesmaGrandeza(u, p.unidade));
    return mesmas.length ? mesmas : [p.unidade];
  };
  const salvar = useMutation({
    mutationFn: async () => {
      for (const [i, p] of partes.entries()) {
        if (textos[i].trim() === inicial(p) && unidades[i] === unidadeInicial(p)) continue;
        const n = lerQuantidade(textos[i]);
        const naParte = Number.isFinite(n) ? Number(converter(n, unidades[i], p.unidade).toFixed(6)) : n;
        await repos.compras.definirQuantidade(item.chave, p.origem, p.unidade, naParte);
      }
    },
    onSuccess: aoFechar,
    onSettled: () => invalidarCompras(consultas),
  });

  return (
    <Janela titulo={`Editar Quantidade: ${item.nome}`} confirmar="Salvar" aoFechar={aoFechar} aoEnviar={() => salvar.mutate()} ocupado={salvar.isPending} erro={salvar.isError ? mensagemDoErro(salvar.error, [item.nome]) : null}>
      {partes.map((p, i) => (
        <div key={`${p.origem}|${p.unidade}`} className="grid gap-1.5">
          <Label htmlFor={`${id}-${i}`}>{rotuloDaParte(p)}</Label>
          <div className="flex items-center gap-2">
            <Input
              id={`${id}-${i}`}
              inputMode="decimal"
              autoComplete="off"
              className="numeros w-32"
              value={textos[i]}
              onChange={(e) => setTextos((ts) => ts.map((t, j) => (j === i ? e.target.value : t)))}
            />
            {opcoes(p).length > 1 ? (
              <Seletor aria-label={`Unidade: ${rotuloDaParte(p)}`} classeDoContorno="w-24" value={unidades[i]} onChange={(e) => setUnidades((us) => us.map((u, j) => (j === i ? e.target.value : u)))}>
                {opcoes(p).map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </Seletor>
            ) : (
              <span className="text-muted-foreground">{unidades[i]}</span>
            )}
          </div>
        </div>
      ))}
    </Janela>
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
      titulo={`Registrar Entrada no Estoque: ${item.nome}`}
      confirmar="Registrar Entrada"
      aoFechar={aoFechar}
      aoEnviar={() => registrar.mutate()}
      ocupado={registrar.isPending}
      erro={registrar.isError ? mensagemDoErro(registrar.error, [item.nome, insumo.nome]) : null}
    >
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-quantidade`}>Quantidade Comprada</Label>
        <div className="flex items-center gap-2">
          <Input id={`${id}-quantidade`} inputMode="decimal" autoComplete="off" className="numeros w-32" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
          <span className="text-muted-foreground">{insumo.unidade}</span>
        </div>
      </div>
    </Janela>
  );
}
