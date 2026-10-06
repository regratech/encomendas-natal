import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { useEmbalagens, useProdutos } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { formatarReais } from '@/dominio/dinheiro';
import type { Embalagem } from '@/dominio/produtos';
import { FormularioEmbalagem } from './formulario-embalagem';

/**
 * Salva uma embalagem e atualiza as listas que mostram preços (a loja do cliente também).
 * Com `usarEm`: os produtos marcados passam a usar esta embalagem; os que a usavam e foram desmarcados ficam sem embalagem.
 */
export function useSalvarEmbalagem() {
  const { embalagens, produtos } = useRepositorios();
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async ({ embalagem, usarEm }: { embalagem: Embalagem; usarEm?: string[] }) => {
      await embalagens.salvar(embalagem);
      if (!usarEm) return;
      // Sobre os produtos guardados (não os calculados), para o custo da planilha não ser sobrescrito.
      for (const p of await produtos.listar()) {
        const usa = usarEm.includes(p.id);
        if (usa && p.embalagemId !== embalagem.id) await produtos.salvar({ ...p, embalagemId: embalagem.id });
        if (!usa && p.embalagemId === embalagem.id) await produtos.salvar({ ...p, embalagemId: '' });
      }
    },
    onSuccess: () => {
      void consultas.invalidateQueries({ queryKey: ['embalagens'] });
      void consultas.invalidateQueries({ queryKey: ['produtos'] });
    },
  });
}

/** `/adm/embalagens`: lista, cadastro e edição (sem apagar: podem estar em uso). */
export function Embalagens() {
  const lista = useEmbalagens();
  const produtos = useProdutos();
  const salvar = useSalvarEmbalagem();
  // `null` = fechado; `'nova'` = cadastro; senão, a embalagem sendo editada.
  const [aberto, setAberto] = useState<Embalagem | 'nova' | null>(null);

  return (
    <>
      <Cabecalho titulo="Embalagens" acao={<Button onClick={() => setAberto('nova')}>+ Cadastrar nova embalagem</Button>} />
      {lista.isLoading ? (
        <Carregando />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {lista.data?.map((e) => (
            <li key={e.id} className="cartao flex items-start justify-between gap-4 p-5">
              <div className="min-w-0 text-sm">
                <p className="font-semibold">{e.nome}</p>
                <p className="text-muted-foreground">{e.unidade}</p>
                <p className="numeros mt-1 font-semibold">{formatarReais(e.custo)}</p>
                {e.descricao && <p className="mt-1 text-muted-foreground">{e.descricao}</p>}
              </div>
              <Button variant="ghost" size="sm" onClick={() => setAberto(e)} aria-label={`Editar ${e.nome}`}>
                Editar
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={aberto !== null} onOpenChange={(o) => !o && setAberto(null)}>
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{aberto === 'nova' ? 'Nova embalagem' : 'Editar embalagem'}</DialogTitle>
          </DialogHeader>
          {aberto && (
            <FormularioEmbalagem
              inicial={aberto === 'nova' ? undefined : aberto}
              produtos={produtos.data}
              aoCancelar={() => setAberto(null)}
              aoSalvar={(embalagem, usarEm) => salvar.mutate({ embalagem, usarEm }, { onSuccess: () => setAberto(null) })}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
