import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { useProdutos } from '@/dados/consultas';
import type { Pedido } from '@/dominio/pedidos';
import { estaAVenda } from '@/dominio/produtos';
import { cn } from '@/lib/utils';
import { useSacola, type PedidoParaAbrirASacola } from './sacola';

export const AVISO_DE_FORA_DE_VENDA = 'Alguns itens não estão mais à venda.';

/**
 * Botão "Repetir encomenda": soma à sacola, por unidade, cada item do pedido cujo produto ainda existe e está à
 * venda (o preço é o de hoje, a sacola recalcula). Linhas antigas "por pessoas" ficam de fora. Depois, vai à loja
 * com a sacola aberta; se nada voltou, só avisa ali mesmo.
 */
export function RepetirEncomenda({ pedido, className }: { pedido: Pedido; className?: string }) {
  const { linhas, definir } = useSacola();
  const produtos = useProdutos();
  const navegar = useNavigate();
  const [semNada, setSemNada] = useState(false);

  function repetir() {
    if (!produtos.data) return;
    const somas = new Map<string, number>();
    let ficouDeFora = false;
    for (const item of pedido.itens) {
      const produto = produtos.data.find((p) => p.id === item.produtoId);
      if (item.modo !== 'unidades' || !produto || !estaAVenda(produto)) {
        ficouDeFora = true;
        continue;
      }
      somas.set(item.produtoId, (somas.get(item.produtoId) ?? 0) + item.quantidade);
    }
    if (somas.size === 0) {
      setSemNada(true);
      return;
    }
    for (const [produtoId, quantidade] of somas) {
      const jaHavia = linhas.find((l) => l.produtoId === produtoId)?.quantidade ?? 0;
      definir(produtoId, jaHavia + quantidade);
    }
    const estado: PedidoParaAbrirASacola = { abrirSacola: true, ...(ficouDeFora && { aviso: AVISO_DE_FORA_DE_VENDA }) };
    navegar('/', { state: estado });
  }

  return (
    <div className={cn('grid gap-2', className)}>
      <Button variant="outline" disabled={!produtos.data} onClick={repetir}>
        <RotateCcw aria-hidden />
        Repetir encomenda
      </Button>
      {semNada && (
        <Alerta tipo="aviso" className="mb-0">
          {AVISO_DE_FORA_DE_VENDA}
        </Alerta>
      )}
    </div>
  );
}
