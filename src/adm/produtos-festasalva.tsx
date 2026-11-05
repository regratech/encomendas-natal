import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Store } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { criarProdutosFestasalva } from '@/dados/produtos-festasalva';
import { emFrase } from '@/lib/titulo';

/** O aviso antes de excluir (texto da dona, 05/11/2026). */
export const AVISO_DE_EXCLUIR = 'Excluir os produtos marcados do seu cardápio? As receitas e os insumos que só eles usam também saem.';
/** Quando algum dos marcados tem encomenda em aberto e fica (05/11/2026). */
export const AVISO_DE_ENCOMENDAS_EM_ABERTO = 'Alguns produtos têm encomendas em aberto e continuam no cardápio até serem entregues.';

/**
 * O botão "Produtos Festa salva" de Produtos e de Receitas (pedido da dona de 05/11/2026): só o administrador de outro
 * buffet (o servidor diz; o Regra 3 não vê). A janela lista os produtos do Regra 3 com uma caixinha cada e a marca "Já no
 * seu cardápio". "Importar" traz os marcados que o buffet ainda não tem (com receitas, insumos sem saldo, embalagens,
 * fotos e vídeos); "Excluir" (com aviso) tira os marcados que vieram de lá, com as receitas e os insumos que só eles usam.
 */
export function BotaoProdutosFestasalva() {
  const { produtosFestasalva } = useSessaoAdm();
  const [aberta, setAberta] = useState(false);
  if (!produtosFestasalva) return null;
  return (
    <>
      <Button variant="outline" onClick={() => setAberta(true)}>
        <Store aria-hidden />
        Produtos Festa salva
      </Button>
      {aberta && <JanelaProdutosFestasalva aoFechar={() => setAberta(false)} />}
    </>
  );
}

function JanelaProdutosFestasalva({ aoFechar }: { aoFechar(): void }) {
  const api = useMemo(() => criarProdutosFestasalva(), []);
  const consultas = useQueryClient();
  const lista = useQuery({ queryKey: ['produtos-festasalva'], queryFn: () => api.listar() });
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const [comEncomenda, setComEncomenda] = useState(false);
  const produtos = lista.data ?? [];
  const paraImportar = produtos.filter((p) => marcados.has(p.id) && !p.noCardapio).map((p) => p.id);
  const paraExcluir = produtos.filter((p) => marcados.has(p.id) && p.noCardapio).map((p) => p.id);

  const mudar = useMutation({
    // devolve os que ficaram por ter encomenda em aberto (só ao excluir)
    mutationFn: async ({ acao, ids }: { acao: 'importar' | 'excluir'; ids: string[] }): Promise<string[]> => {
      if (acao === 'excluir') return (await api.excluir(ids)).mantidos;
      await api.importar(ids);
      return [];
    },
    onSuccess: async (mantidos) => {
      setComEncomenda(mantidos.length > 0);
      setMarcados(new Set());
      setConfirmando(false);
      // os produtos, as receitas, os insumos e as embalagens mudaram: tudo é lido de novo
      await consultas.invalidateQueries();
    },
  });

  function alternar(id: string) {
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  return (
    <Dialog open onOpenChange={(abrir) => !abrir && !mudar.isPending && aoFechar()}>
      <DialogContent className="max-w-lg">
        <DialogHeader className="pr-6">
          <DialogTitle>Produtos Festa salva</DialogTitle>
        </DialogHeader>
        {lista.isLoading ? (
          <Carregando />
        ) : lista.isError ? (
          <Alerta>{lista.error instanceof Error ? lista.error.message : 'Não foi possível carregar.'}</Alerta>
        ) : (
          <>
          {/* marcar e desmarcar tudo de uma vez (pedido da dona de 05/11/2026); com parte marcada, o traço */}
          {produtos.length > 0 && (
            <CaixaDeSelecao
              rotulo="Marcar todos"
              classeDoContorno="items-center font-medium"
              checked={marcados.size === produtos.length}
              indeterminado={marcados.size > 0 && marcados.size < produtos.length}
              disabled={mudar.isPending}
              onChange={(e) => setMarcados(e.target.checked ? new Set(produtos.map((p) => p.id)) : new Set())}
            />
          )}
          <ul className="grid max-h-80 gap-2 overflow-y-auto" aria-label="Produtos Festa salva">
            {produtos.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <CaixaDeSelecao checked={marcados.has(p.id)} onChange={() => alternar(p.id)} disabled={mudar.isPending} rotulo={`${emFrase(p.nome)} (${p.categoria})`} />
                {p.noCardapio && <span className="text-[13px] font-medium text-success">Já no seu cardápio</span>}
              </li>
            ))}
          </ul>
          </>
        )}
        {comEncomenda && <p role="status" className="text-sm text-muted-foreground">{AVISO_DE_ENCOMENDAS_EM_ABERTO}</p>}
        {mudar.isError && <Alerta>{mudar.error instanceof Error ? mudar.error.message : String(mudar.error)}</Alerta>}
        {confirmando ? (
          <div className="grid gap-3" role="alertdialog" aria-label="Excluir">
            <p className="text-sm">{AVISO_DE_EXCLUIR}</p>
            <DialogFooter>
              <Button variant="outline" disabled={mudar.isPending} onClick={() => setConfirmando(false)}>
                Cancelar
              </Button>
              <Button variant="destructive" disabled={mudar.isPending} onClick={() => mudar.mutate({ acao: 'excluir', ids: paraExcluir })}>
                Excluir
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <DialogFooter>
            <Button variant="outline" disabled={mudar.isPending || paraExcluir.length === 0} onClick={() => setConfirmando(true)}>
              Excluir
            </Button>
            <Button disabled={mudar.isPending || paraImportar.length === 0} onClick={() => mudar.mutate({ acao: 'importar', ids: paraImportar })}>
              Importar
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
