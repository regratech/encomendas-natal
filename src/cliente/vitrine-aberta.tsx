import { useQueryClient } from '@tanstack/react-query';
import { Clock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useConfiguracao } from '@/dados/consultas';
import { situacaoDaVitrine, textoDaVitrineFechada } from '@/dominio/vitrine-aberta';

/** De quanto em quanto tempo a loja confere de novo se a vitrine abriu ou fechou (sem recarregar a página). */
export const CONFERIR_A_VITRINE_A_CADA_MS = 60_000;

/**
 * A vitrine aberta ou fechada agora (06/11/2026), pela configuração do buffet e pelo relógio, conferida de minuto em
 * minuto: abre e fecha sozinha. Enquanto a configuração não chega, aberta (o servidor confere de novo no pedido).
 * `releConfiguracao` (só a faixa, uma vez por página da loja): a cada minuto relê também a configuração, para a chave
 * mudada no ADM chegar às páginas já abertas.
 */
export function useVitrineAberta({ releConfiguracao = false }: { releConfiguracao?: boolean } = {}): { aberta: boolean; texto: string } {
  const configuracao = useConfiguracao();
  const consultas = useQueryClient();
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const relogio = setInterval(() => {
      setAgora(new Date());
      if (releConfiguracao) void consultas.invalidateQueries({ queryKey: ['configuracao'] });
    }, CONFERIR_A_VITRINE_A_CADA_MS);
    return () => clearInterval(relogio);
  }, [releConfiguracao, consultas]);
  const situacao = situacaoDaVitrine(configuracao.data?.vitrineAberta, agora);
  return { aberta: situacao.aberta, texto: situacao.aberta ? '' : textoDaVitrineFechada(situacao.proxima) };
}

/** A faixa no alto da loja com a vitrine fechada: quando abre de novo (ou só que está fechada). Aberta, nada. */
export function FaixaDaVitrineFechada() {
  const { aberta, texto } = useVitrineAberta({ releConfiguracao: true });
  if (aberta) return null;
  return (
    <div role="status" aria-label="Vitrine fechada" className="border-b border-border bg-accent text-foreground">
      <p className="mx-auto flex max-w-5xl items-center justify-center gap-2 px-4 py-2.5 text-center text-sm font-medium sm:px-6">
        <Clock className="h-4 w-4 shrink-0" aria-hidden />
        {texto}
      </p>
    </div>
  );
}
