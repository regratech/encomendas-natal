import { useId, useState } from 'react';
import { formatarReais, lerNumero } from '@/dominio/dinheiro';
import type { Embalagem } from '@/dominio/produtos';

export type CampoEditavel = 'porPax' | 'pesoUnitario' | 'percentualVenda';

/** As regras dos três campos de preço que o ADM digita (iguais na página do produto e na aba Produtos). */
export const CAMPOS_DE_PRECO: Record<CampoEditavel, { nome: string; sufixo?: string; passo: string; maximo?: number; valida(n: number): boolean; mensagem: string }> = {
  porPax: { nome: 'Por pax', passo: 'any', valida: (n) => n > 0, mensagem: 'Use um valor maior que zero' },
  pesoUnitario: { nome: 'Peso unitário', sufixo: 'g', passo: 'any', valida: (n) => n > 0, mensagem: 'Use um valor maior que zero' },
  percentualVenda: { nome: '% de venda', sufixo: '%', passo: '0.1', maximo: 99.9, valida: (n) => n >= 0 && n <= 99.9, mensagem: 'Use um valor de 0 a 99,9' },
};

interface CampoDePrecoProps {
  campo: CampoEditavel;
  valor: number;
  aoSalvar(n: number): void;
  /** id do campo, para um `<label htmlFor>` de fora. */
  id?: string;
  /** Nome acessível quando não há `<label>` (ex.: "% de venda de Beef Wellington"). */
  rotulo?: string;
  /** Versão baixa e estreita, para a linha da tabela. */
  compacto?: boolean;
}

/**
 * Campo de número que guarda o texto enquanto se digita e só salva ao sair, se válido e mudado.
 * Quem usa troca a `key` quando o valor gravado muda, para o texto voltar ao gravado.
 */
export function CampoDePreco({ campo, valor, aoSalvar, id: idDeFora, rotulo, compacto }: CampoDePrecoProps) {
  const regra = CAMPOS_DE_PRECO[campo];
  const proprio = useId();
  const id = idDeFora ?? proprio;
  const [texto, setTexto] = useState(String(valor));
  const [erro, setErro] = useState<string>();

  function sair() {
    const n = lerNumero(texto);
    if (n === null || !regra.valida(n)) {
      setErro(regra.mensagem);
      return;
    }
    setErro(undefined);
    if (n !== valor) aoSalvar(n);
  }

  const tamanho = compacto ? 'h-8 w-20 px-2 text-[13px]' : 'h-9 w-28 text-sm';
  const recuo = regra.sufixo ? (compacto ? 'pr-6' : 'pr-7') : compacto ? 'pr-2' : 'pr-2.5';
  return (
    <>
      <span className="relative inline-flex">
        <input
          id={id}
          type="number"
          step={regra.passo}
          min={0}
          max={regra.maximo}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={sair}
          aria-label={rotulo}
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? `${id}-erro` : undefined}
          className={`campo-caixa numeros text-right ${tamanho} ${recuo}`}
        />
        {regra.sufixo && (
          <span className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-[12px] text-muted-foreground ${compacto ? 'right-2' : 'right-2.5'}`}>{regra.sufixo}</span>
        )}
      </span>
      {erro && (
        <p id={`${id}-erro`} className={compacto ? 'mt-1 max-w-[7.5rem] whitespace-normal text-left text-[11px] leading-snug text-destructive' : 'mt-1 text-[12px] text-destructive'}>
          {erro}
        </p>
      )}
    </>
  );
}

interface SeletorDeEmbalagemProps {
  embalagens: Embalagem[];
  valor: string;
  aoMudar(id: string): void;
  id?: string;
  rotulo?: string;
  className?: string;
}

/** Select da embalagem: cada opção "Nome · R$ x" e, por último, "Sem embalagem" (id vazio). */
export function SeletorDeEmbalagem({ embalagens, valor, aoMudar, id, rotulo, className }: SeletorDeEmbalagemProps) {
  return (
    <select id={id} aria-label={rotulo} className={className} value={valor} onChange={(e) => aoMudar(e.target.value)}>
      {embalagens.map((e) => (
        <option key={e.id} value={e.id}>
          {e.nome} · {formatarReais(e.custo)}
        </option>
      ))}
      <option value="">Sem embalagem</option>
    </select>
  );
}
