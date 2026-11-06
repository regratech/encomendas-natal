import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { useProdutos } from '@/dados/consultas';
import type { Pedido } from '@/dominio/pedidos';
import { estaAVenda } from '@/dominio/produtos';
import { cn } from '@/lib/utils';
import { useSacola, type AvisoParaASacola } from './sacola';
import { useVitrineAberta } from './vitrine-aberta';

export const AVISO_DE_FORA_DE_VENDA = 'Alguns itens não estão mais à venda.';
export const AVISO_DE_ITENS_ANTIGOS = 'Alguns itens antigos não puderam ser repetidos.';

/**
 * Botão "Repetir encomenda": soma à sacola, por unidade, cada item do pedido cujo produto ainda existe e está à
 * venda (o preço é o de hoje, a sacola recalcula). Linhas antigas "por pessoas" ficam de fora (com aviso próprio). Depois, vai à página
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
    const somas = new Map<string, number>();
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
      somas.set(item.produtoId, (somas.get(item.produtoId) ?? 0) + item.quantidade);
    }
    const aviso = [foraDeVenda && AVISO_DE_FORA_DE_VENDA, antigo && AVISO_DE_ITENS_ANTIGOS].filter(Boolean).join(' ');
    if (somas.size === 0) {
      setSemNada(aviso);
      return;
    }
    for (const [produtoId, quantidade] of somas) {
      const jaHavia = linhas.find((l) => l.produtoId === produtoId)?.quantidade ?? 0;
      definir(produtoId, jaHavia + quantidade);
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
