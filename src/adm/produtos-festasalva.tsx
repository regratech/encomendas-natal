import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { criarProdutosFestasalva } from '@/dados/produtos-festasalva';
import type { Produto } from '@/dominio/produtos';
import { emFrase } from '@/lib/titulo';

/** O aviso antes de excluir (texto da dona, 05/11/2026). */
export const AVISO_DE_EXCLUIR = 'Excluir os produtos marcados do seu cardápio? As receitas e os insumos que só eles usam também saem.';
/** Quando algum dos marcados tem encomenda em aberto e fica (05/11/2026). */
export const AVISO_DE_ENCOMENDAS_EM_ABERTO = 'Alguns produtos têm encomendas em aberto e continuam no cardápio até serem entregues.';

/** A lista do servidor: só o administrador de outro buffet (sem o aviso do servidor, nem pergunta e fica vazia). */
export function useProdutosFestasalva() {
  const { produtosFestasalva } = useSessaoAdm();
  return useQuery({ queryKey: ['produtos-festasalva'], queryFn: () => criarProdutosFestasalva().listar(), enabled: produtosFestasalva });
}

/** O que a marca "Já no seu cardápio" faz: leva à página da cópia do buffet (`para`) ou abre a janela dela (`aoClicar`). */
export type AbrirACopia = { para: string } | { aoClicar(): void };

/** A cópia que o buffet tem de um produto do Regra 3: a marca `origemNoRegra3` ou, nos antigos sem ela, o mesmo id. */
export function copiaNoBuffet(produtos: Produto[], idNoRegra3: string): Produto | undefined {
  return (
    produtos.find((p) => p.origemNoRegra3 === idNoRegra3) ??
    produtos.find((p) => p.id === idNoRegra3 && !p.criadoNoAdm && p.origemNoRegra3 === undefined)
  );
}

const MARCA_DA_COPIA = 'text-[13px] font-medium text-success';

/**
 * "Produtos Festa salva" (pedido da dona de 05/11/2026): os produtos do Regra 3 com uma caixinha cada e a marca "Já no seu
 * cardápio". "Importar" traz os marcados que o buffet ainda não tem (com receitas, insumos sem saldo, embalagens, fotos e
 * vídeos); "Excluir" (com aviso) tira os marcados que vieram de lá, com as receitas e os insumos que só eles usam.
 * Desde 09/11/2026 "a aba já é a janela" (decisão da dona): é o corpo da aba "Do Regra 3" de Produtos e de Receitas, sem
 * botão; só o administrador de outro buffet (o servidor diz; o Regra 3 não vê). `abrirACopia` faz da marca o caminho até a
 * cópia do buffet, como as linhas das outras abas; `busca` (sem acento e sem maiúscula) filtra a lista pelo nome.
 */
export function PainelProdutosFestasalva(props: { abrirACopia(idNoRegra3: string): AbrirACopia | undefined; busca?: string }) {
  const { produtosFestasalva } = useSessaoAdm();
  return produtosFestasalva ? <ListaProdutosFestasalva {...props} /> : null;
}

/** Minúsculas e sem acento, para a busca ignorar os dois. */
export function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function ListaProdutosFestasalva({ abrirACopia, busca = '' }: { abrirACopia(idNoRegra3: string): AbrirACopia | undefined; busca?: string }) {
  const api = useMemo(() => criarProdutosFestasalva(), []);
  const consultas = useQueryClient();
  const lista = useProdutosFestasalva();
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const [comEncomenda, setComEncomenda] = useState(false);
  const termo = semAcento(busca.trim());
  // só os que batem com a busca: "Marcar todos" marca os que estão à vista
  const produtos = (lista.data ?? []).filter((p) => !termo || semAcento(p.nome).includes(termo));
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

  /** A marca "Já no seu cardápio": com a cópia achada, leva até ela. */
  function marcaDaCopia(idNoRegra3: string) {
    const abrir = abrirACopia(idNoRegra3);
    const classe = `${MARCA_DA_COPIA} underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`;
    if (!abrir) return <span className={MARCA_DA_COPIA}>Já no seu cardápio</span>;
    if ('para' in abrir)
      return (
        <Link to={abrir.para} className={classe}>
          Já no seu cardápio
        </Link>
      );
    return (
      <button type="button" onClick={abrir.aoClicar} className={classe}>
        Já no seu cardápio
      </button>
    );
  }

  return (
    <div className="cartao mb-8 grid gap-3 p-4 sm:p-5">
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
              checked={produtos.every((p) => marcados.has(p.id))}
              indeterminado={produtos.some((p) => marcados.has(p.id)) && !produtos.every((p) => marcados.has(p.id))}
              disabled={mudar.isPending}
              onChange={(e) => setMarcados(e.target.checked ? new Set(produtos.map((p) => p.id)) : new Set())}
            />
          )}
          <ul className="grid gap-2" aria-label="Produtos Festa salva">
            {produtos.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <CaixaDeSelecao checked={marcados.has(p.id)} onChange={() => alternar(p.id)} disabled={mudar.isPending} rotulo={`${emFrase(p.nome)} (${p.categoria})`} />
                {p.noCardapio && marcaDaCopia(p.id)}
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
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={mudar.isPending} onClick={() => setConfirmando(false)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={mudar.isPending} onClick={() => mudar.mutate({ acao: 'excluir', ids: paraExcluir })}>
              Excluir
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={mudar.isPending || paraExcluir.length === 0} onClick={() => setConfirmando(true)}>
            Excluir
          </Button>
          <Button disabled={mudar.isPending || paraImportar.length === 0} onClick={() => mudar.mutate({ acao: 'importar', ids: paraImportar })}>
            Importar
          </Button>
        </div>
      )}
    </div>
  );
}
