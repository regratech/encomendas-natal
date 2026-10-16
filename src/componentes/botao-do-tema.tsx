import { Moon, Sun } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { escolherTema, ouvirTema, temaAtual, type Tema } from '@/lib/tema';
import { cn } from '@/lib/utils';

/** O tema na tela agora; muda junto quando qualquer botão troca. */
export function useTema(): Tema {
  return useSyncExternalStore(ouvirTema, temaAtual, () => 'claro');
}

/**
 * O botão do sol/lua do topo de todas as telas (loja, administração, cozinha, entregador e acesso): no Modo Claro mostra
 * a lua ("Mudar para o Modo Escuro"); no Modo Escuro, o sol ("Mudar para o Modo Claro"). A escolha fica neste aparelho.
 */
export function BotaoDoTema({ className }: { className?: string }) {
  const tema = useTema();
  const escuro = tema === 'escuro';
  const rotulo = escuro ? 'Mudar para o modo claro' : 'Mudar para o modo escuro';
  return (
    <button
      type="button"
      data-botao-do-tema
      aria-label={rotulo}
      title={rotulo}
      onClick={() => escolherTema(escuro ? 'claro' : 'escuro')}
      className={cn(
        'grid h-10 w-10 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring print:hidden',
        className,
      )}
    >
      {escuro ? <Sun className="h-5 w-5" aria-hidden /> : <Moon className="h-5 w-5" aria-hidden />}
    </button>
  );
}
