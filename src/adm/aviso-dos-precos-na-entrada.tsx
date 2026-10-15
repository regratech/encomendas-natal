import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Info } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Button } from '@/componentes/ui/button';
import { useRepositorios } from '@/dados/contexto';
import { dataDaReferencia, referenciaAntiga } from '@/dominio/insumos';
import { AREAS } from '@/dominio/permissoes';
import { cn } from '@/lib/utils';
import { dataBR } from './formulario-insumo';
import { AVISO_DA_REFERENCIA_ANTIGA, AVISO_DOS_PRECOS } from './insumos';

/**
 * O aviso dos preços logo depois de entrar (pedido da dona de 16/10/2026). Fica marcado no `sessionStorage` desta aba
 * no momento em que o administrador entra, e sai quando ele clica em OK:
 *  - recarregar a página não o traz de volta (a marca já saiu no OK);
 *  - entrar de novo (outra sessão) marca de novo, e ele volta;
 *  - não depende do servidor nem do cookie (que as telas não leem), e não bloqueia nada: é um cartão pequeno no canto.
 * Guardar no servidor pediria um método novo só para isto; a marca por aba, feita na entrada, já cumpre a regra.
 */
const CHAVE = 'encomendas:aviso-dos-precos-na-entrada';

/** Chamado quando o administrador acaba de entrar: o aviso aparece uma vez nesta sessão. */
export function marcarAvisoDosPrecos() {
  try {
    globalThis.sessionStorage?.setItem(CHAVE, '1');
  } catch {
    // navegador sem armazenamento da sessão: o aviso continua na página Insumos
  }
}

function marcado(): boolean {
  try {
    return globalThis.sessionStorage?.getItem(CHAVE) === '1';
  } catch {
    return false;
  }
}

/** A entrada não deu certo (ou o aviso já foi visto): a marca sai. */
export function desmarcarAvisoDosPrecos() {
  try {
    globalThis.sessionStorage?.removeItem(CHAVE);
  } catch {
    // sem armazenamento: fecha só nesta tela
  }
}

export function AvisoDosPrecosNaEntrada({ hoje = new Date() }: { hoje?: Date }) {
  const repos = useRepositorios();
  const naPaginaDosInsumos = useLocation().pathname.replace(/\/+$/, '') === AREAS.insumos;
  const [aberto, setAberto] = useState(marcado);
  const insumos = useQuery({ queryKey: ['insumos'], queryFn: () => repos.insumos.listar(), enabled: aberto && !naPaginaDosInsumos });
  // na página Insumos o mesmo aviso já está no alto: conta como visto
  useEffect(() => {
    if (aberto && naPaginaDosInsumos) {
      desmarcarAvisoDosPrecos();
      setAberto(false);
    }
  }, [aberto, naPaginaDosInsumos]);
  if (!aberto || naPaginaDosInsumos || !insumos.data) return null;
  const referencia = dataDaReferencia(insumos.data);
  const antiga = referenciaAntiga(referencia, hoje);
  const Icone = antiga ? AlertTriangle : Info;
  function fechar() {
    desmarcarAvisoDosPrecos();
    setAberto(false);
  }
  return (
    <aside
      aria-label="Aviso dos Preços"
      className={cn(
        'fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-md gap-3 rounded-xl border px-4 py-3 shadow-lg sm:inset-x-auto sm:right-6 sm:mx-0',
        antiga ? 'border-warning/40 bg-card' : 'border-primary/25 bg-card',
      )}
    >
      <span aria-hidden className={cn('mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full', antiga ? 'bg-warning/20 text-foreground' : 'bg-accent text-primary-forte')}>
        <Icone className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold leading-snug">{AVISO_DOS_PRECOS}</p>
        <p className="numeros mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
          {referencia ? <>Preço de Referência Atualizado em {dataBR(referencia)}.</> : 'Nenhum Preço de Referência em Uso.'}
          {antiga && <span className="mt-0.5 block font-semibold text-foreground">{AVISO_DA_REFERENCIA_ANTIGA}</span>}
        </p>
      </div>
      <Button size="sm" className="shrink-0 self-center" onClick={fechar}>
        OK
      </Button>
    </aside>
  );
}
