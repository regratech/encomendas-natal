import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { useProdutos } from '@/dados/consultas';
import type { Pedido } from '@/dominio/pedidos';
import { estaAVenda, type PesoDeVenda } from '@/dominio/produtos';
import { cn } from '@/lib/utils';
import { chaveDaLinha, linhaValeParaOProduto, useSacola, type AvisoParaASacola } from './sacola';
import { useVitrineAberta } from './vitrine-aberta';

export const AVISO_DE_FORA_DE_VENDA = 'Alguns itens não estão mais à venda.';
export const AVISO_DE_ITENS_ANTIGOS = 'Alguns itens antigos não puderam ser repetidos.';

/**
 * Botão "Repetir encomenda": soma à sacola, por unidade (ou pelo peso escolhido, no produto por peso), cada item do
 * pedido cujo produto ainda existe e está à venda (o preço é o de hoje, a sacola recalcula); um peso que o produto não
 * oferece mais fica de fora, com o aviso dos que não estão mais à venda. Linhas antigas "por pessoas" ficam de fora (com aviso próprio). Depois, vai à página
 * da sacola; se nada voltou, só avisa ali mesmo.
 */
export function RepetirEncomenda({ pedido, className, tamanho }: { pedido: Pedido; className?: string; /** 'sm': mais baixo, para listas. */ tamanho?: 'sm' }) {
  const { linhas, definir } = useSacola();
  const produtos = useProdutos();
  const navegar = useNavigate();
  // a vitrine fechada (06/11/2026): não põe na sacola
  const { aberta } = useVitrineAberta();
  const [semNada, setSemNada] = useState('');

  function repetir() {
    if (!produtos.data) return;
    // uma soma por linha da sacola: o produto e o peso (26/11/2026: cada peso do produto por peso é uma linha)
    const somas = new Map<string, { produtoId: string; pesoEscolhido?: PesoDeVenda; quantidade: number }>();
    let foraDeVenda = false;
    let antigo = false;
    for (const item of pedido.itens) {
      const produto = produtos.data.find((p) => p.id === item.produtoId);
      if (!produto || !estaAVenda(produto)) {
        foraDeVenda = true;
        continue;
      }
      if (item.modo !== 'unidades') {
        antigo = true; // linha antiga por pessoas, de produto que ainda está à venda
        continue;
      }
      if (!linhaValeParaOProduto(item, produto)) {
        // um peso que o produto não oferece mais (ou o produto mudou de jeito de vender): não volta
        if (item.pesoEscolhido !== undefined) foraDeVenda = true;
        else antigo = true; // linha antiga por unidade, de produto que agora é vendido por peso
        continue;
      }
      const chave = chaveDaLinha(item);
      const soma = somas.get(chave) ?? { produtoId: item.produtoId, ...(item.pesoEscolhido !== undefined && { pesoEscolhido: item.pesoEscolhido }), quantidade: 0 };
      somas.set(chave, { ...soma, quantidade: soma.quantidade + item.quantidade });
    }
    const aviso = [foraDeVenda && AVISO_DE_FORA_DE_VENDA, antigo && AVISO_DE_ITENS_ANTIGOS].filter(Boolean).join(' ');
    if (somas.size === 0) {
      setSemNada(aviso);
      return;
    }
    for (const { produtoId, pesoEscolhido, quantidade } of somas.values()) {
      const jaHavia = linhas.find((l) => l.produtoId === produtoId && l.pesoEscolhido === pesoEscolhido)?.quantidade ?? 0;
      definir(produtoId, jaHavia + quantidade, pesoEscolhido);
    }
    const estado: AvisoParaASacola = aviso ? { aviso } : {};
    navegar('/sacola', { state: estado });
  }

  return (
    <div className={cn('grid gap-2', className)}>
      <Button variant="outline" className={cn('w-full', tamanho === 'sm' && 'h-9 px-3 text-[13px]')} disabled={!produtos.data || !aberta} onClick={repetir}>
        <RotateCcw aria-hidden />
        Repetir encomenda
      </Button>
      {semNada && (
        <Alerta tipo="aviso" className="mb-0">
          {semNada}
        </Alerta>
      )}
    </div>
  );
}
