import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, TicketPercent } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { lerValor } from '@/adm/ler-valor';
import { CorpoDaSecao, SecaoDeConfiguracao } from '@/adm/secao-de-configuracao';
import { TABELA } from '@/adm/producao';
import { Campo } from '@/componentes/campo';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Label } from '@/componentes/ui/label';
import { Seletor } from '@/componentes/ui/seletor';
import { useRepositorios } from '@/dados/contexto';
import { codigoRepetido, MENSAGEM_CODIGO_REPETIDO, NOME_DO_TIPO_DE_DESCONTO, normalizarCodigo, TIPOS_DE_DESCONTO, type Cupom, type TipoDeDesconto } from '@/dominio/cupons';
import { formatarReais, numeroBR } from '@/dominio/dinheiro';
import { cn } from '@/lib/utils';

const textoDoNumero = (n?: number) => (n === undefined ? '' : numeroBR(n, 2));
const textoDoDesconto = (c: Pick<Cupom, 'tipo' | 'desconto'>) => (c.tipo === 'porcentagem' ? `${numeroBR(c.desconto, 2)}%` : formatarReais(c.desconto));
/** 'AAAA-MM-DD' → 'DD/MM/AAAA'. */
const dataBR = (data?: string) => (data ? data.split('-').reverse().join('/') : '');

/**
 * O cupom novo ou em edição: os campos de Configurações › Cupons de desconto, conferidos antes de salvar. `guardados`:
 * os cupons da lista, para avisar no Código quando ele já é de outro cupom.
 */
function FormularioDoCupom({
  inicial,
  guardados,
  aoSalvar,
  aoCancelar,
  salvando,
}: {
  inicial?: Cupom;
  guardados: readonly Cupom[];
  aoSalvar(c: Cupom): void;
  aoCancelar(): void;
  salvando: boolean;
}) {
  const [codigo, setCodigo] = useState(inicial?.codigo ?? '');
  const [tipo, setTipo] = useState<TipoDeDesconto>(inicial?.tipo ?? 'porcentagem');
  const [desconto, setDesconto] = useState(textoDoNumero(inicial?.desconto));
  const [validoAte, setValidoAte] = useState(inicial?.validoAte ?? '');
  const [pedidoMinimo, setPedidoMinimo] = useState(textoDoNumero(inicial?.pedidoMinimo));
  const [limiteDeUsos, setLimiteDeUsos] = useState(inicial?.limiteDeUsos === undefined ? '' : String(inicial.limiteDeUsos));
  const [ativo, setAtivo] = useState(inicial?.ativo ?? true);
  const [erros, setErros] = useState<{ codigo?: string; desconto?: string; pedidoMinimo?: string; limiteDeUsos?: string }>({});

  /** A porcentagem fica em no máximo 100 (digitar acima do máximo fica no máximo). */
  const comLimite = (texto: string, t: TipoDeDesconto = tipo) => {
    const n = lerValor(texto);
    return t === 'porcentagem' && n !== null && n > 100 ? '100' : texto;
  };

  function enviar(e: FormEvent) {
    e.preventDefault();
    const valor = lerValor(desconto);
    const minimo = pedidoMinimo.trim() ? lerValor(pedidoMinimo) : undefined;
    const limite = limiteDeUsos.trim() ? lerValor(limiteDeUsos) : undefined;
    const novos = {
      codigo: codigoRepetido(codigo, inicial?.id, guardados) ? MENSAGEM_CODIGO_REPETIDO : undefined,
      desconto: valor !== null && valor > 0 ? undefined : 'Use um valor maior que zero.',
      pedidoMinimo: minimo === undefined || (minimo !== null && minimo > 0) ? undefined : 'Use um valor maior que zero.',
      limiteDeUsos: limite === undefined || (limite !== null && Number.isInteger(limite) && limite > 0) ? undefined : 'Use um número inteiro maior que zero.',
    };
    setErros(novos);
    if (novos.codigo || novos.desconto || novos.pedidoMinimo || novos.limiteDeUsos || !normalizarCodigo(codigo)) return;
    aoSalvar({
      id: inicial?.id ?? globalThis.crypto.randomUUID(),
      codigo: normalizarCodigo(codigo),
      tipo,
      desconto: valor!,
      ...(validoAte && { validoAte }),
      ...(minimo != null && { pedidoMinimo: minimo }),
      ...(limite != null && { limiteDeUsos: limite }),
      ativo,
      usos: inicial?.usos ?? 0,
    });
  }

  return (
    <form onSubmit={enviar} noValidate className="grid gap-4">
      <Campo rotulo="Código" value={codigo} erro={erros.codigo} className="uppercase" autoCapitalize="characters" onChange={(e) => setCodigo(e.target.value)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="tipo-de-desconto">Tipo de desconto</Label>
          <Seletor
            id="tipo-de-desconto"
            value={tipo}
            onChange={(e) => {
              const novo = e.target.value as TipoDeDesconto;
              setTipo(novo);
              setDesconto((d) => comLimite(d, novo));
            }}
          >
            {TIPOS_DE_DESCONTO.map((t) => (
              <option key={t} value={t}>
                {NOME_DO_TIPO_DE_DESCONTO[t]}
              </option>
            ))}
          </Seletor>
        </div>
        <Campo rotulo="Desconto" inputMode="decimal" className="numeros" value={desconto} erro={erros.desconto} onChange={(e) => setDesconto(comLimite(e.target.value))} />
        <Campo rotulo="Válido até" type="date" className="numeros" value={validoAte} onChange={(e) => setValidoAte(e.target.value)} />
        <Campo rotulo="Pedido mínimo" inputMode="decimal" className="numeros" value={pedidoMinimo} erro={erros.pedidoMinimo} onChange={(e) => setPedidoMinimo(e.target.value)} />
        <Campo rotulo="Limite de usos" inputMode="numeric" className="numeros" value={limiteDeUsos} erro={erros.limiteDeUsos} onChange={(e) => setLimiteDeUsos(e.target.value)} />
      </div>
      <CaixaDeSelecao rotulo="Ativo" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={aoCancelar}>
          Cancelar
        </Button>
        <Button type="submit" disabled={salvando || !normalizarCodigo(codigo)}>
          Salvar
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Configurações › Cupons de desconto (pedido da dona de 04/11/2026; só o administrador): a lista dos cupons, com quantos
 * pedidos já usaram cada um (`Usos`, contado pelo servidor), "Novo cupom", editar e ligar ou desligar (`Ativo`).
 */
export function SecaoCuponsDeDesconto() {
  const { cupons } = useRepositorios();
  const consultas = useQueryClient();
  const lista = useQuery({ queryKey: ['cupons'], queryFn: () => cupons.listar() });
  // `null` = fechado; `'novo'` = cadastro; senão, o cupom em edição
  const [aberto, setAberto] = useState<Cupom | 'novo' | null>(null);
  const salvar = useMutation({ mutationFn: (c: Cupom) => cupons.salvar(c), onSuccess: () => void consultas.invalidateQueries({ queryKey: ['cupons'] }) });

  return (
    <SecaoDeConfiguracao titulo="Cupons de desconto" icone={TicketPercent}>
      {() => (
        <CorpoDaSecao>
          <Button className="w-fit" onClick={() => (salvar.reset(), setAberto('novo'))}>
            Novo cupom
          </Button>
          {salvar.isError && aberto === null && <Alerta className="mb-0">Não foi possível salvar.</Alerta>}
          {lista.isLoading ? (
            <Carregando />
          ) : (
            !!lista.data?.length && (
              <div className="min-w-0 overflow-x-auto">
                <table aria-label="Cupons de desconto" className={cn(TABELA.tabela, 'min-w-[38rem]')}>
                  <thead>
                    <tr>
                      <th scope="col" className={TABELA.cabeca}>
                        Código
                      </th>
                      <th scope="col" className={cn(TABELA.cabeca, 'text-right')}>
                        Desconto
                      </th>
                      <th scope="col" className={TABELA.cabeca}>
                        Válido até
                      </th>
                      <th scope="col" className={cn(TABELA.cabeca, 'text-right')}>
                        Pedido mínimo
                      </th>
                      <th scope="col" className={cn(TABELA.cabeca, 'text-right')}>
                        Limite de usos
                      </th>
                      <th scope="col" className={cn(TABELA.cabeca, 'text-right')}>
                        Usos
                      </th>
                      <th scope="col" className={TABELA.cabeca}>
                        Ativo
                      </th>
                      <th scope="col" className={TABELA.cabeca}>
                        <span className="sr-only">Editar</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {lista.data.map((c) => (
                      <tr key={c.id}>
                        <td className={cn(TABELA.celula, 'font-semibold')}>{c.codigo}</td>
                        <td className={cn(TABELA.celula, TABELA.numero)}>{textoDoDesconto(c)}</td>
                        <td className={cn(TABELA.celula, 'numeros')}>{dataBR(c.validoAte)}</td>
                        <td className={cn(TABELA.celula, TABELA.numero)}>{c.pedidoMinimo === undefined ? '' : formatarReais(c.pedidoMinimo)}</td>
                        <td className={cn(TABELA.celula, TABELA.numero)}>{c.limiteDeUsos ?? ''}</td>
                        <td className={cn(TABELA.celula, TABELA.numero)}>{c.usos}</td>
                        <td className={TABELA.celula}>
                          <CaixaDeSelecao
                            aria-label={`Ativo: ${c.codigo}`}
                            checked={c.ativo}
                            disabled={salvar.isPending}
                            onChange={(e) => salvar.mutate({ ...c, ativo: e.target.checked })}
                          />
                        </td>
                        <td className={cn(TABELA.celula, 'text-right')}>
                          <Button variant="ghost" size="icon" aria-label={`Editar ${c.codigo}`} onClick={() => (salvar.reset(), setAberto(c))}>
                            <Pencil aria-hidden />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          <Dialog open={aberto !== null} onOpenChange={(o) => !o && setAberto(null)}>
            <DialogContent aria-describedby={undefined} className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
              <DialogHeader className="pr-6">
                <DialogTitle>{aberto === 'novo' ? 'Novo cupom' : aberto?.codigo}</DialogTitle>
              </DialogHeader>
              {salvar.isError && (
                <Alerta className="mb-0">{salvar.error.message === MENSAGEM_CODIGO_REPETIDO ? MENSAGEM_CODIGO_REPETIDO : 'Não foi possível salvar.'}</Alerta>
              )}
              {aberto && (
                <FormularioDoCupom
                  inicial={aberto === 'novo' ? undefined : aberto}
                  guardados={lista.data ?? []}
                  salvando={salvar.isPending}
                  aoCancelar={() => setAberto(null)}
                  aoSalvar={(c) => salvar.mutate(c, { onSuccess: () => setAberto(null) })}
                />
              )}
            </DialogContent>
          </Dialog>
        </CorpoDaSecao>
      )}
    </SecaoDeConfiguracao>
  );
}
