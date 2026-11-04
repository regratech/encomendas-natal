import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Box } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { useEmbalagens, useFornecedores, useProdutos } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { ErroDeAcesso } from '@/dados/repositorios';
import { formatarReais } from '@/dominio/dinheiro';
import type { Embalagem } from '@/dominio/produtos';
import { emFrase } from '@/lib/titulo';
import { FormularioEmbalagem, JanelaDaEmbalagem } from './formulario-embalagem';

/** Mensagem em português para quando o salvamento da embalagem falha. */
export function mensagemDoErro(erro: unknown): string {
  return erro instanceof ErroDeAcesso ? emFrase(erro.message) : 'Não foi possível salvar a embalagem.';
}

/**
 * Salva uma embalagem e atualiza as listas que mostram preços (a loja do cliente também).
 * Com `usarEm`: os produtos marcados passam a usar esta embalagem; os que a usavam e foram desmarcados ficam sem embalagem.
 * Com `fornecedor` (o nome do campo Fornecedor): a embalagem fica ligada ao fornecedor com esse nome, cadastrado na
 * hora se ainda não existir; vazio = sem fornecedor.
 */
export function useSalvarEmbalagem() {
  const { embalagens, fornecedores, produtos } = useRepositorios();
  const consultas = useQueryClient();
  return useMutation({
    mutationFn: async ({ embalagem, usarEm, fornecedor }: { embalagem: Embalagem; usarEm?: string[]; fornecedor?: string }) => {
      const nomeDoFornecedor = fornecedor?.trim();
      await embalagens.salvar(nomeDoFornecedor ? { ...embalagem, fornecedorId: (await fornecedores.garantir(nomeDoFornecedor)).id } : embalagem);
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
      void consultas.invalidateQueries({ queryKey: ['fornecedores'] });
      void consultas.invalidateQueries({ queryKey: ['produtos'] });
    },
  });
}

/** `/adm/embalagens`: lista, cadastro e edição (sem apagar: podem estar em uso). */
export function Embalagens() {
  const lista = useEmbalagens();
  const produtos = useProdutos();
  const fornecedores = useFornecedores();
  const nomeDoFornecedor = (id?: string) => fornecedores.data?.find((f) => f.id === id)?.nome;
  const salvar = useSalvarEmbalagem();
  // `null` = fechado; `'nova'` = cadastro; senão, a embalagem sendo editada.
  const [aberto, setAberto] = useState<Embalagem | 'nova' | null>(null);
  // Ao abrir ou fechar a janela, o aviso de erro do salvamento anterior não fica para trás.
  const { reset } = salvar;
  useEffect(() => reset(), [aberto, reset]);

  return (
    <>
      <Cabecalho titulo="Embalagens" acao={<Button onClick={() => setAberto('nova')}>+ Cadastrar nova embalagem</Button>} />
      {lista.isLoading ? (
        <Carregando />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {lista.data?.map((e) => (
            <li key={e.id} className="cartao flex items-start gap-4 p-5">
              {e.imagem ? (
                <img src={e.imagem} alt={e.nome} className="h-16 w-16 shrink-0 rounded-md border border-border/80 object-cover" />
              ) : (
                <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md bg-accent/50 text-primary-forte">
                  <Box className="h-6 w-6" aria-hidden data-testid="icone-caixa" />
                </span>
              )}
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold">{emFrase(e.nome)}</p>
                {nomeDoFornecedor(e.fornecedorId) && <p className="text-muted-foreground">Fornecedor: {nomeDoFornecedor(e.fornecedorId)}</p>}
                {e.tamanho && <p className="text-muted-foreground">{e.tamanho}</p>}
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
      <JanelaDaEmbalagem aberta={aberto !== null} titulo={aberto === 'nova' ? 'Nova embalagem' : 'Editar embalagem'} aoFechar={() => setAberto(null)}>
        {aberto && (
          <FormularioEmbalagem
            inicial={aberto === 'nova' ? undefined : aberto}
            produtos={produtos.data}
            aoCancelar={() => setAberto(null)}
            erroAoSalvar={salvar.isError ? mensagemDoErro(salvar.error) : undefined}
            aoSalvar={(embalagem, usarEm, fornecedor) => salvar.mutate({ embalagem, usarEm, fornecedor }, { onSuccess: () => setAberto(null) })}
          />
        )}
      </JanelaDaEmbalagem>
    </>
  );
}
