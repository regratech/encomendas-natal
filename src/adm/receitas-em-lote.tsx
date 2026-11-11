import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Label } from '@/componentes/ui/label';
import { Seletor } from '@/componentes/ui/seletor';
import { invalidarCustos, useCategorias, useProdutos } from '@/dados/consultas';
import { invalidarEstoque, useCadastro } from '@/dados/consultas-estoque';
import { useRepositorios } from '@/dados/contexto';
import { categoriasDaTela } from '@/dominio/categorias';
import { ErroDeAcesso } from '@/dominio/erros';
import { mensagemDaReceitaEmUso, usosDaReceita } from '@/dominio/fichas';
import type { Receita } from '@/dominio/produtos';
import { emFrase } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { textoDosSelecionados } from './selecao-em-lote';

/** Como cada receita do lote termina: excluída, ou o motivo de ter ficado (as mensagens da receita sozinha). */
interface ResultadoDaReceita {
  id: string;
  titulo: string;
  feita: boolean;
  motivo?: string;
}

/**
 * "Excluir" as receitas selecionadas (pedido da dona de 10/11/2026), pelas regras da receita sozinha (`ExcluirReceita`):
 * pergunta antes ("Esta ação não pode ser desfeita."); a receita em uso (produto ou preparo pronto, que a tela confere; a tarefa
 * aberta da cozinha, que o servidor confere) não sai e a janela mostra onde ela está ligada, com a mensagem de sempre.
 * Depois de confirmar, o resultado de cada uma. Com uma só, a janela pergunta como a receita sozinha.
 */
export function JanelaExcluirReceitas({ receitas: selecionadas, aoFechar, aoConcluir }: { receitas: Receita[]; aoFechar(): void; aoConcluir(): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const produtos = useProdutos();
  const { cadastro } = useCadastro();
  // as receitas desta janela são as da hora em que ela abriu
  const [doLote] = useState(selecionadas);
  const conferido = produtos.data && cadastro;
  const usos = (id: string) => (conferido ? usosDaReceita(id, { produtos: produtos.data!, preparos: cadastro!.preparos }) : []);
  const presas = new Map(doLote.flatMap((r) => (usos(r.id).length ? [[r.id, mensagemDaReceitaEmUso(usos(r.id))] as const] : [])));
  const vao = doLote.filter((r) => !presas.has(r.id));

  const excluir = useMutation({
    mutationFn: async (): Promise<ResultadoDaReceita[]> => {
      const resultados: ResultadoDaReceita[] = [];
      for (const r of doLote) {
        const motivo = presas.get(r.id);
        if (motivo) {
          resultados.push({ id: r.id, titulo: r.titulo, feita: false, motivo });
          continue;
        }
        try {
          await repos.receitas.excluir(r.id);
          resultados.push({ id: r.id, titulo: r.titulo, feita: true });
        } catch (erro) {
          resultados.push({ id: r.id, titulo: r.titulo, feita: false, motivo: erro instanceof ErroDeAcesso ? erro.message : 'Não foi possível excluir.' });
        }
      }
      return resultados;
    },
    onSuccess: async () => {
      invalidarCustos(consultas);
      void invalidarEstoque(consultas);
      await consultas.refetchQueries({ queryKey: ['receitas'] });
      aoConcluir();
    },
  });
  const resultados = excluir.data;
  const linhas: ResultadoDaReceita[] = resultados ?? doLote.map((r) => ({ id: r.id, titulo: r.titulo, feita: !presas.has(r.id), motivo: presas.get(r.id) }));
  const titulo = resultados ? 'Resultado' : doLote.length === 1 ? `Excluir a receita ${emFrase(doLote[0].titulo)}?` : 'Excluir as receitas selecionadas?';

  return (
    <Dialog open onOpenChange={(aberta) => !aberta && !excluir.isPending && aoFechar()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto">
        <DialogHeader className="pr-6">
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{resultados ? textoDosSelecionados(doLote.length) : 'Esta ação não pode ser desfeita.'}</DialogDescription>
        </DialogHeader>
        <ul className="grid max-h-[45vh] gap-2 overflow-y-auto text-sm">
          {linhas.map((r) => (
            <li key={r.id} className={cn('rounded-md border border-border/70 px-3 py-2', !r.feita && 'bg-muted/60')}>
              <p className="font-medium">{emFrase(r.titulo)}</p>
              {resultados && r.feita && <p className="mt-0.5 text-[13px] font-medium text-success">Receita excluída.</p>}
              {r.motivo && <p className="mt-0.5 text-[13px] text-muted-foreground">{emFrase(r.motivo)}</p>}
            </li>
          ))}
        </ul>
        {excluir.isError && <Alerta className="mb-0">Não foi possível excluir.</Alerta>}
        <DialogFooter>
          {resultados ? (
            <Button onClick={aoFechar}>Concluir</Button>
          ) : (
            <>
              <Button variant="outline" disabled={excluir.isPending} onClick={aoFechar}>
                Cancelar
              </Button>
              {vao.length > 0 && (
                <Button variant="destructive" disabled={(!conferido && !produtos.isError) || excluir.isPending} onClick={() => excluir.mutate()}>
                  {excluir.isPending ? 'Excluindo…' : 'Excluir'}
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * "Trocar categoria" das receitas selecionadas (pedido da dona de 10/11/2026): uma das categorias da lista do buffet (as
 * mesmas da receita nova), gravada em todas, uma depois da outra.
 */
export function JanelaTrocarCategoria({ receitas: selecionadas, aoFechar, aoSalvar }: { receitas: Receita[]; aoFechar(): void; aoSalvar(): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const lista = useCategorias();
  const idDoCampo = useId();
  const [doLote] = useState(selecionadas);
  const [categoria, setCategoria] = useState('');
  const salvar = useMutation({
    mutationFn: async () => {
      let falhou = false;
      for (const r of doLote) {
        try {
          if (r.categoria !== categoria) await repos.receitas.salvar({ ...r, categoria });
        } catch {
          falhou = true;
        }
      }
      if (falhou) throw new Error('Não foi possível salvar.');
    },
    onSettled: () => {
      invalidarCustos(consultas);
      void invalidarEstoque(consultas);
    },
    onSuccess: aoSalvar,
  });

  return (
    <Dialog open onOpenChange={(aberta) => !aberta && !salvar.isPending && aoFechar()}>
      <DialogContent className="max-w-md">
        <DialogHeader className="pr-6">
          <DialogTitle>Trocar categoria</DialogTitle>
          <DialogDescription>{textoDosSelecionados(doLote.length)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor={idDoCampo}>Categoria</Label>
          <Seletor id={idDoCampo} value={categoria} disabled={salvar.isPending} onChange={(e) => setCategoria(e.target.value)}>
            <option value="">Escolha a categoria</option>
            {categoriasDaTela(lista.data ?? [], []).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Seletor>
        </div>
        {salvar.isError && <Alerta className="mb-0">Não foi possível salvar.</Alerta>}
        <DialogFooter>
          <Button variant="outline" disabled={salvar.isPending} onClick={aoFechar}>
            Cancelar
          </Button>
          <Button disabled={!categoria || salvar.isPending} onClick={() => salvar.mutate()}>
            {salvar.isPending ? 'Salvando…' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
