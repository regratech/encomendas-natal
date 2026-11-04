import { useId, useState } from 'react';
import { formatarReais, lerNumero } from '@/dominio/dinheiro';
import { Seletor } from '@/componentes/ui/seletor';
import type { Embalagem } from '@/dominio/produtos';
import { emFrase } from '@/lib/titulo';

export type CampoEditavel = 'porPax' | 'pesoUnitario' | 'percentualVenda';

/** As regras dos três campos de preço que o ADM digita (iguais na página e na janela do produto). */
export const CAMPOS_DE_PRECO: Record<CampoEditavel, { nome: string; sufixo?: string; passo: string; maximo?: number; valida(n: number): boolean; mensagem: string }> = {
  porPax: { nome: 'Por PAX', passo: 'any', valida: (n) => n > 0, mensagem: 'Use um valor maior que zero.' },
  pesoUnitario: { nome: 'Peso unitário', sufixo: 'g', passo: 'any', valida: (n) => n > 0, mensagem: 'Use um valor maior que zero.' },
  percentualVenda: { nome: '% de venda', sufixo: '%', passo: '0.1', maximo: 99.9, valida: (n) => n >= 0 && n <= 99.9, mensagem: 'Use um valor de 0 a 99,9.' },
};

/** O texto digitado num campo de preço: o número, se válido pela regra do campo, ou a mensagem de erro. */
export function lerCampoDePreco(campo: CampoEditavel, texto: string): { valor: number; erro?: undefined } | { valor?: undefined; erro: string } {
  const regra = CAMPOS_DE_PRECO[campo];
  const n = lerNumero(texto);
  return n === null || !regra.valida(n) ? { erro: regra.mensagem } : { valor: n };
}

interface CampoDePrecoProps {
  campo: CampoEditavel;
  /** O texto do rascunho (quem usa guarda e só grava ao Salvar). */
  texto: string;
  aoMudar(texto: string): void;
  /** Mensagem do texto inválido; aparece depois de sair do campo ou com `mostrarErro`. */
  erro?: string;
  /** Mostra o erro mesmo sem ter saído do campo (por exemplo, depois de tentar salvar). */
  mostrarErro?: boolean;
  /** id do campo, para um `<label htmlFor>` de fora. */
  id?: string;
  /** Versão baixa e estreita, para a janela do produto. */
  compacto?: boolean;
}

/** Campo de número de um rascunho: quem usa guarda o texto, valida (`lerCampoDePreco`) e grava ao Salvar. */
export function CampoDePreco({ campo, texto, aoMudar, erro, mostrarErro, id: idDeFora, compacto }: CampoDePrecoProps) {
  const regra = CAMPOS_DE_PRECO[campo];
  const proprio = useId();
  const id = idDeFora ?? proprio;
  const [saiu, setSaiu] = useState(false);
  const visivel = erro && (saiu || mostrarErro) ? erro : undefined;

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
          onChange={(e) => aoMudar(e.target.value)}
          onBlur={() => setSaiu(true)}
          aria-invalid={visivel ? true : undefined}
          aria-describedby={visivel ? `${id}-erro` : undefined}
          className={`campo-caixa numeros text-right ${tamanho} ${recuo}`}
        />
        {regra.sufixo && (
          <span className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-[12px] text-muted-foreground ${compacto ? 'right-2' : 'right-2.5'}`}>{regra.sufixo}</span>
        )}
      </span>
      {visivel && (
        <p id={`${id}-erro`} className={compacto ? 'mt-1 max-w-[7.5rem] whitespace-normal text-left text-[11px] leading-snug text-destructive' : 'mt-1 text-[12px] text-destructive'}>
          {visivel}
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
  compacto?: boolean;
  classeDoContorno?: string;
}

/** Select da embalagem: cada opção "Nome · R$ x" e, por último, "Sem embalagem" (id vazio). */
export function SeletorDeEmbalagem({ embalagens, valor, aoMudar, id, compacto, classeDoContorno }: SeletorDeEmbalagemProps) {
  return (
    <Seletor id={id} compacto={compacto} classeDoContorno={classeDoContorno} value={valor} onChange={(e) => aoMudar(e.target.value)}>
      {embalagens.map((e) => (
        <option key={e.id} value={e.id}>
          {emFrase(e.nome)} · {formatarReais(e.custo)}
        </option>
      ))}
      <option value="">Sem embalagem</option>
    </Seletor>
  );
}
