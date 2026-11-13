import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { invalidarCustos, useProdutos } from '@/dados/consultas';
import { invalidarEstoque, useCadastro } from '@/dados/consultas-estoque';
import { useCaminhoDasReceitas } from './na-biblioteca';
import { useRepositorios } from '@/dados/contexto';
import { ErroDeAcesso } from '@/dominio/erros';
import { mensagemDaReceitaEmUso, usosDaReceita } from '@/dominio/fichas';
import type { Receita } from '@/dominio/produtos';
import { emFrase } from '@/lib/titulo';

/**
 * "Excluir receita" (pedido da dona de 21/10/2026): pergunta antes e apaga de vez. A receita em uso (produto, preparo
 * pronto ou tarefa da cozinha) não sai: a janela mostra onde ela está ligada, sem o botão de excluir. A tela já confere
 * os produtos e os preparos; o servidor confere tudo de novo e a recusa dele aparece do mesmo jeito.
 */
export function ExcluirReceita({ receita }: { receita: Pick<Receita, 'id' | 'titulo'> }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const navegar = useNavigate();
  const caminho = useCaminhoDasReceitas();
  const [aberta, setAberta] = useState(false);
  const produtos = useProdutos();
  const { cadastro } = useCadastro();
  const conferido = produtos.data && cadastro ? usosDaReceita(receita.id, { produtos: produtos.data, preparos: cadastro.preparos }) : undefined;

  const excluir = useMutation({
    mutationFn: () => repos.receitas.excluir(receita.id),
    onSuccess: async () => {
      invalidarCustos(consultas);
      void invalidarEstoque(consultas);
      // volta à lista só com ela já relida (na internet a resposta demora)
      await consultas.refetchQueries({ queryKey: ['receitas'] });
      navegar(caminho, { replace: true, state: { excluida: true } });
    },
  });
  const recusa = excluir.error instanceof ErroDeAcesso ? excluir.error.message : conferido?.length ? mensagemDaReceitaEmUso(conferido) : '';

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setAberta(true)}>
        <Trash2 aria-hidden />
        Excluir receita
      </Button>
      <Dialog
        open={aberta}
        onOpenChange={(abrir) => {
          if (excluir.isPending) return;
          setAberta(abrir);
          if (!abrir) excluir.reset();
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader className="pr-6">
            <DialogTitle>Excluir a receita {emFrase(receita.titulo)}?</DialogTitle>
            <DialogDescription>{recusa ? emFrase(recusa) : 'Esta ação não pode ser desfeita.'}</DialogDescription>
          </DialogHeader>
          {excluir.isError && !recusa && <p className="text-[13px] text-destructive">Não foi possível excluir.</p>}
          <DialogFooter>
            <Button variant="outline" disabled={excluir.isPending} onClick={() => setAberta(false)}>
              Cancelar
            </Button>
            {!recusa && (
              <Button variant="destructive" disabled={(!conferido && !produtos.isError) || excluir.isPending} onClick={() => excluir.mutate()}>
                {excluir.isPending ? 'Excluindo…' : 'Excluir'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
