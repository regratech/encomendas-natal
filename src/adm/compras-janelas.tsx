import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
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

/**
 * "Editar Quantidade": a quantidade que cada origem pede do item (um campo por origem e unidade). Só grava as que mudaram.
 */
export function JanelaDeQuantidade({ item, rotuloDaParte, aoFechar }: { item: ItemDaLista; rotuloDaParte(p: ParteDaCompra): string; aoFechar(): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const id = useId();
  const partes = item.partes.filter(partePendente);
  const inicial = (p: ParteDaCompra) => (parteADefinir(p) ? '' : numeroNoCampo(p.quantidade));
  const [textos, setTextos] = useState(() => partes.map(inicial));
  const salvar = useMutation({
    mutationFn: async () => {
      for (const [i, p] of partes.entries()) if (textos[i].trim() !== inicial(p)) await repos.compras.definirQuantidade(item.chave, p.origem, p.unidade, lerQuantidade(textos[i]));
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
            <span className="text-muted-foreground">{p.unidade}</span>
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
