import { useEffect, useState } from 'react';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Button } from '@/componentes/ui/button';

/**
 * "Sua vitrine" (pedido da dona de 04/11/2026): em Configurações › Informações do buffet, o endereço da loja do buffet,
 * para abrir e copiar. Quem diz o endereço é o servidor (vale também dentro de Outros buffets); sem ele, nada aparece.
 */
export function CartaoDaVitrine() {
  const { enderecoDaVitrine } = useSessaoAdm();
  if (!enderecoDaVitrine) return null;
  return <CartaoDaVitrineComEndereco endereco={enderecoDaVitrine} />;
}

export function CartaoDaVitrineComEndereco({ endereco }: { endereco: string }) {
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    if (!copiado) return;
    const espera = setTimeout(() => setCopiado(false), 2000);
    return () => clearTimeout(espera);
  }, [copiado]);
  const semProtocolo = endereco.replace(/^https?:\/\//, '');

  async function copiar() {
    try {
      await navigator.clipboard.writeText(endereco);
      setCopiado(true);
    } catch {
      // sem área de transferência: o endereço continua à vista para copiar à mão
    }
  }

  return (
    <section className="mb-6 rounded-lg border border-border bg-card p-4 sm:p-5">
      <h2 className="font-titulo text-lg font-semibold">Sua vitrine</h2>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <a href={endereco} target="_blank" rel="noreferrer" className="min-w-0 flex-1 break-all text-muted-foreground underline-offset-4 hover:underline">
          {semProtocolo}
        </a>
        <div className="flex shrink-0 gap-2">
          <Button asChild variant="outline" size="sm">
            <a href={endereco} target="_blank" rel="noreferrer" aria-label="Abrir a vitrine em outra aba">
              Abrir
            </a>
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => void copiar()}>
            {copiado ? 'Copiado' : 'Copiar'}
          </Button>
        </div>
      </div>
    </section>
  );
}
