import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Box, ExternalLink, Search, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Input } from '@/componentes/ui/input';
import { AVISO_DE_EXCLUIR_DA_BIBLIOTECA } from '@/dominio/biblioteca';
import { useEmbalagens, useFornecedores, useProdutos } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { ErroDeAcesso } from '@/dados/repositorios';
import { formatarReais } from '@/dominio/dinheiro';
import type { Embalagem } from '@/dominio/produtos';
import { emFrase } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { FormularioEmbalagem, JanelaDaEmbalagem } from './formulario-embalagem';
import { useNaBiblioteca } from './na-biblioteca';
import { semAcento } from './produtos-festasalva';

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

/**
 * `/adm/embalagens`: lista, cadastro e edição. "Excluir" (dentro da janela de editar; na biblioteca também na lista) apaga
 * de vez; a embalagem que algum produto usa é recusada no servidor.
 */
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
  // na biblioteca dos modelos (12/11/2026): a busca, o link do fornecedor e "Excluir" (a embalagem em uso recusa)
  const biblioteca = useNaBiblioteca();
  const consultas = useQueryClient();
  const [busca, setBusca] = useState('');
  const [excluindo, setExcluindo] = useState<Embalagem | null>(null);
  const { embalagens } = useRepositorios();
  const excluir = useMutation({
    // nas lojas (16/11/2026), pelos repositórios da loja; na biblioteca, pela rota dela
    mutationFn: (e: Embalagem) => (biblioteca ? biblioteca.excluir('embalagem', e.id) : embalagens.excluir(e.id)),
    onSuccess: async (_, e) => {
      setExcluindo(null);
      // excluída de dentro da janela (13/11/2026): a janela fecha junto
      setAberto((a) => (a && a !== 'nova' && a.id === e.id ? null : a));
      await consultas.invalidateQueries({ queryKey: ['embalagens'] });
    },
  });
  const termo = semAcento(busca.trim());
  const visiveis = (lista.data ?? []).filter((e) => !termo || semAcento(e.nome).includes(termo) || semAcento(e.descricao ?? '').includes(termo));
  const fechar = () => (setAberto(null), setExcluindo(null));
  const pedirParaExcluir = (e: Embalagem) => (excluir.reset(), setExcluindo(e));
  // a mesma confirmação na lista e dentro da janela de editar (13/11/2026)
  const confirmacao = excluindo && (
    <div role="alertdialog" aria-label="Excluir embalagem" className={cn('grid gap-3', aberto ? 'rounded-md border border-destructive/40 p-3' : 'cartao mb-4 p-4')}>
      <p className="text-sm">
        <b className="font-semibold">{emFrase(excluindo.nome)}</b>: {biblioteca ? AVISO_DE_EXCLUIR_DA_BIBLIOTECA : 'Esta ação não pode ser desfeita.'}
      </p>
      {excluir.isError && <Alerta className="mb-0">{excluir.error instanceof Error ? excluir.error.message : 'Não foi possível excluir.'}</Alerta>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" size="sm" disabled={excluir.isPending} onClick={() => setExcluindo(null)}>
          Cancelar
        </Button>
        <Button type="button" variant="destructive" size="sm" disabled={excluir.isPending} onClick={() => excluir.mutate(excluindo)}>
          Excluir
        </Button>
      </div>
    </div>
  );
  const editando = aberto && aberto !== 'nova' ? aberto : null;

  return (
    <>
      <Cabecalho titulo="Embalagens" acao={<Button onClick={() => setAberto('nova')}>+ Cadastrar nova embalagem</Button>} />
      {biblioteca && (
        <div className="relative mb-4">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
          <Input type="search" aria-label="Buscar embalagem" placeholder="Nome da embalagem" className="pl-10" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
      )}
      {!aberto && confirmacao}
      {lista.isLoading ? (
        <Carregando />
      ) : biblioteca && visiveis.length === 0 ? (
        <p className="py-10 text-center text-muted-foreground">Nenhuma embalagem encontrada.</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {visiveis.map((e) => (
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
                {/* o link do fornecedor (12/11/2026): só http(s), numa aba nova, sem passar quem abriu */}
                {e.linkDoFornecedor && (
                  <a href={e.linkDoFornecedor} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 font-medium text-primary-forte underline-offset-4 hover:underline">
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    Abrir o site do fornecedor
                  </a>
                )}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <Button variant="ghost" size="sm" onClick={() => (setExcluindo(null), setAberto(e))} aria-label={`Editar ${e.nome}`}>
                  Editar
                </Button>
                {biblioteca && (
                  <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => pedirParaExcluir(e)} aria-label={`Excluir ${e.nome}`}>
                    <Trash2 aria-hidden />
                    Excluir
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <JanelaDaEmbalagem aberta={aberto !== null} titulo={aberto === 'nova' ? 'Nova embalagem' : 'Editar embalagem'} aoFechar={fechar}>
        {aberto && (
          <FormularioEmbalagem
            inicial={editando ?? undefined}
            produtos={produtos.data}
            aoCancelar={fechar}
            erroAoSalvar={salvar.isError ? mensagemDoErro(salvar.error) : undefined}
            comLink={!!biblioteca}
            // o "Excluir" dentro da janela de editar: na biblioteca e, desde 16/11/2026, nas lojas
            aoExcluir={editando ? () => pedirParaExcluir(editando) : undefined}
            confirmacao={editando && excluindo?.id === editando.id ? confirmacao : undefined}
            aoSalvar={(embalagem, usarEm, fornecedor) => salvar.mutate({ embalagem, usarEm, fornecedor }, { onSuccess: fechar })}
          />
        )}
      </JanelaDaEmbalagem>
    </>
  );
}
