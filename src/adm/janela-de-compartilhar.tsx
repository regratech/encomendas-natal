/**
 * A janela "Compartilhar" da central de avisos do Regra 3 (desenho `2026-11-09-central-de-avisos`, itens 2 e 4): escolher
 * os buffets ("Todos os buffets" ou "Escolher buffets", só os ativos e fora de exclusão, que o servidor lista) e escrever
 * a mensagem (título e texto já preenchidos, editáveis). Serve à aba "Novidades do Regra 3" e ao "Avisar os buffets" de
 * Nossos modelos (que já vem com os buffets que têm a cópia marcados). A escolha dos buffets (`EscolhaDosBuffets`) também
 * vai no "Novo aviso". Só o ADM do Regra 3 (o servidor confere).
 */
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Label } from '@/componentes/ui/label';
import type { ClienteDaCaixa } from '@/dados/caixa-de-entrada';
import type { Destinatario, OrigemDoCompartilhar, Para } from '@/dados/caixa-de-entrada';
import { MAXIMO_DO_TEXTO_DO_AVISO, MAXIMO_DO_TITULO_DO_AVISO } from '@/dominio/caixa-de-entrada';
import { cn } from '@/lib/utils';

export const CHAVE_DOS_DESTINATARIOS = ['destinatarios'];

/** "Todos os buffets" ou os escolhidos (os ids). */
export interface Escolha {
  todos: boolean;
  escolhidos: Set<string>;
}
export const paraDaEscolha = (e: Escolha): Para => (e.todos ? 'todos' : [...e.escolhidos]);
export const escolhaPronta = (e: Escolha) => e.todos || e.escolhidos.size > 0;

/** "Compartilhar com": "Todos os buffets" ou "Escolher buffets" (uma caixinha por buffet, pelo nome). */
export function EscolhaDosBuffets({ buffets, escolha, aoMudar, desligada }: { buffets: Destinatario[]; escolha: Escolha; aoMudar(e: Escolha): void; desligada?: boolean }) {
  const id = useId();
  const opcao = (todos: boolean, titulo: string) => (
    <label
      className={cn(
        'flex cursor-pointer items-center gap-2.5 rounded-md border bg-card px-3 py-2 text-[15px] transition-colors',
        escolha.todos === todos ? 'border-primary ring-[3px] ring-accent' : 'border-input hover:border-primary/50',
      )}
    >
      <input type="radio" name={`${id}-para`} className="h-4 w-4 shrink-0 accent-primary" checked={escolha.todos === todos} disabled={desligada} onChange={() => aoMudar({ ...escolha, todos })} />
      {titulo}
    </label>
  );
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1.5 text-sm font-medium">Compartilhar com</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {opcao(true, 'Todos os buffets')}
        {opcao(false, 'Escolher buffets')}
      </div>
      {!escolha.todos && (
        <ul aria-label="Buffets" className="grid max-h-56 gap-1.5 overflow-y-auto pl-1">
          {buffets.map((b) => (
            <li key={b.id}>
              <CaixaDeSelecao
                rotulo={b.nome}
                checked={escolha.escolhidos.has(b.id)}
                disabled={desligada}
                onChange={(e) => {
                  const escolhidos = new Set(escolha.escolhidos);
                  if (e.target.checked) escolhidos.add(b.id);
                  else escolhidos.delete(b.id);
                  aoMudar({ ...escolha, escolhidos });
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}

/** A quantos buffets foi. */
export const resultadoDoEnvio = (buffets: number) => `Aviso enviado para ${buffets} ${buffets === 1 ? 'buffet' : 'buffets'}.`;

/**
 * A janela: os buffets (com o item, os que têm a cópia vêm marcados em "Escolher buffets"), o título e o texto (já
 * preenchidos) e "Compartilhar". Enviado, fecha e avisa a quantos foi (`aoEnviar`).
 */
export function JanelaDeCompartilhar({
  caixa,
  origem,
  tituloInicial,
  textoInicial,
  item,
  aoFechar,
  aoEnviar,
}: {
  caixa: ClienteDaCaixa;
  origem: OrigemDoCompartilhar;
  tituloInicial: string;
  textoInicial: string;
  /** O item de Nossos modelos: os buffets que têm a cópia vêm marcados. */
  item?: { item: 'produto' | 'receita'; id: string };
  aoFechar(): void;
  aoEnviar(buffets: number): void;
}) {
  const id = useId();
  const buffets = useQuery({ queryKey: [...CHAVE_DOS_DESTINATARIOS, item?.item ?? '', item?.id ?? ''], queryFn: () => caixa.destinatarios(item), staleTime: 0 });
  const [escolha, setEscolha] = useState<Escolha>({ todos: !item, escolhidos: new Set() });
  const [titulo, setTitulo] = useState(tituloInicial);
  const [texto, setTexto] = useState(textoInicial);
  // com o item: os que têm a cópia já marcados, uma vez por item aberto (a lista lida de novo não desfaz a escolha)
  const lista = buffets.data;
  const marcadoPara = useRef<string | null>(null);
  const chaveDoItem = item ? `${item.item}:${item.id}` : null;
  useEffect(() => {
    if (!chaveDoItem || !lista || marcadoPara.current === chaveDoItem) return;
    marcadoPara.current = chaveDoItem;
    setEscolha({ todos: false, escolhidos: new Set(lista.filter((b) => b.temCopia).map((b) => b.id)) });
  }, [chaveDoItem, lista]);
  const enviar = useMutation({
    mutationFn: () => caixa.compartilhar({ origem, para: paraDaEscolha(escolha), titulo: titulo.trim(), texto: texto.trim() }),
    onSuccess: (n) => aoEnviar(n),
  });
  const pronto = escolhaPronta(escolha) && titulo.trim() !== '' && texto.trim() !== '';
  function aoConfirmar(e: FormEvent) {
    e.preventDefault();
    if (pronto && !enviar.isPending) enviar.mutate();
  }
  return (
    <Dialog open onOpenChange={(abrir) => !abrir && !enviar.isPending && aoFechar()}>
      <DialogContent className="max-w-lg">
        <DialogHeader className="pr-6">
          <DialogTitle>Compartilhar</DialogTitle>
        </DialogHeader>
        {buffets.isLoading ? (
          <Carregando />
        ) : buffets.isError ? (
          <Alerta>{buffets.error instanceof Error ? buffets.error.message : 'Não foi possível carregar.'}</Alerta>
        ) : (
          <form onSubmit={aoConfirmar} className="grid gap-4" aria-label="Compartilhar">
            <EscolhaDosBuffets buffets={lista ?? []} escolha={escolha} aoMudar={setEscolha} desligada={enviar.isPending} />
            <Campo rotulo="Título" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={MAXIMO_DO_TITULO_DO_AVISO} />
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-texto`}>Texto</Label>
              <textarea
                id={`${id}-texto`}
                className="campo-caixa h-auto min-h-[6rem] resize-y py-2.5 text-[15px] leading-snug"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                maxLength={MAXIMO_DO_TEXTO_DO_AVISO}
              />
            </div>
            {enviar.isError && <Alerta className="mb-0">{enviar.error instanceof Error ? enviar.error.message : 'Não foi possível compartilhar.'}</Alerta>}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={enviar.isPending} onClick={aoFechar}>
                Cancelar
              </Button>
              <Button type="submit" disabled={!pronto || enviar.isPending}>
                Compartilhar
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
