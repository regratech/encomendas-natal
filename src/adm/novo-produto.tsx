import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { useCategorias } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { CATEGORIAS_DE_FABRICA } from '@/dominio/categorias';
import type { Embalagem } from '@/dominio/produtos';
import { cn } from '@/lib/utils';
import { cadastroEmBranco, CamposDoCadastro, lerCadastro, type RascunhoDoCadastro } from './cadastro-do-produto';
import { ESTILO } from './janela-do-produto';
import { mensagemDoErroAoSalvarProduto } from './usar-salvar-produto';

/**
 * "Novo Produto": o cadastro à mão de um produto (o mesmo formulário da janela do produto). Salvar cria o produto e fecha.
 * O produto nasce sem a conta da planilha: vende pelo Preço Informado; no Preço Calculado, mostra só o custo da receita.
 */
export function JanelaDoProdutoNovo({ embalagens, aoFechar }: { embalagens: Embalagem[]; aoFechar(): void }) {
  const { produtos } = useRepositorios();
  const consultas = useQueryClient();
  // começa na primeira categoria da lista do buffet (04/11/2026; a página Produtos já a carregou)
  const categorias = useCategorias();
  const [rascunho, setRascunho] = useState<RascunhoDoCadastro>(() => cadastroEmBranco((categorias.data ?? CATEGORIAS_DE_FABRICA)[0]));
  const [embalagemId, setEmbalagemId] = useState('');
  const [tentou, setTentou] = useState(false);
  const [lendo, setLendo] = useState(0);
  const lido = lerCadastro(rascunho, true);
  const valido = Object.keys(lido.erros).length === 0;

  const criar = useMutation({
    mutationFn: () => produtos.criar({ ...lido.dados, categoria: rascunho.categoria, disponibilidade: rascunho.disponibilidade, modoDePreco: rascunho.porPeso ? 'informado' : rascunho.modoDePreco, embalagemId }),
    onSuccess: async () => {
      await consultas.invalidateQueries({ queryKey: ['produtos'] });
      aoFechar();
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    setTentou(true);
    if (!valido || criar.isPending || lendo > 0) return;
    criar.mutate();
  }

  return (
    <Dialog open onOpenChange={(aberta) => !aberta && aoFechar()}>
      <DialogContent aria-describedby={undefined} className={cn(ESTILO.janela, 'max-w-3xl')}>
        <form onSubmit={enviar} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className={ESTILO.conteudo}>
            <DialogHeader className="pr-10 text-left">
              <DialogTitle className="text-2xl leading-tight">Novo produto</DialogTitle>
            </DialogHeader>
            <div className={ESTILO.bloco}>
              <CamposDoCadastro
                rascunho={rascunho}
                aoMudar={(mudanca) => setRascunho((r) => ({ ...r, ...mudanca }))}
                erros={lido.erros}
                mostrarErros={tentou}
                criadoNoAdm
                embalagem={{ embalagens, valor: embalagemId, aoMudar: setEmbalagemId }}
                aoLer={(l) => setLendo((n) => Math.max(0, n + (l ? 1 : -1)))}
              />
            </div>
            {tentou && !valido && <Alerta className="mb-0">Confira os campos marcados.</Alerta>}
            {criar.isError && <Alerta className="mb-0">{mensagemDoErroAoSalvarProduto(criar.error)}</Alerta>}
          </div>
          <DialogFooter className={ESTILO.rodape}>
            <span />
            <span className="flex gap-2">
              <Button type="button" variant="outline" onClick={aoFechar}>
                Cancelar
              </Button>
              <Button type="submit" disabled={criar.isPending || lendo > 0}>
                {criar.isPending ? 'Salvando…' : 'Salvar'}
              </Button>
            </span>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
