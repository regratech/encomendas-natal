/**
 * A janela "Compartilhar" da central de avisos do Regra 3 (desenho `2026-11-09-central-de-avisos`, itens 2 e 4): escolher
 * os buffets ("Todos os buffets" ou "Escolher lojas", só os ativos e fora de exclusão, que o servidor lista) e escrever
 * a mensagem (título e texto já preenchidos, editáveis). Serve à aba "Novidades do Regra 3" e ao "Avisar os buffets" de
 * Nossos modelos (que já vem com os buffets que têm a cópia marcados). A escolha dos buffets (`EscolhaDosBuffets`) também
 * vai no "Novo aviso". Só o ADM do Regra 3 (o servidor confere).
 */
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { anexosParaEnviar, EscolhaDosAnexos, type AnexoEscolhido } from '@/adm/anexos-do-aviso';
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

/** "Compartilhar com": "Todos os buffets" ou "Escolher lojas" (uma caixinha por buffet, pelo nome). */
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
        {opcao(true, 'Todas as lojas')}
        {opcao(false, 'Escolher lojas')}
      </div>
      {!escolha.todos && (
        <ul aria-label="Lojas" className="grid max-h-56 gap-1.5 overflow-y-auto pl-1">
          {buffets.map((b) => (
            <li key={b.id}>
              <CaixaDeSelecao
                rotulo={
                  b.jaRecebeu ? (
                    <>
                      {b.nome} <span className="text-[13px] text-muted-foreground">· já recebeu</span>
                    </>
                  ) : (
                    b.nome
                  )
                }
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

/** Proposta 10a: com quantas lojas (e quais) já foi compartilhado. */
export const jaCompartilhadoCom = (nomes: readonly string[]) => `Já compartilhado com ${nomes.length} ${nomes.length === 1 ? 'loja' : 'lojas'}: ${nomes.join(', ')}.`;
export const QUEM_JA_RECEBEU_FICA_DE_FORA = 'As lojas que já receberam não são incluídas. Para reenviar, marque a loja em "Escolher lojas".';
/** As lojas marcadas que já receberam (vão receber de novo, de propósito). */
export const vaoReceberDeNovo = (n: number) => (n === 1 ? '1 loja marcada já recebeu e receberá novamente.' : `${n} lojas marcadas já receberam e receberão novamente.`);

/** A quantos buffets foi. */
export const resultadoDoEnvio = (buffets: number) => `Aviso enviado para ${buffets} ${buffets === 1 ? 'loja' : 'lojas'}.`;

/**
 * A janela: os buffets (com o item, os que têm a cópia vêm marcados em "Escolher lojas"), o título e o texto (já
 * preenchidos) e "Compartilhar". Enviado, fecha e avisa a quantos foi (`aoEnviar`).
 * Proposta 10a (10/11/2026): a janela diz com quais lojas já foi compartilhado; com "Todos os buffets" elas ficam de fora
 * (o servidor pula) e não vêm marcadas; marcada uma a uma, a loja recebe de novo (a janela avisa). O produto fora de
 * Nossos modelos (proposta 10d) não abre a lista: a janela mostra por quê.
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
  const chaveDaOrigem = origem.tipo === 'modelo' ? `modelo:${origem.item}:${origem.id}` : `${origem.tipo}:${origem.id}`;
  const buffets = useQuery({ queryKey: [...CHAVE_DOS_DESTINATARIOS, chaveDaOrigem], queryFn: () => caixa.destinatarios(origem), staleTime: 0, retry: false });
  const [escolha, setEscolha] = useState<Escolha>({ todos: !item, escolhidos: new Set() });
  const [titulo, setTitulo] = useState(tituloInicial);
  const [texto, setTexto] = useState(textoInicial);
  // os anexos (11/11/2026): fotos, vídeos, links e PDF
  const [anexos, setAnexos] = useState<AnexoEscolhido[]>([]);
  // com o item: os que têm a cópia já marcados, uma vez por item aberto (a lista lida de novo não desfaz a escolha)
  const lista = buffets.data;
  const marcadoPara = useRef<string | null>(null);
  const chaveDoItem = item ? `${item.item}:${item.id}` : null;
  useEffect(() => {
    if (!chaveDoItem || !lista || marcadoPara.current === chaveDoItem) return;
    marcadoPara.current = chaveDoItem;
    setEscolha({ todos: false, escolhidos: new Set(lista.filter((b) => b.temCopia && !b.jaRecebeu).map((b) => b.id)) });
  }, [chaveDoItem, lista]);
  const enviar = useMutation({
    mutationFn: () => caixa.compartilhar({ origem, para: paraDaEscolha(escolha), titulo: titulo.trim(), texto: texto.trim(), anexos: anexosParaEnviar(anexos) }),
    onSuccess: (n) => aoEnviar(n),
  });
  const pronto = escolhaPronta(escolha) && titulo.trim() !== '' && texto.trim() !== '';
  const jaReceberam = (lista ?? []).filter((b) => b.jaRecebeu);
  const deNovo = escolha.todos ? 0 : jaReceberam.filter((b) => escolha.escolhidos.has(b.id)).length;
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
            {jaReceberam.length > 0 && (
              <div className="grid gap-0.5 text-sm text-muted-foreground">
                <p className="font-medium text-foreground">{jaCompartilhadoCom(jaReceberam.map((b) => b.nome))}</p>
                <p>{QUEM_JA_RECEBEU_FICA_DE_FORA}</p>
              </div>
            )}
            <EscolhaDosBuffets buffets={lista ?? []} escolha={escolha} aoMudar={setEscolha} desligada={enviar.isPending} />
            {deNovo > 0 && (
              <p role="status" className="text-sm font-medium text-warning">
                {vaoReceberDeNovo(deNovo)}
              </p>
            )}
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
            <EscolhaDosAnexos anexos={anexos} aoMudar={setAnexos} desligada={enviar.isPending} />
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
