import { Minus, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';

const MAXIMO = 999;

/** − número +. O número é editável; chegar a 0 avisa quem usa (na loja, remove da sacola). */
export function SeletorDeQuantidade({ valor, aoMudar }: { valor: number; aoMudar(novo: number): void }) {
  const [texto, setTexto] = useState(String(valor));
  useEffect(() => setTexto(String(valor)), [valor]);

  return (
    <div className="inline-flex items-center rounded-md border border-input bg-card">
      <button type="button" aria-label="Diminuir" onClick={() => aoMudar(Math.max(0, valor - 1))} className="flex h-9 w-9 items-center justify-center text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Minus className="h-4 w-4" aria-hidden />
      </button>
      <input
        aria-label="Quantidade"
        inputMode="numeric"
        value={texto}
        onChange={(e) => {
          const limpo = e.target.value.replace(/\D/g, '');
          setTexto(limpo);
          if (Number(limpo) >= 1) aoMudar(Math.min(MAXIMO, Number(limpo))); // só o botão Diminuir remove (0)
        }}
        onBlur={() => setTexto(String(valor))}
        className="numeros h-9 w-12 bg-transparent text-center text-[15px] font-semibold focus-visible:outline-none"
      />
      <button type="button" aria-label="Aumentar" onClick={() => aoMudar(Math.min(MAXIMO, valor + 1))} className="flex h-9 w-9 items-center justify-center text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Plus className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
