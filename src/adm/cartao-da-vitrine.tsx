import { useEffect, useState } from 'react';
import { abaAtual, PARAMETRO_DA_ENTRADA } from '@/autenticacao/aba';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { Globe } from 'lucide-react';
import { CorpoDaSecao, SecaoDeConfiguracao } from '@/adm/secao-de-configuracao';
import { Button } from '@/componentes/ui/button';

/**
 * "Sua vitrine" (pedido da dona de 04/11/2026): em Configurações › Informações do buffet, o endereço da loja do buffet,
 * para abrir e copiar. Quem diz o endereço é o servidor (vale também dentro de Outros buffets); sem ele, nada aparece.
 */
export function CartaoDaVitrine() {
  const { enderecoDaVitrine, dentroDoBuffet } = useSessaoAdm();
  if (!enderecoDaVitrine) return null;
  // dentro de outro buffet (a conta do Regra 3, 09/11/2026): o "Abrir" leva a entrada desta aba para a aba da vitrine
  const aba = dentroDoBuffet ? abaAtual() : undefined;
  const abrir = aba ? `${enderecoDaVitrine}${enderecoDaVitrine.includes('?') ? '&' : '?'}${PARAMETRO_DA_ENTRADA}=${encodeURIComponent(aba)}` : undefined;
  return <CartaoDaVitrineComEndereco endereco={enderecoDaVitrine} abrir={abrir} />;
}

export function CartaoDaVitrineComEndereco({ endereco, abrir = endereco }: { endereco: string; abrir?: string }) {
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
    // o mesmo cartão e o mesmo cabeçalho das outras partes das Configurações (10/11/2026)
    <SecaoDeConfiguracao titulo="Sua vitrine" icone={Globe}>
      {() => (
        <CorpoDaSecao>
          <div className="flex flex-wrap items-center gap-3">
            <a href={abrir} target="_blank" rel="noreferrer" className="min-w-0 flex-1 break-all text-muted-foreground underline-offset-4 hover:underline">
              {semProtocolo}
            </a>
            <div className="flex shrink-0 gap-2">
              <Button asChild variant="outline" size="sm">
                <a href={abrir} target="_blank" rel="noreferrer" aria-label="Abrir a vitrine em outra aba">
                  Abrir
                </a>
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => void copiar()}>
                {copiado ? 'Copiado' : 'Copiar'}
              </Button>
            </div>
          </div>
        </CorpoDaSecao>
      )}
    </SecaoDeConfiguracao>
  );
}
