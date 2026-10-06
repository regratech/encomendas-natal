import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { formatarReais } from '@/dominio/dinheiro';

/** Valor a pagar e a chave PIX, com o botão de copiar. Sem chave configurada, só o aviso. */
export function PagamentoPix({ total, chavePix }: { total: number; chavePix: string }) {
  const [copiada, setCopiada] = useState(false);
  const caixa = useRef<HTMLParagraphElement>(null);
  const relogio = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => () => clearTimeout(relogio.current), []);

  if (!chavePix.trim()) return <Alerta tipo="info">Os dados de pagamento serão informados em breve.</Alerta>;

  async function copiar() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('sem área de transferência');
      await navigator.clipboard.writeText(chavePix);
      setCopiada(true);
      clearTimeout(relogio.current);
      relogio.current = setTimeout(() => setCopiada(false), 2000);
    } catch {
      // Sem cópia automática: deixa a chave selecionada para copiar à mão.
      const selecao = window.getSelection?.();
      if (selecao && caixa.current) {
        selecao.removeAllRanges();
        const trecho = document.createRange();
        trecho.selectNodeContents(caixa.current);
        selecao.addRange(trecho);
      }
    }
  }

  return (
    <section className="cartao grid gap-4 p-5">
      <div>
        <p className="sobretitulo">Valor a pagar</p>
        <p className="numeros font-titulo text-2xl font-semibold text-primary-forte">{formatarReais(total)}</p>
      </div>
      <div className="grid gap-2">
        <p className="sobretitulo">Chave PIX</p>
        <p ref={caixa} className="select-all break-all rounded-md border bg-muted/60 px-3.5 py-2.5 font-mono text-[15px]">
          {chavePix}
        </p>
        <Button variant="outline" className="w-full sm:w-auto sm:justify-self-start" onClick={copiar}>
          {copiada ? <Check aria-hidden /> : <Copy aria-hidden />}
          <span aria-live="polite">{copiada ? 'Chave copiada' : 'Copiar chave'}</span>
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">Pague no app do seu banco e envie o comprovante.</p>
    </section>
  );
}
